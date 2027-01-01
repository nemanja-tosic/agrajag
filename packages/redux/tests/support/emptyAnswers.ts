import { createAcceptedResponse } from './createAcceptedResponse.js';
import { createEmptyResponse } from './createEmptyResponse.js';

/** The answers with no body a server gives a write: accepted (202) or no content (204). */
export const emptyAnswers: [string, () => Response][] = [
  ['accepted without a body', createAcceptedResponse],
  ['answered with no content', createEmptyResponse],
];
