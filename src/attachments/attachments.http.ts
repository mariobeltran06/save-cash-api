import {
  applyDecorators,
  HttpStatus,
  ParseFilePipe,
  StreamableFile,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { serveFile, StorageDisk, uploadToDisk } from '@nestjs/storage';
import { ApiBody, ApiConsumes, ApiOkResponse } from '@nestjs/swagger';
import { Request, Response } from 'express';
import {
  ApiError,
  ErrorExample,
} from '../common/openapi/api-error.decorator.js';
import { ATTACHMENT_TYPES } from './attachment-name.js';
import { Attachment } from './attachment.entity.js';

const FIELD = 'file';
const MAX_SIZE = 5 * 1024 * 1024;
const TYPES = Object.keys(ATTACHMENT_TYPES);

export const ATTACHMENT_NOT_FOUND: ErrorExample = {
  summary: 'Sin comprobante',
  message: 'Attachment not found',
};

/** Stores the `file` of the form, if its bytes and size are allowed. */
export const ReceivesAttachment = (): MethodDecorator =>
  applyDecorators(
    UseInterceptors(
      FileInterceptor(FIELD, {
        storage: uploadToDisk({ contentTypes: TYPES }),
        limits: { fileSize: MAX_SIZE, files: 1 },
        // Browsers and apps send the file name in UTF-8.
        defParamCharset: 'utf8',
      }),
    ),
    ApiConsumes('multipart/form-data'),
    ApiBody({
      schema: {
        type: 'object',
        required: [FIELD],
        properties: {
          [FIELD]: {
            type: 'string',
            format: 'binary',
            description: 'PDF, JPEG, JPG o PNG de 5 MB como máximo',
          },
        },
      },
    }),
    ApiError(HttpStatus.BAD_REQUEST, 'El formulario no trae el archivo', [
      { summary: 'Falta el archivo', message: 'File is required' },
    ]),
    ApiError(HttpStatus.PAYLOAD_TOO_LARGE, 'El archivo pasa de 5 MB', [
      { summary: 'Archivo muy grande', message: 'File too large' },
    ]),
    ApiError(
      HttpStatus.UNSUPPORTED_MEDIA_TYPE,
      'El contenido no es PDF, JPEG ni PNG, aunque el nombre lo diga',
      [
        {
          summary: 'Tipo no permitido',
          message: `File type not allowed. Allowed types: ${TYPES.join(', ')}`,
        },
      ],
    ),
  );

export const AttachmentFile = (): ParameterDecorator =>
  UploadedFile(new ParseFilePipe());

export const ApiAttachmentFile = (): MethodDecorator =>
  ApiOkResponse({
    description:
      'El archivo tal cual, sin el formato JSON de las demás respuestas',
    content: Object.fromEntries(
      TYPES.map((type) => [
        type,
        { schema: { type: 'string', format: 'binary' } },
      ]),
    ),
  });

export const serveAttachment = (
  disk: StorageDisk,
  { key, name }: Attachment,
  req: Request,
  res: Response,
): Promise<StreamableFile | undefined> =>
  serveFile(disk, key, { req, res, filename: name, disposition: 'inline' });
