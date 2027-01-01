import { expect } from 'chai';
import { match } from 'sinon';
import { getApi } from '../support/getApi.js';
import { createAcceptedResponse } from '../support/createAcceptedResponse.js';
import { createEmptyResponse } from '../support/createEmptyResponse.js';

describe('ReduxBuilder DELETE method', () => {
  it('should answer a DELETE accepted without a body as undefined', async () => {
    const { api, store, stubFetchFn } = getApi();

    stubFetchFn
      .withArgs(
        match({
          url: 'http://localhost:3000/comments/comments%2F1?',
          method: 'DELETE',
        }),
      )
      .resolves(createAcceptedResponse());

    const result = await store
      .dispatch(api.endpoints.deleteCommentsById.initiate({ id: 'comments/1' }))
      .unwrap();

    expect(result).to.equal(undefined);
  });

  it('should answer a DELETE answered with no content as undefined', async () => {
    const { api, store, stubFetchFn } = getApi();

    stubFetchFn
      .withArgs(
        match({
          url: 'http://localhost:3000/comments/comments%2F1?',
          method: 'DELETE',
        }),
      )
      .resolves(createEmptyResponse());

    const result = await store
      .dispatch(api.endpoints.deleteCommentsById.initiate({ id: 'comments/1' }))
      .unwrap();

    expect(result).to.equal(undefined);
  });
});
