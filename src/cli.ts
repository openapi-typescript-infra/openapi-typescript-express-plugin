#!/usr/bin/env node

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

import parser from 'yargs-parser';

import { openapiTSExpress } from './index.js';

const HELP = `
openapi-typescript-express

Generate Express handler types from OpenAPI schemas.

Usage:
  openapi-typescript-express <schema> [options]

Options:
  -o, --output <file>      Output file path (default: stdout)
  --immutable              Generate readonly types
  --enum                   Generate TypeScript enums
  --alphabetize            Sort types alphabetically
  --exclude-deprecated     Exclude deprecated fields
  -h, --help               Show this help message
`;

async function main() {
  const args = parser(process.argv.slice(2), {
    alias: {
      output: ['o'],
      help: ['h'],
    },
    string: ['output'],
    boolean: ['help', 'immutable', 'enum', 'alphabetize', 'exclude-deprecated'],
  });

  if (args.help || !args._[0]) {
    console.info(HELP.trim());
    process.exit(args.help ? 0 : 1);
  }

  const schemaPath = String(args._[0]);

  // Build openapi-typescript options from CLI flags
  const openapiOptions: Record<string, unknown> = {};
  if (args.immutable) {
    openapiOptions.immutable = true;
  }
  if (args.enum) {
    openapiOptions.enum = true;
  }
  if (args.alphabetize) {
    openapiOptions.alphabetize = true;
  }
  if (args['exclude-deprecated'] || args.excludeDeprecated) {
    openapiOptions.excludeDeprecated = true;
  }

  const output = await openapiTSExpress(schemaPath, { openapi: openapiOptions });

  if (args.output) {
    const outPath = resolve(String(args.output));
    await mkdir(dirname(outPath), { recursive: true });
    await writeFile(outPath, output, 'utf-8');
    console.info(`Written to ${outPath}`);
  } else {
    process.stdout.write(output);
  }
}

main().catch((err: unknown) => {
  console.warn(err);
  process.exit(1);
});
