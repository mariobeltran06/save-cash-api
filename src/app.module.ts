import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { minutes, ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AuthModule } from './auth/auth.module.js';
import { BankAccountsModule } from './bank-accounts/bank-accounts.module.js';
import { BankCreditsModule } from './bank-credits/bank-credits.module.js';
import { BanksModule } from './banks/banks.module.js';
import { CategoriesModule } from './categories/categories.module.js';
import { EnvelopeFilter } from './common/envelope/envelope.filter.js';
import { EnvelopeInterceptor } from './common/envelope/envelope.interceptor.js';
import { EnvironmentVariables, validateEnv } from './config/env.validation.js';
import { CountriesModule } from './countries/countries.module.js';
import { CreditCardsModule } from './credit-cards/credit-cards.module.js';
import { DatabaseModule } from './database/database.module.js';
import { ExtraFinancingsModule } from './extra-financings/extra-financings.module.js';
import { HealthModule } from './health/health.module.js';
import { InvestmentsModule } from './investments/investments.module.js';
import { LoansModule } from './loans/loans.module.js';
import { PawnsModule } from './pawns/pawns.module.js';
import { ProjectionsModule } from './projections/projections.module.js';
import { RecurringTransactionsModule } from './recurring-transactions/recurring-transactions.module.js';
import { SavingsModule } from './savings/savings.module.js';
import { TaxDebtsModule } from './tax-debts/tax-debts.module.js';
import { TermDepositsModule } from './term-deposits/term-deposits.module.js';
import { TransactionsModule } from './transactions/transactions.module.js';
import { UpcomingPaymentsModule } from './upcoming-payments/upcoming-payments.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<EnvironmentVariables, true>) => [
        {
          ttl: minutes(1),
          limit: config.get('RATE_LIMIT_PER_MINUTE', { infer: true }),
        },
      ],
    }),
    DatabaseModule,
    AuthModule,
    TransactionsModule,
    RecurringTransactionsModule,
    CategoriesModule,
    LoansModule,
    BanksModule,
    CountriesModule,
    BankCreditsModule,
    CreditCardsModule,
    ExtraFinancingsModule,
    PawnsModule,
    TaxDebtsModule,
    BankAccountsModule,
    SavingsModule,
    TermDepositsModule,
    InvestmentsModule,
    UpcomingPaymentsModule,
    ProjectionsModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_INTERCEPTOR, useClass: EnvelopeInterceptor },
    { provide: APP_FILTER, useClass: EnvelopeFilter },
  ],
})
export class AppModule {}
