import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSavingsGoals1798769135618 implements MigrationInterface {
  name = 'AddSavingsGoals1798769135618';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "savings_accounts" DROP CONSTRAINT "CHK_savings_accounts_goal_positive"`,
    );
    await queryRunner.query(
      `CREATE TABLE "savings_goals" ("id" uuid NOT NULL, "account_id" uuid NOT NULL, "name" character varying(50) NOT NULL, "amount" numeric(12,2) NOT NULL, "target_date" date, "completed_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_savings_goals_amount_positive" CHECK ("amount" > 0), CONSTRAINT "PK_4f1e133521cfbf2b4252bd8f09d" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_9cc2bfe22f3fefc01e060b238f" ON "savings_goals"  ("account_id", "created_at", "id") `,
    );
    // The only goal that an account had. It takes the id of the account, which
    // is older than the ids of the goals to come, as a UUID v7 should be.
    await queryRunner.query(
      `INSERT INTO "savings_goals" ("id", "account_id", "name", "amount", "created_at") SELECT "id", "id", 'Meta de ahorro', "goal_amount", "created_at" FROM "savings_accounts" WHERE "goal_amount" IS NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_accounts" DROP COLUMN "goal_amount"`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_goals" ADD CONSTRAINT "FK_5941a3f79c2489fb3f5a253be7c" FOREIGN KEY ("account_id") REFERENCES "savings_accounts"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "savings_goals" DROP CONSTRAINT "FK_5941a3f79c2489fb3f5a253be7c"`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_accounts" ADD "goal_amount" numeric(12,2)`,
    );
    // There is only room for one: the first that is still active.
    await queryRunner.query(
      `UPDATE "savings_accounts" "account" SET "goal_amount" = (SELECT "amount" FROM "savings_goals" WHERE "account_id" = "account"."id" AND "completed_at" IS NULL ORDER BY "target_date" NULLS LAST, "id" LIMIT 1)`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_9cc2bfe22f3fefc01e060b238f"`,
    );
    await queryRunner.query(`DROP TABLE "savings_goals"`);
    await queryRunner.query(
      `ALTER TABLE "savings_accounts" ADD CONSTRAINT "CHK_savings_accounts_goal_positive" CHECK ((goal_amount > (0)::numeric))`,
    );
  }
}
