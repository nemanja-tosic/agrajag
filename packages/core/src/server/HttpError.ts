import type { ErrorSource } from '../resources/Error.js';

/** The statuses an `HttpError` answers with. */
export type HttpErrorStatus = 400 | 401 | 403 | 404 | 409 | 422;

/** What an `HttpError` says beyond its message, as `Error`'s own options add its `cause`. */
export interface HttpErrorOptions extends ErrorOptions {
  /** What in the request the error is about: a body member (`pointer`), a parameter or a header. */
  source?: ErrorSource;
}

export class HttpError extends Error {
  readonly status: HttpErrorStatus;
  readonly title: string;
  /** See HttpErrorOptions.source. */
  readonly source?: ErrorSource;

  constructor(
    status: HttpErrorStatus,
    title: string,
    message?: string,
    options?: HttpErrorOptions,
  ) {
    super(message ?? title, options);
    this.status = status;
    this.title = title;
    this.source = options?.source;
  }
}

export class BadRequestError extends HttpError {
  constructor(message?: string, options?: HttpErrorOptions) {
    super(400, 'Bad Request', message, options);
  }
}

export class UnauthorizedError extends HttpError {
  constructor(message?: string, options?: HttpErrorOptions) {
    super(401, 'Unauthorized', message, options);
  }
}

export class ForbiddenError extends HttpError {
  constructor(message?: string, options?: HttpErrorOptions) {
    super(403, 'Forbidden', message, options);
  }
}

export class NotFoundError extends HttpError {
  constructor(message?: string, options?: HttpErrorOptions) {
    super(404, 'Not Found', message, options);
  }
}

/** The request conflicts with the resource as it is: it already exists, or it changed meanwhile. */
export class ConflictError extends HttpError {
  constructor(message?: string, options?: HttpErrorOptions) {
    super(409, 'Conflict', message, options);
  }
}

/**
 * The request is well formed, but what it asks is refused — an attribute a rule does not accept,
 * named by its `source.pointer` (`/data/attributes/name`) so a form can show it on the field.
 */
export class UnprocessableEntityError extends HttpError {
  constructor(message?: string, options?: HttpErrorOptions) {
    super(422, 'Unprocessable Entity', message, options);
  }
}
