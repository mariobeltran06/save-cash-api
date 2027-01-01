import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    globals: true,
    root: './',
    include: ['src/**/*.spec.ts'],
    coverage: {
      include: ['src/**/*.ts'],
      // Wiring, covered by the e2e tests.
      exclude: [
        'src/main.ts',
        'src/configure-app.ts',
        'src/common/openapi/**',
        'src/**/*.module.ts',
        'src/database/data-source.ts',
        'src/database/migrations/**',
        'src/**/*.controller.ts',
        'src/**/*.entity.ts',
        // Only SQL: the e2e tests run the library's contract suite against it.
        'src/auth/refresh-token.store.ts',
        // Only SQL: covered by test/transactions.e2e-spec.ts.
        'src/transactions/transactions.service.ts',
        // The same: covered by test/recurring-transactions.e2e-spec.ts.
        'src/recurring-transactions/recurring-transactions.service.ts',
        'src/recurring-transactions/record-due.ts',
        'src/recurring-transactions/record-due.interceptor.ts',
        // Only SQL: covered by test/categories.e2e-spec.ts.
        'src/categories/categories.service.ts',
        // Transactions and SQL: covered by test/loans.e2e-spec.ts.
        'src/loans/loans.service.ts',
        // Transactions and SQL: covered by test/bank-credits.e2e-spec.ts.
        'src/bank-credits/bank-credits.service.ts',
        'src/bank-credits/credits.service.ts',
        // The same: covered by test/extra-financings.e2e-spec.ts.
        'src/extra-financings/*.service.ts',
        // The same: covered by test/tax-debts.e2e-spec.ts.
        'src/tax-debts/*.service.ts',
        // Transactions and SQL: covered by test/credit-cards.e2e-spec.ts.
        'src/credit-cards/credit-cards.service.ts',
        // Transactions and SQL: covered by test/pawns.e2e-spec.ts.
        'src/pawns/pawns.service.ts',
        // Transactions and SQL: covered by test/savings.e2e-spec.ts and
        // test/bank-accounts.e2e-spec.ts.
        'src/savings/accounts.service.ts',
        'src/savings/savings.service.ts',
        'src/bank-accounts/bank-accounts.service.ts',
        'src/savings/savings-ledger.ts',
        // The same: covered by test/savings-goals.e2e-spec.ts.
        'src/savings/savings-goals.service.ts',
        // The same: covered by test/term-deposits.e2e-spec.ts.
        'src/term-deposits/term-deposits.service.ts',
        // The same: covered by test/investments.e2e-spec.ts.
        'src/investments/investments.service.ts',
        // The same: covered by test/projections.e2e-spec.ts.
        'src/projections/projections.service.ts',
        'src/projections/wealth-projections.service.ts',
        // SQL, files and HTTP: covered by test/attachments.e2e-spec.ts.
        'src/attachments/attachments.service.ts',
        'src/attachments/attachments.http.ts',
        'src/loans/loan-attachments.service.ts',
        'src/bank-credits/credit-attachments.service.ts',
        'src/credit-cards/card-attachments.service.ts',
        'src/pawns/pawn-attachments.service.ts',
        'src/savings/savings-attachments.service.ts',
        // Only SQL: covered by test/pagination.e2e-spec.ts.
        'src/common/pagination/paginate.ts',
        'src/common/pagination/api-page.decorator.ts',
      ],
      // No branch threshold: the metadata emitted for decorators counts as
      // branches that no test can reach.
      thresholds: { statements: 80, functions: 80, lines: 80 },
    },
  },
});
