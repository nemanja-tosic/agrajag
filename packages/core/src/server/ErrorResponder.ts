import { RespondFunction, Response } from './ServerBuilder.js';
import { HttpError } from './HttpError.js';
import { createErrorResponse, ErrorHandlingOptions } from './errorResponse.js';
import type { ErrorMapper } from './ErrorMapper.js';
import type { Logger } from '../Builder.js';

/**
 * Answers what a route caught: as the first error mapper that says it, else as it came. A Builder
 * builds one from its options and hands it to its server builder, so every route answers alike.
 *
 * Not exported from the package: hosts configure it through ErrorHandlingOptions.
 *
 * @internal
 */
export class ErrorResponder {
  readonly #logger: Logger;
  readonly #errorMappers: readonly ErrorMapper[];
  readonly #exposeErrorDetail: boolean;

  constructor({
    logger = console,
    errorMappers = [],
    exposeErrorDetail = false,
  }: ErrorHandlingOptions = {}) {
    this.#logger = logger;
    this.#errorMappers = errorMappers;
    this.#exposeErrorDetail = exposeErrorDetail;
  }

  /** This responder, asking these mappers before its own: an endpoint's before the host's. */
  askingFirst(errorMappers: readonly ErrorMapper[]): ErrorResponder {
    return new ErrorResponder({
      logger: this.#logger,
      errorMappers: [...errorMappers, ...this.#errorMappers],
      exposeErrorDetail: this.#exposeErrorDetail,
    });
  }

  /**
   * The response to what a route caught, thrown or rejected alike. An error that is then no
   * `HttpError` is unexpected: it is logged, since the generic 500 hides it.
   */
  async respondTo(caught: unknown): Promise<Response> {
    const error = this.#httpErrorOf(caught) ?? caught;

    if (!(error instanceof HttpError)) {
      await this.log(error as Error);
    }

    return createErrorResponse(error as Error, {
      exposeErrorDetail: this.#exposeErrorDetail,
    });
  }

  /** Runs a route's work, answering what it throws as `respondTo` says. */
  async answering(
    respond: RespondFunction,
    run: () => Promise<void>,
  ): Promise<void> {
    try {
      await run();
    } catch (error) {
      await respond(await this.respondTo(error));
    }
  }

  /** Logs an error the response hides. */
  async log(error: Error): Promise<void> {
    await this.#logger.error(error);
  }

  /** The first mapper's `HttpError` for what was caught, if any says one. */
  #httpErrorOf(caught: unknown): HttpError | undefined {
    return this.#errorMappers.reduce<HttpError | undefined>(
      (said, errorMapper) => said ?? errorMapper(caught),
      undefined,
    );
  }
}
