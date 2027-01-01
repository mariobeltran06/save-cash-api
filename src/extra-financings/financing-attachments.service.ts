import { Injectable } from '@nestjs/common';
import { CreditAttachmentsService } from '../bank-credits/credit-attachments.service.js';
import { CreditKind } from '../bank-credits/credit-enums.js';

@Injectable()
export class FinancingAttachmentsService extends CreditAttachmentsService {
  protected override readonly kind = CreditKind.ExtraFinancing;
}
