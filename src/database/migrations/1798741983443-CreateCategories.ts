import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCategories1798741983443 implements MigrationInterface {
  name = 'CreateCategories1798741983443';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "categories" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "user_id" uuid NOT NULL, "type" "public"."transaction_type" NOT NULL, "name" character varying(50) COLLATE "es-x-icu" NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_categories_id_user_type" UNIQUE ("id", "user_id", "type"), CONSTRAINT "PK_24dbc6126a28ff948da33e97d3b" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_categories_user_type_name" ON "categories" ("user_id", "type", lower("name"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD "category_id" uuid`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_64222e764a0a2f799936c7ed38" ON "transactions"  ("user_id", "category_id", "date", "id") `,
    );
    await queryRunner.query(
      `ALTER TABLE "categories" ADD CONSTRAINT "FK_2296b7fe012d95646fa41921c8b" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD CONSTRAINT "FK_transactions_category" FOREIGN KEY ("category_id", "user_id", "type") REFERENCES "categories"("id","user_id","type") ON DELETE SET NULL ("category_id") ON UPDATE NO ACTION`,
    );
    // The accounts that already exist get what a new one starts with.
    await queryRunner.query(`
          INSERT INTO "categories" ("user_id", "type", "name")
          SELECT "users"."id", "defaults"."type"::"public"."transaction_type", "defaults"."name"
          FROM "users" CROSS JOIN (VALUES
            ('expense', 'Alimentación'),
            ('expense', 'Compras'),
            ('expense', 'Educación'),
            ('expense', 'Entretenimiento'),
            ('expense', 'Otros'),
            ('expense', 'Salud'),
            ('expense', 'Servicios'),
            ('expense', 'Transporte'),
            ('expense', 'Vivienda'),
            ('income', 'Negocio'),
            ('income', 'Otros'),
            ('income', 'Regalos'),
            ('income', 'Salario')
          ) AS "defaults" ("type", "name")
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP CONSTRAINT "FK_transactions_category"`,
    );
    await queryRunner.query(
      `ALTER TABLE "categories" DROP CONSTRAINT "FK_2296b7fe012d95646fa41921c8b"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_64222e764a0a2f799936c7ed38"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP COLUMN "category_id"`,
    );
    await queryRunner.query(`DROP TABLE "categories"`);
  }
}
