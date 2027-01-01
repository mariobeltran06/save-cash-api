import { MigrationInterface, QueryRunner } from 'typeorm';

export class LinkTermDeposits1798773292832 implements MigrationInterface {
  name = 'LinkTermDeposits1798773292832';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "term_deposits" ADD "renewed_from_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "term_deposits" ADD CONSTRAINT "UQ_00e61d5a2e6063f9bb0593cc4ea" UNIQUE ("renewed_from_id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" ADD "term_deposit_id" uuid`,
    );
    // By hand: TypeORM doesn't see that a check changes.
    await queryRunner.query(
      `ALTER TABLE "savings_movements" DROP CONSTRAINT "CHK_savings_movements_paid"`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" ADD CONSTRAINT "CHK_savings_movements_paid" CHECK (num_nonnulls("transaction_id", "loan_movement_id", "bank_credit_payment_id", "credit_card_payment_id", "pawn_payment_id", "term_deposit_id") <= CASE "type" WHEN 'withdrawal' THEN 1 ELSE 0 END)`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" ADD CONSTRAINT "UQ_4e1af1b49be1d9e815a8bdf94ba" UNIQUE ("term_deposit_id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "term_deposits" ADD CONSTRAINT "FK_00e61d5a2e6063f9bb0593cc4ea" FOREIGN KEY ("renewed_from_id") REFERENCES "term_deposits"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" ADD CONSTRAINT "FK_4e1af1b49be1d9e815a8bdf94ba" FOREIGN KEY ("term_deposit_id") REFERENCES "term_deposits"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "savings_movements" DROP CONSTRAINT "CHK_savings_movements_paid"`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" ADD CONSTRAINT "CHK_savings_movements_paid" CHECK (num_nonnulls("transaction_id", "loan_movement_id", "bank_credit_payment_id", "credit_card_payment_id", "pawn_payment_id") <= CASE "type" WHEN 'withdrawal' THEN 1 ELSE 0 END)`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" DROP CONSTRAINT "FK_4e1af1b49be1d9e815a8bdf94ba"`,
    );
    await queryRunner.query(
      `ALTER TABLE "term_deposits" DROP CONSTRAINT "FK_00e61d5a2e6063f9bb0593cc4ea"`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" DROP CONSTRAINT "UQ_4e1af1b49be1d9e815a8bdf94ba"`,
    );
    await queryRunner.query(
      `ALTER TABLE "savings_movements" DROP COLUMN "term_deposit_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "term_deposits" DROP CONSTRAINT "UQ_00e61d5a2e6063f9bb0593cc4ea"`,
    );
    await queryRunner.query(
      `ALTER TABLE "term_deposits" DROP COLUMN "renewed_from_id"`,
    );
  }
}
