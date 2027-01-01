import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateRecurringTransactions1798783254559 implements MigrationInterface {
  name = 'CreateRecurringTransactions1798783254559';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."recurring_frequency" AS ENUM('daily', 'weekly', 'biweekly', 'monthly', 'yearly')`,
    );
    await queryRunner.query(
      `CREATE TABLE "recurring_transactions" ("id" uuid NOT NULL, "user_id" uuid NOT NULL, "type" "public"."transaction_type" NOT NULL, "name" character varying(100) COLLATE "es-x-icu" NOT NULL, "amount" numeric(12,2) NOT NULL, "category_id" uuid, "credit_card_id" uuid, "account_id" uuid, "frequency" "public"."recurring_frequency" NOT NULL, "start_date" date NOT NULL, "end_date" date, "is_paused" boolean NOT NULL DEFAULT false, "next_date" date, "last_date" date, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_recurring_transactions_paused" CHECK (NOT ("is_paused" AND "next_date" IS NOT NULL)), CONSTRAINT "CHK_recurring_transactions_payment" CHECK (num_nonnulls("credit_card_id", "account_id") <= 1 AND ("type" = 'expense' OR "credit_card_id" IS NULL)), CONSTRAINT "CHK_recurring_transactions_end_date" CHECK ("end_date" >= "start_date"), CONSTRAINT "CHK_recurring_transactions_amount_positive" CHECK ("amount" > 0), CONSTRAINT "PK_6485db3243762a54992dc0ce3b7" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_af7c503594aaa71b6d28a4882e" ON "recurring_transactions"  ("user_id", "next_date") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_d7a0a2c1a4a05f974202e7de16" ON "recurring_transactions"  ("user_id", "name", "id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD "recurring_transaction_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD "account_issue" character varying(50)`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_857950c1828b09d7bd5dbcba85" ON "transactions"  ("recurring_transaction_id", "date", "id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "recurring_transactions" ADD CONSTRAINT "FK_d78f3002f99b0f15a3797201c92" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "recurring_transactions" ADD CONSTRAINT "FK_recurring_transactions_category" FOREIGN KEY ("category_id", "user_id", "type") REFERENCES "categories"("id","user_id","type") ON DELETE SET NULL ("category_id") ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "recurring_transactions" ADD CONSTRAINT "FK_recurring_transactions_credit_card" FOREIGN KEY ("credit_card_id", "user_id") REFERENCES "credit_cards"("id","user_id") ON DELETE SET NULL ("credit_card_id") ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "recurring_transactions" ADD CONSTRAINT "FK_49ccbdbeef159c1c12b1931a5b7" FOREIGN KEY ("account_id") REFERENCES "savings_accounts"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD CONSTRAINT "FK_50371499043ce644481531ce059" FOREIGN KEY ("recurring_transaction_id") REFERENCES "recurring_transactions"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP CONSTRAINT "FK_50371499043ce644481531ce059"`,
    );
    await queryRunner.query(
      `ALTER TABLE "recurring_transactions" DROP CONSTRAINT "FK_49ccbdbeef159c1c12b1931a5b7"`,
    );
    await queryRunner.query(
      `ALTER TABLE "recurring_transactions" DROP CONSTRAINT "FK_recurring_transactions_credit_card"`,
    );
    await queryRunner.query(
      `ALTER TABLE "recurring_transactions" DROP CONSTRAINT "FK_recurring_transactions_category"`,
    );
    await queryRunner.query(
      `ALTER TABLE "recurring_transactions" DROP CONSTRAINT "FK_d78f3002f99b0f15a3797201c92"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_857950c1828b09d7bd5dbcba85"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP COLUMN "account_issue"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP COLUMN "recurring_transaction_id"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_d7a0a2c1a4a05f974202e7de16"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_af7c503594aaa71b6d28a4882e"`,
    );
    await queryRunner.query(`DROP TABLE "recurring_transactions"`);
    await queryRunner.query(`DROP TYPE "public"."recurring_frequency"`);
  }
}
