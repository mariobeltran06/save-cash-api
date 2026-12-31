import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { violates } from '../common/database-error.js';
import { Page } from '../common/pagination/page.js';
import { paginate } from '../common/pagination/paginate.js';
import { Category, CATEGORY_NAME_INDEX } from './category.entity.js';
import { CreateCategoryDto } from './dto/create-category.dto.js';
import { ListCategoriesQueryDto } from './dto/list-categories-query.dto.js';
import { UpdateCategoryDto } from './dto/update-category.dto.js';

export const categoryNotFound = (): NotFoundException =>
  new NotFoundException('Category not found');

/** Every query carries the owner, so nobody reaches someone else's rows. */
@Injectable()
export class CategoriesService {
  constructor(
    @InjectRepository(Category)
    private readonly categories: Repository<Category>,
  ) {}

  async create(
    userId: string,
    { type, name }: CreateCategoryDto,
  ): Promise<Category> {
    return this.categories
      .save(this.categories.create({ userId, type, name }))
      .catch(rejectTakenName);
  }

  list(
    userId: string,
    { type, ...page }: ListCategoriesQueryDto,
  ): Promise<Page<Category>> {
    const query = this.categories
      .createQueryBuilder('category')
      .where('category.userId = :userId', { userId });
    if (type) query.andWhere('category.type = :type', { type });
    return paginate(query, page, 'name', 'ASC');
  }

  async get(userId: string, id: string): Promise<Category> {
    const category = await this.categories.findOneBy({ id, userId });
    if (!category) throw categoryNotFound();
    return category;
  }

  async update(
    userId: string,
    id: string,
    { name }: UpdateCategoryDto,
  ): Promise<Category> {
    await this.categories
      .update({ id, userId }, { name })
      .catch(rejectTakenName);
    return this.get(userId, id);
  }

  /** The foreign key leaves its transactions without a category. */
  async delete(userId: string, id: string): Promise<void> {
    const { affected } = await this.categories.delete({ id, userId });
    if (!affected) throw categoryNotFound();
  }
}

function rejectTakenName(error: unknown): never {
  if (violates(error, CATEGORY_NAME_INDEX)) {
    throw new ConflictException('Category already exists');
  }
  throw error;
}
