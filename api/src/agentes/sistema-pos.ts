/**
 * Con qué punto de venta trabaja una sucursal. Yo Controlo habla con dos, con el MISMO contrato de
 * ingesta (`/ingesta/*` con la API key de la sucursal):
 *
 * - `softrestaurant`: el agente de Windows que lee el SQL Server de SoftRestaurant. Reporta
 *   `versionAgente` como `X.Y.Z(+commit)` y la versión de SR en `versionSr`.
 * - `yo_atiendo`: el punto de venta propio, con la extensión Yo Controlo integrada (no lleva
 *   agente aparte ni se actualiza por el canal de versiones del agente). Reporta
 *   `versionAgente` como `yo-atiendo-X.Y.Z`.
 *
 * Se deduce del último heartbeat (no hay columna nueva): así una sucursal que cambia de POS se
 * corrige sola con su siguiente latido. Null = la sucursal todavía no reporta.
 */
export const SISTEMAS_POS = ['softrestaurant', 'yo_atiendo'] as const;
export type SistemaPos = (typeof SISTEMAS_POS)[number];

export const PREFIJO_YO_ATIENDO = 'yo-atiendo-';

export function sistemaPos(versionAgente: string | null | undefined): SistemaPos | null {
  if (versionAgente === null || versionAgente === undefined) return null;
  return versionAgente.startsWith(PREFIJO_YO_ATIENDO) ? 'yo_atiendo' : 'softrestaurant';
}
