import { expect } from 'chai';
import { configureStore } from '@reduxjs/toolkit';
import { Hono } from 'hono';
import {
  type EndpointSchema,
  HonoServerBuilder,
  type QueryParams,
} from 'agrajag';
import { ReduxBuilder } from '../../src/index.js';
import { definitions } from '../support/definitions.js';
import { user } from '../support/schema.js';
import { createResponse } from '../support/createResponse.js';

/**
 * The params a GET is asked for, as agrajag's own server reads them back: the client's query
 * string through `HonoServerBuilder`'s parse, a list of one value included.
 */
const readBack = async (params: QueryParams): Promise<unknown> => {
  let received: unknown;
  const server = new HonoServerBuilder(new Hono());

  server.addGet(
    user,
    () => ({}) as EndpointSchema,
    '/users',
    async (query, respond) => {
      received = query;
      await respond({ body: { data: [] }, status: 200 });
    },
  );

  const app = server.build();
  const api = new ReduxBuilder().addDefinitions(definitions).build({
    baseQueryArgs: {
      baseUrl: 'http://localhost:3000',
      fetchFn: async request => {
        await app.fetch(request as Request);

        return createResponse(user, []);
      },
    },
    endpoints: () => ({}),
  });
  const store = configureStore({
    reducer: { [api.reducerPath]: api.reducer },
    middleware: getDefaultMiddleware =>
      getDefaultMiddleware().concat([api.middleware]),
  });

  await store.dispatch(api.endpoints.getUsers.initiate(params as never));

  return received;
};

describe('ReduxBuilder query params — what the client sends, the server reads back', () => {
  it('an include of one value', async () => {
    expect(await readBack({ include: ['comments'] })).to.deep.include({
      include: ['comments'],
    });
  });

  it('an include of several values', async () => {
    expect(
      await readBack({ include: ['comments', 'comments.user'] }),
    ).to.deep.include({ include: ['comments', 'comments.user'] });
  });

  it('a fieldset of one field, beside one of several', async () => {
    expect(
      await readBack({
        fields: { users: ['fullName'], comments: ['text', 'user'] },
      }),
    ).to.deep.include({
      fields: { users: ['fullName'], comments: ['text', 'user'] },
    });
  });

  it('a filter with commas, untouched', async () => {
    const filter = 'fullName=ilike="a,b";id=in=(1,2)';

    expect(await readBack({ filter })).to.deep.include({
      filter,
    });
  });
});
