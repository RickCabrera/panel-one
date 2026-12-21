import { createHash, randomBytes } from 'node:crypto';

/** Prefijo de la llave de Cuéntanos: distinta de la del agente (`msr_`) a simple vista. */
export const PREFIJO_LLAVE_CUENTANOS = 'ycq_';

/** Header con el que Cuéntanos manda su llave. */
export const HEADER_LLAVE_CUENTANOS = 'x-cuentanos-key';

/** Una llave nueva (256 bits). Sale UNA sola vez; en la base queda su hash. */
export function generarLlaveCuentanos(): string {
  return PREFIJO_LLAVE_CUENTANOS + randomBytes(32).toString('base64url');
}

/** SHA-256 hex, determinista para buscar por igualdad (misma razón que `hashApiKey`). */
export function hashLlaveCuentanos(llave: string): string {
  return createHash('sha256').update(llave, 'utf8').digest('hex');
}
