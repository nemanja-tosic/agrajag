import { Hono } from 'hono';
import { expect } from 'chai';
import { z } from 'zod';
import { createSchema } from '../../../src/schema/createSchema.js';
import { HonoBuilder } from '../../../src/server/HonoBuilder.js';
import { HonoServerBuilder } from '../../../src/server/HonoServerBuilder.js';
import { DefinitionCollection } from '../../../src/api/DefinitionCollection.js';
import {
  ConflictError,
  ForbiddenError,
  UnauthorizedError,
} from '../../../src/server/HttpError.js';
import type { ErrorMapper } from '../../../src/server/ErrorMapper.js';
import { BaseEndpointFactory } from '../../../src/endpoints/BaseEndpointFactory.js';
import type { Resolver } from '../../../src/application/Resolver.js';
import type { EndpointSchema } from '../../../src/endpoints/Endpoints.js';
import type { ResourceDefinition } from '../../../src/resources/ResourceDefinition.js';
import { errorsOf } from '../../support/errorsOf.js';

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

  /** Says the same caller error otherwise than callerErrors, to tell whose mapper answered. */
  const callerErrorsAsConflicts: ErrorMapper = error =>
    error instanceof NotSignedIn ? new ConflictError() : undefined;

  const owners = createSchema('owners', z.object({ name: z.string() }));
  const things = createSchema('things', z.object({ name: z.string() }), {
    relationships: { owner: () => owners },
  });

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
    /** Whose mappers, where the logger writes, and whether a 500 names its error. */
    interface Mounting {
      builderMappers?: readonly ErrorMapper[];
      endpointMappers?: readonly ErrorMapper[];
      captured?: Error[];
      exposeErrorDetail?: boolean;
    }

    const buildApp = (
      error: Error,
      {
        builderMappers,
        endpointMappers,
        captured = [],
        exposeErrorDetail,
      }: Mounting = {},
    ): Hono => {
      const throwsAsCalled = (): never => {
        throw error;
      };
      const rejects = async (): Promise<never> => {
        throw error;
      };

      return new HonoBuilder({
        hono: new Hono(),
        logger: { error: e => void captured.push(e) },
        errorMappers: builderMappers,
        exposeErrorDetail,
      })
        .addDefinitions(
          new DefinitionCollection()
            .addDefinition(things)
            .addDefinition(owners),
        )
        .build({
          things: {
            createEndpoints: () => ({
              errorMappers: endpointMappers,
              fetch: {
                self: throwsAsCalled,
                collection: rejects,
                related: { owner: throwsAsCalled },
              },
              create: { self: rejects, related: { owner: rejects } },
              patch: { self: throwsAsCalled, related: { owner: rejects } },
              delete: { self: rejects, related: { owner: throwsAsCalled } },
            }),
          },
          owners: { createEndpoints: () => ({}) },
        } as never);
    };

    // Every route kind, its resolver throwing as it is called or rejecting, in turn.
    const routes: [string, (app: Hono) => Response | Promise<Response>][] = [
      ['a get by id', app => app.request('/things/1')],
      ['a collection', app => app.request('/things')],
      ['a create', app => write(app, 'POST', '/things')],
      ['a patch', app => write(app, 'PATCH', '/things/1')],
      ['a delete', app => app.request('/things/1', { method: 'DELETE' })],
      [
        'a relationship get',
        app => app.request('/things/1/relationships/owner'),
      ],
      [
        'a relationship post',
        app => write(app, 'POST', '/things/1/relationships/owner'),
      ],
      [
        'a relationship patch',
        app => write(app, 'PATCH', '/things/1/relationships/owner'),
      ],
      [
        'a relationship delete',
        app => write(app, 'DELETE', '/things/1/relationships/owner'),
      ],
    ];

    // The endpoints' mappers, as only the route itself asks them: the server builder's catch knows
    // the builder's alone.
    routes.forEach(([route, request]) =>
      it(`says the endpoints' mapped error on ${route}`, async () => {
        const res = await request(
          buildApp(new AlreadyExists('already there'), {
            endpointMappers: [domainErrors],
          }),
        );

        expect(res.status).to.equal(409);
        expect(await errorsOf(res)).to.deep.equal([
          { status: '409', title: 'Conflict', detail: 'already there' },
        ]);
      }),
    );

    it("says the builder's mapped error", async () => {
      const res = await buildApp(new NotSignedIn('sign in first'), {
        builderMappers: [callerErrors],
      }).request('/things/1');

      expect(res.status).to.equal(401);
      expect(await errorsOf(res)).to.deep.equal([
        { status: '401', title: 'Unauthorized', detail: 'sign in first' },
      ]);
    });

    it('passes an error a mapper leaves undefined on to the next', async () => {
      const res = await buildApp(new AlreadyExists(), {
        builderMappers: [callerErrors, domainErrors],
      }).request('/things');

      expect(res.status).to.equal(409);
    });

    it('answers with the first mapper that says an HttpError', async () => {
      const res = await buildApp(new Error('refused'), {
        builderMappers: [
          () => new ConflictError(),
          () => new UnauthorizedError(),
        ],
      }).request('/things');

      expect(res.status).to.equal(409);
    });

    it('does not log a mapped error', async () => {
      const captured: Error[] = [];
      await buildApp(new NotSignedIn(), {
        builderMappers: [callerErrors],
        captured,
      }).request('/things');

      expect(captured).to.have.length(0);
    });

    it('leaves an error no mapper says as it came: a logged 500', async () => {
      const captured: Error[] = [];
      const cause = new Error('column does not exist');
      const res = await buildApp(cause, {
        builderMappers: [callerErrors],
        captured,
      }).request('/things');

      expect(res.status).to.equal(500);
      expect(captured).to.deep.equal([cause]);
    });

    it('leaves an HttpError no mapper says as it came: its own status, unlogged', async () => {
      const captured: Error[] = [];
      const res = await buildApp(new ForbiddenError('not yours'), {
        builderMappers: [callerErrors],
        captured,
      }).request('/things');

      expect(res.status).to.equal(403);
      expect(captured).to.have.length(0);
    });

    it('hides the detail of an error no mapper says', async () => {
      const res = await buildApp(new Error('column does not exist'), {
        builderMappers: [callerErrors],
      }).request('/things');

      expect((await errorsOf(res))[0].detail).to.equal(
        'An unexpected error occurred',
      );
    });

    it('says a mapped error as mapped when exposeErrorDetail is on', async () => {
      const res = await buildApp(new NotSignedIn('sign in first'), {
        builderMappers: [callerErrors],
        exposeErrorDetail: true,
      }).request('/things');

      expect(res.status).to.equal(401);
      expect((await errorsOf(res))[0].detail).to.equal('sign in first');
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
      const res = await buildApp(new AlreadyExists('already there')).request(
        '/things',
      );

      expect(res.status).to.equal(409);
      expect(await errorsOf(res)).to.deep.equal([
        { status: '409', title: 'Conflict', detail: 'already there' },
      ]);
    });

    it('says an error a handler rejects with as the mapped status', async () => {
      const res = await write(
        buildApp(new AlreadyExists('already there')),
        'POST',
        '/things',
      );

      expect(res.status).to.equal(409);
      expect(await errorsOf(res)).to.deep.equal([
        { status: '409', title: 'Conflict', detail: 'already there' },
      ]);
    });

    it('does not log a mapped error', async () => {
      const captured: Error[] = [];
      await buildApp(new AlreadyExists(), captured).request('/things');

      expect(captured).to.have.length(0);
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
    /** A service's endpoints that say their own caller errors, whatever builder mounts them. */
    class RefusingEndpointFactory extends BaseEndpointFactory<typeof things> {
      protected readonly errorMappers: readonly ErrorMapper[] = [callerErrors];
      readonly #resolver: Partial<Resolver<typeof things>>;

      constructor(resolver: Partial<Resolver<typeof things>>) {
        super();

        this.#resolver = resolver;
      }

      protected createExternal(): Resolver<typeof things> {
        return {
          ...this.#resolver,
          [Symbol.asyncDispose]: async () => undefined,
        } as unknown as Resolver<typeof things>;
      }
    }

    const refusingById = (error: Error): RefusingEndpointFactory =>
      new RefusingEndpointFactory({
        byId: async () => {
          throw error;
        },
      });

    const mount = (
      factory: RefusingEndpointFactory,
      errorMappers?: readonly ErrorMapper[],
    ): Hono =>
      new HonoBuilder({
        hono: new Hono(),
        logger: { error: () => undefined },
        errorMappers,
      })
        .addDefinitions(
          new DefinitionCollection()
            .addDefinition(things)
            .addDefinition(owners),
        )
        .build({
          things: factory,
          owners: { createEndpoints: () => ({}) },
        } as never);

    it('says them on a builder that maps nothing', async () => {
      const res = await mount(refusingById(new NotSignedIn())).request(
        '/things/1',
      );

      expect(res.status).to.equal(401);
    });

    it("asks the builder's mappers when the endpoints' say nothing", async () => {
      const app = mount(refusingById(new AlreadyExists()), [domainErrors]);

      expect((await app.request('/things/1')).status).to.equal(409);
    });

    it('asks the endpoints before the builder', async () => {
      const app = mount(refusingById(new NotSignedIn()), [
        callerErrorsAsConflicts,
      ]);

      expect((await app.request('/things/1')).status).to.equal(401);
    });

    // An included row is looked up on the primary route, so its error is the primary route's to
    // say, whatever the included resource's endpoints would say.
    it("answers an included row's error with the primary route's mappers", async () => {
      const app = mount(
        new RefusingEndpointFactory({
          byId: async () => ({ id: '1', name: 'a', ownerId: 'o1' }) as never,
          byIds: async () => {
            throw new NotSignedIn();
          },
        }),
      );

      const res = await app.request('/things/1?include=owner');

      expect(res.status).to.equal(401);
    });
  });
});
