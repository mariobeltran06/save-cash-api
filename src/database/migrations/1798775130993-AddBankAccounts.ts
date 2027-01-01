import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddBankAccounts1798775130993 implements MigrationInterface {
  name = 'AddBankAccounts1798775130993';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."account_type" AS ENUM('savings', 'checking', 'simplified')`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_accounts" ADD "type" "public"."account_type" NOT NULL DEFAULT 'savings'`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_accounts" ADD "counts_initial_balance" boolean NOT NULL DEFAULT true`,
    );
    // TypeORM doesn't see a check change.
    await queryRunner.query(
      `ALTER TABLE "savings_movements" DROP CONSTRAINT "CHK_savings_movements_paid"`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" ADD CONSTRAINT "CHK_savings_movements_paid" CHECK (num_nonnulls("transaction_id", "loan_movement_id", "bank_credit_payment_id", "credit_card_payment_id", "pawn_payment_id", "term_deposit_id") <= CASE "type" WHEN 'withdrawal' THEN 1 WHEN 'deposit' THEN num_nonnulls("transaction_id") ELSE 0 END)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // As savings they would change the balance, so they go away.
    await queryRunner.query(
      `DELETE FROM "savings_accounts" WHERE "type" <> 'savings'`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" DROP CONSTRAINT "CHK_savings_movements_paid"`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" ADD CONSTRAINT "CHK_savings_movements_paid" CHECK (num_nonnulls("transaction_id", "loan_movement_id", "bank_credit_payment_id", "credit_card_payment_id", "pawn_payment_id", "term_deposit_id") <= CASE "type" WHEN 'withdrawal' THEN 1 ELSE 0 END)`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_accounts" DROP COLUMN "counts_initial_balance"`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_accounts" DROP COLUMN "type"`,
    );
    await queryRunner.query(`DROP TYPE "public"."account_type"`);
  }
}
