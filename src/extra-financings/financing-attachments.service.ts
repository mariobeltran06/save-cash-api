import { Injectable } from '@nestjs/common';
import { CreditAttachmentsService } from '../bank-credits/credit-attachments.service.js';

@Injectable()
export class FinancingAttachmentsService extends CreditAttachmentsService {
  protected override readonly isExtraFinancing = true;
}
