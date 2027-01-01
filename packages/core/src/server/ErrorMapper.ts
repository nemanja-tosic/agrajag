import type { HttpError } from './HttpError.js';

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
