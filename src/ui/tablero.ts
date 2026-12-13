// Dibuja una VistaArmada en la grilla de 3×3 y el encabezado fino de arriba.
// Los rects de los objetivos se miden al dibujar y cuando cambia el tamaño del
// tablero (ventana, controles, pantalla completa), nunca en cada cuadro: leerlos
// en cada cuadro obliga al navegador a recalcular el diseño, y la Mac vieja no da.

import { rejillaUniforme, type Rect } from '../mirada/objetivo';
import type { Area, VistaArmada } from '../tablero/navegacion';
import { crearPictograma } from './pictogramas';

export interface ElementosEncabezado {
  titulo: HTMLElement;
  ultima: HTMLElement;
  estado: HTMLElement;
}

export interface Tablero {
  /** Dibuja la vista (nueva o la misma con otra etiqueta) y mide los rects. */
  mostrar(v: VistaArmada): void;
  /** Rects de los objetivos, en el orden de la vista (guardados, no se miden acá). */
  rects(): Rect[];
  /** Las 9 celdas de la grilla, fila por fila (guardadas al medir). */
  rejilla(): Rect[];
  /** Tamaño de una celda de la grilla. */
  celda(): { ancho: number; alto: number };
  /** Marca el objetivo que se está mirando y su barra (0 a 1); null: ninguno. */
  pintar(indice: number | null, progreso: number): void;
  /** Marca el último elegido; null: ninguno. */
  marcarElegido(indice: number | null): void;
  /** "Dijo: …" y el estado; solo escribe lo que cambió. */
  encabezado(e: { ultima?: string; estado?: string }): void;
}

/**
 * Tamaño de letra del tablero según la celda: entran el pictograma (1,3 letras)
 * y la etiqueta en dos líneas sin desbordar. Si la vista tiene una figura del
 * cuerpo (2,2 letras de alto), se le suma lo que tiene de más.
 */
const LETRA = {
  minimo: 16, maximo: 46, altoEnLetras: 3.9, extraCuerpoEnLetras: 0.9, altoFijoPx: 36, anchoEnLetras: 9, anchoFijoPx: 24,
};

const ubicar = (el: HTMLElement, a: Area) => {
  el.style.gridRow = `${a.fila + 1} / span ${a.filas}`;
  el.style.gridColumn = `${a.columna + 1} / span ${a.columnas}`;
};

function div(clase: string, texto?: string): HTMLDivElement {
  const el = document.createElement('div');
  el.className = clase;
  if (texto !== undefined) el.textContent = texto;
  return el;
}

export function crearTablero(contenedor: HTMLElement, cabecera: ElementosEncabezado): Tablero {
  let celdas: HTMLElement[] = [];
  let barras: HTMLElement[] = [];
  let rects: Rect[] = [];
  let rejilla: Rect[] = [];
  let pintado: number | null = null;
  let barraPintada = '';
  let elegido: number | null = null;
  let conCuerpo = false;
  const escrito = new Map<HTMLElement, string>();

  const escribir = (el: HTMLElement, texto: string) => {
    if (escrito.get(el) === texto) return;
    escrito.set(el, texto);
    el.textContent = texto;
  };

  /** Mide los rects y ajusta la letra al tamaño de una celda común. */
  function medir(): void {
    rects = celdas.map((c) => {
      const r = c.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    });
    // La grilla sale de la caja de contenido: el relleno y el hueco se leen acá, nunca por cuadro.
    const caja = contenedor.getBoundingClientRect();
    const estilo = getComputedStyle(contenedor);
    const px = (v: string) => parseFloat(v) || 0;
    rejilla = rejillaUniforme({
      left: caja.left + px(estilo.paddingLeft),
      top: caja.top + px(estilo.paddingTop),
      right: caja.right - px(estilo.paddingRight),
      bottom: caja.bottom - px(estilo.paddingBottom),
    }, px(estilo.rowGap));
    const comun = celdas.findIndex((c) => c.dataset.comun === '1');
    if (comun < 0) return;
    const alto = rects[comun].bottom - rects[comun].top;
    const ancho = rects[comun].right - rects[comun].left;
    if (alto <= 0 || ancho <= 0) return;
    const altoEnLetras = LETRA.altoEnLetras + (conCuerpo ? LETRA.extraCuerpoEnLetras : 0);
    const letra = Math.min(
      (alto - LETRA.altoFijoPx) / altoEnLetras,
      (ancho - LETRA.anchoFijoPx) / LETRA.anchoEnLetras,
      LETRA.maximo,
    );
    contenedor.style.fontSize = Math.max(LETRA.minimo, Math.floor(letra)) + 'px';
  }

  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => medir()).observe(contenedor);
  else window.addEventListener('resize', medir);

  return {
    mostrar(v) {
      contenedor.textContent = '';
      celdas = [];
      barras = [];
      pintado = null;
      barraPintada = '';
      elegido = null;
      conCuerpo = v.objetivos.some((o) => o.cuerpo !== undefined);
      for (const o of v.objetivos) {
        const celda = div(`objetivo ${o.clase}`);
        ubicar(celda, o.area);
        if (o.area.filas === 1 && o.area.columnas === 1) celda.dataset.comun = '1';
        if (o.area.filas > 1) celda.classList.add('alta');
        const contenido = div('contenido');
        const picto = crearPictograma(o);
        if (picto) contenido.appendChild(picto);
        contenido.appendChild(div('etiqueta', o.etiqueta));
        celda.appendChild(contenido);
        if (o.flecha) {
          // Abre otra pantalla: flecha de texto al borde derecho, apagada.
          celda.classList.add('con-flecha');
          const flecha = document.createElement('span');
          flecha.className = 'flecha';
          flecha.setAttribute('aria-hidden', 'true');
          flecha.textContent = '\u2192';
          celda.appendChild(flecha);
        }
        const barra = div('bar');
        celda.appendChild(barra);
        contenedor.appendChild(celda);
        celdas.push(celda);
        barras.push(barra);
      }
      if (v.texto) {
        const texto = div('texto');
        ubicar(texto, v.texto.area);
        texto.appendChild(div('principal', v.texto.principal));
        if (v.texto.ayuda) texto.appendChild(div('ayuda', v.texto.ayuda));
        contenedor.appendChild(texto);
      }
      document.body.classList.toggle('descanso', v.tono === 'descanso');
      escribir(cabecera.titulo, v.titulo);
      medir();
    },

    rects: () => rects,
    rejilla: () => rejilla,
    celda: () => (rejilla[0] ? { ancho: rejilla[0].right - rejilla[0].left, alto: rejilla[0].bottom - rejilla[0].top } : { ancho: 1, alto: 1 }),

    pintar(indice, progreso) {
      if (indice !== pintado) {
        if (pintado !== null && celdas[pintado]) {
          celdas[pintado].classList.remove('mirando');
          barras[pintado].style.transform = '';
        }
        if (indice !== null) celdas[indice]?.classList.add('mirando');
        pintado = indice;
        barraPintada = '';
      }
      if (indice === null || !barras[indice]) return;
      const escala = `scaleX(${Math.min(1, Math.max(0, progreso)).toFixed(3)})`;
      if (escala === barraPintada) return;
      barraPintada = escala;
      barras[indice].style.transform = escala;
    },

    marcarElegido(indice) {
      if (elegido !== null) celdas[elegido]?.classList.remove('elegido');
      elegido = indice;
      if (indice !== null) celdas[indice]?.classList.add('elegido');
    },

    encabezado({ ultima, estado }) {
      if (ultima !== undefined) escribir(cabecera.ultima, ultima);
      if (estado !== undefined) escribir(cabecera.estado, estado);
    },
  };
}
