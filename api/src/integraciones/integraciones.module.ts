import { Module } from '@nestjs/common';

import { AgentesModule } from '../agentes/agentes.module';
import { CuentanosAuthGuard } from './cuentanos-auth.guard';
import {
  CuentanosController,
  SucursalCuentanosController,
} from './integracion-cuentanos.controller';
import { IntegracionCuentanosService } from './integracion-cuentanos.service';

/** Integraciones con otros sistemas. Hoy: Cuéntanos (encuestas y puntos por consumo). */
@Module({
  imports: [AgentesModule],
  controllers: [SucursalCuentanosController, CuentanosController],
  providers: [IntegracionCuentanosService, CuentanosAuthGuard],
})
export class IntegracionesModule {}
