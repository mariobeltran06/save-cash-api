import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCreditCards1798752507220 implements MigrationInterface {
  name = 'CreateCreditCards1798752507220';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."card_insurance_frequency" AS ENUM('none', 'monthly', 'yearly')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."credit_card_status" AS ENUM('active', 'closed')`,
    );
    await queryRunner.query(
      `CREATE TABLE "credit_cards" ("id" uuid NOT NULL, "user_id" uuid NOT NULL, "bank_id" character varying(50) NOT NULL, "name" character varying(50) NOT NULL, "last_four_digits" character varying(4), "credit_limit" numeric(12,2) NOT NULL, "interest_rate" numeric(5,2) NOT NULL, "late_interest_rate" numeric(5,2), "overdraft_rate" numeric(5,2), "overdraft_amount" numeric(12,2), "insurance_frequency" "public"."card_insurance_frequency" NOT NULL DEFAULT 'none', "insurance_amount" numeric(12,2), "minimum_payment_rate" numeric(5,2), "closing_day" smallint NOT NULL, "payment_day" smallint NOT NULL, "initial_balance" numeric(12,2) NOT NULL DEFAULT '0', "date" date NOT NULL, "status" "public"."credit_card_status" NOT NULL DEFAULT 'active', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_credit_cards_id_user" UNIQUE ("id", "user_id"), CONSTRAINT "CHK_credit_cards_overdraft" CHECK (num_nonnulls("overdraft_rate", "overdraft_amount") <= 1), CONSTRAINT "CHK_credit_cards_insurance" CHECK (("insurance_frequency" = 'none') = ("insurance_amount" IS NULL)), CONSTRAINT "CHK_credit_cards_days" CHECK ("closing_day" BETWEEN 1 AND 31 AND "payment_day" BETWEEN 1 AND 31), CONSTRAINT "CHK_credit_cards_initial_balance" CHECK ("initial_balance" >= 0), CONSTRAINT "CHK_credit_cards_limit_positive" CHECK ("credit_limit" > 0), CONSTRAINT "PK_7749b596e358703bb3dd8b45b7c" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_f01eec2025942ac46c920d03d9" ON "credit_cards"  ("user_id", "date", "id") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."credit_card_payment_type" AS ENUM('minimum', 'statement', 'total', 'other')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."credit_card_payment_method" AS ENUM('cash', 'cashback')`,
    );
    await queryRunner.query(
      `CREATE TABLE "credit_card_payments" ("id" uuid NOT NULL, "card_id" uuid NOT NULL, "type" "public"."credit_card_payment_type" NOT NULL, "payment_method" "public"."credit_card_payment_method" NOT NULL DEFAULT 'cash', "amount" numeric(20,2) NOT NULL, "date" date NOT NULL, "description" character varying(200), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_credit_card_payments_amount_positive" CHECK ("amount" > 0), CONSTRAINT "PK_08c100245a7284064ef31958f83" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_7ad523e692b0e8a770fd203beb" ON "credit_card_payments"  ("card_id", "date", "id") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."payment_method" AS ENUM('cash', 'credit_card', 'cashback', 'points', 'miles')`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD "payment_method" "public"."payment_method" NOT NULL DEFAULT 'cash'`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD "credit_card_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD "points" numeric(12,2)`,
    );
    await queryRunner.query(
      `ALTER TABLE "attachments" ADD "credit_card_payment_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "attachments" DROP CONSTRAINT "CHK_attachments_one_owner"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_attachments_ownerless"`);
    await queryRunner.query(
      `ALTER TABLE "attachments" ADD CONSTRAINT "CHK_attachments_one_owner" CHECK (num_nonnulls("transaction_id", "loan_movement_id", "bank_credit_payment_id", "credit_card_payment_id") <= 1)`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_attachments_ownerless" ON "attachments" ("key") WHERE "transaction_id" IS NULL AND "loan_movement_id" IS NULL AND "bank_credit_payment_id" IS NULL AND "credit_card_payment_id" IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "attachments" ADD CONSTRAINT "UQ_b0c1d80df8ba44f42e089601186" UNIQUE ("credit_card_payment_id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ALTER COLUMN "amount" DROP NOT NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_336d2a64f243ff4db7cbea4347" ON "transactions"  ("user_id", "credit_card_id", "date", "id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD CONSTRAINT "CHK_transactions_cash_without_card" CHECK ("payment_method" <> 'cash' OR "credit_card_id" IS NULL)`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD CONSTRAINT "CHK_transactions_points" CHECK (("points" IS NOT NULL) = ("payment_method" IN ('points', 'miles')) AND "points" > 0)`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD CONSTRAINT "CHK_transactions_amount_of_money" CHECK ("amount" IS NOT NULL OR "payment_method" IN ('points', 'miles'))`,
    );
    await queryRunner.query(
      `ALTER TABLE "credit_cards" ADD CONSTRAINT "FK_9b45d5bea143bd999722d512195" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "credit_cards" ADD CONSTRAINT "FK_credit_cards_bank" FOREIGN KEY ("bank_id") REFERENCES "banks"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "credit_card_payments" ADD CONSTRAINT "FK_ed4de8675b13b0c1ae57be7dfd3" FOREIGN KEY ("card_id") REFERENCES "credit_cards"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD CONSTRAINT "FK_transactions_credit_card" FOREIGN KEY ("credit_card_id", "user_id") REFERENCES "credit_cards"("id","user_id") ON DELETE SET NULL ("credit_card_id") ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "attachments" ADD CONSTRAINT "FK_b0c1d80df8ba44f42e089601186" FOREIGN KEY ("credit_card_payment_id") REFERENCES "credit_card_payments"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "attachments" DROP CONSTRAINT "FK_b0c1d80df8ba44f42e089601186"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP CONSTRAINT "FK_transactions_credit_card"`,
    );
    await queryRunner.query(
      `ALTER TABLE "credit_card_payments" DROP CONSTRAINT "FK_ed4de8675b13b0c1ae57be7dfd3"`,
    );
    await queryRunner.query(
      `ALTER TABLE "credit_cards" DROP CONSTRAINT "FK_credit_cards_bank"`,
    );
    await queryRunner.query(
      `ALTER TABLE "credit_cards" DROP CONSTRAINT "FK_9b45d5bea143bd999722d512195"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP CONSTRAINT "CHK_transactions_amount_of_money"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP CONSTRAINT "CHK_transactions_points"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP CONSTRAINT "CHK_transactions_cash_without_card"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_336d2a64f243ff4db7cbea4347"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ALTER COLUMN "amount" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "attachments" DROP CONSTRAINT "UQ_b0c1d80df8ba44f42e089601186"`,
    );
    await queryRunner.query(
      `ALTER TABLE "attachments" DROP CONSTRAINT "CHK_attachments_one_owner"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_attachments_ownerless"`);
    await queryRunner.query(
      `ALTER TABLE "attachments" DROP COLUMN "credit_card_payment_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "attachments" ADD CONSTRAINT "CHK_attachments_one_owner" CHECK (num_nonnulls("transaction_id", "loan_movement_id", "bank_credit_payment_id") <= 1)`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_attachments_ownerless" ON "attachments" ("key") WHERE "transaction_id" IS NULL AND "loan_movement_id" IS NULL AND "bank_credit_payment_id" IS NULL`,
    );
    await queryRunner.query(`ALTER TABLE "transactions" DROP COLUMN "points"`);
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP COLUMN "credit_card_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP COLUMN "payment_method"`,
    );
    await queryRunner.query(`DROP TYPE "public"."payment_method"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_7ad523e692b0e8a770fd203beb"`,
    );
    await queryRunner.query(`DROP TABLE "credit_card_payments"`);
    await queryRunner.query(`DROP TYPE "public"."credit_card_payment_method"`);
    await queryRunner.query(`DROP TYPE "public"."credit_card_payment_type"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_f01eec2025942ac46c920d03d9"`,
    );
    await queryRunner.query(`DROP TABLE "credit_cards"`);
    await queryRunner.query(`DROP TYPE "public"."credit_card_status"`);
    await queryRunner.query(`DROP TYPE "public"."card_insurance_frequency"`);
  }
}
