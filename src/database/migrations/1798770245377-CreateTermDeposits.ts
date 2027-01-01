import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTermDeposits1798770245377 implements MigrationInterface {
  name = 'CreateTermDeposits1798770245377';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."deposit_interest_payment" AS ENUM('at_maturity', 'monthly')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."deposit_term_unit" AS ENUM('days', 'months', 'years')`,
    );
    await queryRunner.query(
      `CREATE TABLE "term_deposits" ("id" uuid NOT NULL, "user_id" uuid NOT NULL, "bank_id" character varying(50) NOT NULL, "amount" numeric(12,2) NOT NULL, "interest_rate" numeric(5,2) NOT NULL, "interest_payment" "public"."deposit_interest_payment" NOT NULL DEFAULT 'at_maturity', "term" smallint NOT NULL, "term_unit" "public"."deposit_term_unit" NOT NULL DEFAULT 'days', "date" date NOT NULL, "due_date" date NOT NULL, "is_preexisting" boolean NOT NULL DEFAULT false, "withdrawn_on" date, "withdrawn_amount" numeric(20,2), "withdrawn_at" TIMESTAMP WITH TIME ZONE, "description" character varying(200), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_term_deposits_withdrawal" CHECK (num_nonnulls("withdrawn_on", "withdrawn_amount", "withdrawn_at") IN (0, 3) AND "withdrawn_on" >= "date" AND "withdrawn_amount" > 0), CONSTRAINT "CHK_term_deposits_due_date" CHECK ("term" > 0 AND "due_date" > "date"), CONSTRAINT "CHK_term_deposits_amount_positive" CHECK ("amount" > 0), CONSTRAINT "PK_ab1bc7175a9108e99d11580b1b4" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_01a22de0cd8cc2e944f26d356f" ON "term_deposits"  ("user_id", "date", "id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "term_deposits" ADD CONSTRAINT "FK_81c11fc60a963c55925f91c9855" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "term_deposits" ADD CONSTRAINT "FK_term_deposits_bank" FOREIGN KEY ("bank_id") REFERENCES "banks"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "term_deposits" DROP CONSTRAINT "FK_term_deposits_bank"`,
    );
    await queryRunner.query(
      `ALTER TABLE "term_deposits" DROP CONSTRAINT "FK_81c11fc60a963c55925f91c9855"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_01a22de0cd8cc2e944f26d356f"`,
    );
    await queryRunner.query(`DROP TABLE "term_deposits"`);
    await queryRunner.query(`DROP TYPE "public"."deposit_term_unit"`);
    await queryRunner.query(`DROP TYPE "public"."deposit_interest_payment"`);
  }
}
