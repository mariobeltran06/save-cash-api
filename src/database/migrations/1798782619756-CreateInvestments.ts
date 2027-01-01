import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateInvestments1798782619756 implements MigrationInterface {
  name = 'CreateInvestments1798782619756';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "investments" ("id" uuid NOT NULL, "user_id" uuid NOT NULL, "name" character varying(100) NOT NULL, "description" character varying(200), "date" date NOT NULL, "is_preexisting" boolean NOT NULL DEFAULT false, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_a1263853f1a4fb8b849c1c9aff4" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_974708188f7f0a5a3c42797683" ON "investments"  ("user_id", "date", "id") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."investment_movement_type" AS ENUM('contribution', 'withdrawal')`,
    );
    await queryRunner.query(
      `CREATE TABLE "investment_movements" ("id" uuid NOT NULL, "investment_id" uuid NOT NULL, "type" "public"."investment_movement_type" NOT NULL, "is_opening" boolean NOT NULL DEFAULT false, "amount" numeric(12,2) NOT NULL, "total_value" numeric(12,2), "date" date NOT NULL, "description" character varying(200), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_investment_movements_opening" CHECK ("type" = 'contribution' OR NOT "is_opening"), CONSTRAINT "CHK_investment_movements_amount" CHECK (CASE "type" WHEN 'contribution' THEN "amount" > 0 AND "total_value" IS NULL ELSE "total_value" IS NOT NULL AND "amount" <= "total_value" AND ("amount" > 0 OR "total_value" = 0) AND "amount" >= 0 END), CONSTRAINT "PK_53c3a851d9637e4b2f694ea6bfb" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_investment_movements_opening" ON "investment_movements"  ("investment_id") WHERE "is_opening"`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_c0cda6bba0ae054c5cbf955749" ON "investment_movements"  ("investment_id", "date", "id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" ADD "investment_movement_id" uuid`,
    );
    // By hand: TypeORM doesn't see that a check changes.
    await queryRunner.query(
      `ALTER TABLE "savings_movements" DROP CONSTRAINT "CHK_savings_movements_paid"`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" ADD CONSTRAINT "CHK_savings_movements_paid" CHECK (num_nonnulls("transaction_id", "loan_movement_id", "bank_credit_payment_id", "credit_card_payment_id", "pawn_payment_id", "term_deposit_id", "investment_movement_id") <= CASE "type" WHEN 'withdrawal' THEN 1 WHEN 'deposit' THEN LEAST(1, num_nonnulls("transaction_id", "investment_movement_id")) ELSE 0 END)`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" ADD CONSTRAINT "UQ_912efeef6acf2993ebb5c5c537e" UNIQUE ("investment_movement_id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "investments" ADD CONSTRAINT "FK_fe9d6987f15c1cce3ff55dd25e2" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "investment_movements" ADD CONSTRAINT "FK_3983201f21f77a2df0406ed248a" FOREIGN KEY ("investment_id") REFERENCES "investments"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" ADD CONSTRAINT "FK_912efeef6acf2993ebb5c5c537e" FOREIGN KEY ("investment_movement_id") REFERENCES "investment_movements"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "savings_movements" DROP CONSTRAINT "CHK_savings_movements_paid"`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" DROP CONSTRAINT "FK_912efeef6acf2993ebb5c5c537e"`,
    );
    await queryRunner.query(
      `ALTER TABLE "investment_movements" DROP CONSTRAINT "FK_3983201f21f77a2df0406ed248a"`,
    );
    await queryRunner.query(
      `ALTER TABLE "investments" DROP CONSTRAINT "FK_fe9d6987f15c1cce3ff55dd25e2"`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" DROP CONSTRAINT "UQ_912efeef6acf2993ebb5c5c537e"`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" DROP COLUMN "investment_movement_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" ADD CONSTRAINT "CHK_savings_movements_paid" CHECK (num_nonnulls("transaction_id", "loan_movement_id", "bank_credit_payment_id", "credit_card_payment_id", "pawn_payment_id", "term_deposit_id") <= CASE "type" WHEN 'withdrawal' THEN 1 WHEN 'deposit' THEN num_nonnulls("transaction_id") ELSE 0 END)`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_c0cda6bba0ae054c5cbf955749"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."UQ_investment_movements_opening"`,
    );
    await queryRunner.query(`DROP TABLE "investment_movements"`);
    await queryRunner.query(`DROP TYPE "public"."investment_movement_type"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_974708188f7f0a5a3c42797683"`,
    );
    await queryRunner.query(`DROP TABLE "investments"`);
  }
}
