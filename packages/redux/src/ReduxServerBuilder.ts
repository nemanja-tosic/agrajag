import {
  DefinitionCollection,
  Denormalized,
  Deserializer,
  Document,
  EndpointSchema,
  FetchDeleteHandler,
  JsonApiDeserializer,
  MultipleResourceDocument,
  MutationHandler,
  QueryParams,
  Resource,
  ResourceDefinition,
  ServerBuilder,
  SingleResourceDocument,
  unwrapRelationship,
  walkResourceTree,
} from 'agrajag';
import { BaseApi } from './ReduxBuilder.js';
import { camelCase } from 'change-case';
import {
  EndpointDefinition,
  TagDescription,
} from '@reduxjs/toolkit/query/react';
import { FetchBaseQuery } from './FetchBaseQuery.js';

export class ReduxServerBuilder<
  ReducerPath extends string,
  TagTypes extends string,
  Endpoints extends ReduxEndpoints<ReducerPath, TagTypes>,
> extends ServerBuilder {
  readonly #baseApi: BaseApi<ReducerPath, TagTypes, Endpoints>;
  readonly #deserializer: Deserializer = new JsonApiDeserializer();

  constructor(
    api: BaseApi<ReducerPath, TagTypes, Endpoints>,
    definitions: DefinitionCollection,
  ) {
    super();

    this.#baseApi = api;

    this.#baseApi.enhanceEndpoints({
      addTagTypes: [...definitions].map(d => d.type),
    });
  }

  addGet<TPath extends string, TDefinition extends ResourceDefinition>(
    definition: TDefinition,
    createEndpointSchema: () => EndpointSchema,
    path: TPath,
    handler: FetchDeleteHandler<TPath, TDefinition>,
  ): void {
    this.#baseApi.injectEndpoints({
      endpoints: builder => ({
        [this.#mapParts('get', path)]: builder.query<
          Denormalized<TDefinition>[] | Denormalized<TDefinition> | undefined,
          QueryParams<TDefinition> & { id?: string },
          Document<TDefinition> | null
        >({
          query: ({ id, ...params }) => ({
            url: this.#getPath(path, id),
            params,
          }),
          providesTags: response =>
            this.#providesTags(definition, path, response),
          transformResponse: (response, _, arg) =>
            this.#transformResponse(definition, response, arg),
        }),
      }),
    });
  }

  #getPath(path: string, id?: string): string {
    if (!path.includes(':id')) {
      return path;
    }

    if (!id) {
      throw new Error(`Missing id for path: ${path}`);
    }

    return path.replace(':id', encodeURIComponent(id));
  }

  addDelete<TPath extends string, TDefinition extends ResourceDefinition>(
    definition: TDefinition,
    createEndpointSchema: () => EndpointSchema,
    path: TPath,
    handler: MutationHandler<TPath, TDefinition>,
  ): void {
    this.#baseApi.injectEndpoints({
      endpoints: builder => ({
        [this.#mapParts('delete', path)]: builder.mutation<
          Denormalized<TDefinition> | undefined,
          QueryParams<TDefinition> & {
            id: string;
            body: { data: Resource<TDefinition> };
          },
          SingleResourceDocument<TDefinition> | null
        >({
          query: ({ id, body, ...params }) => ({
            url: this.#getPath(path, id),
            params,
            body,
            method: 'DELETE',
          }),
          invalidatesTags: response =>
            this.#invalidateTags(definition, path, response),
          transformResponse: (response, _, arg) =>
            this.#transformResponse(definition, response, arg),
        }),
      }),
    });
  }

  addPatch<TPath extends string, TDefinition extends ResourceDefinition>(
    definition: TDefinition,
    createEndpointSchema: () => EndpointSchema,
    path: TPath,
    handler: MutationHandler<TPath, TDefinition>,
  ): void {
    this.#baseApi.injectEndpoints({
      endpoints: builder => ({
        [this.#mapParts('patch', path)]: builder.mutation<
          Denormalized<TDefinition> | undefined,
          QueryParams<TDefinition> & {
            id: string;
            body: { data: Resource<TDefinition> };
          },
          SingleResourceDocument<TDefinition> | null
        >({
          query: ({ id, body, ...params }) => ({
            url: this.#getPath(path, id),
            params,
            body,
            method: 'PATCH',
          }),
          invalidatesTags: response =>
            this.#invalidateTags(definition, path, response),
          transformResponse: (response, _, arg) =>
            this.#transformResponse(definition, response, arg),
        }),
      }),
    });
  }

  addPost<TPath extends string, TDefinition extends ResourceDefinition>(
    definition: TDefinition,
    createEndpointSchema: () => EndpointSchema,
    path: TPath,
    handler: MutationHandler<TPath, TDefinition>,
  ): void {
    this.#baseApi.injectEndpoints({
      endpoints: builder => ({
        [this.#mapParts('post', path)]: builder.mutation<
          Denormalized<TDefinition> | undefined,
          QueryParams<TDefinition> & { body: { data: Resource<TDefinition> } },
          SingleResourceDocument<TDefinition> | null
        >({
          query: ({ body, ...params }) => ({
            url: path,
            params,
            body,
            method: 'POST',
          }),
          invalidatesTags: response =>
            this.#invalidateTags(definition, path, response),
          transformResponse: (response, _, arg) =>
            this.#transformResponse(definition, response, arg),
        }),
      }),
    });
  }

  #mapParts(method: string, path: string): string {
    return camelCase(
      [method]
        .concat(
          path
            .split('/')
            // skip the first slash
            .slice(1)
            .map(part => part.replace(':', 'by-')),
        )
        .join('-'),
    );
  }

  async #transformResponse<TDefinition extends ResourceDefinition>(
    definition: TDefinition,
    response: SingleResourceDocument<TDefinition> | null | undefined,
    params: QueryParams<TDefinition>,
  ): Promise<Denormalized<TDefinition> | undefined>;
  async #transformResponse<TDefinition extends ResourceDefinition>(
    definition: TDefinition,
    response: MultipleResourceDocument<TDefinition> | null | undefined,
    params: QueryParams<TDefinition>,
  ): Promise<Denormalized<TDefinition>[] | undefined>;
  async #transformResponse<TDefinition extends ResourceDefinition>(
    definition: TDefinition,
    response: Document<TDefinition> | null | undefined,
    params: QueryParams<TDefinition>,
  ): Promise<
    Denormalized<TDefinition> | Denormalized<TDefinition>[] | undefined
  >;
  async #transformResponse<TDefinition extends ResourceDefinition>(
    definition: TDefinition,
    response: Document<TDefinition> | null | undefined,
    params: QueryParams<TDefinition>,
  ): Promise<
    Denormalized<TDefinition> | Denormalized<TDefinition>[] | undefined
  > {
    // A response with no body (a 202 or 204) is null (fetchBaseQuery's empty body), and undefined
    // is taken alike: the endpoint answers undefined, as its type says, so what reads the answer
    // (the tags) takes it as none.
    if (response === null || response === undefined) {
      return undefined;
    }

    try {
      return this.#deserializer.deserialize(definition, response, params);
    } catch (error) {
      console.error(error);
    }
  }

  #invalidateTags(
    definition: ResourceDefinition,
    path: string,
    response: Denormalized<ResourceDefinition> | undefined,
  ): TagDescription<TagTypes>[] {
    const id =
      response && typeof (response as { id?: unknown }).id === 'string'
        ? (response as { id: string }).id
        : undefined;

    return [
      definition.type,
      { type: definition.type, id: 'LIST' },
      ...(id ? [{ type: definition.type, id }] : []),
      ...Object.entries(definition.relationships).flatMap(([key, rel]) => {
        if (response === undefined || !(key in response)) {
          return [];
        }

        const { type } = unwrapRelationship(rel);

        return [
          type,
          ...this.#relatedIds(
            response[key] as Linked | Linked[] | null | undefined,
          ).map(id => ({ type, id })),
        ];
      }),
    ] as TagDescription<TagTypes>[];
  }

  // A to-one answered as none has no id to tag; its type's tag still refreshes what it pointed to.
  #relatedIds(related: Linked | Linked[] | null | undefined): string[] {
    if (related == null) {
      return [];
    }

    if (Array.isArray(related)) {
      return related.map(({ id }) => id);
    }

    return [related.id];
  }

  // TODO: we should invalidate tags based on include relationships
  #providesTags(
    definition: ResourceDefinition,
    path: string,
    response:
      | Denormalized<ResourceDefinition>
      | Denormalized<ResourceDefinition>[]
      | undefined,
  ): TagDescription<TagTypes>[] {
    const treeTypes = [...walkResourceTree(definition)].map(
      ([, def]) => unwrapRelationship(def).type,
    );

    const items = Array.isArray(response)
      ? response
      : response
        ? [response]
        : [];

    const idTags = items
      .filter(
        (item): item is { id: string } =>
          !!item && typeof (item as { id?: unknown }).id === 'string',
      )
      .map(item => ({ type: definition.type, id: item.id }));

    return [
      ...treeTypes,
      ...idTags,
      ...(Array.isArray(response)
        ? [{ type: definition.type, id: 'LIST' }]
        : []),
    ] as TagDescription<TagTypes>[];
  }
}

type Linked = { id: string };

export type ReduxEndpoints<
  ReducerPath extends string,
  TagTypes extends string,
> = Record<
  string,
  EndpointDefinition<any, FetchBaseQuery, TagTypes, any, ReducerPath>
>;
