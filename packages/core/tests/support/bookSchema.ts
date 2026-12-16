import { createSchema, z } from 'agrajag';

export const authorSchema = createSchema(
  'authors',
  z.object({ name: z.string() }),
);

export const bookSchema = createSchema(
  'books',
  z.object({ title: z.string() }),
  { relationships: { author: () => authorSchema } },
);
