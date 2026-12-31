import { BaseEndpointFactory } from '../../src/endpoints/BaseEndpointFactory.js';
import type { Resolver } from '../../src/application/Resolver.js';
import type { Denormalized, Stored } from '../../src/index.js';
import { bookSchema } from './bookSchema.js';

/**
 * Serves one book, and records what it is asked to look up and to write. It answers only what the
 * specs call, hence the cast to the whole Resolver.
 */
export class BookEndpointFactory extends BaseEndpointFactory<
  typeof bookSchema
> {
  readonly lookups: string[][] = [];
  readonly writes: Denormalized<typeof bookSchema>[] = [];
  readonly #book: Stored<typeof bookSchema>;

  constructor(book: Stored<typeof bookSchema>) {
    super();

    this.#book = book;
  }

  protected createExternal(): Resolver<typeof bookSchema> {
    return {
      byId: async () => this.#book,
      byIds: async (ids: string[]) => {
        this.lookups.push(ids);

        return [];
      },
      byType: async () => ({
        data: [this.#book],
        pageInfo: { hasNextPage: false, hasPreviousPage: false },
      }),
      post: async (entity: Denormalized<typeof bookSchema>) => {
        this.writes.push(entity);

        return this.#book;
      },
      patch: async (entity: Denormalized<typeof bookSchema>) => {
        this.writes.push(entity);

        return this.#book;
      },
      [Symbol.asyncDispose]: async () => undefined,
    } as unknown as Resolver<typeof bookSchema>;
  }
}
