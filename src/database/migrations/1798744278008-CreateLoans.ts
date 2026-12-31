import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateLoans1798744278008 implements MigrationInterface {
  name = 'CreateLoans1798744278008';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."interest_period" AS ENUM('monthly', 'yearly')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."loan_frequency" AS ENUM('daily', 'weekly', 'biweekly', 'monthly')`,
    );
    await queryRunner.query(
      `CREATE TABLE "loans" ("id" uuid NOT NULL, "user_id" uuid NOT NULL, "person" character varying(100) NOT NULL, "amount" numeric(12,2) NOT NULL, "added_amount" numeric(20,2) NOT NULL DEFAULT '0', "paid_amount" numeric(20,2) NOT NULL DEFAULT '0', "interest_amount" numeric(20,2) NOT NULL DEFAULT '0', "settled_on" date NOT NULL, "interest_rate" numeric(5,2) NOT NULL DEFAULT '0', "interest_period" "public"."interest_period", "installment_amount" numeric(12,2) NOT NULL, "frequency" "public"."loan_frequency" NOT NULL, "date" date NOT NULL, "first_payment_date" date NOT NULL, "description" character varying(200), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_loans_first_payment_after_date" CHECK ("first_payment_date" >= "date"), CONSTRAINT "CHK_loans_balance_not_negative" CHECK (("amount" + "added_amount" + "interest_amount" - "paid_amount") >= 0), CONSTRAINT "CHK_loans_installment_positive" CHECK ("installment_amount" > 0), CONSTRAINT "CHK_loans_interest_period" CHECK ("interest_rate" = 0 OR "interest_period" IS NOT NULL), CONSTRAINT "CHK_loans_amount_positive" CHECK ("amount" > 0), CONSTRAINT "PK_5c6942c1e13e4de135c5203ee61" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_ea9b7d1ab477c13aeac4eca593" ON "loans"  ("user_id", "date", "id") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."loan_movement_type" AS ENUM('addition', 'payment')`,
    );
    await queryRunner.query(
      `CREATE TABLE "loan_movements" ("id" uuid NOT NULL, "loan_id" uuid NOT NULL, "type" "public"."loan_movement_type" NOT NULL, "amount" numeric(12,2) NOT NULL, "extra_amount" numeric(12,2) NOT NULL DEFAULT '0', "date" date NOT NULL, "description" character varying(200), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_loan_movements_amount_positive" CHECK ("amount" > 0), CONSTRAINT "PK_98c6706876d42b14aa9ad151465" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_045b5a6fe09600c9e47d6db994" ON "loan_movements"  ("loan_id", "date", "id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "loans" ADD CONSTRAINT "FK_d135791c39e46e13ca4c2725fbb" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "loan_movements" ADD CONSTRAINT "FK_813cb46571187e7fa7a7dd685fd" FOREIGN KEY ("loan_id") REFERENCES "loans"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "loan_movements" DROP CONSTRAINT "FK_813cb46571187e7fa7a7dd685fd"`,
    );
    await queryRunner.query(
      `ALTER TABLE "loans" DROP CONSTRAINT "FK_d135791c39e46e13ca4c2725fbb"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_045b5a6fe09600c9e47d6db994"`,
    );
    await queryRunner.query(`DROP TABLE "loan_movements"`);
    await queryRunner.query(`DROP TYPE "public"."loan_movement_type"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_ea9b7d1ab477c13aeac4eca593"`,
    );
    await queryRunner.query(`DROP TABLE "loans"`);
    await queryRunner.query(`DROP TYPE "public"."loan_frequency"`);
    await queryRunner.query(`DROP TYPE "public"."interest_period"`);
  }
}
