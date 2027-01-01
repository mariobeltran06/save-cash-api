import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';
import { PageQueryDto } from '../../common/pagination/page-query.dto.js';
import { PawnStatus } from '../pawn-status.js';

export class ListPawnsQueryDto extends PageQueryDto {
  @ApiPropertyOptional({
    description:
      'Solo los que siguen empeñados (`active`), los recuperados (`redeemed`) o los no recuperados (`forfeited`). Sin él llegan todos',
    enum: PawnStatus,
    enumName: 'PawnStatus',
  })
  @IsOptional()
  @IsEnum(PawnStatus)
  status?: PawnStatus;
}
