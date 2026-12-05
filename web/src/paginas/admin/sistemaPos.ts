import type { SistemaPos } from '../../api/tipos';

/**
 * El punto de venta de cada sucursal (`sistemaPos` de `GET /agentes/estado`): Yo Controlo es
 * compatible de origen con SoftRestaurant (por su agente de Windows) y con Yo Atiendo (el POS
 * propio, que trae la extensión integrada y no lleva agente aparte).
 */
export const NOMBRE_SISTEMA: Record<SistemaPos, string> = {
  softrestaurant: 'SoftRestaurant',
  yo_atiendo: 'Yo Atiendo',
};

export const PREFIJO_YO_ATIENDO = 'yo-atiendo-';

/** "SoftRestaurant 11" · "Yo Atiendo 0.1.0" · null si la sucursal aún no reporta. */
export function textoPuntoDeVenta(f: {
  sistemaPos: SistemaPos | null;
  versionAgente: string | null;
  versionSr: string | null;
}): string | null {
  if (f.sistemaPos === 'yo_atiendo') {
    return `Yo Atiendo ${(f.versionAgente ?? '').slice(PREFIJO_YO_ATIENDO.length)}`.trim();
  }
  if (f.sistemaPos === 'softrestaurant') {
    if (f.versionSr === null) return 'SoftRestaurant';
    return /soft/i.test(f.versionSr) ? f.versionSr : `SoftRestaurant ${f.versionSr}`;
  }
  return null;
}

/** La versión del agente de Windows; Yo Atiendo no lleva agente aparte. */
export function textoVersionAgente(f: {
  sistemaPos: SistemaPos | null;
  versionAgente: string | null;
}): string | null {
  if (f.sistemaPos === 'yo_atiendo') return 'Integrado';
  return f.versionAgente;
}
