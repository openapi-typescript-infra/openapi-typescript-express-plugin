import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { URL, pathToFileURL } from 'node:url';

import openapiTS, { astToString } from 'openapi-typescript';
import YAML from 'yaml';

import { generateExpressTypes } from './express-types.js';

export { generateExpressTypes } from './express-types.js';

export interface Options {
  /** openapi-typescript options to pass through */
  openapi?: Parameters<typeof openapiTS>[1];
}

/**
 * Load an OpenAPI spec from a file path, URL, or inline string/object.
 */
async function loadSpec(
  input: string | URL | Record<string, unknown>,
): Promise<Record<string, unknown>> {
  if (typeof input === 'object' && !(input instanceof URL)) {
    return input;
  }

  const url = input instanceof URL ? input : toURL(input);

  if (url.protocol === 'http:' || url.protocol === 'https:') {
    const res = await fetch(url.href);
    if (!res.ok) {
      throw new Error(`Failed to fetch ${url.href}: ${res.status} ${res.statusText}`);
    }
    const text = await res.text();
    return parseSpecText(text);
  }

  const text = await readFile(url, 'utf-8');
  return parseSpecText(text);
}

function parseSpecText(text: string): Record<string, unknown> {
  // Try JSON first, fall back to YAML
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return YAML.parse(text) as Record<string, unknown>;
  }
}

function toURL(input: string): URL {
  if (input.startsWith('http://') || input.startsWith('https://')) {
    return new URL(input);
  }
  return pathToFileURL(resolve(input));
}

/**
 * Generate OpenAPI types with Express handler types appended.
 *
 * @param input - Path to an OpenAPI schema file, a URL, or an inline spec object
 * @param options - Options for openapi-typescript and express type generation
 * @returns The complete generated TypeScript source
 */
export async function openapiTSExpress(
  input: string | URL | Record<string, unknown>,
  options: Options = {},
): Promise<string> {
  // Resolve the input for openapi-typescript (needs a URL for file paths)
  const openapiInput = typeof input === 'string' ? toURL(input) : input;

  // Run openapi-typescript to get base types and load spec in parallel
  const [ast, spec] = await Promise.all([
    openapiTS(openapiInput as Parameters<typeof openapiTS>[0], options.openapi),
    loadSpec(input),
  ]);

  const baseTypes = astToString(ast);
  const expressTypes = generateExpressTypes(spec);

  if (!expressTypes) {
    return baseTypes;
  }

  return `${baseTypes}\n${expressTypes}\n`;
}

// eslint-disable-next-line import/no-default-export
export default openapiTSExpress;
