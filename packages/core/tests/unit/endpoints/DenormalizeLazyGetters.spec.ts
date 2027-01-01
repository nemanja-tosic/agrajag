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

  // A served row defines its getters non-configurable (Object.defineProperty's default); one that
  // comes back empty is resolved by agrajag, which used to redefine it and throw "Cannot redefine
  // property: author".
  it('serves an included relationship whose getter is non-configurable and empty', async () => {
    const book = Object.defineProperty(
      { id: 'book1', title: 'Lorem Ipsum' },
      'author',
      { get: () => undefined, enumerable: true },
    ) as Stored<typeof bookSchema>;

    const endpoints = new BookEndpointFactory(book).createEndpoints(
      bookSchema,
      new JsonApiSerializer(),
    );

    const document = await endpoints.fetch?.self?.({
      id: 'book1',
      include: ['author'],
    } as never);

    expect(document?.data).to.deep.include({
      relationships: { author: { data: null } },
    });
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
