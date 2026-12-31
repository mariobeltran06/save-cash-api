import { OpenAPIObject } from '@nestjs/swagger';
import { STATUS_CODES } from 'node:http';
import { errorEnvelope } from './envelope.js';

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
const KEYS = ['success', 'statusCode', 'message', 'data', 'meta', 'error'];
const PAGE_META_REF = { $ref: '#/components/schemas/PageMeta' };
/** Marks the operations that return a `Page`. It isn't published. */
export const PAGINATED = 'x-paginated';
const ERROR_REF = { $ref: '#/components/schemas/ErrorEnvelope' };
const STATUS_TEXT = 'El mismo código HTTP de la respuesta';
const NULL_SCHEMA: Schema = {
  type: 'object',
  nullable: true,
  example: null,
};

const ERROR_SCHEMA: Schema = {
  type: 'object',
  required: KEYS,
  properties: {
    success: {
      type: 'boolean',
      description: '`false` en todo error',
      example: false,
    },
    statusCode: { type: 'integer', description: STATUS_TEXT, example: 400 },
    message: {
      type: 'string',
      description: 'Texto en inglés para depurar; puede cambiar',
      example: 'Validation failed',
    },
    data: { ...NULL_SCHEMA, description: 'Siempre `null` en un error' },
    meta: { ...NULL_SCHEMA, description: 'Siempre `null` en un error' },
    error: {
      type: 'object',
      description: 'Qué falló',
      required: ['code', 'details'],
      properties: {
        code: {
          type: 'string',
          description: 'Código estable: úsalo para decidir qué hacer',
          example: 'VALIDATION_ERROR',
        },
        details: {
          type: 'array',
          description: 'Una línea por problema; vacío si no hay más que decir',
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

function wrapResponses(operation: Operation & { [PAGINATED]?: true }): void {
  const { responses } = operation;
  const meta: Schema | typeof PAGE_META_REF = operation[PAGINATED]
    ? PAGE_META_REF
    : { ...NULL_SCHEMA, description: '`null`: la respuesta no es paginada' };
  delete operation['x-paginated'];

  for (const [status, response] of Object.entries(responses)) {
    if (!response || '$ref' in response) continue;
    // Files go out without the envelope.
    if (response.content && !response.content['application/json']) continue;
    const schema = status.startsWith('2')
      ? successSchema(Number(status), response, meta)
      : ERROR_REF;
    const examples = response.content?.['application/json']?.examples;
    response.content = {
      'application/json': { schema, ...(examples && { examples }) },
    };
  }
  responses.default ??= {
    description:
      'Cualquier otro error, con el mismo formato. El ejemplo es una falla del servidor.',
    content: {
      'application/json': {
        schema: ERROR_REF,
        example: errorEnvelope(500, 'Internal server error'),
      },
    },
  };
}

function successSchema(
  status: number,
  response: ResponseObject,
  meta: Schema | typeof PAGE_META_REF,
): Schema {
  const data = response.content?.['application/json']?.schema ?? NULL_SCHEMA;
  return {
    type: 'object',
    required: KEYS,
    properties: {
      success: {
        type: 'boolean',
        description: '`true` en todo éxito',
        example: true,
      },
      statusCode: {
        type: 'integer',
        description: STATUS_TEXT,
        example: status,
      },
      message: {
        type: 'string',
        description: 'Nombre del código HTTP',
        example: STATUS_CODES[status],
      },
      data,
      meta,
      error: { ...NULL_SCHEMA, description: 'Siempre `null` en un éxito' },
    },
  };
}
