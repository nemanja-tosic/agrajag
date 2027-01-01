import { Builder, BuilderOptions, Logger } from '../Builder.js';
import { DefinitionCollection } from '../api/DefinitionCollection.js';
import { HonoServerBuilder } from './HonoServerBuilder.js';
import { Hono } from 'hono';
import { Definitions } from '../api/Definitions.js';
import { IEndpointFactory } from '../endpoints/EndpointFactory.js';
import { OpenApiEndpointBuilderDecorator } from './OpenApiEndpointBuilderDecorator.js';
import { swaggerUI } from '@hono/swagger-ui';

type Factories<T extends Definitions> = {
  [K in keyof T]: IEndpointFactory<T[K]>;
};

export class HonoBuilder<
  TDefinitions extends Definitions = {},
> extends Builder<TDefinitions> {
  readonly #hono: Hono;
  readonly #logger?: Logger;
  readonly #exposeErrorDetail?: boolean;

  constructor(honoOrOptions: Hono | (BuilderOptions & { hono?: Hono }) = {}) {
    const options =
      honoOrOptions instanceof Hono ? { hono: honoOrOptions } : honoOrOptions;

    super(options);

    this.#hono = options.hono ?? new Hono();
    this.#logger = options.logger;
    this.#exposeErrorDetail = options.exposeErrorDetail;
  }

  addDefinitions<TNewDefinitions extends Definitions>(
    definitions: DefinitionCollection<TNewDefinitions>,
  ): HonoBuilder<TDefinitions & TNewDefinitions> {
    this.definitions.addDefinitions(definitions);

    return this as unknown as HonoBuilder<TDefinitions & TNewDefinitions>;
  }

  build(factories: Factories<TDefinitions>) {
    const honoServerBuilder = new HonoServerBuilder(this.#hono, {
      logger: this.#logger,
      exposeErrorDetail: this.#exposeErrorDetail,
    });
    const openApiDecorator = new OpenApiEndpointBuilderDecorator(
      honoServerBuilder,
    );

    this.addEndpointBuilder(openApiDecorator);

    for (const definition of this.definitions) {
      const endpoints = factories[definition.type].createEndpoints(
        definition as any,
        this.serializer,
      );

      this.addResource(definition, endpoints as any);
    }

    const openapi = openApiDecorator.build();
    this.#hono.get('/ui', swaggerUI({ url: '/', spec: openapi }));
    this.#hono.get('/openapi.json', c => c.json(openapi));

    return this.#hono;
  }
}
