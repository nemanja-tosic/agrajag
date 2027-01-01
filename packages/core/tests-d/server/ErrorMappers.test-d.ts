import { expectAssignable, expectNotAssignable } from 'tsd';
import {
  BuilderOptions,
  ConflictError,
  Endpoints,
  ErrorMapper,
  HonoServerBuilderOptions,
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
expectNotAssignable<BuilderOptions>({
  errorMappers: [(error: unknown) => new Error(String(error))],
});
