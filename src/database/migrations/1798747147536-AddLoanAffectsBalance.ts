import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddLoanAffectsBalance1798747147536 implements MigrationInterface {
  name = 'AddLoanAffectsBalance1798747147536';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "loans" ADD "affects_balance" boolean NOT NULL DEFAULT true`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "loans" DROP COLUMN "affects_balance"`,
    );
  }
}
