import { BadRequestException } from '@nestjs/common';

/**
 * For SQL: what each card received (positive) or spent (negative) of each
 * reward, as `card_id`, `user_id`, `reward` and `signed`. Cashback can pay the
 * card itself too.
 */
export const REWARD_EVENTS = `(
  SELECT "credit_card_id" AS "card_id", "user_id",
         "payment_method"::text AS "reward",
         CASE "type" WHEN 'income' THEN 1 ELSE -1 END
           * COALESCE("points", "amount") AS "signed"
  FROM "transactions"
  WHERE "payment_method" IN ('cashback', 'points', 'miles')
  UNION ALL
  SELECT "card_id", "user_id", 'cashback', -"amount"
  FROM "credit_card_payments"
  JOIN "credit_cards" ON "credit_cards"."id" = "card_id"
  WHERE "payment_method" = 'cashback'
)`;

export const rewardsExceeded = (): BadRequestException =>
  new BadRequestException('More rewards were spent than received', {
    errorCode: 'REWARDS_EXCEEDED',
  });
