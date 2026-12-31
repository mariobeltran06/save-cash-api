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
import { FinancingAttachmentsService } from './financing-attachments.service.js';
import { paymentNotFound } from '../bank-credits/credits.service.js';

/** An id that isn't a UUID can't exist either, so it's the same 404. */
const Id = (name: 'id' | 'paymentId'): ParameterDecorator =>
  Param(name, new ParseUUIDPipe({ exceptionFactory: paymentNotFound }));

const ApiIds = (): MethodDecorator =>
  applyDecorators(
    ApiParam({
      name: 'id',
      description: 'El `id` del extrafinanciamiento',
      schema: { type: 'string', format: 'uuid' },
    }),
    ApiParam({
      name: 'paymentId',
      description: 'El `id` del pago',
      schema: { type: 'string', format: 'uuid' },
    }),
  );

const ApiPaymentNotFound = (
  ...otherExamples: ErrorExample[]
): MethodDecorator =>
  ApiError(
    HttpStatus.NOT_FOUND,
    'No existe el extrafinanciamiento o no tiene ese pago, o es de otro usuario',
    [
      { summary: 'Pago no encontrado', message: 'Payment not found' },
      ...otherExamples,
    ],
  );

@ApiTags('extra-financings')
@ApiSession()
@ApiRateLimited()
@Controller('extra-financings/:id/payments/:paymentId')
export class FinancingAttachmentsController {
  constructor(
    private readonly attachments: FinancingAttachmentsService,
    private readonly disk: StorageDisk,
  ) {}

  @Put('attachment')
  @ApiOperation({
    summary: 'Adjuntar el comprobante de un pago',
    description: `Guarda un archivo PDF, JPEG, JPG o PNG de 5 MB como máximo, enviado como \`multipart/form-data\` en el campo \`file\`.

- Es opcional. Primero se registra el pago y después se adjunta su archivo.
- Hay un solo comprobante por pago: si ya tenía uno, el nuevo lo reemplaza.
- Si el extrafinanciamiento está cancelado, pasados 3 meses desde que se registró el pago se puede agregar un comprobante si no tiene, pero no reemplazarlo.
- El tipo se comprueba con el contenido del archivo, no con su nombre.`,
  })
  @ApiIds()
  @ReceivesAttachment()
  @ApiOkResponse({
    description: 'Comprobante guardado',
    type: AttachmentResponseDto,
  })
  @ApiRecordLock(
    'El extrafinanciamiento está cancelado, el pago se registró hace más de 3 meses y ya tiene comprobante',
  )
  @ApiPaymentNotFound()
  async attach(
    @CurrentUser() user: User,
    @Id('id') id: string,
    @Id('paymentId') paymentId: string,
    @AttachmentFile() file: StoredUpload,
  ): Promise<AttachmentResponseDto> {
    return AttachmentResponseDto.from(
      await this.attachments.attach(user.id, id, paymentId, file),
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
  @ApiPaymentNotFound(ATTACHMENT_NOT_FOUND)
  async download(
    @CurrentUser() user: User,
    @Id('id') id: string,
    @Id('paymentId') paymentId: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile | undefined> {
    const attachment = await this.attachments.get(user.id, id, paymentId);
    return serveAttachment(this.disk, attachment, req, res);
  }

  @Delete('attachment')
  @ApiOperation({
    summary: 'Quitar el comprobante de un pago',
    description:
      'Borra el archivo para siempre. El pago queda como estaba. Si el extrafinanciamiento está cancelado, solo se puede durante los 3 meses siguientes a registrar el pago.',
  })
  @ApiIds()
  @ApiOkResponse({ description: 'Comprobante eliminado; `data` es `null`' })
  @ApiRecordLock(
    'El extrafinanciamiento está cancelado, el pago se registró hace más de 3 meses y ya tiene comprobante',
  )
  @ApiPaymentNotFound(ATTACHMENT_NOT_FOUND)
  async detach(
    @CurrentUser() user: User,
    @Id('id') id: string,
    @Id('paymentId') paymentId: string,
  ): Promise<void> {
    await this.attachments.detach(user.id, id, paymentId);
  }
}
