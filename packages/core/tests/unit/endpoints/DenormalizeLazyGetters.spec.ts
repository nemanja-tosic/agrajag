import { expect } from 'chai';
import { JsonApiSerializer } from 'agrajag';
import type { Stored } from '../../../src/index.js';
import { bookSchema } from '../../support/bookSchema.js';
import { BookEndpointFactory } from '../../support/BookEndpointFactory.js';

describe('endpoint serialization with lazy relationship getters', () => {
  const endpoints = new BookEndpointFactory(createBook()).createEndpoints(
    bookSchema,
    new JsonApiSerializer(),
  );

  it('fetch.self does not invoke an unrequested relationship getter', async () => {
    const document = await endpoints.fetch!.self!({ id: 'book1' } as never);
    expect(document?.data).to.deep.include({ id: 'book1', type: 'books' });
  });

  it('fetch.collection does not invoke unrequested relationship getters', async () => {
    const document = await endpoints.fetch!.collection!({} as never);
    expect(document?.data).to.have.length(1);
  });
});

function createBook(): Stored<typeof bookSchema> {
  return {
    id: 'book1',
    title: 'Lorem Ipsum',
    get author(): never {
      throw new Error('author not loaded');
    },
  };
}
