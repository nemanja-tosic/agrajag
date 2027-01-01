import { Response } from './ServerBuilder.js';
import { HttpError } from './HttpError.js';
import type { Logger } from '../Builder.js';

/**
 * Answers what a route caught: as the first `mapError` that says it, else as it came. Builder and
 * HonoServerBuilder each answer with one, so a route answers alike whichever caught the error.
 */
export class ErrorResponder {
  readonly #logger: Logger;
  readonly #mappers: ErrorMapper[];
  readonly #exposeErrorDetail: boolean;

  constructor({
    logger = console,
    mapError = [],
    exposeErrorDetail = false,
  }: ErrorHandlingOptions = {}) {
    this.#logger = logger;
    this.#mappers = [mapError].flat();
    this.#exposeErrorDetail = exposeErrorDetail;
  }

  /**
   * The response to what a route caught, thrown or rejected alike. An error that is then no
   * `HttpError` is unexpected: it is logged, since the generic 500 hides it.
   */
  async respondTo(caught: unknown): Promise<Response> {
    const error = this.#httpErrorOf(caught) ?? caught;

    if (!(error instanceof HttpError)) {
      await this.#logger.error(error as Error);
    }

    return createErrorResponse(error as Error, {
      exposeErrorDetail: this.#exposeErrorDetail,
    });
  }

  /** The first mapper's `HttpError` for what was caught, if any says one. */
  #httpErrorOf(caught: unknown): HttpError | undefined {
    return this.#mappers.reduce<HttpError | undefined>(
      (said, mapError) => said ?? mapError(caught),
      undefined,
    );
  }
}

/** How a route answers what it caught; Builder and HonoServerBuilder take it alike. */
export interface ErrorHandlingOptions extends ErrorResponseOptions {
  /** Where an error the response hides goes. Defaults to `console`. */
  logger?: Logger;
  /**
   * Says what a route throws as an `HttpError` — e.g. an application's `UnauthenticatedError` as a
   * 401 — or leaves it as it came. One mapper, or several asked in turn. See ErrorMapper.
   */
  mapError?: ErrorMapper | ErrorMapper[];
}

/**
 * Says a thrown error as an `HttpError` — a refusal an application names by kind (nobody signed
 * in, a rule broken, a record not found) answered with its status — or `undefined` to leave it to
 * the next mapper, and after the last as it came: an `HttpError` answers with its own status,
 * anything else with the generic 500. A mapped error is expected control flow, so it is not logged;
 * pass the original as the `HttpError`'s `cause` to keep it.
 *
 * It answers agrajag's error, not a response: agrajag owns the JSON:API error document, so a
 * mapper says which error it is, as Laravel's `map` and ProblemDetails' `Map<T>` do, where Hono's
 * `onError` and NestJS' filters render the response themselves, owning no format. `undefined`
 * passes it on, as ASP.NET's `IExceptionHandler` returns false.
 */
export type ErrorMapper = (error: unknown) => HttpError | undefined;

export interface ErrorResponseOptions {
  /**
   * Whether the generic 500 names the underlying error (name, message, and
   * the head of the stack in `meta.stack`) instead of "An unexpected error
   * occurred". Off by default: the detail describes server internals, which
   * belongs in logs unless a deployment deliberately trades that exposure
   * for client-side debuggability (e.g. a QA environment without log access).
   */
  exposeErrorDetail?: boolean;
}

export const createErrorResponse = (
  error: Error,
  options: ErrorResponseOptions = {},
): Response => {
  if (error instanceof HttpError) {
    return {
      body: {
        errors: [
          {
            status: String(error.status),
            title: error.title,
            detail: error.message,
            ...(error.source && { source: error.source }),
          },
        ],
      },
      status: error.status,
    };
  }

  return {
    body: {
      errors: [
        {
          status: '500',
          detail: options.exposeErrorDetail
            ? `${error.name}: ${error.message}`
            : 'An unexpected error occurred',
          title: 'Internal Server Error',
          ...(options.exposeErrorDetail && error.stack
            ? { meta: { stack: error.stack.split('\n').slice(0, 6) } }
            : {}),
        },
      ],
    },
    status: 500,
  };
};
