// Corrección de la deriva de la mirada. Con el rato la cabeza se acomoda y el
// punto predicho se corre aunque la calibración siga sirviendo. Se corrige
// sumando un desplazamiento a lo predicho, en dos partes:
// - base: la mide "Recentrar", mirando un punto conocido un momento;
// - auto: se aprende de a poco de las selecciones (ajuste apagado por defecto)
//   y se deshace si la selección fue un error ("No, me equivoqué" en 5 s o menos).
// Se usan medianas, que aguantan las miradas que se escapan y los cuadros malos.
// Además, si las últimas selecciones quedaron corridas, se le sugiere al
// cuidador recentrar (SugerenciaRecentrar).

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
  /** Hasta cuánto después de aprender se puede deshacer (ms). */
  plazoDeshacerMs?: number;
}

export class CorreccionDeriva {
  private readonly alfa: number;
  private readonly maxFraccion: number;
  private readonly maxDispersionFraccion: number;
  private readonly plazoDeshacerMs: number;
  private desplazamientoBase: Punto = { x: 0, y: 0 };
  private desplazamientoAuto: Punto = { x: 0, y: 0 };
  /** Lo automático antes del último aprender, y cuándo se aprendió, para poder deshacerlo. */
  private anterior: { auto: Punto; ms: number } | null = null;

  constructor({
    alfa = 0.1, maxFraccion = 0.3, maxDispersionFraccion = DISPERSION_MAXIMA, plazoDeshacerMs = 5000,
  }: OpcionesDeriva = {}) {
    this.alfa = alfa;
    this.maxFraccion = maxFraccion;
    this.maxDispersionFraccion = maxDispersionFraccion;
    this.plazoDeshacerMs = plazoDeshacerMs;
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
    this.anterior = null;
  }

  /**
   * Aprende de una selección hecha en `ahora`. `muestras` son los puntos sin
   * corregir de los últimos 600 ms y `centro` el de la celda elegida. Mueve lo
   * automático una fracción `alfa` del error que queda, con un tope por eje.
   * Devuelve false, sin cambiar nada, con menos de 5 muestras o con la mirada dispersa.
   */
  aprender(muestras: readonly Punto[], centro: Punto, celda: { ancho: number; alto: number }, ahora: number): boolean {
    // Si esta selección no enseña nada, "deshacer" no tiene que tocar lo que
    // se aprendió de una selección anterior.
    this.anterior = null;
    const m = medianaPuntos(muestras);
    if (!m || muestras.length < MUESTRAS_APRENDER) return false;
    const maxDispersion = this.maxDispersionFraccion * Math.min(celda.ancho, celda.alto);
    if (!(dispersion(muestras) < maxDispersion)) return false;
    const corregido = this.aplicar(m);
    const auto = this.desplazamientoAuto;
    this.anterior = { auto: { ...auto }, ms: ahora };
    this.desplazamientoAuto = {
      x: acotar(auto.x + this.alfa * (centro.x - corregido.x), this.maxFraccion * celda.ancho),
      y: acotar(auto.y + this.alfa * (centro.y - corregido.y), this.maxFraccion * celda.alto),
    };
    return true;
  }

  /**
   * Vuelve lo automático a como estaba antes del último aprender, una sola vez y
   * solo si fue hace `plazoDeshacerMs` (5 s) o menos. Devuelve si deshizo algo.
   */
  deshacer(ahora: number): boolean {
    const anterior = this.anterior;
    if (!anterior || ahora - anterior.ms > this.plazoDeshacerMs) return false;
    this.desplazamientoAuto = anterior.auto;
    this.anterior = null;
    return true;
  }

  /** Olvida la base y lo automático. */
  reiniciar(): void {
    this.desplazamientoBase = { x: 0, y: 0 };
    this.desplazamientoAuto = { x: 0, y: 0 };
    this.anterior = null;
  }
}

/** Error de una selección en fracciones de celda: máx(|dx|/ancho, |dy|/alto). */
export function errorSeleccion(mediana: Punto, centro: Punto, celda: { ancho: number; alto: number }): number {
  return Math.max(Math.abs(mediana.x - centro.x) / celda.ancho, Math.abs(mediana.y - centro.y) / celda.alto);
}

/**
 * Sugerir recentrar, solo para el cuidador: se prende cuando la mediana del
 * error de las últimas 3 selecciones (en fracciones de celda) pasa 0,25.
 * Nunca cambia nada solo; se apaga al recentrar o calibrar (reiniciar).
 */
export class SugerenciaRecentrar {
  private readonly ultimas: number;
  private readonly umbral: number;
  private errores: number[] = [];

  constructor({ ultimas = 3, umbral = 0.25 }: { ultimas?: number; umbral?: number } = {}) {
    this.ultimas = ultimas;
    this.umbral = umbral;
  }

  /** Suma el error de una selección; se queda solo con los últimos. Un error sin número no cuenta. */
  agregar(error: number): void {
    if (!Number.isFinite(error)) return;
    this.errores.push(error);
    while (this.errores.length > this.ultimas) this.errores.shift();
  }

  reiniciar(): void {
    this.errores = [];
  }

  /** Mediana del error de las últimas selecciones; null hasta tenerlas todas. */
  get medianaUltimas(): number | null {
    return this.errores.length < this.ultimas ? null : mediana(this.errores);
  }

  get sugerir(): boolean {
    const m = this.medianaUltimas;
    return m !== null && m > this.umbral;
  }
}
