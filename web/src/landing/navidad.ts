/* eslint-disable tema/sin-colores -- Adornos navideños: sus colores (gorro, foquitos, nieve) son del adorno, no de la paleta de la landing, y solo viven aquí. */
/**
 * Adornos navideños de la landing (del 25 de noviembre al 6 de enero). La landing no usa React, así
 * que esta es la versión ligera del kit del panel (src/navidad/Navidad.tsx), con la misma hoja de
 * estilos: nieve, guirnalda, gorro de Santa sobre el logo y la entrada de unos segundos, una vez por
 * visita. Todo es ADITIVO: una capa encima que no toca colores, textos ni el formulario, y no
 * recibe clics (salvo la entrada, que un clic cierra). Respeta la CSP: nada de `style="..."` en el
 * marcado; los estilos dinámicos van por `element.style`.
 *
 * Para revisarlo fuera de temporada: `?navidad`. `?intro` fuerza la entrada.
 */
import isotipo from '../../landing/marca/isotipo-app.svg';
import '../navidad/navidad.css';

const ACENTO = '#e3cba8';
// UI-07: el intro va sobre el negro «Noche» con el degradado violeta del login.
const FONDO = 'linear-gradient(160deg, #08070b 0%, #0b0910 45%, #1f1535 100%)';
const CLAVE_NIEVE = 'yocontrolo.navidad.nieve';
const CLAVE_INTRO = 'yocontrolo.landing.intro';

export function esTemporadaNavidena(d = new Date()): boolean {
  const m = d.getMonth();
  const dia = d.getDate();
  return (m === 10 && dia >= 25) || m === 11 || (m === 0 && dia <= 6);
}

const sinMovimiento = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const conParametro = (p: string): boolean => new URLSearchParams(window.location.search).has(p);

function crear<K extends keyof HTMLElementTagNameMap>(
  etiqueta: K,
  clase: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(etiqueta);
  el.className = clase;
  return el;
}

/** Parsea SVG estático propio (sin datos de fuera). */
function svg(marcado: string): SVGSVGElement {
  const doc = new DOMParser().parseFromString(marcado, 'image/svg+xml');
  return document.importNode(doc.documentElement, true) as unknown as SVGSVGElement;
}

/* ---------------------------------------------------------------- nieve */

function nieve(): void {
  let prendida = true;
  try {
    prendida = localStorage.getItem(CLAVE_NIEVE) !== 'no';
  } catch {
    // Sin almacenamiento: prendida.
  }
  if (!prendida || sinMovimiento()) return;
  const cv = crear('canvas', 'nvd-nieve');
  cv.setAttribute('aria-hidden', 'true');
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  document.body.append(cv);
  type Copo = { x: number; y: number; r: number; vy: number; fase: number; alfa: number };
  let ancho = 0;
  let alto = 0;
  const copos: Copo[] = [];
  const nuevo = (arriba: boolean): Copo => ({
    x: Math.random() * ancho,
    y: arriba ? -10 - Math.random() * alto * 0.3 : Math.random() * alto,
    r: 0.8 + Math.random() * 2,
    vy: 0.25 + Math.random() * 0.75,
    fase: Math.random() * Math.PI * 2,
    alfa: 0.45 + Math.random() * 0.45,
  });
  const medir = (): void => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    ancho = window.innerWidth;
    alto = window.innerHeight;
    cv.width = ancho * dpr;
    cv.height = alto * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    while (copos.length < Math.min(70, Math.round(ancho / 22))) copos.push(nuevo(false));
  };
  medir();
  let t = 0;
  let cuadro = 0;
  const pintar = (): void => {
    t += 1;
    ctx.clearRect(0, 0, ancho, alto);
    for (const c of copos) {
      c.y += c.vy;
      c.x += Math.sin(t / 60 + c.fase) * 0.35 + 0.25 * (c.r / 2.8);
      if (c.y > alto + 6 || c.x > ancho + 10) Object.assign(c, nuevo(true));
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      // La landing es oscura: copos blancos.
      ctx.fillStyle = `rgba(255,255,255,${c.alfa})`;
      ctx.fill();
    }
    cuadro = requestAnimationFrame(pintar);
  };
  cuadro = requestAnimationFrame(pintar);
  window.addEventListener('resize', medir);
  document.addEventListener('visibilitychange', () => {
    cancelAnimationFrame(cuadro);
    if (!document.hidden) cuadro = requestAnimationFrame(pintar);
  });
}

/* ---------------------------------------------------------------- guirnalda */

const FOCOS = ['#ff4d5e', '#ffc93c', '#00d18f', '#4da3ff', '#c77dff'];

function guirnalda(): void {
  const tramo = 64;
  const tramos = 60;
  let dibujo = '';
  for (let i = 0; i < tramos; i++) {
    const x = i * tramo;
    const c = FOCOS[i % FOCOS.length];
    dibujo +=
      `<path d="M${x} 1Q${x + tramo / 2} 15 ${x + tramo} 1" fill="none" stroke="#2a3142" stroke-width="1.3" stroke-opacity=".55"/>` +
      `<g transform="rotate(${i % 2 ? 9 : -9} ${x + tramo / 2} 8)">` +
      `<rect x="${x + tramo / 2 - 2.2}" y="6.5" width="4.4" height="3.6" rx="1" fill="#5b6475"/>` +
      `<ellipse class="nvd-foco" data-i="${i}" cx="${x + tramo / 2}" cy="14.6" rx="3.6" ry="5.2" fill="${c}" color="${c}"/></g>`;
  }
  const caja = crear('div', 'nvd-guirnalda');
  caja.setAttribute('aria-hidden', 'true');
  const s = svg(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${tramos * tramo}" height="24">${dibujo}</svg>`,
  );
  caja.append(s);
  for (const foco of s.querySelectorAll<SVGElement>('.nvd-foco')) {
    foco.style.animationDelay = `${(Number(foco.dataset.i) * 0.37) % 2.2}s`;
  }
  document.body.append(caja);
}

/* ---------------------------------------------------------------- gorro */

const VB = { x: -37, y: -31, w: 59, h: 47 };
let gorros = 0;

function gorroSvg(animar: boolean): SVGSVGElement {
  const id = `g${(gorros += 1)}`;
  return svg(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VB.x} ${VB.y} ${VB.w} ${VB.h}" class="nvd-gorro-svg" aria-hidden="true" overflow="visible">
<defs>
<linearGradient id="rojo${id}" x1="-20" y1="-30" x2="14" y2="0" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#ff6176"/><stop offset=".45" stop-color="#e0233d"/><stop offset="1" stop-color="#a00f27"/></linearGradient>
<linearGradient id="peluche${id}" x1="0" y1="-6" x2="0" y2="6" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff"/><stop offset=".6" stop-color="#f1f2f6"/><stop offset="1" stop-color="#cfd5df"/></linearGradient>
<radialGradient id="pompon${id}" cx="-29.5" cy="-12.5" r="7" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff"/><stop offset=".65" stop-color="#eef0f4"/><stop offset="1" stop-color="#c3cad6"/></radialGradient>
</defs>
<g transform="rotate(-18)"><g class="nvd-gorro${animar ? ' nvd-gorro-entra' : ''}">
<g class="nvd-gorro-punta">
<path d="M16-2C18-15 12-26 1-28C-9-29.5-18-25-24.5-14L-27.5-9.5C-22.5-12.5-16.5-16.5-10-18C-13-12-15-7-16-2Z" fill="url(#rojo${id})"/>
<path d="M-10-18C-13-12-15-7-16-2L-11-2C-11-8-10.5-13-10-18Z" fill="#8c0c22" opacity=".35"/>
<path d="M-16-2C-15.6-4-15.3-5.5-15-7C-5-9.5 7-9.5 16.8-7C16.6-5.3 16.3-3.6 16-2Z" fill="#6e0818" opacity=".45"/>
<path d="M-3-26.5C4-26 9.5-21.5 11.5-14C9-19.5 4.5-23.5-3-26.5Z" fill="#fff" opacity=".35"/>
<path d="M-10-18C-14-16.5-20-13.5-27.5-9.5C-21-15-14-19.5-6.5-21.5C-8.2-20.5-9.3-19.3-10-18Z" fill="#7d0a1d" opacity=".55"/>
<circle cx="-28.5" cy="-10.5" r="5.6" fill="url(#pompon${id})"/><circle cx="-31.2" cy="-12.6" r="2.4" fill="#fff"/><circle cx="-26" cy="-14.2" r="2.2" fill="#fff"/>
<circle cx="-30.4" cy="-7.8" r="2.4" fill="url(#pompon${id})"/><circle cx="-25.8" cy="-8.2" r="2.1" fill="url(#pompon${id})"/>
</g>
<path d="M-19-1.5C-19-4.5-17-6-14.5-6C-13-7.6-10.5-7.6-9-6.2C-7.4-7.8-4.6-7.8-3-6.3C-1.4-7.8 1.4-7.8 3-6.3C4.6-7.8 7.4-7.8 9-6.2C10.5-7.6 13-7.6 14.5-6C17-6 19-4.5 19-1.5V1.5C19 4.5 17 6 14.5 6C13 7.6 10.5 7.6 9 6.2C7.4 7.8 4.6 7.8 3 6.3C1.4 7.8-1.4 7.8-3 6.3C-4.6 7.8-7.4 7.8-9 6.2C-10.5 7.6-13 7.6-14.5 6C-17 6-19 4.5-19 1.5Z" fill="url(#peluche${id})"/>
<g fill="#fff" opacity=".95"><ellipse cx="-12" cy="-3.4" rx="3.2" ry="1.3"/><ellipse cx="-3.5" cy="-4" rx="3.4" ry="1.3"/><ellipse cx="5" cy="-4" rx="3.2" ry="1.3"/><ellipse cx="13" cy="-3.2" rx="2.6" ry="1.2"/></g>
</g></g></svg>`);
}

/** Igual que en el panel: tamaño según el lado corto del logo, en su esquina de arriba a la izquierda. */
function lugarDelGorro(r: { left: number; top: number; width: number; height: number }) {
  const lado = Math.min(r.width, r.height);
  const alto = Math.max(14, Math.min(96, lado * 0.78));
  const ancho = (alto * VB.w) / VB.h;
  return {
    left: r.left + lado * 0.34 - ancho * (-VB.x / VB.w),
    top: r.top + lado * 0.08 - alto * (-VB.y / VB.h),
    ancho,
    alto,
  };
}

function ponerEn(caja: HTMLElement, p: ReturnType<typeof lugarDelGorro>): void {
  caja.style.width = `${p.ancho}px`;
  caja.style.height = `${p.alto}px`;
}

/** Gorros sobre los logos de la cabecera y el pie, en una capa fija que sigue su posición. */
function gorrosEnLogos(): void {
  const logos = [...document.querySelectorAll<HTMLImageElement>('img[src*="yocontrolo-"]')];
  if (!logos.length) return;
  const capa = crear('div', 'nvd-capa nvd-gorros');
  capa.setAttribute('aria-hidden', 'true');
  const cajas = logos.map(() => {
    const caja = crear('div', 'nvd-gorro-flotante');
    caja.append(gorroSvg(false));
    capa.append(caja);
    return caja;
  });
  document.body.append(capa);
  const seguir = (): void => {
    logos.forEach((el, i) => {
      const caja = cajas[i];
      const r = el.getBoundingClientRect();
      if (r.width < 4 || r.bottom < 0 || r.top > window.innerHeight) {
        caja.style.display = 'none';
        return;
      }
      const p = lugarDelGorro(r);
      ponerEn(caja, p);
      caja.style.display = 'block';
      caja.style.transform = `translate(${p.left}px, ${p.top}px)`;
    });
    if (!document.hidden) requestAnimationFrame(seguir);
  };
  requestAnimationFrame(seguir);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) requestAnimationFrame(seguir);
  });
}

/* ---------------------------------------------------------------- entrada */

function entrada(): void {
  if (sinMovimiento()) return;
  if (!conParametro('intro')) {
    try {
      if (sessionStorage.getItem(CLAVE_INTRO)) return;
      sessionStorage.setItem(CLAVE_INTRO, '1');
    } catch {
      return;
    }
  }
  const capa = crear('div', 'nvd-capa nvd-intro');
  capa.style.background = FONDO;
  capa.setAttribute('role', 'presentation');

  const copos = crear('div', 'nvd-intro-copos');
  copos.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 26; i++) {
    const c = crear('span', 'nvd-intro-copo');
    c.style.left = `${(i * 37) % 100}%`;
    c.style.animationDelay = `${(i * 0.29) % 2.4}s`;
    c.style.animationDuration = `${3.2 + (i % 5) * 0.5}s`;
    c.style.width = c.style.height = `${2 + (i % 3)}px`;
    copos.append(c);
  }

  const centro = crear('div', 'nvd-intro-centro');
  const logo = crear('div', 'nvd-intro-logo');
  const img = document.createElement('img');
  img.alt = '';
  img.draggable = false;
  const gorro = crear('div', 'nvd-intro-gorro');
  gorro.append(gorroSvg(true));
  img.addEventListener('load', () => {
    const caja = { w: img.clientWidth, h: img.clientHeight };
    const nat = { w: img.naturalWidth || caja.w, h: img.naturalHeight || caja.h };
    const k = Math.min(caja.w / nat.w, caja.h / nat.h);
    const p = lugarDelGorro({
      left: (caja.w - nat.w * k) / 2,
      top: (caja.h - nat.h * k) / 2,
      width: nat.w * k,
      height: nat.h * k,
    });
    ponerEn(gorro, p);
    gorro.style.left = `${p.left}px`;
    gorro.style.top = `${p.top}px`;
    logo.append(gorro);
  });
  img.src = isotipo;
  logo.append(img);

  const nombre = crear('div', 'nvd-intro-nombre');
  let n = 0;
  for (const [texto, acento] of [
    ['Yo ', false],
    ['Controlo', true],
  ] as const) {
    for (const l of texto) {
      const s = crear('span', 'nvd-intro-letra');
      s.textContent = l === ' ' ? ' ' : l;
      s.style.animationDelay = `${0.95 + n++ * 0.035}s`;
      if (acento) s.style.color = ACENTO;
      nombre.append(s);
    }
  }
  const sub = crear('div', 'nvd-intro-sub');
  const raya = crear('span', 'nvd-raya');
  raya.style.background = ACENTO;
  sub.append(raya, 'Tu restaurante en vivo · Felices fiestas');
  centro.append(logo, nombre, sub);
  capa.append(copos, centro);

  let cerrado = false;
  const cerrar = (): void => {
    if (cerrado) return;
    cerrado = true;
    capa.classList.add('nvd-intro-fuera');
    window.setTimeout(() => capa.remove(), 520);
    window.removeEventListener('keydown', cerrar);
  };
  capa.addEventListener('click', cerrar);
  window.addEventListener('keydown', cerrar);
  window.setTimeout(cerrar, 3000);
  document.body.append(capa);
}

export function iniciarNavidad(): void {
  if (!(esTemporadaNavidena() || conParametro('navidad'))) return;
  nieve();
  guirnalda();
  gorrosEnLogos();
  entrada();
}
