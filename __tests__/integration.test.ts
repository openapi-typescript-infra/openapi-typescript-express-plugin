import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { openapiTSExpress } from '../src/index.js';

describe('openapiTSExpress integration', () => {
  const fixture = resolve(import.meta.dirname, 'fixtures/petstore.yaml');

  it('generates base types and express types from a YAML file', async () => {
    const result = await openapiTSExpress(fixture);

    // Base types from openapi-typescript
    expect(result).toContain('export interface paths');
    expect(result).toContain('export interface components');
    expect(result).toContain('export interface operations');

    // Express imports
    expect(result).toContain("import type { Application, Query } from 'express-serve-static-core'");
    expect(result).toContain("import type { Request, Response } from 'express'");

    // Express helper type
    expect(result).toContain('export type ExpressRequest<');

    // Express interfaces
    expect(result).toContain('export interface express<');
    expect(result).toContain('export interface pathHandlers<');
    expect(result).toContain('export interface operationHandlers<');
  });

  it('includes all operations from the spec', async () => {
    const result = await openapiTSExpress(fixture);

    for (const opId of ['listPets', 'createPet', 'getPet', 'deletePet']) {
      expect(result).toContain(`${opId}: {`);
    }
  });

  it('generates correct path handler entries', async () => {
    const result = await openapiTSExpress(fixture);

    expect(result).toContain("'/pets': {");
    expect(result).toContain("'/pets/{petId}': {");
    expect(result).toContain("get: express<AppLocals, RequestLocals>['listPets']['handler']");
    expect(result).toContain("post: express<AppLocals, RequestLocals>['createPet']['handler']");
    expect(result).toContain("delete: express<AppLocals, RequestLocals>['deletePet']['handler']");
  });

  it('detects path params from path-item-level parameters', async () => {
    const result = await openapiTSExpress(fixture);

    // getPet and deletePet inherit path param from /pets/{petId}
    expect(result).toContain('operations["getPet"]["parameters"]["path"]');
    expect(result).toContain('operations["deletePet"]["parameters"]["path"]');
  });

  it('detects query params on listPets', async () => {
    const result = await openapiTSExpress(fixture);
    expect(result).toContain('Required<operations["listPets"]["parameters"]>["query"]');
  });

  it('handles required request body on createPet', async () => {
    const result = await openapiTSExpress(fixture);
    expect(result).toContain(
      'requestBody: operations["createPet"]["requestBody"]["content"]["application/json"]',
    );
  });

  it('handles no request body on listPets', async () => {
    const result = await openapiTSExpress(fixture);
    // listPets has no body — should appear before listPets' responses line
    expect(result).toMatch(/listPets: \{\s+requestBody: never;/);
  });

  it('accepts an inline spec object', async () => {
    const spec = {
      openapi: '3.1.0',
      info: { title: 'Inline', version: '1.0.0' },
      paths: {
        '/ping': {
          get: {
            operationId: 'ping',
            responses: { '200': { description: 'pong' } },
          },
        },
      },
    };
    const result = await openapiTSExpress(spec);
    expect(result).toContain('export interface express<');
    expect(result).toContain('ping: {');
  });
});
