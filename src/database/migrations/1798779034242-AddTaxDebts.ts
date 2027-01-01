import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTaxDebts1798779034242 implements MigrationInterface {
  name = 'AddTaxDebts1798779034242';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "bank_credits" ADD "has_tax_amnesty" boolean`,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credits" ADD "overdue_after_days" smallint NOT NULL DEFAULT '60'`,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credits" ADD "overdue_interest_rate" numeric(5,2)`,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credits" ADD "rate_changes" jsonb NOT NULL DEFAULT '[]'`,
    );
    // TypeORM doesn't see a check change.
    await queryRunner.query(
      `ALTER TABLE "bank_credits" DROP CONSTRAINT "CHK_bank_credits_one_lender"`,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credits" ADD CONSTRAINT "CHK_bank_credits_one_lender" CHECK (num_nonnulls("bank_id", "credit_card_id", "has_tax_amnesty") = 1)`,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credits" ADD CONSTRAINT "CHK_bank_credits_tax_amnesty" CHECK (("has_tax_amnesty" IS FALSE) = ("overdue_interest_rate" IS NOT NULL) AND ("has_tax_amnesty" IS NOT TRUE OR "interest_rate" = 0))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // Without that column they would have no lender, so they go away.
    await queryRunner.query(
      `DELETE FROM "bank_credits" WHERE "has_tax_amnesty" IS NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credits" DROP CONSTRAINT "CHK_bank_credits_tax_amnesty"`,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credits" DROP CONSTRAINT "CHK_bank_credits_one_lender"`,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credits" ADD CONSTRAINT "CHK_bank_credits_one_lender" CHECK (num_nonnulls("bank_id", "credit_card_id") = 1)`,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credits" DROP COLUMN "rate_changes"`,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credits" DROP COLUMN "overdue_interest_rate"`,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credits" DROP COLUMN "overdue_after_days"`,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credits" DROP COLUMN "has_tax_amnesty"`,
    );
  }
}
