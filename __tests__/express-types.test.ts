import { describe, expect, it } from 'vitest';

import { generateExpressTypes } from '../src/express-types.js';

describe('generateExpressTypes', () => {
  it('returns empty string for spec with no paths', () => {
    expect(generateExpressTypes({})).toBe('');
    expect(generateExpressTypes({ paths: {} })).toBe('');
  });

  it('generates express imports and helper type', () => {
    const spec = {
      paths: {
        '/health': {
          get: { operationId: 'healthCheck', responses: { '200': {} } },
        },
      },
    };
    const result = generateExpressTypes(spec);
    expect(result).toContain("import type { Application, Query } from 'express-serve-static-core';");
    expect(result).toContain("import type { Request, Response } from 'express';");
    expect(result).toContain('export type ExpressRequest<');
  });

  it('generates all three interfaces', () => {
    const spec = {
      paths: {
        '/users': {
          get: { operationId: 'listUsers', responses: { '200': {} } },
        },
      },
    };
    const result = generateExpressTypes(spec);
    expect(result).toContain('export interface express<');
    expect(result).toContain('export interface pathHandlers<');
    expect(result).toContain('export interface operationHandlers<');
  });

  it('skips operations without operationId', () => {
    const spec = {
      paths: {
        '/health': {
          get: { responses: { '200': {} } },
        },
      },
    };
    const result = generateExpressTypes(spec);
    // Should still produce the interfaces, just empty
    expect(result).toContain('export interface express<');
    expect(result).not.toContain('handler:');
  });

  it('detects path parameters from path-item level', () => {
    const spec = {
      paths: {
        '/users/{id}': {
          parameters: [{ in: 'path', name: 'id' }],
          get: {
            operationId: 'getUser',
            responses: { '200': { content: { 'application/json': { schema: {} } } } },
          },
        },
      },
    };
    const result = generateExpressTypes(spec);
    expect(result).toContain('operations["getUser"]["parameters"]["path"]');
  });

  it('detects query parameters from operation level', () => {
    const spec = {
      paths: {
        '/users': {
          get: {
            operationId: 'listUsers',
            parameters: [{ in: 'query', name: 'page' }],
            responses: { '200': { content: { 'application/json': { schema: {} } } } },
          },
        },
      },
    };
    const result = generateExpressTypes(spec);
    expect(result).toContain('Required<operations["listUsers"]["parameters"]>["query"]');
  });

  it('uses never for path params when none exist', () => {
    const spec = {
      paths: {
        '/users': {
          get: {
            operationId: 'listUsers',
            responses: { '200': {} },
          },
        },
      },
    };
    const result = generateExpressTypes(spec);
    // In the Request<> generic, first param should be never
    expect(result).toMatch(/Request<\s+never,/);
  });

  it('handles required request body', () => {
    const spec = {
      paths: {
        '/users': {
          post: {
            operationId: 'createUser',
            requestBody: {
              required: true,
              content: { 'application/json': { schema: {} } },
            },
            responses: { '201': { content: { 'application/json': { schema: {} } } } },
          },
        },
      },
    };
    const result = generateExpressTypes(spec);
    expect(result).toContain(
      'requestBody: operations["createUser"]["requestBody"]["content"]["application/json"]',
    );
  });

  it('handles optional request body', () => {
    const spec = {
      paths: {
        '/users': {
          patch: {
            operationId: 'updateUser',
            requestBody: {
              content: { 'application/json': { schema: {} } },
            },
            responses: { '200': { content: { 'application/json': { schema: {} } } } },
          },
        },
      },
    };
    const result = generateExpressTypes(spec);
    expect(result).toContain(
      'requestBody: Required<operations["updateUser"]>["requestBody"]["content"]["application/json"] | void',
    );
  });

  it('uses declared content type for non-JSON request body', () => {
    const spec = {
      paths: {
        '/calls/inbound': {
          post: {
            operationId: 'inboundCall',
            requestBody: {
              content: { 'application/x-www-form-urlencoded': { schema: {} } },
            },
            responses: { '200': {} },
          },
        },
      },
    };
    const result = generateExpressTypes(spec);
    expect(result).toContain(
      'requestBody: Required<operations["inboundCall"]>["requestBody"]["content"]["application/x-www-form-urlencoded"] | void',
    );
    expect(result).not.toContain('"application/json"');
  });

  it('unions all declared request body content types', () => {
    const spec = {
      paths: {
        '/upload': {
          post: {
            operationId: 'upload',
            requestBody: {
              required: true,
              content: {
                'application/json': { schema: {} },
                'multipart/form-data': { schema: {} },
              },
            },
            responses: { '200': {} },
          },
        },
      },
    };
    const result = generateExpressTypes(spec);
    expect(result).toContain(
      'requestBody: operations["upload"]["requestBody"]["content"]["application/json"] | operations["upload"]["requestBody"]["content"]["multipart/form-data"]',
    );
  });

  it('treats requestBody with no content as never', () => {
    const spec = {
      paths: {
        '/ping': {
          post: {
            operationId: 'ping',
            requestBody: { required: true },
            responses: { '200': {} },
          },
        },
      },
    };
    const result = generateExpressTypes(spec);
    expect(result).toContain('requestBody: never;');
  });

  it('handles no request body', () => {
    const spec = {
      paths: {
        '/users': {
          get: {
            operationId: 'listUsers',
            responses: { '200': {} },
          },
        },
      },
    };
    const result = generateExpressTypes(spec);
    expect(result).toContain('requestBody: never;');
  });

  it('generates JSON response type for status with application/json content', () => {
    const spec = {
      paths: {
        '/users': {
          get: {
            operationId: 'listUsers',
            responses: {
              '200': { content: { 'application/json': { schema: {} } } },
            },
          },
        },
      },
    };
    const result = generateExpressTypes(spec);
    expect(result).toContain(
      'responses: operations["listUsers"]["responses"]["200"]["content"]["application/json"]',
    );
  });

  it('generates union for multiple response statuses', () => {
    const spec = {
      paths: {
        '/users/{id}': {
          parameters: [{ in: 'path', name: 'id' }],
          get: {
            operationId: 'getUser',
            responses: {
              '200': { content: { 'application/json': { schema: {} } } },
              '404': {},
            },
          },
        },
      },
    };
    const result = generateExpressTypes(spec);
    expect(result).toContain(
      'operations["getUser"]["responses"]["200"]["content"]["application/json"] | operations["getUser"]["responses"]["404"]',
    );
  });

  it('generates void for responses with no entries', () => {
    const spec = {
      paths: {
        '/health': {
          get: { operationId: 'healthCheck' },
        },
      },
    };
    const result = generateExpressTypes(spec);
    expect(result).toContain('responses: void;');
  });

  it('generates pathHandlers keyed by URL path', () => {
    const spec = {
      paths: {
        '/users': {
          get: { operationId: 'listUsers', responses: { '200': {} } },
          post: { operationId: 'createUser', responses: { '201': {} } },
        },
      },
    };
    const result = generateExpressTypes(spec);
    expect(result).toContain("'/users': {");
    expect(result).toContain("get: express<AppLocals, RequestLocals>['listUsers']['handler'];");
    expect(result).toContain("post: express<AppLocals, RequestLocals>['createUser']['handler'];");
  });

  it('generates operationHandlers keyed by operationId', () => {
    const spec = {
      paths: {
        '/users': {
          get: { operationId: 'listUsers', responses: { '200': {} } },
        },
        '/users/{id}': {
          get: { operationId: 'getUser', responses: { '200': {} } },
        },
      },
    };
    const result = generateExpressTypes(spec);
    expect(result).toContain(
      "listUsers: express<AppLocals, RequestLocals>['listUsers']['handler'];",
    );
    expect(result).toContain(
      "getUser: express<AppLocals, RequestLocals>['getUser']['handler'];",
    );
  });

  it('resolves $ref parameters', () => {
    const spec = {
      paths: {
        '/users/{id}': {
          parameters: [{ $ref: '#/components/parameters/UserId' }],
          get: {
            operationId: 'getUser',
            responses: { '200': { content: { 'application/json': { schema: {} } } } },
          },
        },
      },
      components: {
        parameters: {
          UserId: { in: 'path', name: 'id', required: true },
        },
      },
    };
    const result = generateExpressTypes(spec);
    expect(result).toContain('operations["getUser"]["parameters"]["path"]');
  });

  it('resolves $ref request bodies', () => {
    const spec = {
      paths: {
        '/users': {
          post: {
            operationId: 'createUser',
            requestBody: { $ref: '#/components/requestBodies/CreateUser' },
            responses: { '201': {} },
          },
        },
      },
      components: {
        requestBodies: {
          CreateUser: {
            required: true,
            content: { 'application/json': { schema: {} } },
          },
        },
      },
    };
    const result = generateExpressTypes(spec);
    expect(result).toContain(
      'requestBody: operations["createUser"]["requestBody"]["content"]["application/json"]',
    );
  });

  it('generates handler type with correct signature', () => {
    const spec = {
      paths: {
        '/users': {
          get: { operationId: 'listUsers', responses: { '200': {} } },
        },
      },
    };
    const result = generateExpressTypes(spec);
    expect(result).toContain("req: express<AppLocals, RequestLocals>['listUsers']['request'],");
    expect(result).toContain("res: express<AppLocals, RequestLocals>['listUsers']['response'],");
    expect(result).toContain(') => void | Promise<void>;');
  });

  it('generates response type wrapping Response generic', () => {
    const spec = {
      paths: {
        '/users': {
          get: { operationId: 'listUsers', responses: { '200': {} } },
        },
      },
    };
    const result = generateExpressTypes(spec);
    expect(result).toContain(
      "response: Response<express<AppLocals, RequestLocals>['listUsers']['responses']>;",
    );
  });
});
