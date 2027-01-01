import { Hono } from 'hono';
import { expect } from 'chai';
import { z } from 'zod';
import { createSchema } from '../../../src/schema/createSchema.js';
import { HonoBuilder } from '../../../src/server/HonoBuilder.js';
import { HonoServerBuilder } from '../../../src/server/HonoServerBuilder.js';
import { DefinitionCollection } from '../../../src/api/DefinitionCollection.js';
import {
  ConflictError,
  UnauthorizedError,
} from '../../../src/server/HttpError.js';
import type { ErrorMapper } from '../../../src/server/ErrorMapper.js';
import { BaseEndpointFactory } from '../../../src/endpoints/BaseEndpointFactory.js';
import type { Resolver } from '../../../src/application/Resolver.js';
import type { ErrorObject } from '../../../src/resources/Error.js';
import type { EndpointSchema } from '../../../src/endpoints/Endpoints.js';
import type { ResourceDefinition } from '../../../src/resources/ResourceDefinition.js';

// An application names its refusals by kind, not by HTTP status; the REST edge says them as HTTP
// once, for every route, through error mappers — the endpoint's own, then the builder's — a
// resolver method that throws as it is called and one that rejects alike.
describe('errorMappers', () => {
  class NotSignedIn extends Error {}
  class AlreadyExists extends Error {}

  const callerErrors: ErrorMapper = error =>
    error instanceof NotSignedIn
      ? new UnauthorizedError(error.message, { cause: error })
      : undefined;

  const domainErrors: ErrorMapper = error =>
    error instanceof AlreadyExists
      ? new ConflictError(error.message, { cause: error })
      : undefined;

  const errorsOf = async (res: Response): Promise<ErrorObject['errors']> =>
    ((await res.json()) as ErrorObject).errors;

  const write = async (
    app: Hono,
    method: string,
    path: string,
  ): Promise<Response> =>
    app.request(path, {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        data: { type: 'things', id: '1', attributes: { name: 'a' } },
      }),
    });

  describe('on the routes HonoBuilder builds', () => {
    const owners = createSchema('owners', z.object({ name: z.string() }));
    const things = createSchema('things', z.object({ name: z.string() }), {
      relationships: { owner: () => owners },
    });

    const buildApp = (error: Error, captured: Error[] = []): Hono => {
      const throwsAsCalled = (): never => {
        throw error;
      };
      const rejects = async (): Promise<never> => {
        throw error;
      };

      return new HonoBuilder({
        hono: new Hono(),
        logger: { error: e => void captured.push(e) },
        errorMappers: [callerErrors, domainErrors],
      })
        .addDefinitions(
          new DefinitionCollection()
            .addDefinition(things)
            .addDefinition(owners),
        )
        .build({
          things: {
            createEndpoints: () => ({
              fetch: {
                self: throwsAsCalled,
                collection: rejects,
                related: { owner: throwsAsCalled },
              },
              create: { self: rejects, related: { owner: rejects } },
              patch: { self: throwsAsCalled },
              delete: { self: rejects },
            }),
          },
          owners: { createEndpoints: () => ({}) },
        } as never);
    };

    it('says an error a resolver throws as it is called as the mapped status', async () => {
      const res = await buildApp(new NotSignedIn('sign in first')).request(
        '/things/1',
      );

      expect(res.status).to.equal(401);
      expect(await errorsOf(res)).to.deep.equal([
        { status: '401', title: 'Unauthorized', detail: 'sign in first' },
      ]);
    });

    it('says an error a resolver rejects with as the mapped status', async () => {
      const res = await buildApp(new NotSignedIn('sign in first')).request(
        '/things',
      );

      expect(res.status).to.equal(401);
    });

    it('asks each mapper in turn, on every verb', async () => {
      const app = buildApp(new AlreadyExists('already there'));

      expect((await write(app, 'POST', '/things')).status).to.equal(409);
      expect((await write(app, 'PATCH', '/things/1')).status).to.equal(409);
      expect(
        (await app.request('/things/1', { method: 'DELETE' })).status,
      ).to.equal(409);
    });

    it('maps on the relationship routes', async () => {
      const app = buildApp(new NotSignedIn());

      expect(
        (await app.request('/things/1/relationships/owner')).status,
      ).to.equal(401);
      expect(
        (await write(app, 'POST', '/things/1/relationships/owner')).status,
      ).to.equal(401);
    });

    it('does not log a mapped error', async () => {
      const captured: Error[] = [];
      await buildApp(new NotSignedIn(), captured).request('/things');

      expect(captured).to.have.length(0);
    });

    it('leaves an error no mapper says as it came: a logged 500', async () => {
      const captured: Error[] = [];
      const cause = new Error('column does not exist');
      const res = await buildApp(cause, captured).request('/things');

      expect(res.status).to.equal(500);
      expect(captured).to.deep.equal([cause]);
    });
  });

  describe('on the routes HonoServerBuilder builds', () => {
    const stubSchema = {} as ResourceDefinition;
    const stubEndpointSchema = (): EndpointSchema => ({}) as EndpointSchema;

    const buildApp = (error: Error, captured: Error[] = []): Hono =>
      new HonoServerBuilder(new Hono(), {
        logger: { error: e => void captured.push(e) },
        errorMappers: [domainErrors],
      })
        .addGet(stubSchema, stubEndpointSchema, '/things', () => {
          throw error;
        })
        .addPost(stubSchema, stubEndpointSchema, '/things', async () => {
          throw error;
        })
        .build();

    it('says an error a handler throws as it is called as the mapped status', async () => {
      const captured: Error[] = [];
      const res = await buildApp(
        new AlreadyExists('already there'),
        captured,
      ).request('/things');

      expect(res.status).to.equal(409);
      expect(await errorsOf(res)).to.deep.equal([
        { status: '409', title: 'Conflict', detail: 'already there' },
      ]);
      expect(captured).to.have.length(0);
    });

    it('says an error a handler rejects with as the mapped status', async () => {
      const res = await write(buildApp(new AlreadyExists()), 'POST', '/things');

      expect(res.status).to.equal(409);
    });

    it('leaves an error its mappers pass on as it came: a logged 500', async () => {
      const captured: Error[] = [];
      const cause = new Error('boom');
      const res = await buildApp(cause, captured).request('/things');

      expect(res.status).to.equal(500);
      expect(captured).to.deep.equal([cause]);
    });
  });

  describe('declared on the endpoints', () => {
    const things = createSchema('things', z.object({ name: z.string() }));

    /** A service's endpoints that say their own caller errors, whatever builder mounts them. */
    class RefusingEndpointFactory extends BaseEndpointFactory<typeof things> {
      protected readonly errorMappers = [callerErrors];
      readonly #error: Error;

      constructor(error: Error) {
        super();

        this.#error = error;
      }

      protected createExternal(): Resolver<typeof things> {
        const error = this.#error;

        return {
          byId: async () => {
            throw error;
          },
          [Symbol.asyncDispose]: async () => undefined,
        } as unknown as Resolver<typeof things>;
      }
    }

    const mount = (error: Error, errorMappers?: ErrorMapper[]): Hono =>
      new HonoBuilder({
        hono: new Hono(),
        logger: { error: () => undefined },
        errorMappers,
      })
        .addDefinitions(new DefinitionCollection().addDefinition(things))
        .build({ things: new RefusingEndpointFactory(error) });

    it('says them on a builder that maps nothing', async () => {
      const res = await mount(new NotSignedIn()).request('/things/1');

      expect(res.status).to.equal(401);
    });

    it('asks the builder after the endpoints', async () => {
      const app = mount(new AlreadyExists(), [domainErrors]);

      expect((await app.request('/things/1')).status).to.equal(409);
    });

    it('asks the endpoints before the builder', async () => {
      const app = mount(new NotSignedIn(), [
        error =>
          error instanceof NotSignedIn ? new ConflictError() : undefined,
      ]);

      expect((await app.request('/things/1')).status).to.equal(401);
    });
  });
});
