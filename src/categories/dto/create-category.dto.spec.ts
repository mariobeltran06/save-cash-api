import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateCategoryDto } from './create-category.dto.js';

const invalid = (name: unknown) => {
  const dto = plainToInstance(CreateCategoryDto, { type: 'expense', name });
  return validateSync(dto).map(({ property }) => property);
};

describe('CreateCategoryDto', () => {
  it('takes a name without the spaces around it', () => {
    const body = { type: 'expense', name: ' Casa ' };
    expect(plainToInstance(CreateCategoryDto, body).name).toBe('Casa');
    expect(invalid(' Casa ')).toEqual([]);
  });

  it.each([' ', 5, undefined])('rejects the name %j', (name) => {
    expect(invalid(name)).toEqual(['name']);
  });
});
