import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddExtraFinancings1798754738716 implements MigrationInterface {
  name = 'AddExtraFinancings1798754738716';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "bank_credits" ADD "credit_card_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credits" DROP CONSTRAINT "FK_bank_credits_bank"`,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credits" ALTER COLUMN "bank_id" DROP NOT NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_6b961e94977b3f1f552b9f4094" ON "bank_credits"  ("credit_card_id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credits" ADD CONSTRAINT "CHK_bank_credits_one_lender" CHECK (num_nonnulls("bank_id", "credit_card_id") = 1)`,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credits" ADD CONSTRAINT "FK_bank_credits_bank" FOREIGN KEY ("bank_id") REFERENCES "banks"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credits" ADD CONSTRAINT "FK_bank_credits_credit_card" FOREIGN KEY ("credit_card_id", "user_id") REFERENCES "credit_cards"("id","user_id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "bank_credits" DROP CONSTRAINT "FK_bank_credits_credit_card"`,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credits" DROP CONSTRAINT "FK_bank_credits_bank"`,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credits" DROP CONSTRAINT "CHK_bank_credits_one_lender"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_6b961e94977b3f1f552b9f4094"`,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credits" ALTER COLUMN "bank_id" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credits" ADD CONSTRAINT "FK_bank_credits_bank" FOREIGN KEY ("bank_id") REFERENCES "banks"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credits" DROP COLUMN "credit_card_id"`,
    );
  }
}
