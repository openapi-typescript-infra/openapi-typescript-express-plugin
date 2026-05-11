/**
 * Generates Express handler types from an OpenAPI spec object.
 * The generated types reference the `operations` interface produced by openapi-typescript.
 */

interface OpenAPISpec {
  paths?: Record<string, PathItem>;
  components?: {
    parameters?: Record<string, Parameter>;
    requestBodies?: Record<string, RequestBody>;
  };
}

interface PathItem {
  parameters?: (Parameter | Reference)[];
  get?: Operation;
  put?: Operation;
  post?: Operation;
  delete?: Operation;
  options?: Operation;
  head?: Operation;
  patch?: Operation;
  trace?: Operation;
  [key: string]: unknown;
}

interface Operation {
  operationId?: string;
  parameters?: (Parameter | Reference)[];
  requestBody?: RequestBody | Reference;
  responses?: Record<string, ResponseObject>;
}

interface Parameter {
  in: string;
  name: string;
  required?: boolean;
  schema?: unknown;
}

interface RequestBody {
  required?: boolean;
  content?: Record<string, MediaType>;
}

interface ResponseObject {
  content?: Record<string, MediaType>;
}

interface MediaType {
  schema?: unknown;
}

interface Reference {
  $ref: string;
}

const HTTP_METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'] as const;

function indent(str: string, level: number): string {
  return '  '.repeat(level) + str;
}

function isRef(obj: unknown): obj is Reference {
  return typeof obj === 'object' && obj !== null && '$ref' in obj;
}

function resolveRef<T>(spec: OpenAPISpec, ref: string): T {
  const parts = ref.replace(/^#\//, '').split('/');
  let current: unknown = spec;
  for (const part of parts) {
    if (typeof current !== 'object' || current === null) {
      return undefined as T;
    }
    current = (current as Record<string, unknown>)[part];
  }
  return current as T;
}

function getResponseTypes(operationId: string, responses?: Record<string, ResponseObject>): string {
  if (!responses) {
    return 'void';
  }

  const types = Object.keys(responses).map((status) => {
    if (responses[status]?.content?.['application/json']) {
      return `operations["${operationId}"]["responses"]["${status}"]["content"]["application/json"]`;
    }
    return `operations["${operationId}"]["responses"]["${status}"]`;
  });

  return types.length ? types.join(' | ') : 'void';
}

function getRequestBody(
  spec: OpenAPISpec,
  operationId: string,
  body?: RequestBody | Reference,
): string {
  if (!body) {
    return 'never';
  }
  const resolved = isRef(body) ? resolveRef<RequestBody>(spec, body.$ref) : body;
  const contentTypes = resolved?.content ? Object.keys(resolved.content) : [];
  if (contentTypes.length === 0) {
    return 'never';
  }
  if (resolved?.required) {
    const types = contentTypes.map(
      (ct) => `operations["${operationId}"]["requestBody"]["content"]["${ct}"]`,
    );
    return types.join(' | ');
  }
  const types = contentTypes.map(
    (ct) => `Required<operations["${operationId}"]>["requestBody"]["content"]["${ct}"]`,
  );
  return `${types.join(' | ')} | void`;
}

function getRequestType(spec: OpenAPISpec, operation: Operation, pathItem: PathItem): string {
  let hasQuery = false;
  let hasPath = false;

  function checkParam(param: Parameter | Reference) {
    const resolved = isRef(param) ? resolveRef<Parameter>(spec, param.$ref) : param;
    if (resolved?.in === 'path') {
      hasPath = true;
    }
    if (resolved?.in === 'query') {
      hasQuery = true;
    }
  }

  operation.parameters?.forEach(checkParam);
  pathItem.parameters?.forEach(checkParam);

  const opId = operation.operationId ?? '';
  const params: string[] = [];

  // P (path params)
  params.push(hasPath ? `operations["${opId}"]["parameters"]["path"]` : 'never');

  // ResBody
  params.push(
    operation.responses
      ? `express<AppLocals, RequestLocals>["${opId}"]["responses"] | void`
      : 'void',
  );

  // ReqBody
  params.push(`express<AppLocals, RequestLocals>["${opId}"]["requestBody"]`);

  // ReqQuery (always Query — real query typing is handled by ExpressRequest wrapper)
  params.push('Query');

  // Locals
  params.push('RequestLocals');

  const lines = [
    indent('Request<', 3),
    params.map((p) => indent(p, 4)).join(',\n'),
    indent('>,', 3),
    indent('AppLocals,', 3),
    indent(hasQuery ? `Required<operations["${opId}"]["parameters"]>["query"]` : 'never', 3),
  ];

  return lines.join('\n');
}

export function generateExpressTypes(spec: OpenAPISpec): string {
  const paths = spec.paths;
  if (!paths || !Object.keys(paths).length) {
    return '';
  }

  const output: string[] = [];

  // Imports
  output.push("import type { Application, Query } from 'express-serve-static-core';");
  output.push("import type { Request, Response } from 'express';");
  output.push('');

  // Helper type
  output.push('export type ExpressRequest<');
  output.push('  RequestType extends Request,');
  output.push('  AppLocals extends Record<string, any>, Query');
  output.push(
    '> = Omit<RequestType, "app" | "query"> & { app: Application<AppLocals>, query: Query };',
  );
  output.push('');

  // Build all three interfaces
  const expressLines = ['{'];
  const pathHandlerLines = ['{'];
  const opHandlerLines = ['{'];

  for (const [path, pathItem] of Object.entries(paths)) {
    const pathMethodLines: string[] = [];

    for (const method of HTTP_METHODS) {
      const operation = pathItem[method] as Operation | undefined;
      if (!operation?.operationId) {
        continue;
      }

      const opId = operation.operationId;

      // express interface entries
      expressLines.push(indent(`${opId}: {`, 1));
      expressLines.push(
        indent(`requestBody: ${getRequestBody(spec, opId, operation.requestBody)};`, 2),
      );
      expressLines.push(indent(`responses: ${getResponseTypes(opId, operation.responses)};`, 2));
      expressLines.push(
        indent(`response: Response<express<AppLocals, RequestLocals>['${opId}']['responses']>;`, 2),
      );
      expressLines.push(
        indent(`request: ExpressRequest<\n${getRequestType(spec, operation, pathItem)}>;`, 2),
      );
      expressLines.push(indent('handler: (', 2));
      expressLines.push(indent(`req: express<AppLocals, RequestLocals>['${opId}']['request'],`, 3));
      expressLines.push(
        indent(`res: express<AppLocals, RequestLocals>['${opId}']['response'],`, 3),
      );
      expressLines.push(indent(') => void | Promise<void>;', 2));
      expressLines.push(indent('}', 1));

      // pathHandlers entries
      pathMethodLines.push(
        indent(`${method}: express<AppLocals, RequestLocals>['${opId}']['handler'];`, 2),
      );

      // operationHandlers entries
      opHandlerLines.push(
        indent(`${opId}: express<AppLocals, RequestLocals>['${opId}']['handler'];`, 1),
      );
    }

    if (pathMethodLines.length) {
      pathHandlerLines.push(indent(`'${path}': {`, 1));
      pathHandlerLines.push(...pathMethodLines);
      pathHandlerLines.push(indent('};', 1));
    }
  }

  expressLines.push('}');
  pathHandlerLines.push('}');
  opHandlerLines.push('}');

  const genericParams =
    '<AppLocals extends Record<string, any>, RequestLocals extends Record<string, any>>';

  output.push(`export interface express${genericParams} ${expressLines.join('\n')}`);
  output.push('');
  output.push(`export interface pathHandlers${genericParams} ${pathHandlerLines.join('\n')}`);
  output.push('');
  output.push(`export interface operationHandlers${genericParams} ${opHandlerLines.join('\n')}`);
  output.push('');

  return output.join('\n');
}
