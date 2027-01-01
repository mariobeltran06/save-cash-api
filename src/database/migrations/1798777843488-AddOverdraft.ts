import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddOverdraft1798777843488 implements MigrationInterface {
  name = 'AddOverdraft1798777843488';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "savings_accounts" ADD "overdraft_limit" numeric(12,2)`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_accounts" ADD CONSTRAINT "CHK_savings_accounts_overdraft" CHECK ("overdraft_limit" IS NULL OR ("type" = 'checking' AND "overdraft_limit" > 0))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "savings_accounts" DROP CONSTRAINT "CHK_savings_accounts_overdraft"`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_accounts" DROP COLUMN "overdraft_limit"`,
    );
  }
}
