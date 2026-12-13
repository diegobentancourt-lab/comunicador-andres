// Pictogramas de las opciones, como nodos de DOM (nunca innerHTML con datos):
// - un emoji en un <span>;
// - las flechas de Volver y Seguir, dibujadas en SVG: gruesas y del tamaño de
//   un emoji (una flecha de texto se ve chica y finita, y cambia con la letra);
// - una figura del cuerpo en SVG con la zona que duele marcada en rojo suave.
// Son decorativos para el lector de pantalla (aria-hidden) y nunca se dicen.

import type { Opcion, ZonaCuerpo } from '../tablero/vocabulario';

const SVG = 'http://www.w3.org/2000/svg';
const GRIS = '#9aa7b4';
/** Cabeza oscura: la figura se ve de atrás (espalda). */
const GRIS_NUCA = '#5f6b78';
const OJOS = '#3d4752';
const MARCA = { relleno: '#d0574f', borde: '#ffffff', radio: 10 };
const CENTRO_MARCA: Record<ZonaCuerpo, { x: number; y: number }> = {
  // En la frente, bien arriba de los ojos.
  cabeza: { x: 50, y: 12 },
  pecho: { x: 50, y: 49 },
  panza: { x: 50, y: 71 },
  espalda: { x: 50, y: 59 },
};
/** Trazo de cada flecha (Volver ←, Seguir →) en una caja de 68 × 52. */
const FLECHAS: ReadonlyMap<string, string> = new Map([
  ['←', 'M62 26H6M25 7 6 26l19 19'],
  ['→', 'M6 26h56M43 7l19 19-19 19'],
]);

type Atributos = Record<string, string | number>;

function forma(padre: SVGElement, nombre: string, atributos: Atributos): void {
  const el = document.createElementNS(SVG, nombre);
  for (const [clave, valor] of Object.entries(atributos)) el.setAttribute(clave, String(valor));
  padre.appendChild(el);
}

function svgPicto(clase: string, viewBox: string): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', viewBox);
  svg.setAttribute('class', clase);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  return svg;
}

/** Figura de frente (con ojos) o de atrás (espalda), con la zona marcada. */
function figuraCuerpo(zona: ZonaCuerpo): SVGSVGElement {
  const svg = svgPicto('picto cuerpo', '0 0 100 120');
  const deAtras = zona === 'espalda';
  // Cabeza grande: deja lugar para la marca en la frente con los ojos más abajo.
  forma(svg, 'circle', { cx: 50, cy: 19, r: 16, fill: deAtras ? GRIS_NUCA : GRIS });
  forma(svg, 'rect', { x: 45, y: 33, width: 10, height: 6, fill: GRIS });
  forma(svg, 'rect', { x: 30, y: 38, width: 40, height: 46, rx: 12, fill: GRIS });
  forma(svg, 'rect', { x: 18, y: 40, width: 10, height: 40, rx: 5, fill: GRIS });
  forma(svg, 'rect', { x: 72, y: 40, width: 10, height: 40, rx: 5, fill: GRIS });
  forma(svg, 'rect', { x: 34, y: 82, width: 13, height: 34, rx: 6, fill: GRIS });
  forma(svg, 'rect', { x: 53, y: 82, width: 13, height: 34, rx: 6, fill: GRIS });
  if (!deAtras) {
    forma(svg, 'circle', { cx: 44, cy: 28, r: 2, fill: OJOS });
    forma(svg, 'circle', { cx: 56, cy: 28, r: 2, fill: OJOS });
  }
  const c = CENTRO_MARCA[zona];
  forma(svg, 'circle', { cx: c.x, cy: c.y, r: MARCA.radio, fill: MARCA.relleno, stroke: MARCA.borde, 'stroke-width': 2 });
  return svg;
}

/** Flecha gruesa del color del texto (`currentColor`). */
function flecha(trazo: string): SVGSVGElement {
  const svg = svgPicto('picto flechita', '0 0 68 52');
  forma(svg, 'path', {
    d: trazo, fill: 'none', stroke: 'currentColor', 'stroke-width': 9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round',
  });
  return svg;
}

/** El pictograma de una opción, o null si no tiene. */
export function crearPictograma(o: Pick<Opcion, 'icono' | 'cuerpo'>): Element | null {
  if (o.cuerpo !== undefined) return figuraCuerpo(o.cuerpo);
  if (!o.icono) return null;
  const trazo = FLECHAS.get(o.icono);
  if (trazo !== undefined) return flecha(trazo);
  const span = document.createElement('span');
  span.className = 'picto';
  span.setAttribute('aria-hidden', 'true');
  span.textContent = o.icono;
  return span;
}
