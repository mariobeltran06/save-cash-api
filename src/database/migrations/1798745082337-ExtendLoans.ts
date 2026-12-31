import { MigrationInterface, QueryRunner } from 'typeorm';

export class ExtendLoans1798745082337 implements MigrationInterface {
  name = 'ExtendLoans1798745082337';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."loan_direction" AS ENUM('borrowed', 'lent')`,
    );
    await queryRunner.query(
      `ALTER TABLE "loans" ADD "direction" "public"."loan_direction"`,
    );
    await queryRunner.query(
      `ALTER TABLE "loans" ADD "email" character varying(254)`,
    );
    await queryRunner.query(
      `ALTER TABLE "loans" ADD "first_name" character varying(100)`,
    );
    await queryRunner.query(
      `ALTER TABLE "loans" ADD "last_name" character varying(100)`,
    );
    await queryRunner.query(
      `ALTER TABLE "loans" ADD "relationship" character varying(50)`,
    );
    await queryRunner.query(
      `ALTER TABLE "loans" ADD "prepaid_principal" numeric(20,2) NOT NULL DEFAULT '0'`,
    );
    await queryRunner.query(
      `ALTER TABLE "loans" ADD "remaining_principal" numeric(20,2)`,
    );
    await queryRunner.query(
      `ALTER TABLE "loan_movements" ADD "principal_amount" numeric(12,2) NOT NULL DEFAULT '0'`,
    );
    // Until now a loan was always received, and its person was a single text.
    // The next change to a loan works out its exact principal.
    await queryRunner.query(
      `UPDATE "loans" SET
         "direction" = 'borrowed',
         "first_name" = split_part("person", ' ', 1),
         "last_name" = ltrim(substr("person", length(split_part("person", ' ', 1)) + 1)),
         "remaining_principal" = LEAST("amount" + "added_amount", "amount" + "added_amount" + "interest_amount" - "paid_amount")`,
    );
    await queryRunner.query(
      `ALTER TABLE "loans" ALTER COLUMN "direction" SET NOT NULL, ALTER COLUMN "remaining_principal" SET NOT NULL, DROP COLUMN "person"`,
    );
    await queryRunner.query(
      `ALTER TABLE "loans" ADD CONSTRAINT "CHK_loans_counterparty" CHECK (num_nonnulls("email", "first_name") = 1 AND num_nonnulls("first_name", "last_name") <> 1)`,
    );
    await queryRunner.query(
      `ALTER TABLE "loan_movements" ADD CONSTRAINT "CHK_loan_movements_principal" CHECK ("principal_amount" BETWEEN 0 AND CASE "type" WHEN 'payment' THEN "amount" ELSE 0 END)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "loan_movements" DROP CONSTRAINT "CHK_loan_movements_principal"`,
    );
    await queryRunner.query(
      `ALTER TABLE "loans" DROP CONSTRAINT "CHK_loans_counterparty"`,
    );
    // The previous version can't tell a given loan from a received one.
    await queryRunner.query(`DELETE FROM "loans" WHERE "direction" = 'lent'`);
    await queryRunner.query(
      `ALTER TABLE "loans" ADD "person" character varying(100)`,
    );
    await queryRunner.query(
      `UPDATE "loans" SET "person" = left(COALESCE("email", rtrim("first_name" || ' ' || "last_name")), 100)`,
    );
    await queryRunner.query(
      `ALTER TABLE "loans" ALTER COLUMN "person" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "loan_movements" DROP COLUMN "principal_amount"`,
    );
    await queryRunner.query(
      `ALTER TABLE "loans" DROP COLUMN "remaining_principal"`,
    );
    await queryRunner.query(
      `ALTER TABLE "loans" DROP COLUMN "prepaid_principal"`,
    );
    await queryRunner.query(`ALTER TABLE "loans" DROP COLUMN "relationship"`);
    await queryRunner.query(`ALTER TABLE "loans" DROP COLUMN "last_name"`);
    await queryRunner.query(`ALTER TABLE "loans" DROP COLUMN "first_name"`);
    await queryRunner.query(`ALTER TABLE "loans" DROP COLUMN "email"`);
    await queryRunner.query(`ALTER TABLE "loans" DROP COLUMN "direction"`);
    await queryRunner.query(`DROP TYPE "public"."loan_direction"`);
  }
}
