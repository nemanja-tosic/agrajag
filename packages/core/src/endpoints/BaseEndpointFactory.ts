import {
  ResourceCapabilities,
  ResourceDefinition,
} from '../resources/ResourceDefinition.js';
import {
  Denormalized,
  Endpoints,
  MutateEndpointBody,
  RelatedEndpointsWithBody,
  RelatedEndpointsWithoutBody,
  Stored,
} from './Endpoints.js';
import { Resolver } from '../application/Resolver.js';
import { Serializer, SerializeOptions } from '../serialization/Serializer.js';
import { QueryParams } from './QueryParams.js';
import { Document } from '../resources/Resource.js';
import { ResourceLinkage } from '../resources/ResourceLinkageSchema.js';
import { IEndpointFactory } from './EndpointFactory.js';
import { buildPageLinks } from './PageLinks.js';
import type { ErrorMapper } from '../server/ErrorMapper.js';

export abstract class BaseEndpointFactory<
  TDefinition extends ResourceDefinition,
> implements IEndpointFactory<TDefinition>
{
  /**
   * What this factory's resolvers throw, said as `HttpError`s (`Endpoints.errorMappers`): declared
   * once with the service, so every builder its endpoints are mounted on says them.
   */
  protected readonly errorMappers: ErrorMapper[] = [];

  protected abstract createExternal(
    definition: TDefinition,
  ): Resolver<TDefinition>;

  async #serialize<TDefinition extends ResourceDefinition>(
    definition: TDefinition,
    external: Resolver<TDefinition>,
    serializer: Serializer,
    entity: Stored<TDefinition> | Stored<TDefinition>[],
    params: QueryParams<TDefinition>,
    options?: SerializeOptions,
  ): Promise<Document<TDefinition>> {
    if (Array.isArray(entity)) {
      return serializer.serialize(
        definition,
        await Promise.all(
          entity.map(entity =>
            this.#denormalize(
              definition,
              entity,
              key => external.byIds(key, {}),
              params.include,
            ),
          ),
        ),
        params,
        options,
      );
    }

    return serializer.serialize(
      definition,
      await this.#denormalize(
        definition,
        entity,
        key => external.byIds(key, {}),
        params.include,
      ),
      params,
    );
  }

  createEndpoints(
    definition: TDefinition,
    serializer: Serializer,
    { createId = () => 'nullid' }: { createId?: () => string } = {},
  ): Endpoints<TDefinition> {
    let endpoints: Endpoints<TDefinition> = { errorMappers: this.errorMappers };

    if (definition.capabilities & ResourceCapabilities.FetchSelf) {
      endpoints = {
        ...endpoints,
        fetch: {
          ...endpoints.fetch,
          self: async params => {
            await using external = this.createExternal(definition);

            const entity = await external.byId(params.id, params);
            if (!entity) {
              return undefined;
            }

            return this.#serialize(
              definition,
              external,
              serializer,
              entity,
              params,
            );
          },
        },
      };
    }

    if (definition.capabilities & ResourceCapabilities.FetchCollection) {
      endpoints = {
        ...endpoints,
        fetch: {
          ...endpoints.fetch,
          collection: async params => {
            await using external = this.createExternal(definition);

            const page = await external.byType(definition.type, params);

            return this.#serialize(definition, external, serializer, page.data, params, {
              links: buildPageLinks(definition.type, params, page.pageInfo, page.total),
              ...(page.total !== undefined || page.aggregates !== undefined
                ? {
                    meta: {
                      ...(page.total !== undefined ? { total: page.total } : {}),
                      ...(page.aggregates !== undefined
                        ? { aggregates: page.aggregates }
                        : {}),
                    },
                  }
                : {}),
            });
          },
        },
      };
    }

    if (
      definition.capabilities & ResourceCapabilities.FetchSelf ||
      definition.capabilities & ResourceCapabilities.FetchCollection
    ) {
      endpoints = {
        ...endpoints,
        fetch: {
          ...endpoints.fetch,
          related: Object.fromEntries(
            Object.entries(definition.relationships).map(([key, value]) => [
              key,
              async params => {
                await using external = this.createExternal(definition);

                const relationship = await external.relationshipByKey(
                  params.id,
                  key,
                  params,
                );
                if (!relationship) {
                  return { data: null };
                }

                let definition1 = Array.isArray(value) ? value[0] : value;
                if (Array.isArray(relationship)) {
                  return {
                    data: relationship.map(r => ({
                      id: r.id,
                      type: definition1.type,
                    })),
                  } as ResourceLinkage;
                }

                return {
                  data: { id: relationship.id, type: definition1.type },
                } as ResourceLinkage;
              },
            ]),
          ) as RelatedEndpointsWithoutBody<TDefinition>,
        },
      };
    }

    if (definition.capabilities & ResourceCapabilities.Create) {
      endpoints = {
        ...endpoints,
        create: {
          ...endpoints.create,
          self: async (body, params) => {
            // TODO: this is not a possible case, this is a typedef issue
            if (!body.data) {
              throw new Error('Invalid request');
            }

            await using external = this.createExternal(definition);

            const data = await external.post(
              this.#entityOf(body.data),
              params,
            );
            await external.saveUow?.();
            if (!data) {
              return;
            }

            return this.#serialize(
              definition,
              external,
              serializer,
              data,
              params,
            );
          },
          related: Object.fromEntries(
            Object.entries(definition.relationships).map(([key]) => [
              key,
              async (body, params) => {
                await using external = this.createExternal(definition);

                const data = await external.postRelationship(
                  params.id,
                  body,
                  params,
                );
                await external.saveUow?.();
                return data;
              },
            ]),
          ) as RelatedEndpointsWithBody<TDefinition>,
        },
      };
    }

    if (definition.capabilities & ResourceCapabilities.Delete) {
      endpoints = {
        ...endpoints,
        delete: {
          ...endpoints.delete,
          self: async params => {
            await using external = this.createExternal(definition);

            const entity = await external.byId(params.id, params);
            if (!entity) {
              return undefined;
            }

            await external.delete(entity, params);
            await external.saveUow?.();

            return this.#serialize(
              definition,
              external,
              serializer,
              entity,
              params,
            );
          },
          related: Object.fromEntries(
            Object.entries(definition.relationships).map(([key]) => [
              key,
              async (body, params) => {
                await using external = this.createExternal(definition);

                const data = await external.deleteRelationship(
                  params.id,
                  body,
                  params,
                );
                await external.saveUow?.();
                return data;
              },
            ]),
          ) as RelatedEndpointsWithBody<TDefinition>,
        },
      };
    }

    if (definition.capabilities & ResourceCapabilities.Update) {
      endpoints = {
        ...endpoints,
        patch: {
          self: async (body, params) => {
            // TODO: this is not a possible case, this is a typedef issue
            if (!body.data || !body.data.id) {
              throw new Error('Invalid request');
            }

            await using external = this.createExternal(definition);

            const data = await external.patch(
              this.#entityOf(body.data),
              params,
            );
            await external.saveUow?.();
            if (!data) {
              return;
            }

            return this.#serialize(
              definition,
              external,
              serializer,
              data,
              params,
            );
          },
          related: Object.fromEntries(
            Object.entries(definition.relationships).map(([key]) => {
              return [
                key,
                async (body, params) => {
                  await using external = this.createExternal(definition);

                  const data = await external.patchRelationship(
                    params.id,
                    body,
                    params,
                  );
                  await external.saveUow?.();
                  return data;
                },
              ];
            }),
          ) as RelatedEndpointsWithBody<TDefinition>,
        },
      };
    }

    return endpoints;
  }

  async #denormalize<TDefinition extends ResourceDefinition>(
    definition: TDefinition,
    entity: Stored<TDefinition>,
    relationship: (key: string[]) => Promise<Stored<TDefinition>[]>,
    include?: string[],
  ): Promise<Denormalized<TDefinition>> {
    const included = new Set((include ?? []).map(path => path.split('.')[0]));
    const resolved = Object.fromEntries(
      await Promise.all(
        Object.keys(definition.relationships)
          .filter(key => included.has(key))
          // if we get the denormalized version, we can skip loading relationships
          .filter(key => entity[key] === undefined)
          .map(async key => {
            const relationshipId = entity[this.normalizedRelKey(key)];
            if (relationshipId == null) {
              // a to-one with no id is none; a to-many with no ids is left out, as before
              return [
                key,
                Array.isArray(definition.relationships[key]) ? undefined : null,
              ];
            }

            return [key, await relationship(relationshipId as string[])];
          }),
      ),
    );

    // The entity's own descriptors, so its unrequested getters stay unwalked; each resolved key
    // replaces its descriptor rather than redefining it, which a non-configurable getter refuses.
    return Object.defineProperties(
      {},
      {
        ...Object.getOwnPropertyDescriptors(entity),
        ...Object.fromEntries(
          Object.entries(resolved).map(([key, value]) => [
            key,
            { value, enumerable: true, configurable: true, writable: true },
          ]),
        ),
      },
    ) as Denormalized<TDefinition>;
  }

  // A record built at runtime cannot satisfy Denormalized of a type parameter.
  #entityOf({
    id,
    attributes,
    relationships = {},
  }: MutateEndpointBody<TDefinition>['data']): Denormalized<TDefinition> {
    return {
      id,
      ...attributes,
      ...Object.fromEntries(
        Object.entries(relationships).map(([key, linkage]) => [
          key,
          this.#linkedOf(linkage),
        ]),
      ),
    } as Denormalized<TDefinition>;
  }

  // A to-one sent as `data: null` is none, and reaches the resolver as null.
  #linkedOf({ data }: ResourceLinkage): Linked | Linked[] | null {
    if (data === null) {
      return null;
    }

    if (Array.isArray(data)) {
      return data.map(({ id }) => ({ id }));
    }

    return { id: data.id };
  }

  protected normalizedRelKey(key: string): string {
    const isPlural = key.endsWith('s');
    const singularKey = isPlural ? key.slice(0, -1) : key;

    return isPlural ? `${singularKey}Ids` : `${singularKey}Id`;
  }
}

type Linked = { id: string };
