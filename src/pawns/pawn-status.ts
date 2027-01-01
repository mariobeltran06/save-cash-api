export enum PawnStatus {
  /** The pawnshop still has the item, and the user can get it back. */
  Active = 'active',
  /** The user paid and got the item back. */
  Redeemed = 'redeemed',
  /** The user won't get it back, so the money is an income. */
  Forfeited = 'forfeited',
}
