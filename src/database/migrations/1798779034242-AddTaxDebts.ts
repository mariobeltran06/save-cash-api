import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTaxDebts1798779034242 implements MigrationInterface {
  name = 'AddTaxDebts1798779034242';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "bank_credits" ADD "has_tax_amnesty" boolean`,
    );
    // TypeORM doesn't see a check change.
    await queryRunner.query(
      `ALTER TABLE "bank_credits" DROP CONSTRAINT "CHK_bank_credits_one_lender"`,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credits" ADD CONSTRAINT "CHK_bank_credits_one_lender" CHECK (num_nonnulls("bank_id", "credit_card_id", "has_tax_amnesty") = 1)`,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credits" ADD CONSTRAINT "CHK_bank_credits_tax_amnesty" CHECK ("has_tax_amnesty" IS NOT TRUE OR "interest_rate" = 0)`,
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
      `ALTER TABLE "bank_credits" DROP COLUMN "has_tax_amnesty"`,
    );
  }
}
