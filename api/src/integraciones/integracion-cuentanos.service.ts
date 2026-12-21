import { BadRequestException, Injectable } from '@nestjs/common';

import type { AgenteAutenticado } from '../auth/request-autenticado';
import { scopeDeAgente, type EmpresaScope } from '../scope/empresa-scope';
import { encontradoOr404 } from '../scope/scope.helper';
import { ScopedPrismaService } from '../scope/scoped-prisma.service';
import { generarLlaveCuentanos, hashLlaveCuentanos } from './cuentanos-key';
import type {
  CuentaAbiertaCuentanosDto,
  CuentasMesaDto,
  CuentasMesaQueryDto,
} from './dto/cuentanos.dto';

/** Rango máximo que se puede pedir de una vez. */
const RANGO_MAXIMO_MS = 48 * 3600_000;
/** Cuentas por respuesta (una mesa en 48 h nunca se acerca). */
const MAXIMO_CUENTAS = 200;

/** "Mesa 05" → "5": lo que se busca dentro del nombre de la cuenta en SR ("5", "5-A"…). */
export function mesaBuscada(mesa: string): string {
  return mesa
    .trim()
    .replace(/^mesa\s*/i, '')
    .replace(/^0+(?=\d)/, '');
}

const dinero = (d: { toFixed: (n: number) => string } | number | string | null | undefined) =>
  d === null || d === undefined
    ? '0.00'
    : typeof d === 'object'
      ? d.toFixed(2)
      : Number(d).toFixed(2);

/**
 * Integración con Cuéntanos (encuestas y programa de puntos). Cuéntanos da puntos según lo que
 * consumió el comensal: con la llave de la sucursal lee las cuentas de UNA mesa en un rango de
 * horas, con su total, comensales y pagos, y las cuentas abiertas de esa mesa. Solo lectura.
 */
@Injectable()
export class IntegracionCuentanosService {
  constructor(private readonly datos: ScopedPrismaService) {}

  /** Genera la llave de la sucursal, o la rota (la anterior deja de servir en ese instante). */
  async rotar(scope: EmpresaScope, sucursalId: string) {
    const llave = generarLlaveCuentanos();
    const datos = this.datos.para(scope);
    const { count } = await datos.sucursal.updateMany({
      where: { id: sucursalId },
      data: { cuentanosKeyHash: hashLlaveCuentanos(llave) },
    });
    encontradoOr404(count === 1 ? count : null);
    const { empresaId } = encontradoOr404(
      await datos.sucursal.findFirst({ where: { id: sucursalId }, select: { empresaId: true } }),
    );
    return { sucursalId, llave, empresaId };
  }

  /** Quita la integración: la llave deja de servir. */
  async revocar(scope: EmpresaScope, sucursalId: string) {
    const datos = this.datos.para(scope);
    const { count } = await datos.sucursal.updateMany({
      where: { id: sucursalId },
      data: { cuentanosKeyHash: null },
    });
    encontradoOr404(count === 1 ? count : null);
    const { empresaId } = encontradoOr404(
      await datos.sucursal.findFirst({ where: { id: sucursalId }, select: { empresaId: true } }),
    );
    return { empresaId };
  }

  /** ¿La sucursal tiene llave de Cuéntanos? (para el panel; nunca devuelve la llave). */
  async estado(scope: EmpresaScope, sucursalId: string) {
    const s = encontradoOr404(
      await this.datos.para(scope).sucursal.findFirst({
        where: { id: sucursalId },
        select: { cuentanosKeyHash: true },
      }),
    );
    return { sucursalId, conectada: s.cuentanosKeyHash !== null };
  }

  /** Las cuentas de una mesa de LA sucursal de la llave. */
  async cuentasMesa(sucursal: AgenteAutenticado, q: CuentasMesaQueryDto): Promise<CuentasMesaDto> {
    const desde = new Date(q.desde);
    const hasta = new Date(q.hasta);
    if (!(desde < hasta) || hasta.getTime() - desde.getTime() > RANGO_MAXIMO_MS) {
      throw new BadRequestException('El rango va de `desde` a `hasta`, de máximo 48 horas.');
    }
    const buscada = mesaBuscada(q.mesa);
    if (!buscada) {
      throw new BadRequestException('Falta la mesa.');
    }
    const datos = this.datos.para(scopeDeAgente(sucursal));
    const cheques = await datos.cheque.findMany({
      where: {
        sucursalId: sucursal.sucursalId,
        cerradoAt: { gte: desde, lte: hasta },
        mesa: { contains: buscada, mode: 'insensitive' },
      },
      select: {
        folio: true,
        mesa: true,
        abiertoAt: true,
        cerradoAt: true,
        comensales: true,
        total: true,
        propina: true,
        cancelado: true,
        pagos: { select: { formaRaw: true, monto: true } },
      },
      orderBy: [{ cerradoAt: 'asc' }, { folio: 'asc' }],
      take: MAXIMO_CUENTAS,
    });
    const ultimo = await datos.mesaSnapshot.findFirst({
      where: { sucursalId: sucursal.sucursalId },
      orderBy: { capturadoAt: 'desc' },
      select: { capturadoAt: true, payload: true },
    });
    const abiertas = mesasDe(ultimo?.payload)
      .map(abiertaDe)
      .filter((m): m is CuentaAbiertaCuentanosDto => m !== null)
      .filter((m) => (m.mesa ?? '').toLowerCase().includes(buscada.toLowerCase()));
    return {
      cuentas: cheques.map((c) => ({
        folio: c.folio,
        mesa: c.mesa,
        abiertoAt: c.abiertoAt.toISOString(),
        cerradoAt: c.cerradoAt?.toISOString() ?? null,
        comensales: c.comensales,
        total: dinero(c.total),
        propina: dinero(c.propina),
        cancelado: c.cancelado,
        pagos: c.pagos.map((p) => ({ forma: p.formaRaw, monto: dinero(p.monto) })),
      })),
      abiertas,
      snapshotAt: ultimo?.capturadoAt.toISOString() ?? null,
    };
  }
}

/** La ingesta guarda `{ mesas: object[] }`; cualquier otra cosa se lee como sin mesas. */
function mesasDe(payload: unknown): Record<string, unknown>[] {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) return [];
  const mesas = (payload as { mesas?: unknown }).mesas;
  if (!Array.isArray(mesas)) return [];
  return mesas.filter(
    (m): m is Record<string, unknown> => m !== null && typeof m === 'object' && !Array.isArray(m),
  );
}

function abiertaDe(m: Record<string, unknown>): CuentaAbiertaCuentanosDto | null {
  const abiertoAt = typeof m.abiertoAt === 'string' ? new Date(m.abiertoAt) : null;
  if (!abiertoAt || Number.isNaN(abiertoAt.getTime())) return null;
  const texto = (v: unknown) => (typeof v === 'string' || typeof v === 'number' ? String(v) : null);
  return {
    mesa: texto(m.mesa),
    folio: texto(m.folio),
    abiertoAt: abiertoAt.toISOString(),
    total: dinero(texto(m.total) ?? 0),
  };
}
