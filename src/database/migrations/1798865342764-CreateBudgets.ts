import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateBudgets1798865342764 implements MigrationInterface {
  name = 'CreateBudgets1798865342764';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "budgets" ("category_id" uuid NOT NULL, "month" date NOT NULL, "amount" numeric(12,2), CONSTRAINT "CHK_budgets_month_first_day" CHECK (EXTRACT(DAY FROM "month") = 1), CONSTRAINT "CHK_budgets_amount_positive" CHECK ("amount" > 0), CONSTRAINT "PK_2ca523da5b7cc0385a44ef8701b" PRIMARY KEY ("category_id", "month"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "budgets" ADD CONSTRAINT "FK_4bb589bf6db49e8c1fd6af05f49" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "budgets" DROP CONSTRAINT "FK_4bb589bf6db49e8c1fd6af05f49"`,
    );
    await queryRunner.query(`DROP TABLE "budgets"`);
  }
}
