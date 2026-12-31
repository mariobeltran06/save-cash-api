import { ApiProperty } from '@nestjs/swagger';

/** Only documentation: Terminus builds the answer. */
export class LiveResponseDto {
  @ApiProperty({
    description: 'Resultado general de la comprobación',
    example: 'ok',
  })
  status!: string;

  @ApiProperty({
    description: 'Dependencias que responden, por nombre',
    type: 'object',
    additionalProperties: true,
    example: {},
  })
  info!: object;

  @ApiProperty({
    description: 'Dependencias que fallan; vacío en una respuesta 200',
    type: 'object',
    additionalProperties: true,
    example: {},
  })
  error!: object;

  @ApiProperty({
    description: 'Todas las dependencias comprobadas, por nombre',
    type: 'object',
    additionalProperties: true,
    example: {},
  })
  details!: object;
}

const DATABASE_UP = { database: { status: 'up', responseTime: 1 } };

export class ReadyResponseDto extends LiveResponseDto {
  @ApiProperty({ example: DATABASE_UP })
  declare info: object;

  @ApiProperty({ example: DATABASE_UP })
  declare details: object;
}
