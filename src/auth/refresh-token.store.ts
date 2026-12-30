import {
  AuthenticationStorage,
  RefreshTokenRecord,
  RefreshTokenStore,
} from '@nestjs/authentication';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import {
  DataSource,
  IsNull,
  LessThanOrEqual,
  QueryDeepPartialEntity,
} from 'typeorm';
import { RefreshTokenFamily } from './refresh-token-family.entity.js';
import { RefreshToken } from './refresh-token.entity.js';

/** Keeps refresh tokens in PostgreSQL, shared by every API instance. */
@Injectable()
export class PostgresRefreshTokenStore implements RefreshTokenStore {
  constructor(
    @InjectDataSource() private readonly database: DataSource,
    storage: AuthenticationStorage,
  ) {
    storage.registerSource({ refreshTokens: this });
  }

  async getRefreshToken(id: string): Promise<RefreshTokenRecord | undefined> {
    const token = await this.database.getRepository(RefreshToken).findOne({
      where: { id },
      relations: { family: true },
    });
    if (!token) return undefined;

    return {
      id: token.id,
      familyId: token.familyId,
      userId: token.family.userId,
      createdAt: token.createdAt,
      expiresAt: token.expiresAt,
      familyExpiresAt: token.family.expiresAt,
      ...(token.usedAt && { usedAt: token.usedAt }),
      ...(token.claims && { claims: token.claims }),
    };
  }

  async saveRefreshToken(record: RefreshTokenRecord): Promise<void> {
    await this.database.transaction(async (manager) => {
      const families = manager.getRepository(RefreshTokenFamily);
      // The user's expired sign-ins, and with them their tokens.
      await families.delete({
        userId: record.userId,
        expiresAt: LessThanOrEqual(record.createdAt),
      });
      // A renewed token finds its family there, and must not undo its revocation.
      await families
        .createQueryBuilder()
        .insert()
        .values({
          id: record.familyId,
          userId: record.userId,
          expiresAt: record.familyExpiresAt,
        })
        .orIgnore()
        .execute();
      await manager.getRepository(RefreshToken).insert({
        id: record.id,
        familyId: record.familyId,
        createdAt: record.createdAt,
        expiresAt: record.expiresAt,
        usedAt: record.usedAt ?? null,
        claims: (record.claims ??
          null) as QueryDeepPartialEntity<RefreshToken>['claims'],
      });
    });
  }

  async markRefreshTokenUsed(id: string, at: Date): Promise<boolean> {
    // One conditional write: of several simultaneous uses, only one wins.
    const { affected } = await this.database
      .getRepository(RefreshToken)
      .update({ id, usedAt: IsNull() }, { usedAt: at });
    return affected === 1;
  }

  async revokeRefreshTokenFamily(familyId: string): Promise<void> {
    await this.revoke({ id: familyId });
  }

  isRefreshTokenFamilyRevoked(familyId: string): Promise<boolean> {
    return this.database
      .getRepository(RefreshTokenFamily)
      .createQueryBuilder('family')
      .where('family.id = :familyId', { familyId })
      .andWhere('family.revokedAt IS NOT NULL')
      .getExists();
  }

  async revokeUserRefreshTokens(userId: string): Promise<void> {
    await this.revoke({ userId });
  }

  private async revoke(
    where: { id: string } | { userId: string },
  ): Promise<void> {
    await this.database
      .getRepository(RefreshTokenFamily)
      .update({ ...where, revokedAt: IsNull() }, { revokedAt: new Date() });
  }
}
