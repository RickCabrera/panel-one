import {
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiSecurity,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ThrottlerGuard } from '@nestjs/throttler';
import { RolUsuario } from '@prisma/client';

import { THROTTLER_AGENTE } from '../agentes/throttle-agente';
import { Public, Roles } from '../auth/decoradores';
import { ErrorDto } from '../auth/dto/sesion.dto';
import type { RequestAutenticado } from '../auth/request-autenticado';
import { SoloThrottlers } from '../auth/throttlers';
import { Auditoria } from '../comun/auditoria';
import { EmpresaScopeActual } from '../scope/empresa-scope.decorator';
import type { EmpresaScope } from '../scope/empresa-scope';
import { CuentanosAuthGuard } from './cuentanos-auth.guard';
import { CuentasMesaDto, CuentasMesaQueryDto, LlaveCuentanosDto } from './dto/cuentanos.dto';
import { IntegracionCuentanosService } from './integracion-cuentanos.service';

/** Nombre del esquema de seguridad `X-Cuentanos-Key` en el contrato OpenAPI. */
export const SEGURIDAD_CUENTANOS = 'cuentanos';

@ApiTags('integraciones')
@ApiBearerAuth()
@Controller('sucursales')
export class SucursalCuentanosController {
  constructor(
    private readonly servicio: IntegracionCuentanosService,
    private readonly auditoria: Auditoria,
  ) {}

  @Get(':id/cuentanos')
  @Roles(RolUsuario.admin_global, RolUsuario.admin_empresa)
  @ApiOperation({ summary: '¿La sucursal tiene conectada la integración con Cuéntanos?' })
  @ApiNotFoundResponse({
    type: ErrorDto,
    description: 'La sucursal no existe o es de otra empresa.',
  })
  estado(@EmpresaScopeActual() scope: EmpresaScope, @Param('id', ParseUUIDPipe) id: string) {
    return this.servicio.estado(scope, id);
  }

  @Post(':id/cuentanos/llave')
  @Roles(RolUsuario.admin_global, RolUsuario.admin_empresa)
  @HttpCode(201)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary:
      'Genera (o rota) la llave de solo lectura con la que Cuéntanos lee las cuentas de una mesa.',
    description: 'La llave se devuelve UNA sola vez. Rotar invalida la anterior de inmediato.',
  })
  @ApiCreatedResponse({ type: LlaveCuentanosDto })
  @ApiUnauthorizedResponse({ type: ErrorDto })
  @ApiForbiddenResponse({ type: ErrorDto, description: 'Rol insuficiente.' })
  @ApiNotFoundResponse({
    type: ErrorDto,
    description: 'La sucursal no existe o es de otra empresa.',
  })
  async rotar(
    @EmpresaScopeActual() scope: EmpresaScope,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: RequestAutenticado,
  ): Promise<LlaveCuentanosDto> {
    const r = await this.servicio.rotar(scope, id);
    this.auditoria.registrar(req.usuario!, {
      accion: 'sucursal.rotar_llave_cuentanos',
      recurso: 'sucursal',
      recursoId: r.sucursalId,
      empresaId: r.empresaId,
    });
    return { sucursalId: r.sucursalId, llave: r.llave };
  }

  @Delete(':id/cuentanos/llave')
  @Roles(RolUsuario.admin_global, RolUsuario.admin_empresa)
  @HttpCode(204)
  @ApiOperation({ summary: 'Quita la integración con Cuéntanos: la llave deja de servir.' })
  @ApiNoContentResponse()
  @ApiNotFoundResponse({
    type: ErrorDto,
    description: 'La sucursal no existe o es de otra empresa.',
  })
  async revocar(
    @EmpresaScopeActual() scope: EmpresaScope,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: RequestAutenticado,
  ): Promise<void> {
    const { empresaId } = await this.servicio.revocar(scope, id);
    this.auditoria.registrar(req.usuario!, {
      accion: 'sucursal.revocar_llave_cuentanos',
      recurso: 'sucursal',
      recursoId: id,
      empresaId,
    });
  }
}

@ApiTags('integraciones')
@Controller('integraciones/cuentanos')
export class CuentanosController {
  constructor(private readonly servicio: IntegracionCuentanosService) {}

  @Get('cuentas')
  @Public()
  // Primero quién es la sucursal (la llave), luego el límite de 120/min por sucursal.
  @UseGuards(CuentanosAuthGuard, ThrottlerGuard)
  @SoloThrottlers(THROTTLER_AGENTE)
  @Header('Cache-Control', 'no-store')
  @ApiSecurity(SEGURIDAD_CUENTANOS)
  @ApiOperation({
    summary: 'Cuentas de una mesa (para los puntos por consumo de Cuéntanos).',
    description:
      'Solo lectura, con `X-Cuentanos-Key`. La sucursal sale de la llave. Devuelve las cuentas ' +
      'cobradas o canceladas en el rango cuyo nombre contiene la mesa (incluye las divididas, ' +
      '"15-A"), con total, comensales y pagos, y las cuentas abiertas de esa mesa.',
  })
  @ApiOkResponse({ type: CuentasMesaDto })
  @ApiBadRequestResponse({
    type: ErrorDto,
    description: 'Mesa vacía o rango inválido (máximo 48 h).',
  })
  @ApiUnauthorizedResponse({
    type: ErrorDto,
    description: 'Sin llave, llave desconocida o revocada, o sucursal inactiva.',
  })
  cuentas(
    @Req() req: RequestAutenticado,
    @Query() q: CuentasMesaQueryDto,
  ): Promise<CuentasMesaDto> {
    return this.servicio.cuentasMesa(req.agente!, q);
  }
}
