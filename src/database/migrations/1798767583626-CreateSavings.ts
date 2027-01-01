import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSavings1798767583626 implements MigrationInterface {
  name = 'CreateSavings1798767583626';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."savings_account_status" AS ENUM('active', 'closed')`,
    );
    await queryRunner.query(
      `CREATE TABLE "savings_accounts" ("id" uuid NOT NULL, "user_id" uuid NOT NULL, "bank_id" character varying(50) NOT NULL, "name" character varying(50) NOT NULL, "last_four_digits" character varying(4), "initial_balance" numeric(12,2) NOT NULL DEFAULT '0', "interest_rate" numeric(5,2), "interest_period" "public"."interest_period", "goal_amount" numeric(12,2), "date" date NOT NULL, "status" "public"."savings_account_status" NOT NULL DEFAULT 'active', "description" character varying(200), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_savings_accounts_interest_period" CHECK ("interest_rate" IS NULL OR "interest_period" IS NOT NULL), CONSTRAINT "CHK_savings_accounts_goal_positive" CHECK ("goal_amount" > 0), CONSTRAINT "CHK_savings_accounts_initial_balance" CHECK ("initial_balance" >= 0), CONSTRAINT "PK_75c3ac9a54f19179f999beb9cc7" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_3d409885932103f1db095233ec" ON "savings_accounts"  ("user_id", "date", "id") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."savings_movement_type" AS ENUM('deposit', 'withdrawal', 'interest')`,
    );
    await queryRunner.query(
      `CREATE TABLE "savings_movements" ("id" uuid NOT NULL, "account_id" uuid NOT NULL, "type" "public"."savings_movement_type" NOT NULL, "amount" numeric(20,2) NOT NULL, "date" date NOT NULL, "description" character varying(200), "transaction_id" uuid, "loan_movement_id" uuid, "bank_credit_payment_id" uuid, "credit_card_payment_id" uuid, "pawn_payment_id" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "REL_457558710c8ea0747ac6d89cae" UNIQUE ("transaction_id"), CONSTRAINT "REL_2515049f1064a037aea297f381" UNIQUE ("loan_movement_id"), CONSTRAINT "REL_124ac655f2a97ba1ed1600fab6" UNIQUE ("bank_credit_payment_id"), CONSTRAINT "REL_0aae7cc47cd1fe8f598269c5b4" UNIQUE ("credit_card_payment_id"), CONSTRAINT "REL_0d8a710ae7f9aedcce1cdd7d13" UNIQUE ("pawn_payment_id"), CONSTRAINT "CHK_savings_movements_paid" CHECK (num_nonnulls("transaction_id", "loan_movement_id", "bank_credit_payment_id", "credit_card_payment_id", "pawn_payment_id") <= CASE "type" WHEN 'withdrawal' THEN 1 ELSE 0 END), CONSTRAINT "CHK_savings_movements_amount_positive" CHECK ("amount" > 0), CONSTRAINT "PK_8cd0d2cce09803e32c540d85d2a" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_4518c45bf7dc6ed1a799e2008c" ON "savings_movements"  ("account_id", "date", "id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "attachments" ADD "savings_movement_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "attachments" ADD CONSTRAINT "UQ_f36fa804f81b0cf36dd3306d45d" UNIQUE ("savings_movement_id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_accounts" ADD CONSTRAINT "FK_b81e91a05fe445cac49aae4d54b" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_accounts" ADD CONSTRAINT "FK_savings_accounts_bank" FOREIGN KEY ("bank_id") REFERENCES "banks"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" ADD CONSTRAINT "FK_e60bf1aa0bd65b63dfe864aa78b" FOREIGN KEY ("account_id") REFERENCES "savings_accounts"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" ADD CONSTRAINT "FK_457558710c8ea0747ac6d89cae2" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" ADD CONSTRAINT "FK_2515049f1064a037aea297f3810" FOREIGN KEY ("loan_movement_id") REFERENCES "loan_movements"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" ADD CONSTRAINT "FK_124ac655f2a97ba1ed1600fab60" FOREIGN KEY ("bank_credit_payment_id") REFERENCES "bank_credit_payments"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" ADD CONSTRAINT "FK_0aae7cc47cd1fe8f598269c5b4d" FOREIGN KEY ("credit_card_payment_id") REFERENCES "credit_card_payments"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" ADD CONSTRAINT "FK_0d8a710ae7f9aedcce1cdd7d13d" FOREIGN KEY ("pawn_payment_id") REFERENCES "pawn_payments"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "attachments" ADD CONSTRAINT "FK_f36fa804f81b0cf36dd3306d45d" FOREIGN KEY ("savings_movement_id") REFERENCES "savings_movements"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    // TypeORM doesn't see these two change. CreatePawns left its column out.
    await queryRunner.query(
      `ALTER TABLE "attachments" DROP CONSTRAINT "CHK_attachments_one_owner"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_attachments_ownerless"`);
    await queryRunner.query(
      `ALTER TABLE "attachments" ADD CONSTRAINT "CHK_attachments_one_owner" CHECK (num_nonnulls("transaction_id", "loan_movement_id", "bank_credit_payment_id", "credit_card_payment_id", "pawn_payment_id", "savings_movement_id") <= 1)`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_attachments_ownerless" ON "attachments" ("key") WHERE "transaction_id" IS NULL AND "loan_movement_id" IS NULL AND "bank_credit_payment_id" IS NULL AND "credit_card_payment_id" IS NULL AND "pawn_payment_id" IS NULL AND "savings_movement_id" IS NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "attachments" DROP CONSTRAINT "CHK_attachments_one_owner"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_attachments_ownerless"`);
    await queryRunner.query(
      `ALTER TABLE "attachments" DROP CONSTRAINT "FK_f36fa804f81b0cf36dd3306d45d"`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" DROP CONSTRAINT "FK_0d8a710ae7f9aedcce1cdd7d13d"`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" DROP CONSTRAINT "FK_0aae7cc47cd1fe8f598269c5b4d"`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" DROP CONSTRAINT "FK_124ac655f2a97ba1ed1600fab60"`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" DROP CONSTRAINT "FK_2515049f1064a037aea297f3810"`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" DROP CONSTRAINT "FK_457558710c8ea0747ac6d89cae2"`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" DROP CONSTRAINT "FK_e60bf1aa0bd65b63dfe864aa78b"`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_accounts" DROP CONSTRAINT "FK_savings_accounts_bank"`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_accounts" DROP CONSTRAINT "FK_b81e91a05fe445cac49aae4d54b"`,
    );
    await queryRunner.query(
      `ALTER TABLE "attachments" DROP CONSTRAINT "UQ_f36fa804f81b0cf36dd3306d45d"`,
    );
    await queryRunner.query(
      `ALTER TABLE "attachments" DROP COLUMN "savings_movement_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "attachments" ADD CONSTRAINT "CHK_attachments_one_owner" CHECK (num_nonnulls("transaction_id", "loan_movement_id", "bank_credit_payment_id", "credit_card_payment_id") <= 1)`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_attachments_ownerless" ON "attachments" ("key") WHERE "transaction_id" IS NULL AND "loan_movement_id" IS NULL AND "bank_credit_payment_id" IS NULL AND "credit_card_payment_id" IS NULL`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_4518c45bf7dc6ed1a799e2008c"`,
    );
    await queryRunner.query(`DROP TABLE "savings_movements"`);
    await queryRunner.query(`DROP TYPE "public"."savings_movement_type"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_3d409885932103f1db095233ec"`,
    );
    await queryRunner.query(`DROP TABLE "savings_accounts"`);
    await queryRunner.query(`DROP TYPE "public"."savings_account_status"`);
  }
}
