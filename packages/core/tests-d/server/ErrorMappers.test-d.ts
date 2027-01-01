import { expectAssignable, expectNotAssignable, expectType } from 'tsd';
import * as agrajag from 'agrajag';
import {
  Builder,
  BuilderOptions,
  ConflictError,
  Endpoints,
  ErrorHandlingOptions,
  ErrorMapper,
  ErrorObject,
  ErrorSource,
  HonoBuilder,
  HonoServerBuilderOptions,
  HttpErrorOptions,
  HttpErrorStatus,
  ResourceDefinition,
  UnauthorizedError,
} from 'agrajag';

class NotSignedIn extends Error {}
class AlreadyExists extends Error {}

const callerErrors: ErrorMapper = error =>
  error instanceof NotSignedIn ? new UnauthorizedError() : undefined;
const domainErrors: ErrorMapper = error =>
  error instanceof AlreadyExists ? new ConflictError() : undefined;

// One mapper is a list of one; several are asked in turn.
expectAssignable<BuilderOptions>({ errorMappers: [callerErrors] });
expectAssignable<BuilderOptions>({
  errorMappers: [callerErrors, domainErrors],
});
expectAssignable<HonoServerBuilderOptions>({ errorMappers: [domainErrors] });
expectAssignable<Endpoints<ResourceDefinition>>({
  errorMappers: [callerErrors],
});

// A bare mapper is not a list.
expectNotAssignable<BuilderOptions>({ errorMappers: callerErrors });

// A mapper says an HttpError, or nothing: any other error is not an answer.
expectNotAssignable<ErrorMapper>((error: unknown) => new Error(String(error)));

// A list declared once and shared is readonly.
const sharedMappers = [callerErrors, domainErrors] as const;
expectAssignable<BuilderOptions>({ errorMappers: sharedMappers });
expectAssignable<HonoServerBuilderOptions>({ errorMappers: sharedMappers });
expectAssignable<Endpoints<ResourceDefinition>>({
  errorMappers: sharedMappers,
});

// What a host names to configure them, and what an error says, are exported.
expectAssignable<ErrorHandlingOptions>({
  logger: console,
  errorMappers: [callerErrors],
  exposeErrorDetail: true,
});
expectAssignable<HttpErrorStatus>(422);
expectAssignable<HttpErrorOptions>({
  cause: new Error('refused'),
  source: { header: 'Authorization' },
});
expectAssignable<ErrorSource>({ parameter: 'sort' });
expectAssignable<ErrorObject['errors'][number]>({
  status: '409',
  source: { pointer: '/data/attributes/name' },
});

// The responder that answers errors is agrajag's own: hosts configure it through the options.
expectType<false>(
  null as unknown as 'ErrorResponder' extends keyof typeof agrajag
    ? true
    : false,
);

// Builder hands HonoBuilder its responder through an internal static, not part of its types.
export class ResponderProbe extends HonoBuilder {
  static responderOf(builder: Builder): void {
    // @ts-expect-error errorResponderOf is stripped from the declarations.
    Builder.errorResponderOf(builder);
  }
}
