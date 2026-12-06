import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const HTTP_METHODS = new Set(['get', 'post', 'put', 'patch', 'delete', 'head', 'options']);

function resolveSchema(spec, schema) {
  if (!schema || typeof schema !== 'object') {
    return null;
  }
  if (typeof schema.$ref === 'string' && schema.$ref.startsWith('#/')) {
    const parts = schema.$ref.slice(2).split('/');
    let current = spec;
    for (const part of parts) {
      if (current && typeof current === 'object' && part in current) {
        current = current[part];
      } else {
        return null;
      }
    }
    return resolveSchema(spec, current);
  }
  return schema;
}

function getJsonSchema(spec, container) {
  const raw = container?.content?.['application/json']?.schema;
  return resolveSchema(spec, raw);
}

function normalizeType(schema) {
  if (!schema || typeof schema !== 'object') return 'unknown';
  if (Array.isArray(schema.type)) return [...schema.type].sort().join('|');
  return schema.type ?? 'unknown';
}

function compareFieldTypeAndEnum({
  baselineSpec,
  candidateSpec,
  baselineField,
  candidateField,
  fieldPath,
  breakingChanges,
  additiveChanges,
  direction
}) {
  const bField = resolveSchema(baselineSpec, baselineField);
  const cField = resolveSchema(candidateSpec, candidateField);
  if (!bField || !cField) return;

  const bType = normalizeType(bField);
  const cType = normalizeType(cField);
  if (bType !== cType) {
    breakingChanges.push({
      code: 'FIELD_TYPE_CHANGED',
      path: fieldPath,
      detail: `Type changed from "${bType}" to "${cType}"`
    });
    return;
  }

  if (Array.isArray(bField.enum)) {
    const cEnum = Array.isArray(cField.enum) ? new Set(cField.enum) : null;
    if (cEnum) {
      for (const value of bField.enum) {
        if (!cEnum.has(value)) {
          breakingChanges.push({
            code: 'ENUM_VALUE_REMOVED',
            path: fieldPath,
            detail: `Enum value "${value}" was removed (remaining: ${[...cEnum].join(', ')})`
          });
        }
      }
      const bEnum = new Set(bField.enum);
      for (const value of cEnum) {
        if (!bEnum.has(value)) {
          additiveChanges.push({
            code: 'ENUM_VALUE_ADDED',
            path: fieldPath,
            detail: `Enum value "${value}" was added`
          });
        }
      }
    }
  }

  if (bType === 'object' && bField.properties && cField.properties) {
    if (direction === 'request') {
      compareRequestSchema({
        baselineSpec,
        candidateSpec,
        baselineSchema: bField,
        candidateSchema: cField,
        prefix: fieldPath,
        breakingChanges,
        additiveChanges
      });
    } else {
      compareResponseSchema({
        baselineSpec,
        candidateSpec,
        baselineSchema: bField,
        candidateSchema: cField,
        prefix: fieldPath,
        breakingChanges,
        additiveChanges
      });
    }
  }
}

function compareRequestSchema({
  baselineSpec,
  candidateSpec,
  baselineSchema,
  candidateSchema,
  prefix,
  breakingChanges,
  additiveChanges
}) {
  if (!baselineSchema || !candidateSchema) return;

  const bProps = baselineSchema.properties ?? {};
  const cProps = candidateSchema.properties ?? {};
  const bRequired = new Set(baselineSchema.required ?? []);
  const cRequired = new Set(candidateSchema.required ?? []);

  for (const field of cRequired) {
    if (!bRequired.has(field)) {
      breakingChanges.push({
        code: 'REQUEST_REQUIRED_ADDED',
        path: `${prefix}.${field}`,
        detail: `Request field "${field}" became required (existing consumers do not send it)`
      });
    }
  }

  for (const [field, bField] of Object.entries(bProps)) {
    if (!(field in cProps)) continue;
    compareFieldTypeAndEnum({
      baselineSpec,
      candidateSpec,
      baselineField: bField,
      candidateField: cProps[field],
      fieldPath: `${prefix}.${field}`,
      breakingChanges,
      additiveChanges,
      direction: 'request'
    });
  }

  for (const field of Object.keys(cProps)) {
    if (!(field in bProps) && !cRequired.has(field)) {
      additiveChanges.push({
        code: 'REQUEST_OPTIONAL_FIELD_ADDED',
        path: `${prefix}.${field}`,
        detail: `Optional request field "${field}" was added`
      });
    }
  }
}

function compareResponseSchema({
  baselineSpec,
  candidateSpec,
  baselineSchema,
  candidateSchema,
  prefix,
  breakingChanges,
  additiveChanges
}) {
  if (!baselineSchema || !candidateSchema) return;

  const bProps = baselineSchema.properties ?? {};
  const cProps = candidateSchema.properties ?? {};

  for (const [field, bField] of Object.entries(bProps)) {
    if (!(field in cProps)) {
      breakingChanges.push({
        code: 'RESPONSE_FIELD_REMOVED',
        path: `${prefix}.${field}`,
        detail: `Response field "${field}" was removed from candidate schema`
      });
      continue;
    }

    compareFieldTypeAndEnum({
      baselineSpec,
      candidateSpec,
      baselineField: bField,
      candidateField: cProps[field],
      fieldPath: `${prefix}.${field}`,
      breakingChanges,
      additiveChanges,
      direction: 'response'
    });
  }

  for (const field of Object.keys(cProps)) {
    if (!(field in bProps)) {
      additiveChanges.push({
        code: 'RESPONSE_FIELD_ADDED',
        path: `${prefix}.${field}`,
        detail: `Response field "${field}" was added`
      });
    }
  }
}

/**
 * Compare two OpenAPI 3.x specs for backward compatibility from a consumer's perspective.
 * @param {object} baselineSpec
 * @param {object} candidateSpec
 * @returns {{
 *   compatible: boolean,
 *   breakingChanges: Array<{ code: string, path: string, detail: string }>,
 *   additiveChanges: Array<{ code: string, path: string, detail: string }>
 * }}
 */
export function diffContracts(baselineSpec, candidateSpec) {
  const breakingChanges = [];
  const additiveChanges = [];

  const baselinePaths = baselineSpec?.paths ?? {};
  const candidatePaths = candidateSpec?.paths ?? {};

  for (const [pathKey, bPathItem] of Object.entries(baselinePaths)) {
    const cPathItem = candidatePaths[pathKey];

    for (const [method, bOp] of Object.entries(bPathItem ?? {})) {
      const normalizedMethod = method.toLowerCase();
      if (!HTTP_METHODS.has(normalizedMethod)) continue;

      const endpointLabel = `${normalizedMethod.toUpperCase()} ${pathKey}`;
      const cOp = cPathItem?.[normalizedMethod] ?? cPathItem?.[method];

      if (!cOp) {
        breakingChanges.push({
          code: 'ENDPOINT_REMOVED',
          path: endpointLabel,
          detail: `Endpoint "${endpointLabel}" exists in baseline but is missing in candidate`
        });
        continue;
      }

      const bReqSchema = getJsonSchema(baselineSpec, bOp.requestBody);
      const cReqSchema = getJsonSchema(candidateSpec, cOp.requestBody);
      compareRequestSchema({
        baselineSpec,
        candidateSpec,
        baselineSchema: bReqSchema,
        candidateSchema: cReqSchema,
        prefix: `${endpointLabel} -> request`,
        breakingChanges,
        additiveChanges
      });

      const bResponses = bOp.responses ?? {};
      const cResponses = cOp.responses ?? {};
      for (const [statusCode, bResp] of Object.entries(bResponses)) {
        const cResp = cResponses[statusCode];
        if (!cResp) {
          breakingChanges.push({
            code: 'RESPONSE_FIELD_REMOVED',
            path: `${endpointLabel} -> response[${statusCode}]`,
            detail: `Expected response status ${statusCode} was removed`
          });
          continue;
        }
        const bRespSchema = getJsonSchema(baselineSpec, bResp);
        const cRespSchema = getJsonSchema(candidateSpec, cResp);
        compareResponseSchema({
          baselineSpec,
          candidateSpec,
          baselineSchema: bRespSchema,
          candidateSchema: cRespSchema,
          prefix: `${endpointLabel} -> response[${statusCode}]`,
          breakingChanges,
          additiveChanges
        });
      }
    }
  }

  for (const [pathKey, cPathItem] of Object.entries(candidatePaths)) {
    const bPathItem = baselinePaths[pathKey];
    for (const method of Object.keys(cPathItem ?? {})) {
      const normalizedMethod = method.toLowerCase();
      if (!HTTP_METHODS.has(normalizedMethod)) continue;
      if (!bPathItem?.[normalizedMethod] && !bPathItem?.[method]) {
        const endpointLabel = `${normalizedMethod.toUpperCase()} ${pathKey}`;
        additiveChanges.push({
          code: 'ENDPOINT_ADDED',
          path: endpointLabel,
          detail: `New optional endpoint "${endpointLabel}" was added`
        });
      }
    }
  }

  return {
    compatible: breakingChanges.length === 0,
    breakingChanges,
    additiveChanges
  };
}

const isCli = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isCli) {
  const [baselinePath, candidatePath] = process.argv.slice(2);
  if (!baselinePath || !candidatePath) {
    console.error('Usage: node 06-service-to-service/contract-diff.mjs <baseline.json> <candidate.json>');
    process.exit(2);
  }
  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8'));
  const candidate = JSON.parse(readFileSync(candidatePath, 'utf8'));
  const report = diffContracts(baseline, candidate);
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.compatible ? 0 : 1);
}
