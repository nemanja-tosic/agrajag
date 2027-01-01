import { Hono } from 'hono';
import { expect } from 'chai';
import { z } from 'zod';
import { createSchema } from '../../../src/schema/createSchema.js';
import { HonoBuilder } from '../../../src/server/HonoBuilder.js';
import { DefinitionCollection } from '../../../src/api/DefinitionCollection.js';
import type { Logger } from '../../../src/Builder.js';

// HonoBuilder hands its server builder its own responder, so what the server builder catches —
// an error a route throws before it reaches a resolver — goes to the one logger the builder was
// given, or to the one default, as the builder's routes do.
describe('HonoBuilder logging', () => {
  const things = createSchema('things', z.object({ name: z.string() }));

  // A resource that says it can be fetched by id, with no endpoint to fetch it: its route throws
  // before it runs a resolver, so the server builder catches it.
  const buildApp = (logger?: Logger): Hono =>
    new HonoBuilder({ hono: new Hono(), logger })
      .addDefinitions(new DefinitionCollection().addDefinition(things))
      .build({ things: { createEndpoints: () => ({}) } } as never);

  it("logs what its server builder catches to the builder's logger", async () => {
    const captured: Error[] = [];
    const res = await buildApp({
      error: e => void captured.push(e),
    }).request('/things/1');

    expect(res.status).to.equal(500);
    expect(captured.map(String)).to.deep.equal([
      'Error: fetch.self endpoint is not defined',
    ]);
  });

  it('logs what its server builder catches to the console when given no logger', async () => {
    const captured: unknown[] = [];
    const consoleError = console.error;
    console.error = (error: unknown) => void captured.push(error);
    try {
      await buildApp().request('/things/1');
    } finally {
      console.error = consoleError;
    }

    expect(captured.map(String)).to.deep.equal([
      'Error: fetch.self endpoint is not defined',
    ]);
  });
});
