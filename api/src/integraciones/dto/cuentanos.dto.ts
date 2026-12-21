import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsISO8601, IsString, Length } from 'class-validator';

export class LlaveCuentanosDto {
  @ApiProperty({ format: 'uuid' })
  sucursalId!: string;

  @ApiProperty({
    example: 'ycq_3q2-7wXz...',
    description:
      'La llave en claro. Se muestra SÓLO en esta respuesta: en la base queda su hash. ' +
      'Se pega en Cuéntanos (Puntos → Premios y configuración → Conexión con SoftRestaurant).',
  })
  llave!: string;
}

export class CuentasMesaQueryDto {
  @ApiProperty({ example: '15', description: 'Mesa tal como la escribió el mesero (o la del QR).' })
  @IsString()
  @Length(1, 40)
  mesa!: string;

  @ApiProperty({
    example: '2026-12-20T08:00:00.000Z',
    description: 'Inicio del rango (por cierre de la cuenta), UTC.',
  })
  @IsISO8601({ strict: true })
  desde!: string;

  @ApiProperty({
    example: '2026-12-21T08:00:00.000Z',
    description: 'Fin del rango, UTC. Máximo 48 h después de `desde`.',
  })
  @IsISO8601({ strict: true })
  hasta!: string;
}

export class PagoCuentanosDto {
  @ApiProperty({ example: 'EFECTIVO' })
  forma!: string;

  @ApiProperty({ example: '400.00' })
  monto!: string;
}

export class CuentaCuentanosDto {
  @ApiProperty({ example: '4521', description: 'Folio del ticket.' })
  folio!: string;

  @ApiPropertyOptional({ example: '15-A', nullable: true, type: String })
  mesa!: string | null;

  @ApiProperty({ format: 'date-time' })
  abiertoAt!: string;

  @ApiPropertyOptional({ format: 'date-time', nullable: true, type: String })
  cerradoAt!: string | null;

  @ApiPropertyOptional({
    nullable: true,
    type: Number,
    description: 'Comensales (nulo = SR no lo reportó).',
  })
  comensales!: number | null;

  @ApiProperty({ example: '1240.00', description: 'Total de la cuenta, sin propina.' })
  total!: string;

  @ApiProperty({ example: '0.00' })
  propina!: string;

  @ApiProperty()
  cancelado!: boolean;

  @ApiProperty({ type: [PagoCuentanosDto] })
  pagos!: PagoCuentanosDto[];
}

export class CuentaAbiertaCuentanosDto {
  @ApiPropertyOptional({ nullable: true, type: String })
  mesa!: string | null;

  @ApiPropertyOptional({ nullable: true, type: String })
  folio!: string | null;

  @ApiProperty({ format: 'date-time' })
  abiertoAt!: string;

  @ApiProperty({ example: '350.50' })
  total!: string;
}

export class CuentasMesaDto {
  @ApiProperty({
    type: [CuentaCuentanosDto],
    description: 'Cuentas cobradas o canceladas en el rango.',
  })
  cuentas!: CuentaCuentanosDto[];

  @ApiProperty({
    type: [CuentaAbiertaCuentanosDto],
    description: 'Cuentas abiertas de esa mesa (último snapshot).',
  })
  abiertas!: CuentaAbiertaCuentanosDto[];

  @ApiPropertyOptional({
    format: 'date-time',
    nullable: true,
    type: String,
    description: 'Cuándo se capturó el snapshot de mesas.',
  })
  snapshotAt!: string | null;
}
