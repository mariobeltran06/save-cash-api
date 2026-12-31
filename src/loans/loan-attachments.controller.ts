import { CurrentUser } from '@nestjs/authentication';
import {
  applyDecorators,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Put,
  Req,
  Res,
  StreamableFile,
} from '@nestjs/common';
import { StorageDisk, type StoredUpload } from '@nestjs/storage';
import {
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import {
  ApiAttachmentFile,
  ATTACHMENT_NOT_FOUND,
  AttachmentFile,
  ReceivesAttachment,
  serveAttachment,
} from '../attachments/attachments.http.js';
import { AttachmentResponseDto } from '../attachments/dto/attachment-response.dto.js';
import {
  ApiError,
  ApiRateLimited,
  ApiSession,
  ErrorExample,
} from '../common/openapi/api-error.decorator.js';
import { ApiRecordLock } from '../common/record-lock.js';
import { User } from '../users/user.entity.js';
import { LoanAttachmentsService } from './loan-attachments.service.js';
import { movementNotFound } from './loans.service.js';

/** An id that isn't a UUID can't exist either, so it's the same 404. */
const Id = (name: 'id' | 'movementId'): ParameterDecorator =>
  Param(name, new ParseUUIDPipe({ exceptionFactory: movementNotFound }));

const ApiIds = (): MethodDecorator =>
  applyDecorators(
    ApiParam({
      name: 'id',
      description: 'El `id` del préstamo',
      schema: { type: 'string', format: 'uuid' },
    }),
    ApiParam({
      name: 'movementId',
      description: 'El `id` del movimiento',
      schema: { type: 'string', format: 'uuid' },
    }),
  );

const ApiMovementNotFound = (
  ...otherExamples: ErrorExample[]
): MethodDecorator =>
  ApiError(
    HttpStatus.NOT_FOUND,
    'No existe el préstamo o no tiene ese movimiento, o es de otro usuario',
    [
      { summary: 'Movimiento no encontrado', message: 'Movement not found' },
      ...otherExamples,
    ],
  );

@ApiTags('loans')
@ApiSession()
@ApiRateLimited()
@Controller('loans/:id/movements/:movementId')
export class LoanAttachmentsController {
  constructor(
    private readonly attachments: LoanAttachmentsService,
    private readonly disk: StorageDisk,
  ) {}

  @Put('attachment')
  @ApiOperation({
    summary: 'Adjuntar el comprobante de un pago',
    description: `Guarda un archivo PDF, JPEG, JPG o PNG de 5 MB como máximo, enviado como \`multipart/form-data\` en el campo \`file\`.

- Es opcional. Primero se registra el movimiento y después se adjunta su archivo.
- Hay un solo comprobante por movimiento: si ya tenía uno, el nuevo lo reemplaza.
- Si el préstamo está cancelado, pasados 3 meses desde que se registró el movimiento se puede agregar un comprobante si no tiene, pero no reemplazarlo.
- El tipo se comprueba con el contenido del archivo, no con su nombre.`,
  })
  @ApiIds()
  @ReceivesAttachment()
  @ApiOkResponse({
    description: 'Comprobante guardado',
    type: AttachmentResponseDto,
  })
  @ApiRecordLock(
    'El préstamo está cancelado, el movimiento se registró hace más de 3 meses y ya tiene comprobante',
  )
  @ApiMovementNotFound()
  async attach(
    @CurrentUser() user: User,
    @Id('id') id: string,
    @Id('movementId') movementId: string,
    @AttachmentFile() file: StoredUpload,
  ): Promise<AttachmentResponseDto> {
    return AttachmentResponseDto.from(
      await this.attachments.attach(user.id, id, movementId, file),
    );
  }

  @Get('attachment')
  @ApiOperation({
    summary: 'Descargar el comprobante de un pago',
    description:
      'Devuelve el archivo. Pide `accessToken` como las demás rutas, así que no se puede abrir con un enlace directo.',
  })
  @ApiIds()
  @ApiAttachmentFile()
  @ApiMovementNotFound(ATTACHMENT_NOT_FOUND)
  async download(
    @CurrentUser() user: User,
    @Id('id') id: string,
    @Id('movementId') movementId: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile | undefined> {
    const attachment = await this.attachments.get(user.id, id, movementId);
    return serveAttachment(this.disk, attachment, req, res);
  }

  @Delete('attachment')
  @ApiOperation({
    summary: 'Quitar el comprobante de un pago',
    description:
      'Borra el archivo para siempre. El movimiento queda como estaba. Si el préstamo está cancelado, solo se puede durante los 3 meses siguientes a registrar el movimiento.',
  })
  @ApiIds()
  @ApiOkResponse({ description: 'Comprobante eliminado; `data` es `null`' })
  @ApiRecordLock(
    'El préstamo está cancelado, el movimiento se registró hace más de 3 meses y ya tiene comprobante',
  )
  @ApiMovementNotFound(ATTACHMENT_NOT_FOUND)
  async detach(
    @CurrentUser() user: User,
    @Id('id') id: string,
    @Id('movementId') movementId: string,
  ): Promise<void> {
    await this.attachments.detach(user.id, id, movementId);
  }
}
