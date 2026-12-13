// Corrección de la deriva de la mirada. Con el rato la cabeza se acomoda y el
// punto predicho se corre aunque la calibración siga sirviendo. Se corrige
// sumando un desplazamiento a lo predicho, en dos partes:
// - base: la mide "Recentrar", mirando un punto conocido un momento;
// - auto: se aprende de a poco de las selecciones (ajuste apagado por defecto)
//   y se deshace si la selección fue un error ("No, me equivoqué").
// Se usan medianas, que aguantan las miradas que se escapan y los cuadros malos.

import type { Punto } from './calibracion';

/** Muestras mínimas para recentrar (el punto se mira 1,5 s). */
const MUESTRAS_RECENTRAR = 8;
/** Muestras mínimas para aprender de una selección. */
const MUESTRAS_APRENDER = 5;

/**
 * Dispersión máxima de las muestras, como fracción del lado menor de la celda.
 * Si es mayor, la mirada no estuvo quieta y no sirve para corregir.
 */
export const DISPERSION_MAXIMA = 0.35;

function mediana(v: readonly number[]): number {
  const o = [...v].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

/** Acota `v` entre −tope y tope. */
function acotar(v: number, tope: number): number {
  return Math.max(-tope, Math.min(tope, v));
}

/** Mediana de las x y mediana de las y, por separado; null sin puntos. */
export function medianaPuntos(ps: readonly Punto[]): Punto | null {
  if (!ps.length) return null;
  return { x: mediana(ps.map((p) => p.x)), y: mediana(ps.map((p) => p.y)) };
}

/** Mediana de la distancia de cada punto a la mediana. Sin puntos es infinita: no sirve. */
export function dispersion(ps: readonly Punto[]): number {
  const m = medianaPuntos(ps);
  if (!m) return Infinity;
  return mediana(ps.map((p) => Math.hypot(p.x - m.x, p.y - m.y)));
}

/**
 * Desplazamiento que lleva la mediana de lo predicho al blanco que se miró.
 * null si hay menos de 8 muestras o si la dispersión no es menor que
 * `maxDispersion` (px): ahí no se puede saber dónde miraba.
 */
export function calcularRecentrado(predichos: readonly Punto[], blanco: Punto, maxDispersion: number): Punto | null {
  const m = medianaPuntos(predichos);
  if (!m || predichos.length < MUESTRAS_RECENTRAR) return null;
  // Escrito así para que una dispersión NaN también se rechace.
  if (!(dispersion(predichos) < maxDispersion)) return null;
  return { x: blanco.x - m.x, y: blanco.y - m.y };
}

export interface OpcionesDeriva {
  /** Fracción del error que se corrige en cada selección. */
  alfa?: number;
  /** Tope de lo automático en cada eje, como fracción del ancho y alto de la celda. */
  maxFraccion?: number;
  /** Dispersión máxima para aprender, como fracción del lado menor de la celda. */
  maxDispersionFraccion?: number;
}

export class CorreccionDeriva {
  private readonly alfa: number;
  private readonly maxFraccion: number;
  private readonly maxDispersionFraccion: number;
  private desplazamientoBase: Punto = { x: 0, y: 0 };
  private desplazamientoAuto: Punto = { x: 0, y: 0 };
  /** Lo automático antes del último aprender, para poder deshacerlo. */
  private autoAnterior: Punto | null = null;

  constructor({ alfa = 0.2, maxFraccion = 0.3, maxDispersionFraccion = DISPERSION_MAXIMA }: OpcionesDeriva = {}) {
    this.alfa = alfa;
    this.maxFraccion = maxFraccion;
    this.maxDispersionFraccion = maxDispersionFraccion;
  }

  /** Desplazamiento medido al recentrar (px). */
  get base(): Punto {
    return { ...this.desplazamientoBase };
  }

  /** Desplazamiento aprendido de las selecciones (px). */
  get auto(): Punto {
    return { ...this.desplazamientoAuto };
  }

  /** Punto corregido: p + base + auto. */
  aplicar(p: Punto): Punto {
    return {
      x: p.x + this.desplazamientoBase.x + this.desplazamientoAuto.x,
      y: p.y + this.desplazamientoBase.y + this.desplazamientoAuto.y,
    };
  }

  /** Recentrar: la base pasa a ser el desplazamiento medido y lo automático vuelve a 0. */
  fijarBase(desplazamiento: Punto): void {
    this.desplazamientoBase = { x: desplazamiento.x, y: desplazamiento.y };
    this.desplazamientoAuto = { x: 0, y: 0 };
    this.autoAnterior = null;
  }

  /**
   * Aprende de una selección. `muestras` son los puntos sin corregir de los
   * últimos 600 ms y `centro` el de la celda elegida. Mueve lo automático una
   * fracción `alfa` del error que queda, con un tope por eje. Devuelve false, sin
   * cambiar nada, con menos de 5 muestras o con la mirada dispersa.
   */
  aprender(muestras: readonly Punto[], centro: Punto, celda: { ancho: number; alto: number }): boolean {
    // Si esta selección no enseña nada, "deshacer" no tiene que tocar lo que
    // se aprendió de una selección anterior.
    this.autoAnterior = null;
    const m = medianaPuntos(muestras);
    if (!m || muestras.length < MUESTRAS_APRENDER) return false;
    const maxDispersion = this.maxDispersionFraccion * Math.min(celda.ancho, celda.alto);
    if (!(dispersion(muestras) < maxDispersion)) return false;
    const corregido = this.aplicar(m);
    const auto = this.desplazamientoAuto;
    this.autoAnterior = { ...auto };
    this.desplazamientoAuto = {
      x: acotar(auto.x + this.alfa * (centro.x - corregido.x), this.maxFraccion * celda.ancho),
      y: acotar(auto.y + this.alfa * (centro.y - corregido.y), this.maxFraccion * celda.alto),
    };
    return true;
  }

  /** Vuelve lo automático a como estaba antes del último aprender (una sola vez). */
  deshacer(): void {
    if (!this.autoAnterior) return;
    this.desplazamientoAuto = this.autoAnterior;
    this.autoAnterior = null;
  }

  /** Olvida la base y lo automático. */
  reiniciar(): void {
    this.desplazamientoBase = { x: 0, y: 0 };
    this.desplazamientoAuto = { x: 0, y: 0 };
    this.autoAnterior = null;
  }
}
