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
