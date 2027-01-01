import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddRemittances1798786444905 implements MigrationInterface {
  name = 'AddRemittances1798786444905';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "recurring_transactions" ADD "remittance_sender" character varying(100)`,
    );
    await queryRunner.query(
      `ALTER TABLE "recurring_transactions" ADD "remittance_country" character varying(2)`,
    );
    await queryRunner.query(
      `ALTER TABLE "recurring_transactions" ADD "remittance_channel" character varying(100)`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD "remittance_sender" character varying(100)`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD "remittance_country" character varying(2)`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD "remittance_channel" character varying(100)`,
    );
    await queryRunner.query(
      `ALTER TABLE "recurring_transactions" ADD CONSTRAINT "CHK_recurring_transactions_remittance" CHECK ("type" = 'income' OR num_nonnulls("remittance_sender", "remittance_country", "remittance_channel") = 0)`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD CONSTRAINT "CHK_transactions_remittance" CHECK ("type" = 'income' OR num_nonnulls("remittance_sender", "remittance_country", "remittance_channel") = 0)`,
    );
    // As a new account. Undoing it leaves them, because they can be in use.
    await queryRunner.query(`
          INSERT INTO "categories" ("user_id", "type", "name")
          SELECT "id", 'income', 'Remesas' FROM "users"
          ON CONFLICT DO NOTHING
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP CONSTRAINT "CHK_transactions_remittance"`,
    );
    await queryRunner.query(
      `ALTER TABLE "recurring_transactions" DROP CONSTRAINT "CHK_recurring_transactions_remittance"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP COLUMN "remittance_channel"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP COLUMN "remittance_country"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP COLUMN "remittance_sender"`,
    );
    await queryRunner.query(
      `ALTER TABLE "recurring_transactions" DROP COLUMN "remittance_channel"`,
    );
    await queryRunner.query(
      `ALTER TABLE "recurring_transactions" DROP COLUMN "remittance_country"`,
    );
    await queryRunner.query(
      `ALTER TABLE "recurring_transactions" DROP COLUMN "remittance_sender"`,
    );
  }
}
