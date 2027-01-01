import { expect } from 'chai';
import { match } from 'sinon';
import { comments, user } from '../support/schema.js';
import { getApi } from '../support/getApi.js';
import { createResponse } from '../support/createResponse.js';
import { createDenormalized } from '../support/createDenormalized.js';
import { createAcceptedResponse } from '../support/createAcceptedResponse.js';
import { createEmptyResponse } from '../support/createEmptyResponse.js';

describe('ReduxBuilder POST method', () => {
  it('should add a POST endpoint for /type', async () => {
    const { api, store, stubFetchFn } = getApi();

    stubFetchFn
      .withArgs(
        match({
          url: 'http://localhost:3000/users?include=comments',
          method: 'POST',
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
      api.endpoints.postUsers.initiate({
        include: ['comments'],
        body: {
          data: {
            type: 'users',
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

  it('should answer a POST whose included to-one is none', async () => {
    const { api, store, stubFetchFn } = getApi();

    stubFetchFn
      .withArgs(
        match({
          url: 'http://localhost:3000/comments?include=user',
          method: 'POST',
        }),
      )
      .resolves(
        createResponse(
          comments,
          { id: 'comments/1', text: 'Test', user: null },
          { include: ['user'] },
        ),
      );

    const result = await store
      .dispatch(
        api.endpoints.postComments.initiate({
          include: ['user'],
          body: { data: { type: 'comments', attributes: { text: 'Test' } } },
        }),
      )
      .unwrap();

    expect(result).to.eql({ id: 'comments/1', text: 'Test', user: null });
  });

  // A write the server accepts without answering the row (202, no body) used to reach the tags as
  // null, and reading a relationship off it threw, so unwrap() rejected a write that had landed.
  it('should answer a POST accepted without a body as undefined', async () => {
    const { api, store, stubFetchFn } = getApi();

    stubFetchFn
      .withArgs(
        match({ url: 'http://localhost:3000/comments?', method: 'POST' }),
      )
      .resolves(createAcceptedResponse());

    const result = await store
      .dispatch(
        api.endpoints.postComments.initiate({
          body: { data: { type: 'comments', attributes: { text: 'Test' } } },
        }),
      )
      .unwrap();

    expect(result).to.equal(undefined);
  });

  it('should answer a POST answered with no content as undefined', async () => {
    const { api, store, stubFetchFn } = getApi();

    stubFetchFn
      .withArgs(
        match({ url: 'http://localhost:3000/comments?', method: 'POST' }),
      )
      .resolves(createEmptyResponse());

    const result = await store
      .dispatch(
        api.endpoints.postComments.initiate({
          body: { data: { type: 'comments', attributes: { text: 'Test' } } },
        }),
      )
      .unwrap();

    expect(result).to.equal(undefined);
  });
});
