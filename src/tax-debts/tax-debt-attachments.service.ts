import { Injectable } from '@nestjs/common';
import { CreditAttachmentsService } from '../bank-credits/credit-attachments.service.js';
import { CreditKind } from '../bank-credits/credit-enums.js';

@Injectable()
export class TaxDebtAttachmentsService extends CreditAttachmentsService {
  protected override readonly kind = CreditKind.TaxDebt;
}
