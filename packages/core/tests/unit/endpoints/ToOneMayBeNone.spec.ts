import { expect } from 'chai';
import { JsonApiSerializer } from 'agrajag';
import type { Stored } from '../../../src/index.js';
import { bookSchema } from '../../support/bookSchema.js';
import { BookEndpointFactory } from '../../support/BookEndpointFactory.js';

describe('a served to-one that is none', () => {
  it('serves a null to-one as null linkage, looking nothing up', async () => {
    const factory = new BookEndpointFactory({
      id: 'book1',
      title: 'Lorem Ipsum',
      author: null,
    });

    const document = await fetchBook(factory);

    expect(document).to.deep.equal(bookWithoutAuthor);
    expect(factory.lookups).to.be.empty;
  });

  it('serves an undefined to-one as null linkage, looking nothing up', async () => {
    const factory = new BookEndpointFactory({
      id: 'book1',
      title: 'Lorem Ipsum',
      author: undefined,
    });

    const document = await fetchBook(factory);

    expect(document).to.deep.equal(bookWithoutAuthor);
    expect(factory.lookups).to.be.empty;
  });

  it('serves a to-one whose id is null as null linkage, looking nothing up', async () => {
    const factory = new BookEndpointFactory({
      id: 'book1',
      title: 'Lorem Ipsum',
      author: undefined,
      authorId: null,
    } as Stored<typeof bookSchema>);

    const document = await fetchBook(factory);

    expect(document).to.deep.equal(bookWithoutAuthor);
    expect(factory.lookups).to.be.empty;
  });

  it('serves a page whose rows have no to-one', async () => {
    const factory = new BookEndpointFactory({
      id: 'book1',
      title: 'Lorem Ipsum',
      author: null,
    });

    const document = await factory.createEndpoints(
      bookSchema,
      new JsonApiSerializer(),
    ).fetch!.collection!({ include: ['author'] } as never);

    expect(document?.data).to.deep.equal([bookWithoutAuthor.data]);
    expect(factory.lookups).to.be.empty;
  });
});

describe('a to-one sent as none', () => {
  it('reaches the resolver as null on create', async () => {
    const factory = new BookEndpointFactory(storedBook);

    await factory.createEndpoints(bookSchema, new JsonApiSerializer()).create!
      .self!(bookBodyWithoutAuthor, {} as never);

    expect(factory.writes).to.deep.equal([bookWithoutAuthorInput]);
  });

  it('reaches the resolver as null on update', async () => {
    const factory = new BookEndpointFactory(storedBook);

    await factory.createEndpoints(bookSchema, new JsonApiSerializer()).patch!
      .self!(bookBodyWithoutAuthor, {} as never);

    expect(factory.writes).to.deep.equal([bookWithoutAuthorInput]);
  });
});

const fetchBook = (factory: BookEndpointFactory) =>
  factory.createEndpoints(bookSchema, new JsonApiSerializer()).fetch!.self!({
    id: 'book1',
    include: ['author'],
  } as never);

const bookWithoutAuthor = {
  data: {
    type: 'books',
    id: 'book1',
    attributes: { title: 'Lorem Ipsum' },
    relationships: { author: { data: null } },
  },
};

const storedBook: Stored<typeof bookSchema> = {
  id: 'book1',
  title: 'Lorem Ipsum',
  author: null,
};

const bookBodyWithoutAuthor = {
  data: {
    id: 'book1',
    type: 'books' as const,
    attributes: { title: 'Lorem Ipsum' },
    relationships: { author: { data: null } },
  },
};

const bookWithoutAuthorInput = {
  id: 'book1',
  title: 'Lorem Ipsum',
  author: null,
};
