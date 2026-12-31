import { PickType } from '@nestjs/swagger';
import { CreateCategoryDto } from './create-category.dto.js';

export class UpdateCategoryDto extends PickType(CreateCategoryDto, ['name']) {}
