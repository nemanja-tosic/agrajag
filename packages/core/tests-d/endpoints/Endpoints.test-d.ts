import { expectAssignable, expectNotAssignable } from 'tsd';
import {
  Denormalized,
  z,
  createSchema,
  ResourceDefinition,
  Stored,
} from 'agrajag';

const user = createSchema(
  'users',
  z.object({ name: z.string(), age: z.string() }),
  { relationships: { posts: () => [post] } },
);

type DenormalizedUser = Denormalized<typeof user>;
type StoredUser = Stored<typeof user>;

const post = createSchema('posts', z.object({ text: z.string() }), {
  relationships: { author: () => user, comments: () => [comment] },
});

const comment = createSchema('posts', z.object({ text: z.string() }));

type DenormalizedPost = Denormalized<typeof post>;
type StoredPost = Stored<typeof post>;

declare const denormalizedUser: DenormalizedUser;
expectAssignable<{
  id: string;
  name: string;
  age: string;
  posts?: DenormalizedPost[];
}>(denormalizedUser);

// expectAssignable<StoredUser>(denormalizedUser);

declare const denormalizedPost: DenormalizedPost;
expectAssignable<{
  id: string;
  text: string;
  author?: DenormalizedUser | null;
}>(denormalizedPost);

declare const storedUser: Stored<typeof user>;
expectAssignable<Stored<typeof post>>({
  id: '1',
  text: '42',
  comments: [],
  author: storedUser,
});

// expectAssignable<StoredPost>(denormalizedPost);

// A served to-one may be none; a to-many is always a list.
expectAssignable<StoredPost>({
  id: '1',
  text: '42',
  comments: [],
  author: null,
});
expectAssignable<StoredPost>({
  id: '1',
  text: '42',
  comments: [],
  author: undefined,
});
expectNotAssignable<StoredPost>({
  id: '1',
  text: '42',
  comments: null,
  author: storedUser,
});

// ...and stays a row the wide, unparameterised Stored the adapters take accepts.
declare const storedPostWithoutAuthor: Omit<StoredPost, 'author'> & {
  author: null;
};
expectAssignable<Stored<ResourceDefinition>>(storedPostWithoutAuthor);

// So does a row whose nullable attribute holds null.
const note = createSchema('notes', z.object({ body: z.string().nullable() }));

declare const storedNote: Stored<typeof note>;
expectAssignable<Stored<ResourceDefinition>>(storedNote);

// A denormalized to-one may be none, as the deserializer writes it; a to-many is always a list.
expectAssignable<DenormalizedPost>({ id: '1', text: '42', author: null });
expectNotAssignable<DenormalizedPost>({ id: '1', text: '42', comments: null });

declare const denormalizedPostWithoutAuthor: Omit<
  DenormalizedPost,
  'author'
> & {
  author: null;
};
expectAssignable<Denormalized<ResourceDefinition>>(
  denormalizedPostWithoutAuthor,
);
