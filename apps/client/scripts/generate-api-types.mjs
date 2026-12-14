import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const clientRoot = process.cwd();
const inputDir = path.resolve(clientRoot, '../server/openapi');
const outputDir = path.resolve(clientRoot, 'shared/types/api');

const HEADER = `/**
 * This file was auto-generated from OpenAPI spec.
 * Do not make direct changes to the file.
 */
`;

const toPascalCase = (value) => value.replace(/[^a-zA-Z0-9]+(.)/g, (_, ch) => ch.toUpperCase()).replace(/^[a-z]/, (ch) => ch.toUpperCase());

const isValidIdentifier = (name) => /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(name);
const formatKey = (name) => (isValidIdentifier(name) ? name : JSON.stringify(name));

const resolveRefName = (ref) => ref.split('/').pop();

const schemaToTs = (schema, indent = 0) => {
  if (!schema || typeof schema !== 'object') return 'unknown';
  if (schema.$ref) return resolveRefName(schema.$ref);

  let base = 'unknown';

  if (Array.isArray(schema.enum) && schema.enum.length > 0) {
    base = schema.enum.map((v) => JSON.stringify(v)).join(' | ');
  } else if (Array.isArray(schema.oneOf)) {
    base = schema.oneOf.map((s) => schemaToTs(s, indent)).join(' | ');
  } else if (Array.isArray(schema.anyOf)) {
    base = schema.anyOf.map((s) => schemaToTs(s, indent)).join(' | ');
  } else if (Array.isArray(schema.allOf)) {
    base = schema.allOf.map((s) => schemaToTs(s, indent)).join(' & ');
  } else if (schema.type === 'array') {
    const itemType = schemaToTs(schema.items, indent);
    const wrapped = itemType.includes(' | ') || itemType.includes(' & ') ? `(${itemType})` : itemType;
    base = `${wrapped}[]`;
  } else if (schema.type === 'object' || schema.properties) {
    const props = schema.properties ?? {};
    const required = new Set(schema.required ?? []);
    const entries = Object.entries(props);
    if (entries.length === 0) {
      if (schema.additionalProperties && typeof schema.additionalProperties === 'object') {
        base = `Record<string, ${schemaToTs(schema.additionalProperties, indent)}>`;
      } else {
        base = 'Record<string, unknown>';
      }
    } else {
      const pad = '  '.repeat(indent + 1);
      const closePad = '  '.repeat(indent);
      const lines = entries.map(([key, propSchema]) => {
        const optional = required.has(key) ? '' : '?';
        return `${pad}${formatKey(key)}${optional}: ${schemaToTs(propSchema, indent + 1)};`;
      });
      base = `{\n${lines.join('\n')}\n${closePad}}`;
    }
  } else if (schema.type === 'string') {
    base = 'string';
  } else if (schema.type === 'number' || schema.type === 'integer') {
    base = 'number';
  } else if (schema.type === 'boolean') {
    base = 'boolean';
  } else if (schema.type === 'null') {
    base = 'null';
  }

  if (schema.nullable && !base.includes('null')) {
    return `${base} | null`;
  }
  return base;
};

const emitSchemaDeclaration = (name, schema) => {
  if (schema && !schema.$ref && !schema.nullable && (schema.type === 'object' || schema.properties) && schema.properties && Object.keys(schema.properties).length > 0) {
    return `export interface ${name} ${schemaToTs(schema, 0)}`;
  }
  return `export type ${name} = ${schemaToTs(schema, 0)};`;
};

const emitParametersInterface = (name, params, comment) => {
  const lines = params.map((param) => {
    const optional = param.required ? '' : '?';
    return `  ${formatKey(param.name)}${optional}: ${schemaToTs(param.schema, 1)};`;
  });
  return `/** ${comment} */\nexport interface ${name} {\n${lines.join('\n')}\n}`;
};

const generateDomainFile = (spec) => {
  const blocks = [];
  const emittedNames = new Set();

  for (const [name, schema] of Object.entries(spec.components?.schemas ?? {})) {
    emittedNames.add(name);
    blocks.push(emitSchemaDeclaration(name, schema));
  }

  for (const [pathUrl, pathItem] of Object.entries(spec.paths ?? {})) {
    for (const [method, operation] of Object.entries(pathItem ?? {})) {
      if (!operation || typeof operation !== 'object') continue;
      const rawId = operation.operationId && !operation.operationId.endsWith('_') ? operation.operationId : `${method}_${pathUrl}`;
      const prefix = toPascalCase(rawId);
      const label = `${method.toUpperCase()} ${pathUrl}`;

      const params = Array.isArray(operation.parameters) ? operation.parameters : [];
      const pathParams = params.filter((p) => p.in === 'path');
      const queryParams = params.filter((p) => p.in === 'query');

      if (pathParams.length > 0 && !emittedNames.has(`${prefix}Params`)) {
        emittedNames.add(`${prefix}Params`);
        blocks.push(emitParametersInterface(`${prefix}Params`, pathParams, `${label} — path params`));
      }
      if (queryParams.length > 0 && !emittedNames.has(`${prefix}Query`)) {
        emittedNames.add(`${prefix}Query`);
        blocks.push(emitParametersInterface(`${prefix}Query`, queryParams, `${label} — query params`));
      }

      const reqSchema = operation.requestBody?.content?.['application/json']?.schema;
      if (reqSchema && !reqSchema.$ref && !emittedNames.has(`${prefix}Request`)) {
        emittedNames.add(`${prefix}Request`);
        blocks.push(`/** ${label} — request body */\n${emitSchemaDeclaration(`${prefix}Request`, reqSchema)}`);
      }
    }
  }

  if (blocks.length === 0) {
    return null;
  }
  return `${HEADER}\n${blocks.join('\n\n')}\n`;
};

mkdirSync(outputDir, { recursive: true });

for (const file of readdirSync(outputDir)) {
  if (file.endsWith('.d.ts')) {
    rmSync(path.join(outputDir, file));
  }
}

const specFiles = readdirSync(inputDir)
  .filter((file) => file.endsWith('.json'))
  .sort();

const generatedDomains = [];
const generatedTypeNamesByDomain = new Map();

for (const specFile of specFiles) {
  const domain = specFile.replace(/\.json$/, '');
  const spec = JSON.parse(readFileSync(path.join(inputDir, specFile), 'utf8'));
  const content = generateDomainFile(spec);
  if (!content) {
    continue;
  }
  const outputPath = path.join(outputDir, `${domain}.d.ts`);
  writeFileSync(outputPath, content, 'utf8');
  generatedDomains.push(domain);
  generatedTypeNamesByDomain.set(
    domain,
    Array.from(content.matchAll(/^export (?:interface|type) ([A-Za-z_$][A-Za-z0-9_$]*)/gm), (match) => match[1])
  );
  console.log(`Generated ${path.relative(clientRoot, outputPath)}`);
}

const exportedTypeNames = new Set();
const indexExports = generatedDomains.flatMap((domain) => {
  const names = (generatedTypeNamesByDomain.get(domain) ?? []).filter((name) => {
    if (exportedTypeNames.has(name)) return false;
    exportedTypeNames.add(name);
    return true;
  });
  return names.length > 0 ? [`export type { ${names.join(', ')} } from './${domain}';`] : [];
});
const indexContent = indexExports.length > 0 ? `${indexExports.join('\n')}\n` : 'export {};\n';
writeFileSync(path.join(outputDir, 'index.ts'), indexContent, 'utf8');
