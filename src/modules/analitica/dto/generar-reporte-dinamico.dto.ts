import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

const emptyToUndefined = ({ value }: { value: unknown }) =>
  value === '' || value === null || value === undefined ? undefined : value;

export class GenerarReporteDinamicoDto {
  @ApiProperty({
    description: 'Clave de la tabla/entidad origen seleccionada',
    example: 'reservas',
  })
  @IsNotEmpty({ message: 'Debe seleccionar una tabla origen' })
  @IsString()
  tabla: string;

  @ApiProperty({
    description: 'Lista de claves de atributos a incluir en el reporte',
    example: ['id_reserva', 'fecha_reserva', 'sala', 'materia', 'estado'],
    type: [String],
  })
  @IsArray({ message: 'Los atributos deben enviarse como una lista' })
  @ArrayMinSize(1, { message: 'Debe seleccionar al menos un atributo' })
  @IsString({ each: true })
  atributos: string[];

  @ApiPropertyOptional({
    description: 'Título opcional personalizado para el encabezado del reporte',
  })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  titulo_personalizado?: string;

  @ApiPropertyOptional({ description: 'Fecha inicial (YYYY-MM-DD)' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsDateString(
    {},
    { message: 'La fecha de inicio debe tener formato YYYY-MM-DD válido' },
  )
  fecha_inicio?: string;

  @ApiPropertyOptional({ description: 'Fecha final (YYYY-MM-DD)' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsDateString(
    {},
    { message: 'La fecha de fin debe tener formato YYYY-MM-DD válido' },
  )
  fecha_fin?: string;

  @ApiPropertyOptional({ description: 'ID de laboratorio opcional' })
  @IsOptional()
  @Transform(({ value }) =>
    value === '' || value === null || value === undefined
      ? undefined
      : Number(value),
  )
  @IsInt({ message: 'El ID de sala debe ser entero' })
  id_sala?: number;

  @ApiPropertyOptional({ description: 'Filtro de estado según tabla' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  estado?: string;

  @ApiPropertyOptional({ description: 'Filtro secundario (tipo / gravedad / categoría)' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  tipo?: string;

  @ApiPropertyOptional({ description: 'Búsqueda textual libre' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  busqueda?: string;

  @ApiPropertyOptional({ description: 'Clave de atributo para ordenar' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsString()
  orden_campo?: string;

  @ApiPropertyOptional({ enum: ['ASC', 'DESC'], default: 'DESC' })
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsIn(['ASC', 'DESC'])
  orden_dir?: 'ASC' | 'DESC';

  @ApiPropertyOptional({ description: 'Límite máximo de registros', default: 200 })
  @IsOptional()
  @Transform(({ value }) =>
    value === '' || value === null || value === undefined
      ? undefined
      : Number(value),
  )
  @IsInt()
  @Min(1)
  @Max(500)
  limite?: number;
}
