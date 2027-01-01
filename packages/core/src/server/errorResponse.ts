import { Response } from './ServerBuilder.js';
import { HttpError } from './HttpError.js';
import type { ErrorMapper } from './ErrorMapper.js';
import type { Logger } from '../Builder.js';

/** How a route answers what it caught; Builder and HonoServerBuilder take it alike. */
export interface ErrorHandlingOptions extends ErrorResponseOptions {
  /** Where an error the response hides goes. Defaults to `console`. */
  logger?: Logger;
  /**
   * What the host says as `HttpError`s — e.g. an application's `UnauthenticatedError` as a 401 —
   * asked in turn after the endpoint's own (`Endpoints.errorMappers`). See ErrorMapper.
   *
   * A list, as .NET's options type their extension points (`MvcOptions.Filters`,
   * `JsonSerializerOptions.Converters`): one mapper is `[mapper]`. FDG's one-or-many is overloads
   * on a method; an options property that is a function or a list reads as two things.
   */
  errorMappers?: ErrorMapper[];
}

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
