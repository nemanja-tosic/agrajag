import { expect } from 'chai';
import { match } from 'sinon';
import { getApi } from '../support/getApi.js';
import { emptyAnswers } from '../support/emptyAnswers.js';

describe('ReduxBuilder DELETE method', () => {
  emptyAnswers.forEach(([answer, createEmptyAnswer]) =>
    it(`should answer a DELETE ${answer} as undefined`, async () => {
      const { api, store, stubFetchFn } = getApi();

      stubFetchFn
        .withArgs(
          match({
            url: 'http://localhost:3000/comments/comments%2F1?',
            method: 'DELETE',
          }),
        )
        .resolves(createEmptyAnswer());

      const result = await store
        .dispatch(
          api.endpoints.deleteCommentsById.initiate({ id: 'comments/1' }),
        )
        .unwrap();

      expect(result).to.equal(undefined);
    }),
  );
});
