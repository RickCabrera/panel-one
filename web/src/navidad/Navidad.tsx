/* eslint-disable tema/sin-colores -- Adornos navideños: sus colores (gorro, foquitos, nieve) son del adorno, no de la paleta de la app, y solo viven aquí. */
/*
 * Adornos navideños (del 25 de noviembre al 6 de enero). Todo es ADITIVO: una capa encima de la app
 * que no toca sus colores, componentes, datos ni llamadas al servidor, y no estorba los clics
 * (pointer-events: none). Fuera de temporada no se monta nada.
 *
 * - Nieve ligera sobre toda la app (se pausa con la pestaña oculta; respeta "menos movimiento").
 * - Guirnalda de foquitos colgando del borde de arriba.
 * - Gorro de Santa flotando sobre el logo de la app (los selectores de NAVIDAD.logos).
 * - Entrada de unos segundos, una vez por visita (un clic o una tecla la saltan).
 * - Easter eggs: código Konami (↑↑↓↓←→←→BA) = trineo + ventisca; escribir NAVIDAD.palabra fuera de un
 *   campo = terminal; "jojojo" = ventisca; "nieve" = prende/apaga la nieve en este aparato;
 *   7 clics al logo = confeti.
 *
 * Para revisarlo fuera de temporada: agrega ?navidad a la dirección. ?intro fuerza la entrada.
 */
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { NAVIDAD } from './config';
import './navidad.css';

/* ---------------------------------------------------------------- temporada y preferencias */

const conParametro = (p: string) =>
  typeof window !== 'undefined' && new URLSearchParams(window.location.search).has(p);

/** Del 25 de noviembre al 6 de enero (Día de Reyes). */
function esTemporadaNavidena(d = new Date()) {
  const m = d.getMonth();
  const dia = d.getDate();
  return (m === 10 && dia >= 25) || m === 11 || (m === 0 && dia <= 6);
}

const sinMovimiento = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const CLAVE_NIEVE = `${NAVIDAD.clave}.nieve`;
const avisar = new Set<() => void>();
function leerNieve() {
  try {
    return localStorage.getItem(CLAVE_NIEVE) !== 'no';
  } catch {
    return true;
  }
}
let nieve: boolean | null = null;
function cambiarNieve(v: boolean) {
  nieve = v;
  try {
    localStorage.setItem(CLAVE_NIEVE, v ? 'si' : 'no');
  } catch {
    // Sin almacenamiento: solo dura esta visita.
  }
  avisar.forEach((f) => f());
}
const suscribir = (f: () => void) => {
  avisar.add(f);
  return () => {
    avisar.delete(f);
  };
};
function useNieve() {
  return useSyncExternalStore(
    suscribir,
    () => (nieve ??= leerNieve()),
    () => false,
  );
}

/** true solo en el navegador ya hidratado (evita diferencias entre servidor y cliente). */
const nada = () => () => {};
const useEnCliente = () =>
  useSyncExternalStore(
    nada,
    () => true,
    () => false,
  );

const ventisca = (ms = 6000) =>
  window.dispatchEvent(new CustomEvent('nvd:ventisca', { detail: ms }));
const brindar = (texto: string) =>
  window.dispatchEvent(new CustomEvent('nvd:brindis', { detail: texto }));
const confeti = (x: number, y: number) =>
  window.dispatchEvent(new CustomEvent('nvd:confeti', { detail: { x, y } }));

/** ¿El fondo de la app es oscuro? Para elegir el color de los copos sin depender del tema de cada app. */
function fondoOscuro() {
  for (const el of [document.body, document.documentElement]) {
    if (!el) continue;
    const m = getComputedStyle(el).backgroundColor.match(/^rgba?\(([^)]+)\)$/);
    if (!m) continue;
    const [r = 0, g = 0, b = 0, a = 1] = m[1]
      .split(/[\s,/]+/)
      .filter(Boolean)
      .map(Number);
    if (a === 0) continue;
    return 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
  }
  return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
}

/* ---------------------------------------------------------------- raíz */

/** Se monta una sola vez, al final del árbol de la app. Fuera de temporada no pinta nada. */
export function Navidad() {
  const enCliente = useEnCliente();
  if (!enCliente || !(esTemporadaNavidena() || conParametro('navidad'))) return null;
  return (
    <>
      <Nieve />
      <Guirnalda />
      <Gorros />
      <Sorpresas />
      <Intro />
    </>
  );
}

/* ---------------------------------------------------------------- nieve */

interface Copo {
  x: number;
  y: number;
  r: number;
  vy: number;
  fase: number;
  alfa: number;
}

function Nieve() {
  const prendida = useNieve();
  const lienzo = useRef<HTMLCanvasElement>(null);
  const activa = prendida && !sinMovimiento();

  useEffect(() => {
    const cv = lienzo.current;
    if (!activa || !cv) return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    let ancho = 0;
    let alto = 0;
    let copos: Copo[] = [];
    let hastaVentisca = 0;
    let color = '255,255,255';
    const nuevo = (arriba: boolean): Copo => ({
      x: Math.random() * ancho,
      y: arriba ? -10 - Math.random() * alto * 0.3 : Math.random() * alto,
      r: 0.8 + Math.random() * 2,
      vy: 0.25 + Math.random() * 0.75,
      fase: Math.random() * Math.PI * 2,
      alfa: 0.45 + Math.random() * 0.45,
    });
    const base = () => Math.min(70, Math.round(ancho / 22));
    function medir() {
      if (!cv || !ctx) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      ancho = window.innerWidth;
      alto = window.innerHeight;
      cv.width = ancho * dpr;
      cv.height = alto * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      while (copos.length < base()) copos.push(nuevo(false));
    }
    medir();
    let cuadro = 0;
    let t = 0;
    function pintar() {
      if (!ctx) return;
      t += 1;
      // En el tema claro los copos blancos no se verían: gris azulado.
      if (t % 60 === 1) color = fondoOscuro() ? '255,255,255' : '148,166,190';
      const fuerte = performance.now() < hastaVentisca;
      const meta = fuerte ? base() * 4 : base();
      if (copos.length < meta) for (let i = 0; i < 6; i++) copos.push(nuevo(true));
      const viento = fuerte ? 2.2 : 0.25;
      ctx.clearRect(0, 0, ancho, alto);
      for (let i = copos.length - 1; i >= 0; i--) {
        const c = copos[i];
        c.y += c.vy * (fuerte ? 2.4 : 1);
        c.x += Math.sin(t / 60 + c.fase) * 0.35 + viento * (c.r / 2.8);
        if (c.y > alto + 6 || c.x > ancho + 10) {
          // Los de sobra (al pasar la ventisca) se van; los demás vuelven a caer desde arriba.
          if (copos.length > meta) copos.splice(i, 1);
          else Object.assign(c, nuevo(true), { x: Math.random() * ancho * (fuerte ? 0.6 : 1) });
          continue;
        }
        ctx.beginPath();
        ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${color},${c.alfa})`;
        ctx.fill();
      }
      cuadro = requestAnimationFrame(pintar);
    }
    cuadro = requestAnimationFrame(pintar);
    const alVentisca = (e: Event) => {
      hastaVentisca = performance.now() + Number((e as CustomEvent<number>).detail ?? 6000);
    };
    const alOcultar = () => {
      cancelAnimationFrame(cuadro);
      if (!document.hidden) cuadro = requestAnimationFrame(pintar);
    };
    window.addEventListener('resize', medir);
    window.addEventListener('nvd:ventisca', alVentisca);
    document.addEventListener('visibilitychange', alOcultar);
    return () => {
      cancelAnimationFrame(cuadro);
      window.removeEventListener('resize', medir);
      window.removeEventListener('nvd:ventisca', alVentisca);
      document.removeEventListener('visibilitychange', alOcultar);
      copos = [];
    };
  }, [activa]);

  if (!activa) return null;
  return <canvas ref={lienzo} aria-hidden="true" className="nvd-nieve" />;
}

/* ---------------------------------------------------------------- guirnalda */

const FOCOS = ['#ff4d5e', '#ffc93c', '#00d18f', '#4da3ff', '#c77dff'];
const TRAMO = 64;

/** Foquitos colgando del borde de arriba de la ventana; parpadean desfasados. */
function Guirnalda() {
  if (NAVIDAD.guirnalda === false) return null;
  const tramos = 60;
  return (
    <div aria-hidden="true" className="nvd-guirnalda">
      <svg width={tramos * TRAMO} height="24">
        {Array.from({ length: tramos }, (_, i) => {
          const x = i * TRAMO;
          const color = FOCOS[i % FOCOS.length];
          return (
            <g key={i}>
              <path
                d={`M${x} 1Q${x + TRAMO / 2} 15 ${x + TRAMO} 1`}
                fill="none"
                stroke="#2a3142"
                strokeWidth="1.3"
                strokeOpacity=".55"
              />
              <g transform={`rotate(${i % 2 ? 9 : -9} ${x + TRAMO / 2} 8)`}>
                <rect
                  x={x + TRAMO / 2 - 2.2}
                  y="6.5"
                  width="4.4"
                  height="3.6"
                  rx="1"
                  fill="#5b6475"
                />
                <ellipse
                  className="nvd-foco"
                  cx={x + TRAMO / 2}
                  cy="14.6"
                  rx="3.6"
                  ry="5.2"
                  fill={color}
                  style={{ color, animationDelay: `${(i * 0.37) % 2.2}s` }}
                />
              </g>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/* ---------------------------------------------------------------- gorro de Santa */

/** Proporción del dibujo (viewBox) y dónde cae el centro de la banda de peluche dentro de él. */
const GORRO_VB = { x: -37, y: -31, w: 59, h: 47 };
const GORRO_BANDA = { x: -GORRO_VB.x / GORRO_VB.w, y: -GORRO_VB.y / GORRO_VB.h };

/**
 * Gorro con volumen: cuerpo con luz de arriba a la izquierda, pliegue en sombra, banda de peluche
 * esponjada y pompón. La punta se mece sola desde la banda.
 */
function GorroSanta({ className, animar }: { className?: string; animar?: boolean }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '');
  return (
    <svg
      viewBox={`${GORRO_VB.x} ${GORRO_VB.y} ${GORRO_VB.w} ${GORRO_VB.h}`}
      aria-hidden="true"
      className={className}
      overflow="visible"
    >
      <defs>
        <linearGradient
          id={`rojo${id}`}
          x1="-20"
          y1="-30"
          x2="14"
          y2="0"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#ff6176" />
          <stop offset=".45" stopColor="#e0233d" />
          <stop offset="1" stopColor="#a00f27" />
        </linearGradient>
        <linearGradient
          id={`peluche${id}`}
          x1="0"
          y1="-6"
          x2="0"
          y2="6"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#ffffff" />
          <stop offset=".6" stopColor="#f1f2f6" />
          <stop offset="1" stopColor="#cfd5df" />
        </linearGradient>
        <radialGradient
          id={`pompon${id}`}
          cx="-29.5"
          cy="-12.5"
          r="7"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#ffffff" />
          <stop offset=".65" stopColor="#eef0f4" />
          <stop offset="1" stopColor="#c3cad6" />
        </radialGradient>
        <filter id={`difuso${id}`} x="-50%" y="-50%" width="200%" height="200%">
          <feGaussianBlur stdDeviation="1.6" />
        </filter>
      </defs>
      <g transform="rotate(-18)">
        <g className={animar ? 'nvd-gorro nvd-gorro-entra' : 'nvd-gorro'}>
          <path
            d="M-17 5C-10 11 10 11 18 5L18 9C10 14-10 14-17 9Z"
            fill="#000"
            opacity=".3"
            filter={`url(#difuso${id})`}
          />
          <g className="nvd-gorro-punta">
            <path
              d="M16-2C18-15 12-26 1-28C-9-29.5-18-25-24.5-14L-27.5-9.5C-22.5-12.5-16.5-16.5-10-18C-13-12-15-7-16-2Z"
              fill={`url(#rojo${id})`}
            />
            <path
              d="M-10-18C-13-12-15-7-16-2L-11-2C-11-8-10.5-13-10-18Z"
              fill="#8c0c22"
              opacity=".35"
            />
            <path
              d="M-16-2C-15.6-4-15.3-5.5-15-7C-5-9.5 7-9.5 16.8-7C16.6-5.3 16.3-3.6 16-2Z"
              fill="#6e0818"
              opacity=".45"
            />
            <path
              d="M-3-26.5C4-26 9.5-21.5 11.5-14C9-19.5 4.5-23.5-3-26.5Z"
              fill="#fff"
              opacity=".35"
            />
            <path
              d="M-10-18C-14-16.5-20-13.5-27.5-9.5C-21-15-14-19.5-6.5-21.5C-8.2-20.5-9.3-19.3-10-18Z"
              fill="#7d0a1d"
              opacity=".55"
            />
            <path
              d="M-20-19C-16-23-10-25.5-4-26C-10-24.5-15.5-22-20-19Z"
              fill="#fff"
              opacity=".22"
            />
            <circle cx="-28.5" cy="-10.5" r="5.6" fill={`url(#pompon${id})`} />
            <circle cx="-31.2" cy="-12.6" r="2.4" fill="#fff" />
            <circle cx="-26" cy="-14.2" r="2.2" fill="#fff" />
            <circle cx="-30.4" cy="-7.8" r="2.4" fill={`url(#pompon${id})`} />
            <circle cx="-25.8" cy="-8.2" r="2.1" fill={`url(#pompon${id})`} />
            <circle cx="-30.2" cy="-13" r="1.1" fill="#fff" />
            <circle cx="-27.6" cy="-12.2" r="1.6" fill="#fff" opacity=".8" />
          </g>
          <path
            d="M-19-1.5C-19-4.5-17-6-14.5-6C-13-7.6-10.5-7.6-9-6.2C-7.4-7.8-4.6-7.8-3-6.3C-1.4-7.8 1.4-7.8 3-6.3C4.6-7.8 7.4-7.8 9-6.2C10.5-7.6 13-7.6 14.5-6C17-6 19-4.5 19-1.5V1.5C19 4.5 17 6 14.5 6C13 7.6 10.5 7.6 9 6.2C7.4 7.8 4.6 7.8 3 6.3C1.4 7.8-1.4 7.8-3 6.3C-4.6 7.8-7.4 7.8-9 6.2C-10.5 7.6-13 7.6-14.5 6C-17 6-19 4.5-19 1.5Z"
            fill={`url(#peluche${id})`}
          />
          <path
            d="M-17 2.5C-10 5.5 10 5.5 17 2.5C17 4.6 15.6 5.6 14.2 5.6C12.8 7 10.6 7 9.2 5.8C7.6 7.2 4.8 7.2 3.2 5.9C1.6 7.2-1.6 7.2-3.2 5.9C-4.8 7.2-7.6 7.2-9.2 5.8C-10.6 7-12.8 7-14.2 5.6C-15.6 5.6-17 4.6-17 2.5Z"
            fill="#aeb7c6"
            opacity=".55"
          />
          <g fill="#fff" opacity=".95">
            <ellipse cx="-12" cy="-3.4" rx="3.2" ry="1.3" />
            <ellipse cx="-3.5" cy="-4" rx="3.4" ry="1.3" />
            <ellipse cx="5" cy="-4" rx="3.2" ry="1.3" />
            <ellipse cx="13" cy="-3.2" rx="2.6" ry="1.2" />
          </g>
        </g>
      </g>
    </svg>
  );
}

/** Tamaño del gorro para un logo de `alto` px y dónde ponerlo (esquina de arriba a la izquierda). */
function lugarDelGorro(
  r: { left: number; top: number; width: number; height: number },
  ladoMinimo = 0,
) {
  const lado = Math.max(Math.min(r.width, r.height), ladoMinimo);
  const alto = Math.max(14, Math.min(96, lado * 0.78));
  const ancho = (alto * GORRO_VB.w) / GORRO_VB.h;
  return {
    left: r.left + lado * 0.34 - ancho * GORRO_BANDA.x,
    top: r.top + lado * 0.08 - alto * GORRO_BANDA.y,
    ancho,
    alto,
  };
}

/**
 * Gorros sobre los logos de la app. No se inserta nada dentro de los componentes de la app: los
 * gorros viven en una capa fija propia y siguen la posición de cada logo cuadro a cuadro.
 */
function Gorros() {
  const [logos, setLogos] = useState<Element[]>([]);
  const gorros = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    if (!NAVIDAD.logos) return;
    const buscar = () => {
      const encontrados = Array.from(document.querySelectorAll(NAVIDAD.logos)).filter(
        (el) => !el.closest('.nvd-capa'),
      );
      setLogos((antes) =>
        antes.length === encontrados.length && antes.every((el, i) => el === encontrados[i])
          ? antes
          : encontrados,
      );
    };
    buscar();
    const t = window.setInterval(buscar, 700);
    return () => window.clearInterval(t);
  }, []);

  useEffect(() => {
    if (!logos.length) return;
    let cuadro = 0;
    const seguir = () => {
      logos.forEach((el, i) => {
        const g = gorros.current[i];
        if (!g) return;
        const r = el.getBoundingClientRect();
        // Marcas de agua (logos gigantes o casi transparentes de fondo): sin gorro.
        const marcaDeAgua =
          r.height > window.innerHeight * 0.4 || Number(getComputedStyle(el).opacity) < 0.5;
        const visible =
          el.isConnected &&
          r.width > 4 &&
          r.height > 4 &&
          r.bottom > 0 &&
          r.top < window.innerHeight &&
          getComputedStyle(el).visibility !== 'hidden';
        if (!visible || marcaDeAgua) {
          g.style.display = 'none';
          return;
        }
        const p = lugarDelGorro(r);
        g.style.display = 'block';
        g.style.width = `${p.ancho}px`;
        g.style.height = `${p.alto}px`;
        g.style.transform = `translate(${p.left}px, ${p.top}px)`;
      });
      cuadro = document.hidden ? 0 : requestAnimationFrame(seguir);
    };
    cuadro = requestAnimationFrame(seguir);
    const alVolver = () => {
      if (!document.hidden && !cuadro) cuadro = requestAnimationFrame(seguir);
    };
    // 7 clics al logo: confeti. No se detiene el clic: el logo sigue haciendo lo suyo.
    let clics = 0;
    let ultimo = 0;
    const alClic = (e: MouseEvent) => {
      const objetivo = e.target as Node | null;
      const logo = logos.find((el) => objetivo && el.contains(objetivo));
      if (!logo) return;
      const ahora = performance.now();
      clics = ahora - ultimo < 1500 ? clics + 1 : 1;
      ultimo = ahora;
      if (clics >= 7) {
        clics = 0;
        const r = logo.getBoundingClientRect();
        confeti(r.left + r.width / 2, r.top + r.height / 2);
        brindar('¡Felices fiestas!');
      }
    };
    document.addEventListener('visibilitychange', alVolver);
    document.addEventListener('click', alClic, true);
    return () => {
      cancelAnimationFrame(cuadro);
      document.removeEventListener('visibilitychange', alVolver);
      document.removeEventListener('click', alClic, true);
    };
  }, [logos]);

  if (!logos.length) return null;
  return (
    <div aria-hidden="true" className="nvd-capa nvd-gorros">
      {logos.map((_, i) => (
        <div
          key={i}
          ref={(n) => {
            gorros.current[i] = n;
          }}
          className="nvd-gorro-flotante"
        >
          <GorroSanta className="nvd-gorro-svg" />
        </div>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- entrada */

const CLAVE_INTRO = `${NAVIDAD.clave}.intro`;

/** Una vez por visita (pestaña): al recargar o navegar ya no sale. `?intro` la fuerza (para revisarla). */
function debeMostrar() {
  if (NAVIDAD.intro === false || typeof window === 'undefined' || sinMovimiento()) return false;
  if (conParametro('intro')) return true;
  try {
    return !sessionStorage.getItem(CLAVE_INTRO);
  } catch {
    return false;
  }
}

function subtitulo() {
  const h = new Date().getHours();
  if (h < 5) return `¿Desvelados otra vez? ${NAVIDAD.nombre.join('')} también.`;
  return `${NAVIDAD.lema} · Felices fiestas`;
}

/** La entrada: el logo cae con su gorro y el nombre sube letra por letra. Dura ~3 s. */
function Intro() {
  const [ver, setVer] = useState(debeMostrar);
  const [saliendo, setSaliendo] = useState(false);
  const logo = useRef<HTMLImageElement>(null);
  const [gorro, setGorro] = useState<ReturnType<typeof lugarDelGorro> | null>(null);

  const cerrar = useCallback(() => {
    setSaliendo(true);
    window.setTimeout(() => setVer(false), 520);
  }, []);

  // El gorro va sobre el dibujo del logo, no sobre su caja: con un logo ancho (object-fit: contain)
  // el dibujo ocupa sólo una franja. Misma colocación que el gorro del panel.
  const medirLogo = useCallback(() => {
    const img = logo.current;
    if (!img) return;
    const caja = { w: img.clientWidth, h: img.clientHeight };
    const nat = { w: img.naturalWidth || caja.w, h: img.naturalHeight || caja.h };
    const k = Math.min(caja.w / nat.w, caja.h / nat.h);
    const w = nat.w * k;
    const h = nat.h * k;
    setGorro(
      lugarDelGorro(
        { left: (caja.w - w) / 2, top: (caja.h - h) / 2, width: w, height: h },
        Math.max(w, h) * 0.7,
      ),
    );
  }, []);

  useEffect(() => {
    if (!ver) return;
    try {
      sessionStorage.setItem(CLAVE_INTRO, '1');
    } catch {
      // Sin almacenamiento: saldrá en cada recarga, no pasa nada.
    }
    const t = window.setTimeout(cerrar, 3000);
    const tecla = () => cerrar();
    window.addEventListener('keydown', tecla);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('keydown', tecla);
    };
  }, [ver, cerrar]);

  if (!ver) return null;
  let n = 0;
  const letras = (texto: string, acento: boolean) =>
    [...texto].map((l, i) => (
      <span
        key={`${acento ? 'a' : 'b'}${i}`}
        className="nvd-intro-letra"
        style={{
          animationDelay: `${0.95 + n++ * 0.035}s`,
          color: acento ? NAVIDAD.acento : undefined,
        }}
      >
        {l === ' ' ? '\u00a0' : l}
      </span>
    ));
  return (
    <div
      className={`nvd-capa nvd-intro ${saliendo ? 'nvd-intro-fuera' : ''}`}
      style={{ background: NAVIDAD.fondo }}
      onClick={cerrar}
      role="presentation"
    >
      <div aria-hidden="true" className="nvd-intro-copos">
        {Array.from({ length: 26 }, (_, i) => (
          <span
            key={i}
            className="nvd-intro-copo"
            style={{
              left: `${(i * 37) % 100}%`,
              animationDelay: `${(i * 0.29) % 2.4}s`,
              animationDuration: `${3.2 + (i % 5) * 0.5}s`,
              width: 2 + (i % 3),
              height: 2 + (i % 3),
            }}
          />
        ))}
      </div>
      <div className="nvd-intro-centro">
        {NAVIDAD.logoIntro && (
          <div className="nvd-intro-logo">
            <img ref={logo} src={NAVIDAD.logoIntro} alt="" draggable={false} onLoad={medirLogo} />
            {gorro && (
              <div
                className="nvd-intro-gorro"
                style={{ left: gorro.left, top: gorro.top, width: gorro.ancho, height: gorro.alto }}
              >
                <GorroSanta className="nvd-gorro-svg" animar />
              </div>
            )}
          </div>
        )}
        <div className="nvd-intro-nombre">
          {letras(NAVIDAD.nombre[0], false)}
          {letras(NAVIDAD.nombre[1], true)}
        </div>
        <div className="nvd-intro-sub">
          <span className="nvd-raya" style={{ background: NAVIDAD.acento }} />
          {subtitulo()}
        </div>
      </div>
    </div>
  );
}

/* ---------------------------------------------------------------- sorpresas */

const KONAMI = [
  'arrowup',
  'arrowup',
  'arrowdown',
  'arrowdown',
  'arrowleft',
  'arrowright',
  'arrowleft',
  'arrowright',
  'b',
  'a',
];

const enCampo = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null;
  return !!t && (t.isContentEditable || /^(input|textarea|select)$/i.test(t.tagName));
};

let saludado = false;
function saludarEnConsola() {
  if (saludado) return;
  saludado = true;
  console.log(
    `%c 🎄 %c ${NAVIDAD.nombre.join('')} · Felices fiestas `,
    `background:${NAVIDAD.acento};color:#fff;font-weight:900;font-size:14px;padding:4px 7px;border-radius:6px 0 0 6px`,
    `background:${NAVIDAD.fondo};color:#fff;font-weight:700;font-size:14px;padding:4px 9px;border-radius:0 6px 6px 0`,
  );
  console.log(
    `%c¿Curioseando? Prueba el código Konami, o escribe "${NAVIDAD.palabra}", "jojojo" o "nieve" fuera de un campo.`,
    `color:${NAVIDAD.acento};font-weight:600`,
  );
}

function Sorpresas() {
  const [brindis, setBrindis] = useState<{ texto: string; n: number } | null>(null);
  const [terminal, setTerminal] = useState(0);
  const [trineo, setTrineo] = useState(0);
  const lienzo = useRef<HTMLCanvasElement>(null);
  // Estables: si cambiaran en cada render, el temporizador de la terminal y del trineo volvería a empezar.
  const cerrarTerminal = useCallback(() => setTerminal(0), []);
  const finTrineo = useCallback(() => setTrineo(0), []);

  useEffect(() => {
    saludarEnConsola();
    let konami = 0;
    let letras = '';
    const palabra = NAVIDAD.palabra.toLowerCase();
    const tecla = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || enCampo(e)) return;
      const k = e.key.toLowerCase();
      konami = k === KONAMI[konami] ? konami + 1 : k === KONAMI[0] ? 1 : 0;
      if (konami === KONAMI.length) {
        konami = 0;
        setTrineo(Date.now());
        ventisca(7000);
        setBrindis({
          texto: 'Código Konami: el trineo del equipo va de salida. ¡Jo, jo, jo!',
          n: Date.now(),
        });
      }
      if (k.length !== 1) return;
      letras = (letras + k).slice(-16);
      if (letras.endsWith(palabra)) setTerminal(Date.now());
      if (letras.endsWith('jojojo')) {
        ventisca();
        setBrindis({ texto: '¡Jo, jo, jo! Que nieve.', n: Date.now() });
      }
      if (letras.endsWith('nieve')) {
        const prender = !(nieve ?? leerNieve());
        cambiarNieve(prender);
        setBrindis({
          texto: prender ? 'Nieve prendida en este aparato.' : 'Nieve apagada en este aparato.',
          n: Date.now(),
        });
      }
    };
    const alBrindis = (e: Event) =>
      setBrindis({ texto: String((e as CustomEvent<string>).detail), n: Date.now() });
    window.addEventListener('keydown', tecla);
    window.addEventListener('nvd:brindis', alBrindis);
    return () => {
      window.removeEventListener('keydown', tecla);
      window.removeEventListener('nvd:brindis', alBrindis);
    };
  }, []);

  // Confeti: un solo lienzo; cada ráfaga agrega piezas con gravedad y se apaga solo al terminar.
  useEffect(() => {
    const cv = lienzo.current;
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    type Pieza = {
      x: number;
      y: number;
      vx: number;
      vy: number;
      giro: number;
      vg: number;
      c: string;
      w: number;
      h: number;
      vida: number;
    };
    let piezas: Pieza[] = [];
    let cuadro = 0;
    const colores = [NAVIDAD.acento, '#ffc93c', '#ff4d5e', '#00d18f', '#4da3ff', '#ffffff'];
    function pintar() {
      if (!cv || !ctx) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (cv.width !== window.innerWidth * dpr) {
        cv.width = window.innerWidth * dpr;
        cv.height = window.innerHeight * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      piezas = piezas.filter((p) => p.vida > 0 && p.y < window.innerHeight + 20);
      for (const p of piezas) {
        p.vy += 0.32;
        p.vx *= 0.985;
        p.x += p.vx;
        p.y += p.vy;
        p.giro += p.vg;
        p.vida -= 1;
        ctx.save();
        ctx.globalAlpha = Math.min(1, p.vida / 30);
        ctx.translate(p.x, p.y);
        ctx.rotate(p.giro);
        ctx.fillStyle = p.c;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.giro * 1.7)));
        ctx.restore();
      }
      cuadro = piezas.length ? requestAnimationFrame(pintar) : 0;
    }
    const alConfeti = (e: Event) => {
      if (sinMovimiento()) return;
      const { x, y } = (e as CustomEvent<{ x: number; y: number }>).detail;
      for (let i = 0; i < 90; i++) {
        const ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.1;
        const v = 6 + Math.random() * 9;
        piezas.push({
          x,
          y,
          vx: Math.cos(ang) * v,
          vy: Math.sin(ang) * v,
          giro: Math.random() * 6,
          vg: (Math.random() - 0.5) * 0.4,
          c: colores[i % colores.length],
          w: 5 + Math.random() * 4,
          h: 8 + Math.random() * 5,
          vida: 110 + Math.random() * 50,
        });
      }
      if (!cuadro) cuadro = requestAnimationFrame(pintar);
    };
    window.addEventListener('nvd:confeti', alConfeti);
    return () => {
      cancelAnimationFrame(cuadro);
      window.removeEventListener('nvd:confeti', alConfeti);
    };
  }, []);

  useEffect(() => {
    if (!brindis) return;
    const t = window.setTimeout(() => setBrindis(null), 4200);
    return () => window.clearTimeout(t);
  }, [brindis]);

  return (
    <>
      <canvas ref={lienzo} aria-hidden="true" className="nvd-confeti" />
      {trineo > 0 && !sinMovimiento() && <Trineo key={trineo} alTerminar={finTrineo} />}
      {terminal > 0 && <Terminal key={terminal} alCerrar={cerrarTerminal} />}
      {brindis && (
        <div
          key={brindis.n}
          role="status"
          className="nvd-capa nvd-brindis"
          style={{ background: NAVIDAD.fondo }}
        >
          <span className="nvd-raya" style={{ background: NAVIDAD.acento }} />
          {brindis.texto}
        </div>
      )}
    </>
  );
}

/** La terminal secreta: escribe sola renglón por renglón y se va a los 8 s (o con un clic). */
function Terminal({ alCerrar }: { alCerrar: () => void }) {
  const [hecho, setHecho] = useState(0);
  const lineas = [`> ${NAVIDAD.palabra} --estado`, ...NAVIDAD.terminal, '> listo. a chambear.'];
  const todo = lineas.join('\n');
  useEffect(() => {
    const total = todo.length;
    const t = window.setInterval(() => setHecho((h) => (h >= total ? h : h + 2)), 28);
    const fin = window.setTimeout(alCerrar, 8000);
    return () => {
      window.clearInterval(t);
      window.clearTimeout(fin);
    };
  }, [alCerrar, todo]);
  return (
    <div onClick={alCerrar} role="status" className="nvd-capa nvd-terminal">
      <div className="nvd-terminal-barra">
        <span style={{ background: '#ff5f57' }} />
        <span style={{ background: '#febc2e' }} />
        <span style={{ background: '#28c840' }} />
        <b>
          {NAVIDAD.palabra} — {NAVIDAD.nombre.join('')}
        </b>
      </div>
      <pre style={{ color: NAVIDAD.acento }}>
        {todo.slice(0, hecho)}
        <span className="nvd-cursor">▍</span>
      </pre>
    </div>
  );
}

/** Santa con sus renos cruzando la pantalla de izquierda a derecha, con estela de brillitos. */
function Trineo({ alTerminar }: { alTerminar: () => void }) {
  useEffect(() => {
    const t = window.setTimeout(alTerminar, 6200);
    return () => window.clearTimeout(t);
  }, [alTerminar]);
  const reno = (x: number, d: number) => (
    <g transform={`translate(${x} 0)`} key={x}>
      <g className="nvd-reno" style={{ animationDelay: `${d}s` }}>
        <ellipse cx="0" cy="22" rx="13" ry="6.5" fill="#8a5a3b" />
        <path d="M9 18l6-9 4 1-3 9z" fill="#8a5a3b" />
        <circle cx="18" cy="9" r="4.6" fill="#9b6a48" />
        <circle cx="22.2" cy="9.6" r="1.7" fill={x === 150 ? '#ff4d5e' : '#2b1a10'} />
        <path
          d="M15 5l-2-6M15 5l-5-3M18 4l1-6M18 4l4-3"
          stroke="#5b3a22"
          strokeWidth="1.4"
          strokeLinecap="round"
          fill="none"
        />
        <path
          d="M-9 26l-3 9M-4 27l1 9M5 27l-2 9M10 26l3 9"
          stroke="#6e4529"
          strokeWidth="2"
          strokeLinecap="round"
        />
      </g>
    </g>
  );
  return (
    <div aria-hidden="true" className="nvd-capa nvd-trineo">
      <svg width="300" height="70" viewBox="-130 -14 300 70" overflow="visible">
        <path
          d="M-40 26C-10 30 30 24 60 20"
          stroke="#c8a24a"
          strokeWidth="1"
          fill="none"
          strokeOpacity=".8"
        />
        {reno(150, 0)}
        {reno(105, 0.12)}
        {reno(60, 0.24)}
        <g className="nvd-reno" style={{ animationDelay: '.36s' }}>
          <path
            d="M-100 16h58c8 0 12-6 14-12l3 0c-1 12-8 24-22 24h-50c-6 0-9-5-9-12z"
            fill="#d81f3a"
          />
          <path
            d="M-104 34h66c6 0 10-3 12-7"
            stroke="#c8a24a"
            strokeWidth="2.4"
            fill="none"
            strokeLinecap="round"
          />
          <circle cx="-72" cy="4" r="8" fill="#ffe0c7" />
          <path d="M-82 2c0-10 8-16 18-12l10-6-2 8c-8-2-16 0-26 10z" fill="#d81f3a" />
          <circle cx="-53" cy="-16" r="3" fill="#fff" />
          <path d="M-80 6c2 8 14 10 18 0" fill="#fff" />
          <rect x="-88" y="10" width="30" height="8" rx="3" fill="#d81f3a" />
          <rect x="-58" y="2" width="12" height="12" rx="2" fill={NAVIDAD.acento} />
          <rect x="-53" y="2" width="2" height="12" fill="#ffc93c" />
        </g>
      </svg>
      <div className="nvd-trineo-estela" />
    </div>
  );
}
