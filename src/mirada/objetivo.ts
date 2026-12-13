// Qué botón está bajo la mirada, con histéresis: el botón que ya se está
// mirando se mantiene mientras la mirada siga dentro de él agrandado por un
// margen. Así el temblor en el borde no reinicia la barra de dwell.

import type { Punto } from './calibracion';

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function dentro(p: Punto, r: Rect, margen = 0): boolean {
  return p.x >= r.left - margen && p.x <= r.right + margen && p.y >= r.top - margen && p.y <= r.bottom + margen;
}

/**
 * Devuelve el índice del rect bajo la mirada, o null.
 * Si `actual` (índice del objetivo actual) sigue dentro de su rect agrandado
 * por `margen` px, se mantiene; si no, gana el rect que contiene el punto.
 */
export function objetivoConHisteresis(
  p: Punto | null,
  rects: Rect[],
  actual: number | null,
  margen = 40,
): number | null {
  if (!p) return null;
  if (actual !== null && rects[actual] && dentro(p, rects[actual], margen)) return actual;
  const i = rects.findIndex((r) => dentro(p, r));
  return i < 0 ? null : i;
}

// ---------- Objetivo más cercano (Fase 4) ----------
// La mirada en el hueco entre celdas, o un poco afuera del tablero por los
// costados o abajo, va a la celda más cercana: así no hay zonas muertas. Hacia
// el encabezado, nunca. Las celdas libres (el texto de la confirmación, las
// vacías del descanso, el centro de «Solo Sí / No») no eligen nada.

/** Lugar en la rejilla (filas y columnas desde 0), como el `Area` de la navegación. */
export interface AreaRejilla {
  fila: number;
  columna: number;
  filas: number;
  columnas: number;
}

/** Margen mínimo de la histéresis (px), el de antes de medir la precisión. */
const MARGEN_MINIMO_PX = 40;
/** Tope de la histéresis, como fracción del lado menor de la celda. */
const MARGEN_MAXIMO_CELDA = 0.25;
/** Hasta dónde se busca afuera del tablero, como fracción del lado menor de la celda. */
const ALCANCE_AFUERA = 0.5;

/** Divide la caja en columnas × filas con huecos: celdas fila por fila. */
export function rejillaUniforme(caja: Rect, hueco: number, columnas = 3, filas = 3): Rect[] {
  const ancho = Math.max(0, (caja.right - caja.left - hueco * (columnas - 1)) / columnas);
  const alto = Math.max(0, (caja.bottom - caja.top - hueco * (filas - 1)) / filas);
  const celdas: Rect[] = [];
  for (let f = 0; f < filas; f++) {
    for (let c = 0; c < columnas; c++) {
      const left = caja.left + c * (ancho + hueco);
      const top = caja.top + f * (alto + hueco);
      celdas.push({ left, top, right: left + ancho, bottom: top + alto });
    }
  }
  return celdas;
}

/** Para cada celda de la rejilla, el índice del objetivo que la ocupa (o null si está libre). */
export function ocupacion(areas: readonly AreaRejilla[], columnas = 3, filas = 3): (number | null)[] {
  const ocupadas: (number | null)[] = Array.from({ length: columnas * filas }, () => null);
  areas.forEach((a, indice) => {
    for (let f = a.fila; f < a.fila + a.filas; f++) {
      for (let c = a.columna; c < a.columna + a.columnas; c++) {
        if (f < 0 || f >= filas || c < 0 || c >= columnas) continue;
        const n = f * columnas + c;
        if (ocupadas[n] === null) ocupadas[n] = indice;
      }
    }
  });
  return ocupadas;
}

/** Distancia del punto al rect (px): 0 adentro. */
export function distanciaARect(p: Punto, r: Rect): number {
  const dx = Math.max(r.left - p.x, 0, p.x - r.right);
  const dy = Math.max(r.top - p.y, 0, p.y - r.bottom);
  return Math.hypot(dx, dy);
}

/** Si el punto está dentro del rect agrandado `m.x` a los costados y `m.y` arriba y abajo. */
export function dentroMargen(p: Punto, r: Rect, m: Punto): boolean {
  return p.x >= r.left - m.x && p.x <= r.right + m.x && p.y >= r.top - m.y && p.y <= r.bottom + m.y;
}

/** Histéresis por eje: acotar(2σ, 40 px, 0,25 × lado menor de la celda). Sin σ, 40 px. */
export function margenHisteresis(sigma: Punto | null, celda: { ancho: number; alto: number }): Punto {
  if (!sigma) return { x: MARGEN_MINIMO_PX, y: MARGEN_MINIMO_PX };
  const tope = MARGEN_MAXIMO_CELDA * Math.min(celda.ancho, celda.alto);
  // Nunca pasa de un cuarto de celda, aunque en una celda muy chica eso quede debajo de 40 px.
  const acotar = (v: number) => Math.min(tope, Math.max(MARGEN_MINIMO_PX, v));
  return { x: acotar(2 * sigma.x), y: acotar(2 * sigma.y) };
}

/** Rect que encierra todas las celdas. */
function cajaDe(rejilla: readonly Rect[]): Rect {
  return {
    left: Math.min(...rejilla.map((r) => r.left)),
    top: Math.min(...rejilla.map((r) => r.top)),
    right: Math.max(...rejilla.map((r) => r.right)),
    bottom: Math.max(...rejilla.map((r) => r.bottom)),
  };
}

/**
 * Índice del objetivo bajo la mirada, o null. En orden:
 * 1. sin punto (o con un punto sin número), null;
 * 2. si `actual` sigue dentro de su rect agrandado por `margen`, sigue `actual`
 *    (también hacia arriba: así se cuida la fila de Sí y No);
 * 3. más arriba que la rejilla (el encabezado), null;
 * 4. la celda de la rejilla más cercana (a igual distancia, la de índice menor);
 * 5. afuera de la rejilla, más lejos que `alcanceAfuera` × lado menor de la celda: null;
 * 6. el objetivo que ocupa esa celda (una celda libre da null).
 */
export function objetivoCercano(
  p: Punto | null,
  rects: readonly Rect[],
  actual: number | null,
  o: { rejilla: readonly Rect[]; ocupadas: readonly (number | null)[]; margen: Punto; alcanceAfuera?: number },
): number | null {
  // Un punto sin número (un modelo roto) es como no tener mirada: nunca elige.
  if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) return null;
  if (actual !== null && rects[actual] && dentroMargen(p, rects[actual], o.margen)) return actual;
  if (!o.rejilla.length) return null;
  const caja = cajaDe(o.rejilla);
  if (p.y < caja.top) return null;
  let celda = 0;
  let menor = Infinity;
  o.rejilla.forEach((r, n) => {
    const d = distanciaARect(p, r);
    if (d < menor) {
      menor = d;
      celda = n;
    }
  });
  const r = o.rejilla[celda];
  const afuera = p.x < caja.left || p.x > caja.right || p.y > caja.bottom;
  const alcance = (o.alcanceAfuera ?? ALCANCE_AFUERA) * Math.min(r.right - r.left, r.bottom - r.top);
  if (afuera && menor > alcance) return null;
  return o.ocupadas[celda] ?? null;
}
