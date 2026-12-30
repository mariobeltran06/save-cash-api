import { OpenAPIObject } from '@nestjs/swagger';
import { STATUS_CODES } from 'node:http';

// @nestjs/swagger doesn't export these types by name.
type Operation = NonNullable<OpenAPIObject['paths'][string]['get']>;
type ResponseObject = Exclude<
  NonNullable<Operation['responses'][string]>,
  { $ref: string }
>;
type Schema = NonNullable<
  NonNullable<ResponseObject['content']>[string]['schema']
>;

const METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const;
const KEYS = ['success', 'statusCode', 'message', 'data', 'error'];
const ERROR_REF = { $ref: '#/components/schemas/ErrorEnvelope' };
const NULL_SCHEMA: Schema = {
  type: 'object',
  nullable: true,
  example: null,
};

const ERROR_SCHEMA: Schema = {
  type: 'object',
  required: KEYS,
  properties: {
    success: { type: 'boolean', example: false },
    statusCode: { type: 'integer', example: 400 },
    message: { type: 'string', example: 'Validation failed' },
    data: NULL_SCHEMA,
    error: {
      type: 'object',
      required: ['code', 'details'],
      properties: {
        code: { type: 'string', example: 'VALIDATION_ERROR' },
        details: {
          type: 'array',
          items: { type: 'string' },
          example: ['email must be an email'],
        },
      },
    },
  },
};

/**
 * Documents the envelope on every route, so that controllers keep declaring
 * only their own data: `@ApiOkResponse({ type: UserResponseDto })`.
 */
export function documentEnvelope(document: OpenAPIObject): OpenAPIObject {
  document.components ??= {};
  document.components.schemas ??= {};
  document.components.schemas.ErrorEnvelope = ERROR_SCHEMA;

  for (const path of Object.values(document.paths)) {
    for (const method of METHODS) {
      const operation = path[method];
      if (operation) wrapResponses(operation);
    }
  }
  return document;
}

function wrapResponses({ responses }: Operation): void {
  for (const [status, response] of Object.entries(responses)) {
    if (!response || '$ref' in response) continue;
    const schema = status.startsWith('2')
      ? successSchema(Number(status), response)
      : ERROR_REF;
    response.content = { 'application/json': { schema } };
  }
  responses.default ??= {
    description: 'Cualquier otro error',
    content: { 'application/json': { schema: ERROR_REF } },
  };
}

function successSchema(status: number, response: ResponseObject): Schema {
  const data = response.content?.['application/json']?.schema ?? NULL_SCHEMA;
  return {
    type: 'object',
    required: KEYS,
    properties: {
      success: { type: 'boolean', example: true },
      statusCode: { type: 'integer', example: status },
      message: { type: 'string', example: STATUS_CODES[status] },
      data,
      error: NULL_SCHEMA,
    },
  };
}
