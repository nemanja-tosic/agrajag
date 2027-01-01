import type { ErrorObject } from '../../src/resources/Error.js';

/** The JSON:API error objects a response answers. */
export const errorsOf = async (res: Response): Promise<ErrorObject['errors']> =>
  ((await res.json()) as ErrorObject).errors;
