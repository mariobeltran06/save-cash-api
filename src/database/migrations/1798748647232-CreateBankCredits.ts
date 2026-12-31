import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The entities that the SSF supervises and the IGD covers, plus the BFA, which
 * has the guarantee of the State. Seen on 2026-12-31 in ssf.gob.sv and igd.gob.sv.
 */
const BANKS = [
  ['banco-abank', 'Banco ABANK', 'bank'],
  ['banco-agricola', 'Banco Agrícola', 'bank'],
  ['banco-apoyo-integral', 'Banco Apoyo Integral', 'bank'],
  ['banco-atlantida', 'Banco Atlántida', 'bank'],
  ['banco-azul', 'Banco Azul', 'bank'],
  ['banco-cuscatlan', 'Banco Cuscatlán', 'bank'],
  ['banco-davivienda', 'Banco Davivienda Salvadoreño', 'bank'],
  ['bac', 'Banco de América Central (BAC)', 'bank'],
  ['banco-fomento-agropecuario', 'Banco de Fomento Agropecuario (BFA)', 'bank'],
  ['banco-hipotecario', 'Banco Hipotecario', 'bank'],
  ['banco-industrial', 'Banco Industrial', 'bank'],
  ['banco-promerica', 'Banco Promerica', 'bank'],
  ['citibank', 'Citibank, Sucursal El Salvador', 'bank'],
  ['bancovi', 'Banco Cooperativo Visionario (BANCOVI)', 'cooperative'],
  ['bts', 'Banco de los Trabajadores Salvadoreños (BTS)', 'cooperative'],
  ['banco-izalqueno', 'Banco Izalqueño de los Trabajadores', 'cooperative'],
  ['comedica', 'COMEDICA', 'cooperative'],
  ['multi-inversiones-mi-banco', 'Multi Inversiones Mi Banco', 'cooperative'],
  [
    'primer-banco-trabajadores',
    'Primer Banco de los Trabajadores',
    'cooperative',
  ],
  ['credicomer', 'CREDICOMER', 'savings_and_loan'],
  ['lafise', 'LAFISE', 'savings_and_loan'],
  ['multimoney', 'Multimoney', 'savings_and_loan'],
  ['optima', 'Óptima', 'savings_and_loan'],
  // The rest of the FEDECRÉDITO system, from its annual report of 2024.
  [
    'banco-cooperacion-financiera',
    'Banco de Cooperación Financiera de los Trabajadores',
    'cooperative',
  ],
  [
    'banco-trabajadores-san-miguel',
    'Banco de los Trabajadores de San Miguel',
    'cooperative',
  ],
  [
    'primer-banco-trabajadores-santa-ana',
    'Primer Banco de los Trabajadores de Santa Ana',
    'cooperative',
  ],
  ['caja-credito-acajutla', 'Caja de Crédito de Acajutla', 'credit_union'],
  ['caja-credito-aguilares', 'Caja de Crédito de Aguilares', 'credit_union'],
  ['caja-credito-ahuachapan', 'Caja de Crédito de Ahuachapán', 'credit_union'],
  ['caja-credito-armenia', 'Caja de Crédito de Armenia', 'credit_union'],
  ['caja-credito-atiquizaya', 'Caja de Crédito de Atiquizaya', 'credit_union'],
  ['caja-credito-berlin', 'Caja de Crédito de Berlín', 'credit_union'],
  [
    'caja-credito-candelaria-de-la-frontera',
    'Caja de Crédito de Candelaria de la Frontera',
    'credit_union',
  ],
  [
    'caja-credito-chalatenango',
    'Caja de Crédito de Chalatenango',
    'credit_union',
  ],
  ['caja-credito-chalchuapa', 'Caja de Crédito de Chalchuapa', 'credit_union'],
  [
    'caja-credito-ciudad-arce',
    'Caja de Crédito de Ciudad Arce',
    'credit_union',
  ],
  [
    'caja-credito-ciudad-barrios',
    'Caja de Crédito de Ciudad Barrios',
    'credit_union',
  ],
  [
    'caja-credito-cojutepeque',
    'Caja de Crédito de Cojutepeque',
    'credit_union',
  ],
  [
    'caja-credito-concepcion-batres',
    'Caja de Crédito de Concepción Batres',
    'credit_union',
  ],
  ['caja-credito-ilobasco', 'Caja de Crédito de Ilobasco', 'credit_union'],
  ['caja-credito-izalco', 'Caja de Crédito de Izalco', 'credit_union'],
  ['caja-credito-jocoro', 'Caja de Crédito de Jocoro', 'credit_union'],
  ['caja-credito-juayua', 'Caja de Crédito de Juayúa', 'credit_union'],
  ['caja-credito-jucuapa', 'Caja de Crédito de Jucuapa', 'credit_union'],
  [
    'caja-credito-la-libertad',
    'Caja de Crédito de La Libertad',
    'credit_union',
  ],
  ['caja-credito-la-union', 'Caja de Crédito de La Unión', 'credit_union'],
  [
    'caja-credito-metropolitana',
    'Caja de Crédito Metropolitana',
    'credit_union',
  ],
  [
    'caja-credito-nueva-concepcion',
    'Caja de Crédito de Nueva Concepción',
    'credit_union',
  ],
  ['caja-credito-olocuilta', 'Caja de Crédito de Olocuilta', 'credit_union'],
  [
    'caja-credito-quezaltepeque',
    'Caja de Crédito de Quezaltepeque',
    'credit_union',
  ],
  [
    'caja-credito-san-agustin',
    'Caja de Crédito de San Agustín',
    'credit_union',
  ],
  ['caja-credito-san-alejo', 'Caja de Crédito de San Alejo', 'credit_union'],
  [
    'caja-credito-san-francisco-gotera',
    'Caja de Crédito de San Francisco Gotera',
    'credit_union',
  ],
  [
    'caja-credito-san-ignacio',
    'Caja de Crédito de San Ignacio',
    'credit_union',
  ],
  [
    'caja-credito-san-juan-opico',
    'Caja de Crédito de San Juan Opico',
    'credit_union',
  ],
  ['caja-credito-san-martin', 'Caja de Crédito de San Martín', 'credit_union'],
  ['caja-credito-san-miguel', 'Caja de Crédito de San Miguel', 'credit_union'],
  [
    'caja-credito-san-pedro-nonualco',
    'Caja de Crédito de San Pedro Nonualco',
    'credit_union',
  ],
  [
    'caja-credito-san-salvador',
    'Caja de Crédito de San Salvador',
    'credit_union',
  ],
  [
    'caja-credito-san-sebastian',
    'Caja de Crédito de San Sebastián',
    'credit_union',
  ],
  [
    'caja-credito-san-vicente',
    'Caja de Crédito de San Vicente',
    'credit_union',
  ],
  ['caja-credito-santa-ana', 'Caja de Crédito de Santa Ana', 'credit_union'],
  [
    'caja-credito-santa-rosa-de-lima',
    'Caja de Crédito de Santa Rosa de Lima',
    'credit_union',
  ],
  [
    'caja-credito-santiago-de-maria',
    'Caja de Crédito de Santiago de María',
    'credit_union',
  ],
  [
    'caja-credito-santiago-nonualco',
    'Caja de Crédito de Santiago Nonualco',
    'credit_union',
  ],
  [
    'caja-credito-sensuntepeque',
    'Caja de Crédito de Sensuntepeque',
    'credit_union',
  ],
  ['caja-credito-sonsonate', 'Caja de Crédito de Sonsonate', 'credit_union'],
  ['caja-credito-soyapango', 'Caja de Crédito de Soyapango', 'credit_union'],
  ['caja-credito-suchitoto', 'Caja de Crédito de Suchitoto', 'credit_union'],
  ['caja-credito-tenancingo', 'Caja de Crédito de Tenancingo', 'credit_union'],
  [
    'caja-credito-tonacatepeque',
    'Caja de Crédito de Tonacatepeque',
    'credit_union',
  ],
  ['caja-credito-usulutan', 'Caja de Crédito de Usulután', 'credit_union'],
  [
    'caja-credito-zacatecoluca',
    'Caja de Crédito de Zacatecoluca',
    'credit_union',
  ],
];

export class CreateBankCredits1798748647232 implements MigrationInterface {
  name = 'CreateBankCredits1798748647232';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."bank_type" AS ENUM('bank', 'cooperative', 'savings_and_loan', 'credit_union')`,
    );
    await queryRunner.query(
      `CREATE TABLE "banks" ("id" character varying(50) NOT NULL, "name" character varying(100) NOT NULL, "type" "public"."bank_type" NOT NULL, CONSTRAINT "PK_3975b5f684ec241e3901db62d77" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `INSERT INTO "banks" ("id", "name", "type") SELECT * FROM UNNEST($1::varchar[], $2::varchar[], $3::bank_type[])`,
      [0, 1, 2].map((column) => BANKS.map((bank) => bank[column])),
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_a430c6527f9a19f062a49370af" ON "banks"  ("name", "id") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."credit_term_unit" AS ENUM('months', 'years')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."extra_payment_effect" AS ENUM('shorter_term', 'lower_installment')`,
    );
    await queryRunner.query(
      `CREATE TABLE "bank_credits" ("id" uuid NOT NULL, "user_id" uuid NOT NULL, "bank_id" character varying(50) NOT NULL, "amount" numeric(12,2) NOT NULL, "interest_rate" numeric(5,2) NOT NULL, "late_interest_rate" numeric(5,2) NOT NULL DEFAULT '0', "term" smallint NOT NULL, "term_unit" "public"."credit_term_unit" NOT NULL DEFAULT 'months', "installment_amount" numeric(12,2), "insurance_amount" numeric(12,2) NOT NULL DEFAULT '0', "paid_amount" numeric(20,2) NOT NULL DEFAULT '0', "prepayments" jsonb NOT NULL DEFAULT '[]', "insurance_paid" numeric(20,2) NOT NULL DEFAULT '0', "late_interest_paid" numeric(20,2) NOT NULL DEFAULT '0', "interest_amount" numeric(20,2) NOT NULL DEFAULT '0', "remaining_principal" numeric(20,2) NOT NULL, "remaining_interest" numeric(20,2) NOT NULL DEFAULT '0', "remaining_late_interest" numeric(20,2) NOT NULL DEFAULT '0', "settled_on" date NOT NULL, "date" date NOT NULL, "first_payment_date" date NOT NULL, "principal_payment_days" smallint array NOT NULL DEFAULT '{}', "extra_payment_effect" "public"."extra_payment_effect" NOT NULL DEFAULT 'shorter_term', "affects_balance" boolean NOT NULL DEFAULT true, "description" character varying(200), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_bank_credits_first_payment_after_date" CHECK ("first_payment_date" >= "date"), CONSTRAINT "CHK_bank_credits_balance_not_negative" CHECK (LEAST("remaining_principal", "remaining_interest", "remaining_late_interest") >= 0), CONSTRAINT "CHK_bank_credits_insurance" CHECK ("insurance_amount" >= 0 AND ("installment_amount" IS NULL OR "insurance_amount" < "installment_amount")), CONSTRAINT "CHK_bank_credits_term" CHECK ("term" * CASE "term_unit" WHEN 'years' THEN 12 ELSE 1 END BETWEEN 1 AND 480), CONSTRAINT "CHK_bank_credits_amount_positive" CHECK ("amount" > 0), CONSTRAINT "PK_3c0239620708361df7d74e5aa32" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_30e724f9cb3466d1d8ce2ac6fb" ON "bank_credits"  ("user_id", "date", "id") `,
    );
    await queryRunner.query(
      `CREATE TABLE "bank_credit_payments" ("id" uuid NOT NULL, "credit_id" uuid NOT NULL, "amount" numeric(20,2) NOT NULL, "principal_amount" numeric(12,2) NOT NULL DEFAULT '0', "insurance_amount" numeric(12,2) NOT NULL DEFAULT '0', "late_interest_amount" numeric(12,2), "date" date NOT NULL, "description" character varying(200), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_bank_credit_payments_parts" CHECK (LEAST("principal_amount", "insurance_amount", "late_interest_amount") >= 0 AND "principal_amount" + "insurance_amount" + COALESCE("late_interest_amount", 0) <= "amount"), CONSTRAINT "CHK_bank_credit_payments_amount_positive" CHECK ("amount" > 0), CONSTRAINT "PK_bbe80d2ce0d718fe0c81df97597" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_ca3c8732c363fdf892eda1c512" ON "bank_credit_payments"  ("credit_id", "date", "id") `,
    );
    // TypeORM doesn't see that these two changed.
    await queryRunner.query(
      `ALTER TABLE "attachments" DROP CONSTRAINT "CHK_attachments_one_owner"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_attachments_ownerless"`);
    await queryRunner.query(
      `ALTER TABLE "attachments" ADD "bank_credit_payment_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "attachments" ADD CONSTRAINT "CHK_attachments_one_owner" CHECK (num_nonnulls("transaction_id", "loan_movement_id", "bank_credit_payment_id") <= 1)`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_attachments_ownerless" ON "attachments" ("key") WHERE "transaction_id" IS NULL AND "loan_movement_id" IS NULL AND "bank_credit_payment_id" IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "attachments" ADD CONSTRAINT "UQ_155168b414ed58d268ff6541d9a" UNIQUE ("bank_credit_payment_id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credits" ADD CONSTRAINT "FK_b6694fd814d592a73156c7ce47a" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credits" ADD CONSTRAINT "FK_bank_credits_bank" FOREIGN KEY ("bank_id") REFERENCES "banks"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credit_payments" ADD CONSTRAINT "FK_ee42fab90ffbac1400bf57945c6" FOREIGN KEY ("credit_id") REFERENCES "bank_credits"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "attachments" ADD CONSTRAINT "FK_155168b414ed58d268ff6541d9a" FOREIGN KEY ("bank_credit_payment_id") REFERENCES "bank_credit_payments"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "attachments" DROP CONSTRAINT "FK_155168b414ed58d268ff6541d9a"`,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credit_payments" DROP CONSTRAINT "FK_ee42fab90ffbac1400bf57945c6"`,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credits" DROP CONSTRAINT "FK_bank_credits_bank"`,
    );
    await queryRunner.query(
      `ALTER TABLE "bank_credits" DROP CONSTRAINT "FK_b6694fd814d592a73156c7ce47a"`,
    );
    await queryRunner.query(
      `ALTER TABLE "attachments" DROP CONSTRAINT "UQ_155168b414ed58d268ff6541d9a"`,
    );
    await queryRunner.query(
      `ALTER TABLE "attachments" DROP CONSTRAINT "CHK_attachments_one_owner"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_attachments_ownerless"`);
    await queryRunner.query(
      `ALTER TABLE "attachments" DROP COLUMN "bank_credit_payment_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "attachments" ADD CONSTRAINT "CHK_attachments_one_owner" CHECK (num_nonnulls("transaction_id", "loan_movement_id") <= 1)`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_attachments_ownerless" ON "attachments" ("key") WHERE "transaction_id" IS NULL AND "loan_movement_id" IS NULL`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_ca3c8732c363fdf892eda1c512"`,
    );
    await queryRunner.query(`DROP TABLE "bank_credit_payments"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_30e724f9cb3466d1d8ce2ac6fb"`,
    );
    await queryRunner.query(`DROP TABLE "bank_credits"`);
    await queryRunner.query(`DROP TYPE "public"."extra_payment_effect"`);
    await queryRunner.query(`DROP TYPE "public"."credit_term_unit"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_a430c6527f9a19f062a49370af"`,
    );
    await queryRunner.query(`DROP TABLE "banks"`);
    await queryRunner.query(`DROP TYPE "public"."bank_type"`);
  }
}
