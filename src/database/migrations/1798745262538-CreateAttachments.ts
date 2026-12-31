import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAttachments1798745262538 implements MigrationInterface {
  name = 'CreateAttachments1798745262538';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "attachments" ("key" character varying(100) NOT NULL, "transaction_id" uuid, "loan_movement_id" uuid, "name" character varying(255) NOT NULL, "content_type" character varying(50) NOT NULL, "size" integer NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "REL_57d149bdf1200d26c13519d9cc" UNIQUE ("transaction_id"), CONSTRAINT "REL_2e21ce0cb5e0fa81b68907c64a" UNIQUE ("loan_movement_id"), CONSTRAINT "CHK_attachments_one_owner" CHECK (num_nonnulls("transaction_id", "loan_movement_id") <= 1), CONSTRAINT "PK_7dbf8f5cc31421f1447a25a3cc4" PRIMARY KEY ("key"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_attachments_ownerless" ON "attachments"  ("key") WHERE "transaction_id" IS NULL AND "loan_movement_id" IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "attachments" ADD CONSTRAINT "FK_57d149bdf1200d26c13519d9ccf" FOREIGN KEY ("transaction_id") REFERENCES "transactions"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "attachments" ADD CONSTRAINT "FK_2e21ce0cb5e0fa81b68907c64a2" FOREIGN KEY ("loan_movement_id") REFERENCES "loan_movements"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "attachments" DROP CONSTRAINT "FK_2e21ce0cb5e0fa81b68907c64a2"`,
    );
    await queryRunner.query(
      `ALTER TABLE "attachments" DROP CONSTRAINT "FK_57d149bdf1200d26c13519d9ccf"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_attachments_ownerless"`);
    await queryRunner.query(`DROP TABLE "attachments"`);
  }
}
