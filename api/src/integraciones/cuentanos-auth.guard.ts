import {
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';

import { AgentesAuthService } from '../agentes/agentes-auth.service';
import type { RequestAutenticado } from '../auth/request-autenticado';
import { HEADER_LLAVE_CUENTANOS, hashLlaveCuentanos } from './cuentanos-key';

/**
 * Autentica a Cuéntanos por `X-Cuentanos-Key`. La sucursal (y su empresa) salen de la LLAVE,
 * buscada por su hash en cada request: una llave revocada deja de servir en el siguiente.
 * Deja la sucursal en `req.agente` (misma forma que la del agente): nada de lo que mande
 * Cuéntanos en el query decide el tenant.
 */
@Injectable()
export class CuentanosAuthGuard implements CanActivate {
  constructor(private readonly auth: AgentesAuthService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<RequestAutenticado>();
    const llave = req.headers[HEADER_LLAVE_CUENTANOS];
    if (typeof llave !== 'string' || llave.length === 0 || llave.includes(',')) {
      throw new UnauthorizedException('No autenticado');
    }
    const sucursal = await this.auth.resolverCuentanosPorHash(hashLlaveCuentanos(llave));
    if (!sucursal) {
      throw new UnauthorizedException('No autenticado');
    }
    req.agente = sucursal;
    return true;
  }
}
