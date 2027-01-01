import { Hono, Context } from 'hono';
import { EndpointSchema } from '../endpoints/Endpoints.js';
import { ResourceDefinition } from '../resources/ResourceDefinition.js';
import {
  ServerBuilder,
  FetchDeleteHandler,
  MutationHandler,
  Response,
} from './ServerBuilder.js';
import { ErrorHandlingOptions } from './errorResponse.js';
import { ErrorResponder } from './ErrorResponder.js';
import * as qs from 'qs';

/** A list param as `qs` parses it: one value or comma-joined ones a string, indexed ones a list. */
type ListParam = string | string[];

/** How the routes it builds answer what they catch. */
export type HonoServerBuilderOptions = ErrorHandlingOptions;

export class HonoServerBuilder extends ServerBuilder {
  #hono = new Hono();
  readonly #errorResponder: ErrorResponder;

  /** `options` says how the routes it builds answer what they catch. */
  constructor(hono: Hono, options?: HonoServerBuilderOptions);
  /**
   * HonoBuilder hands its own responder, so its routes and these answer alike.
   *
   * @internal
   */
  constructor(hono: Hono, errorResponder: ErrorResponder);
  constructor(
    hono: Hono,
    options: HonoServerBuilderOptions | ErrorResponder = {},
  ) {
    super();

    this.#hono = hono;
    this.#errorResponder =
      options instanceof ErrorResponder ? options : new ErrorResponder(options);
  }

  addGet<
    TPath extends string = string,
    TDefinition extends ResourceDefinition = ResourceDefinition,
  >(
    schema: TDefinition,
    createEndpointSchema: () => EndpointSchema,
    path: TPath,
    handler: FetchDeleteHandler<TPath, TDefinition>,
  ): this {
    this.#hono.get(path, c =>
      this.#run(c, respond => handler(this.#extractParams(c), respond)),
    );

    return this;
  }

  addPost<
    TPath extends string = string,
    TDefinition extends ResourceDefinition = ResourceDefinition,
  >(
    schema: TDefinition,
    createEndpointSchema: () => EndpointSchema,
    path: TPath,
    handler: MutationHandler<TPath, TDefinition>,
  ): this {
    this.#hono.post(path, async c => {
      const parsed = await this.#parseBody(c);
      if (!parsed.ok) return c.json(parsed.error, 400);

      return this.#run(c, respond =>
        handler(parsed.body, this.#extractParams(c), respond),
      );
    });

    return this;
  }

  addPatch<
    TPath extends string = string,
    TDefinition extends ResourceDefinition = ResourceDefinition,
  >(
    schema: TDefinition,
    createEndpointSchema: () => EndpointSchema,
    path: TPath,
    handler: MutationHandler<TPath, TDefinition>,
  ): this {
    this.#hono.patch(path, async c => {
      const parsed = await this.#parseBody(c);
      if (!parsed.ok) return c.json(parsed.error, 400);

      return this.#run(c, respond =>
        handler(parsed.body, this.#extractParams(c), respond),
      );
    });

    return this;
  }

  addDelete<
    TPath extends string = string,
    TDefinition extends ResourceDefinition = ResourceDefinition,
  >(
    schema: TDefinition,
    createEndpointSchema: () => EndpointSchema,
    path: TPath,
    handler: MutationHandler<TPath, TDefinition>,
  ): this {
    this.#hono.delete(path, async c => {
      let deleteBody: unknown;
      if (c.req.header('content-type') === 'application/json') {
        const parsed = await this.#parseBody(c);
        if (!parsed.ok) return c.json(parsed.error, 400);
        deleteBody = parsed.body;
      }

      return this.#run(c, respond =>
        handler(deleteBody, this.#extractParams(c), respond),
      );
    });

    return this;
  }

  // A handler that throws (or rejects) before calling `respond` used to leave
  // the response promise unsettled forever: the request hung and the rejection
  // escaped as an unhandledRejection. Chain the handler's own promise into the
  // response promise so a throw settles the request with an error response.
  async #run(
    c: Context,
    run: (respond: (response: Response) => Promise<void>) => Promise<void>,
  ): Promise<globalThis.Response> {
    try {
      const response = await new Promise<Response>((resolve, reject) => {
        run(async r => void resolve(r)).catch(reject);
      });

      return this.#respond(c, response);
    } catch (error) {
      return this.#respond(c, await this.#errorResponder.respondTo(error));
    }
  }

  // A 204 (No Content) response must not carry a body, so it cannot go
  // through `c.json` (which only accepts contentful status codes). Route it
  // to `c.body(null, ...)` instead.
  #respond(
    c: Context,
    { body, status, headers }: Response,
  ): globalThis.Response {
    if (status === 204) {
      return c.body(null, status, headers);
    }

    return c.json(body, status, headers);
  }

  // Parsing must happen OUTSIDE the `new Promise(async resolve => ...)`
  // executor: a rejection inside an async executor is not propagated to the
  // outer promise, so a body-less or malformed-JSON request became an
  // unhandled rejection that killed the whole process.
  async #parseBody(
    c: any,
  ): Promise<{ ok: true; body: unknown } | { ok: false; error: object }> {
    try {
      return { ok: true, body: await c.req.json() };
    } catch {
      return {
        ok: false,
        error: {
          errors: [
            {
              status: '400',
              title: 'Bad Request',
              detail: 'Request body is not valid JSON',
            },
          ],
        },
      };
    }
  }

  /**
   * The request's params. `include` and each `fields[type]` are lists however they were sent —
   * comma-joined (`include=a,b`), one value (`fields[users]=name`, which `qs` leaves a string) or
   * indexed (`include[0]=a`) — so a resolver never reads a field name as a string to search.
   */
  #extractParams(c: any): any {
    const { filter, ...query } = c.req.query();
    const { include, fields, ...parsed } = qs.parse(query, {
      comma: true,
    }) as Record<string, unknown>;
    const context = { ...c.var };

    return {
      ...c.req.param(),
      ...parsed,
      ...(include !== undefined && {
        include: this.#listOf(include as ListParam),
      }),
      ...(fields !== undefined && {
        fields: this.#fieldsetsOf(fields as Record<string, ListParam>),
      }),
      filter,
      user: context.user,
      context,
    };
  }

  /** Each type's fieldset as a list of its field names. */
  #fieldsetsOf(fields: Record<string, ListParam>): Record<string, string[]> {
    return Object.fromEntries(
      Object.entries(fields).map(([type, names]) => [
        type,
        this.#listOf(names),
      ]),
    );
  }

  /** A list param as a list: one value, or comma-joined ones, split; a list kept. */
  #listOf(value: ListParam): string[] {
    return typeof value === 'string' ? value.split(',') : value;
  }

  build(): Hono {
    return this.#hono;
  }
}
