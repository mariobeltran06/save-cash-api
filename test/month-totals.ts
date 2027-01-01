import { INestApplication } from '@nestjs/common';
import { SummaryResponseDto } from '../src/transactions/dto/summary-response.dto.js';
import { TransactionsService } from '../src/transactions/transactions.service.js';

/** The summary of a month, without going through HTTP and its limit. */
export const monthTotals = async (
  app: INestApplication,
  userId: string,
  month: string,
): Promise<SummaryResponseDto> => {
  const service = app.get(TransactionsService);
  return (await service.summarize(userId, { month, limit: 20 })).data;
};
