import { DefinitionCollection } from 'agrajag';
import { user, comments, reviews } from './schema.js';

export const definitions = new DefinitionCollection()
  .addDefinition(user)
  .addDefinition(comments)
  .addDefinition(reviews);
