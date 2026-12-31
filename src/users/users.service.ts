import { ConflictException, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { Category } from '../categories/category.entity.js';
import { defaultCategories } from '../categories/default-categories.js';
import { User } from './user.entity.js';

const UNIQUE_VIOLATION = '23505';

export interface NewUser {
  name: string;
  email: string;
  passwordHash: string;
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  findById(id: string): Promise<User | null> {
    return this.users.findOneBy({ id });
  }

  /** The user with its password hash, only for checking a sign-in. */
  findCredentials(email: string): Promise<User | null> {
    return this.users
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.email = :email', { email })
      .getOne();
  }

  /** Creates the user together with its first categories. */
  async create(user: NewUser): Promise<User> {
    try {
      return await this.users.manager.transaction(async (manager) => {
        const created = await manager.save(manager.create(User, user));
        await manager.insert(Category, defaultCategories(created.id));
        return created;
      });
    } catch (error) {
      // The unique constraint decides, so two simultaneous sign-ups can't both pass.
      if (
        error instanceof QueryFailedError &&
        (error.driverError as { code?: string }).code === UNIQUE_VIOLATION
      ) {
        throw new ConflictException('Email already registered');
      }
      throw error;
    }
  }

  async updatePasswordHash(id: string, passwordHash: string): Promise<void> {
    await this.users.update({ id }, { passwordHash });
  }
}
