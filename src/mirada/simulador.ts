// Simulador de una mirada imperfecta. A partir de dónde mira la persona de
// verdad, arma lo que "ve" la app con una webcam: corrimiento fijo, temblor,
// nistagmo, escapadas, deriva, parpadeos y 15 cuadros por segundo con
// retención. Es puro y con semilla: la misma semilla da siempre la misma serie.
// Lo usa el banco de pruebas de la selección para probar cada cambio de
// precisión antes de que llegue a él.

import type { Punto } from './calibracion';

export type NombrePerfil = 'bueno' | 'webcam' | 'inestable' | 'nistagmo' | 'deriva';

export interface PerfilMirada {
  /** Corrimiento fijo de la mirada (px). */
  corrimiento: Punto;
  /** Temblor: desvío del ruido normal, por eje y por cuadro (px). */
  sigma: number;
  /** Oscilación en x. */
  nistagmo?: { amplitud: number; frecuenciaHz: number };
  /** Escapadas cortas hacia una dirección al azar. */
  saltos?: { porSegundo: number; distancia: number; duracionMs: number };
  /** Deriva lenta (px/s). */
  deriva?: Punto;
  /** Parpadeos; por defecto, sí. */
  parpadeos?: boolean;
  /** La persona: cuánto tarda en ir al blanco nuevo (ms). Lo usa el banco. */
  latenciaMs: number;
  /** La persona: fracción del camino que le falta al primer salto. Lo usa el banco. */
  dismetria: number;
}

// El corrimiento es (0,8; 0,6) × |O|: con 0,6 × 80 = 48 px en vertical, el error
// de "webcam" queda en 0,19 de celda, debajo del 0,25 de "sugerir recentrar".
export const PERFILES: Readonly<Record<NombrePerfil, PerfilMirada>> = {
  bueno: { corrimiento: { x: 24, y: 18 }, sigma: 25, latenciaMs: 300, dismetria: 0 },
  webcam: { corrimiento: { x: 64, y: 48 }, sigma: 50, latenciaMs: 300, dismetria: 0 },
  inestable: {
    corrimiento: { x: 64, y: 48 },
    sigma: 70,
    saltos: { porSegundo: 0.5, distancia: 120, duracionMs: 250 },
    latenciaMs: 400,
    dismetria: 0.25,
  },
  nistagmo: {
    corrimiento: { x: 64, y: 48 },
    sigma: 50,
    nistagmo: { amplitud: 60, frecuenciaHz: 3 },
    latenciaMs: 300,
    dismetria: 0,
  },
  deriva: { corrimiento: { x: 64, y: 48 }, sigma: 50, deriva: { x: 0, y: -5 }, latenciaMs: 300, dismetria: 0 },
};

/** Sin ruido ni parpadeos: la app ve lo que la persona mira. Sirve para probar el banco. */
export const SIN_RUIDO: PerfilMirada = {
  corrimiento: { x: 0, y: 0 },
  sigma: 0,
  parpadeos: false,
  latenciaMs: 300,
  dismetria: 0,
};

export const CUADROS_POR_SEGUNDO = 15;
export const PARPADEO = { cadaMs: 4000, variacionMs: 1000, duracionMs: 150 } as const;

const MS_POR_CUADRO = 1000 / CUADROS_POR_SEGUNDO;
const CERO: Punto = { x: 0, y: 0 };

/** Números al azar con semilla (mulberry32), en [0, 1). */
export function crearAzar(semilla: number): () => number {
  let estado = semilla | 0;
  return () => {
    estado = (estado + 0x6d2b79f5) | 0;
    let t = Math.imul(estado ^ (estado >>> 15), estado | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Un número de una normal estándar (Box–Muller). Usa dos números de `azar`. */
export function normal(azar: () => number): number {
  const u = 1 - azar(); // en (0, 1]: el logaritmo nunca es infinito
  const v = azar();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export interface MuestraSimulada {
  /** Lo que ve la app; null con los ojos cerrados. */
  punto: Punto | null;
  ojosCerrados: boolean;
  /** true solo en la primera muestra de cada cuadro. */
  nuevo: boolean;
  /** Hay una escapada en curso. */
  enSalto: boolean;
}

/** Lo sorteado para un cuadro. */
interface Cuadro {
  /** Hora nominal del cuadro (ms). */
  ms: number;
  ruido: Punto;
  enSalto: boolean;
  cerrado: boolean;
}

const indiceCuadro = (ms: number): number => Math.floor((ms * CUADROS_POR_SEGUNDO) / 1000);

function copiar(m: MuestraSimulada, nuevo: boolean): MuestraSimulada {
  return { punto: m.punto && { x: m.punto.x, y: m.punto.y }, ojosCerrados: m.ojosCerrados, nuevo, enSalto: m.enSalto };
}

export class SimuladorMirada {
  private readonly perfil: PerfilMirada;
  private readonly azar: () => number;
  private readonly inicio: number;
  private readonly fase: number;
  private origenDeriva: number;
  /** Último cuadro sorteado. */
  private cuadro: number;
  /** La muestra del último cuadro: se repite hasta el próximo. */
  private retenida: MuestraSimulada | null = null;
  private salto: Punto = CERO;
  private finSalto = -Infinity;
  private proximoParpadeo: number;
  private finParpadeo = -Infinity;

  /** `inicioMs`: hora del primer cuadro; ahí empiezan la deriva y la cuenta de los parpadeos. */
  constructor(perfil: PerfilMirada, semilla: number, inicioMs = 0) {
    this.perfil = perfil;
    this.azar = crearAzar(semilla);
    this.inicio = inicioMs;
    this.origenDeriva = inicioMs;
    this.cuadro = indiceCuadro(inicioMs) - 1;
    // Sorteos del arranque, siempre en este orden: fase del nistagmo y primer parpadeo.
    this.fase = 2 * Math.PI * this.azar();
    this.proximoParpadeo = inicioMs + this.intervaloParpadeo();
  }

  /** Lo que "ve" la app cuando la persona mira `real`. Cambia una vez por cuadro de 15 Hz. */
  muestra(real: Punto, ms: number): MuestraSimulada {
    const indice = indiceCuadro(ms);
    if (this.retenida && indice <= this.cuadro) return copiar(this.retenida, false);
    // Sortea cuadro por cuadro, también los que nadie pidió: así la serie depende
    // solo de la semilla y del número de cuadro, no de cada cuánto se llama.
    let cuadro = this.sortear(++this.cuadro);
    while (this.cuadro < indice) cuadro = this.sortear(++this.cuadro);
    this.retenida = this.armar(real, cuadro);
    return copiar(this.retenida, true);
  }

  /** La deriva vuelve a 0, como al recentrar. */
  reiniciar(ms: number): void {
    this.origenDeriva = ms;
  }

  private intervaloParpadeo(): number {
    return PARPADEO.cadaMs + (2 * this.azar() - 1) * PARPADEO.variacionMs;
  }

  /**
   * Sorteos de un cuadro, siempre los mismos y en el mismo orden (ruido en x e y,
   * escapada y su dirección), aunque el perfil no los use. Todo se calcula a la
   * hora nominal del cuadro.
   */
  private sortear(indice: number): Cuadro {
    const ms = indice * MS_POR_CUADRO;
    const ruido = { x: normal(this.azar), y: normal(this.azar) };
    const u = this.azar();
    const angulo = 2 * Math.PI * this.azar();
    const saltos = this.perfil.saltos;
    if (saltos && ms >= this.finSalto && u < saltos.porSegundo / CUADROS_POR_SEGUNDO) {
      this.finSalto = ms + saltos.duracionMs;
      this.salto = { x: saltos.distancia * Math.cos(angulo), y: saltos.distancia * Math.sin(angulo) };
    }
    if (ms >= this.proximoParpadeo) {
      this.finParpadeo = this.proximoParpadeo + PARPADEO.duracionMs;
      this.proximoParpadeo += this.intervaloParpadeo();
    }
    const cerrado = this.perfil.parpadeos !== false && ms < this.finParpadeo;
    return { ms, ruido, enSalto: ms < this.finSalto, cerrado };
  }

  private armar(real: Punto, c: Cuadro): MuestraSimulada {
    if (c.cerrado) return { punto: null, ojosCerrados: true, nuevo: true, enSalto: c.enSalto };
    const p = this.perfil;
    const oscilacion = p.nistagmo
      ? p.nistagmo.amplitud * Math.sin(2 * Math.PI * p.nistagmo.frecuenciaHz * ((c.ms - this.inicio) / 1000) + this.fase)
      : 0;
    const salto = c.enSalto ? this.salto : CERO;
    const deriva = p.deriva ?? CERO;
    const segundosDeriva = Math.max(0, c.ms - this.origenDeriva) / 1000;
    return {
      punto: {
        x: real.x + p.corrimiento.x + p.sigma * c.ruido.x + oscilacion + salto.x + deriva.x * segundosDeriva,
        y: real.y + p.corrimiento.y + p.sigma * c.ruido.y + salto.y + deriva.y * segundosDeriva,
      },
      ojosCerrados: false,
      nuevo: true,
      enSalto: c.enSalto,
    };
  }
}
