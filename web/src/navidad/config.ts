/* eslint-disable tema/sin-colores -- Adornos navideños: sus colores (gorro, foquitos, nieve) son del adorno, no de la paleta de la app, y solo viven aquí. */
/** Ajustes de los adornos navideños para esta app (ver ./Navidad.tsx). Sólo afectan a los adornos. */
export interface ConfigNavidad {
  /** Prefijo de lo que se guarda en este aparato (nieve prendida, entrada ya vista). */
  clave: string;
  /** El nombre de la app en dos partes: la segunda sale en el color de acento en la entrada. */
  nombre: readonly [string, string];
  lema: string;
  /** La palabra secreta que abre la terminal (escrita fuera de un campo). */
  palabra: string;
  terminal: readonly string[];
  /** Colores de la marca para la entrada y los avisos (los mismos que ya usa la app). */
  fondo: string;
  acento: string;
  logoIntro: string | null;
  /** Selectores CSS de los logos que llevan gorro de Santa. */
  logos: string;
  intro?: boolean;
  guirnalda?: boolean;
}

export const NAVIDAD: ConfigNavidad = {
  clave: 'yocontrolo.navidad',
  nombre: ['Yo ', 'Controlo'],
  lema: 'Tu restaurante en vivo',
  palabra: 'yocontrolo',
  terminal: [
    '  sucursales ....... en línea',
    '  ventas ........... subiendo',
    '  café ............. bajo, rellenar',
    '  bugs ............. 0 (que sepamos)',
    '  ánimo ............ 100 %',
  ],
  fondo: '#000000',
  acento: 'var(--acento, #7c3aed)',
  logoIntro: '/marca/isotipo-oscuro.svg',
  logos: 'img[src^="/marca/"]',
};
