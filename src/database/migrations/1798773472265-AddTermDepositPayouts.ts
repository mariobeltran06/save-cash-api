import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddTermDepositPayouts1798773472265 implements MigrationInterface {
  name = 'AddTermDepositPayouts1798773472265';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "savings_movements" ADD "term_deposit_payout_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" ADD CONSTRAINT "UQ_d0cb8e81dcec44ef69f6baa904d" UNIQUE ("term_deposit_payout_id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" ADD CONSTRAINT "CHK_savings_movements_payout" CHECK ("type" = 'deposit' OR "term_deposit_payout_id" IS NULL)`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" ADD CONSTRAINT "FK_d0cb8e81dcec44ef69f6baa904d" FOREIGN KEY ("term_deposit_payout_id") REFERENCES "term_deposits"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "savings_movements" DROP CONSTRAINT "FK_d0cb8e81dcec44ef69f6baa904d"`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" DROP CONSTRAINT "CHK_savings_movements_payout"`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" DROP CONSTRAINT "UQ_d0cb8e81dcec44ef69f6baa904d"`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" DROP COLUMN "term_deposit_payout_id"`,
    );
  }
}
