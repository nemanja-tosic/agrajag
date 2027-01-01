import { expect } from 'chai';
import { match } from 'sinon';
import { user } from '../support/schema.js';
import { getApi } from '../support/getApi.js';
import { createResponse } from '../support/createResponse.js';
import { createDenormalized } from '../support/createDenormalized.js';
import { createAcceptedResponse } from '../support/createAcceptedResponse.js';
import { createEmptyResponse } from '../support/createEmptyResponse.js';

describe('ReduxBuilder PATCH method', () => {
  it('should add a PATCH endpoint for /type/:id', async () => {
    const { api, store, stubFetchFn } = getApi();

    stubFetchFn
      .withArgs(
        match({
          url: 'http://localhost:3000/users/users%2F1?include=comments',
          method: 'PATCH',
        }),
      )
      .resolves(
        createResponse(
          user,
          [{ id: 'users/1', fullName: 'Test', comments: [] }],
          { include: ['comments'] },
        ),
      );

    const result = await store.dispatch(
      api.endpoints.patchUsersById.initiate({
        id: 'users/1',
        include: ['comments'],
        body: {
          data: {
            type: 'users',
            id: 'users/1',
            attributes: { fullName: 'Test' },
          },
        },
      }),
    );

    expect(result.data).to.eql([
      createDenormalized(user, {
        id: 'users/1',
        fullName: 'Test',
        comments: [],
      }),
    ]);
  });

  it('should answer a PATCH accepted without a body as undefined', async () => {
    const { api, store, stubFetchFn } = getApi();

    stubFetchFn
      .withArgs(
        match({
          url: 'http://localhost:3000/comments/comments%2F1?',
          method: 'PATCH',
        }),
      )
      .resolves(createAcceptedResponse());

    const result = await store
      .dispatch(
        api.endpoints.patchCommentsById.initiate({
          id: 'comments/1',
          body: {
            data: {
              type: 'comments',
              id: 'comments/1',
              attributes: { text: 'Test' },
            },
          },
        }),
      )
      .unwrap();

    expect(result).to.equal(undefined);
  });

  it('should answer a PATCH answered with no content as undefined', async () => {
    const { api, store, stubFetchFn } = getApi();

    stubFetchFn
      .withArgs(
        match({
          url: 'http://localhost:3000/comments/comments%2F1?',
          method: 'PATCH',
        }),
      )
      .resolves(createEmptyResponse());

    const result = await store
      .dispatch(
        api.endpoints.patchCommentsById.initiate({
          id: 'comments/1',
          body: {
            data: {
              type: 'comments',
              id: 'comments/1',
              attributes: { text: 'Test' },
            },
          },
        }),
      )
      .unwrap();

    expect(result).to.equal(undefined);
  });
});
