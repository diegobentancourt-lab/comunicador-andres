// Pictogramas de las opciones, como nodos de DOM (nunca innerHTML con datos):
// - un emoji (o una flecha de texto) en un <span>;
// - una figura del cuerpo en SVG con la zona que duele marcada en rojo suave.
// Son decorativos para el lector de pantalla (aria-hidden) y nunca se dicen.

import type { Opcion, ZonaCuerpo } from '../tablero/vocabulario';

const SVG = 'http://www.w3.org/2000/svg';
const GRIS = '#9aa7b4';
/** Cabeza oscura: la figura se ve de atrás (espalda). */
const GRIS_NUCA = '#5f6b78';
const OJOS = '#3d4752';
const MARCA = { relleno: '#d0574f', borde: '#ffffff' };
const CENTRO_MARCA: Record<ZonaCuerpo, { x: number; y: number }> = {
  cabeza: { x: 50, y: 15 },
  pecho: { x: 50, y: 50 },
  panza: { x: 50, y: 70 },
  espalda: { x: 50, y: 56 },
};

type Atributos = Record<string, string | number>;

function forma(padre: SVGElement, nombre: string, atributos: Atributos): void {
  const el = document.createElementNS(SVG, nombre);
  for (const [clave, valor] of Object.entries(atributos)) el.setAttribute(clave, String(valor));
  padre.appendChild(el);
}

/** Figura de frente (con ojos) o de atrás (espalda), con la zona marcada. */
function figuraCuerpo(zona: ZonaCuerpo): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 100 120');
  svg.setAttribute('class', 'picto cuerpo');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const deAtras = zona === 'espalda';
  forma(svg, 'circle', { cx: 50, cy: 20, r: 14, fill: deAtras ? GRIS_NUCA : GRIS });
  forma(svg, 'rect', { x: 45, y: 33, width: 10, height: 6, fill: GRIS });
  forma(svg, 'rect', { x: 30, y: 38, width: 40, height: 46, rx: 12, fill: GRIS });
  forma(svg, 'rect', { x: 18, y: 40, width: 10, height: 40, rx: 5, fill: GRIS });
  forma(svg, 'rect', { x: 72, y: 40, width: 10, height: 40, rx: 5, fill: GRIS });
  forma(svg, 'rect', { x: 34, y: 82, width: 13, height: 34, rx: 6, fill: GRIS });
  forma(svg, 'rect', { x: 53, y: 82, width: 13, height: 34, rx: 6, fill: GRIS });
  if (!deAtras) {
    forma(svg, 'circle', { cx: 45, cy: 18, r: 1.8, fill: OJOS });
    forma(svg, 'circle', { cx: 55, cy: 18, r: 1.8, fill: OJOS });
  }
  const c = CENTRO_MARCA[zona];
  forma(svg, 'circle', { cx: c.x, cy: c.y, r: 7, fill: MARCA.relleno, stroke: MARCA.borde, 'stroke-width': 2 });
  return svg;
}

/** El pictograma de una opción, o null si no tiene. */
export function crearPictograma(o: Pick<Opcion, 'icono' | 'cuerpo'>): Element | null {
  if (o.cuerpo !== undefined) return figuraCuerpo(o.cuerpo);
  if (!o.icono) return null;
  const span = document.createElement('span');
  // Las flechas de texto (Volver, Seguir) van un poco más grandes para pesar como un dibujo.
  span.className = /^[←-⇿]$/.test(o.icono) ? 'picto flechita' : 'picto';
  span.setAttribute('aria-hidden', 'true');
  span.textContent = o.icono;
  return span;
}
