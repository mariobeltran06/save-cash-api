import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePawns1798766295749 implements MigrationInterface {
  name = 'CreatePawns1798766295749';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."pawn_status" AS ENUM('active', 'redeemed', 'forfeited')`,
    );
    await queryRunner.query(
      `CREATE TABLE "pawns" ("id" uuid NOT NULL, "user_id" uuid NOT NULL, "item" character varying(100) NOT NULL, "pawn_shop" character varying(100), "amount" numeric(12,2) NOT NULL, "interest_rate" numeric(5,2) NOT NULL DEFAULT '0', "date" date NOT NULL, "due_date" date NOT NULL, "status" "public"."pawn_status" NOT NULL DEFAULT 'active', "closed_on" date, "closed_at" TIMESTAMP WITH TIME ZONE, "affects_balance" boolean NOT NULL DEFAULT true, "description" character varying(200), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_pawns_closed" CHECK (num_nonnulls("closed_on", "closed_at") = CASE "status" WHEN 'active' THEN 0 ELSE 2 END), CONSTRAINT "CHK_pawns_due_date_after_date" CHECK ("due_date" >= "date"), CONSTRAINT "CHK_pawns_amount_positive" CHECK ("amount" > 0), CONSTRAINT "PK_6b1bc777bf678ae63de27e6b54d" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_562dedbbf092f104dd80c56547" ON "pawns"  ("user_id", "date", "id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "pawn_payments" ("id" uuid NOT NULL, "pawn_id" uuid NOT NULL, "is_redemption" boolean NOT NULL DEFAULT false, "amount" numeric(20,2) NOT NULL, "date" date NOT NULL, "description" character varying(200), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_pawn_payments_amount_positive" CHECK ("amount" > 0), CONSTRAINT "PK_497cd1daedf929ffcaf9000b960" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_b68f8c0d74a88e272253e03c64" ON "pawn_payments"  ("pawn_id", "date", "id") `,
    );
    await queryRunner.query(`ALTER TABLE "transactions" ADD "pawn_id" uuid`);
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD CONSTRAINT "UQ_a0b04f3b0fa2568a4ac788c1ccb" UNIQUE ("pawn_id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "attachments" ADD "pawn_payment_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "attachments" ADD CONSTRAINT "UQ_eed905d8cda78755ffdc7d05eb3" UNIQUE ("pawn_payment_id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "pawns" ADD CONSTRAINT "FK_c4230eaa3a3309696a6de5c5dea" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "pawn_payments" ADD CONSTRAINT "FK_cd092c5e23e5a22b23093128714" FOREIGN KEY ("pawn_id") REFERENCES "pawns"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD CONSTRAINT "FK_a0b04f3b0fa2568a4ac788c1ccb" FOREIGN KEY ("pawn_id") REFERENCES "pawns"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "attachments" ADD CONSTRAINT "FK_eed905d8cda78755ffdc7d05eb3" FOREIGN KEY ("pawn_payment_id") REFERENCES "pawn_payments"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "attachments" DROP CONSTRAINT "FK_eed905d8cda78755ffdc7d05eb3"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP CONSTRAINT "FK_a0b04f3b0fa2568a4ac788c1ccb"`,
    );
    await queryRunner.query(
      `ALTER TABLE "pawn_payments" DROP CONSTRAINT "FK_cd092c5e23e5a22b23093128714"`,
    );
    await queryRunner.query(
      `ALTER TABLE "pawns" DROP CONSTRAINT "FK_c4230eaa3a3309696a6de5c5dea"`,
    );
    await queryRunner.query(
      `ALTER TABLE "attachments" DROP CONSTRAINT "UQ_eed905d8cda78755ffdc7d05eb3"`,
    );
    await queryRunner.query(
      `ALTER TABLE "attachments" DROP COLUMN "pawn_payment_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP CONSTRAINT "UQ_a0b04f3b0fa2568a4ac788c1ccb"`,
    );
    await queryRunner.query(`ALTER TABLE "transactions" DROP COLUMN "pawn_id"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_b68f8c0d74a88e272253e03c64"`,
    );
    await queryRunner.query(`DROP TABLE "pawn_payments"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_562dedbbf092f104dd80c56547"`,
    );
    await queryRunner.query(`DROP TABLE "pawns"`);
    await queryRunner.query(`DROP TYPE "public"."pawn_status"`);
  }
}
