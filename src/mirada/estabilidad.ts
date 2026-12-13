// Estabilidad de la mirada al calibrar. Una mirada lenta e inestable llega
// tarde al blanco y en saltitos: en vez de esperar un tiempo fijo se espera a
// que el iris se quede quieto (con un máximo, para no trabar la calibración),
// se junta un rato y se usa el tramo más quieto, sin los parpadeos.
// La dispersión se mide sobre el iris promedio, en anchos de ojo (rasgos.ts).

import { CERRADO_SIEMPRE, RASGO } from './rasgos';

/** Un cuadro de la cámara: hora (ms), rasgos (rasgosCompletos) y apertura de los ojos. */
export interface MuestraT {
  t: number;
  rasgos: number[];
  apertura: number;
}

/** 1,4826 × MAD es el desvío estándar si el ruido es normal, y aguanta los cuadros que se escapan. */
const K_MAD = 1.4826;
/** Muestras mínimas en el tramo final para decidir que la mirada está quieta. */
const MUESTRAS_QUIETA = 4;
/** Un cuadro con menos apertura que esta fracción de la mediana del punto es un parpadeo. */
const FRACCION_PARPADEO = 0.5;
/** Se rehace un punto si su dispersión pasa este múltiplo de la mediana de todos. */
const MULTIPLO_DISPERSO = 2;

function mediana(v: readonly number[]): number {
  const o = [...v].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

function desvioRobusto(v: readonly number[]): number {
  const m = mediana(v);
  return K_MAD * mediana(v.map((x) => Math.abs(x - m)));
}

/** hypot(1,4826·MAD x, 1,4826·MAD y) del iris promedio. Sin muestras es infinita. */
export function dispersionIris(ms: readonly MuestraT[]): number {
  if (!ms.length) return Infinity;
  return Math.hypot(
    desvioRobusto(ms.map((m) => m.rasgos[RASGO.irisX])),
    desvioRobusto(ms.map((m) => m.rasgos[RASGO.irisY])),
  );
}

export interface OpcionesEspera {
  /** Antes de esto nunca está quieta (ms). */
  minimoMs?: number;
  /** A este tiempo se junta igual y el punto queda marcado para rehacer (ms). */
  maximoMs?: number;
  /** Tramo final que se mira para decidir (ms). */
  ventanaMs?: number;
  /** Quieta si la dispersión del tramo final es menor que factor × referencia. */
  factor?: number;
  /** Sin referencia (los 2 primeros puntos), quieta a este tiempo (ms). */
  sinReferenciaMs?: number;
}

export type EstadoEspera = 'esperando' | 'quieta' | 'vencida';

/**
 * Espera a que la mirada se quede quieta en un punto de calibración.
 * `referencia` es la mediana de la dispersión estable de los puntos
 * anteriores (null en los 2 primeros). Con los ojos cerrados (< 0,05) el iris
 * no se ve: esos cuadros no cuentan.
 */
export class EsperaQuieta {
  private readonly muestras: MuestraT[] = [];
  private readonly referencia: number | null;
  private readonly minimoMs: number;
  private readonly maximoMs: number;
  private readonly ventanaMs: number;
  private readonly factor: number;
  private readonly sinReferenciaMs: number;

  constructor(
    private readonly inicio: number,
    referencia: number | null,
    { minimoMs = 500, maximoMs = 3000, ventanaMs = 400, factor = 1.5, sinReferenciaMs = 800 }: OpcionesEspera = {},
  ) {
    this.referencia = referencia !== null && Number.isFinite(referencia) ? referencia : null;
    this.minimoMs = minimoMs;
    this.maximoMs = maximoMs;
    this.ventanaMs = ventanaMs;
    this.factor = factor;
    this.sinReferenciaMs = sinReferenciaMs;
  }

  /** Suma un cuadro (en orden de llegada). Solo se guarda el tramo final. */
  agregar(m: MuestraT): void {
    this.muestras.push(m);
    while (this.muestras.length && this.muestras[0].t < m.t - this.ventanaMs) this.muestras.shift();
  }

  estado(ahora: number): EstadoEspera {
    const pasado = ahora - this.inicio;
    if (pasado < this.minimoMs) return 'esperando';
    if (this.quieta(ahora, pasado)) return 'quieta';
    return pasado >= this.maximoMs ? 'vencida' : 'esperando';
  }

  private quieta(ahora: number, pasado: number): boolean {
    if (this.referencia === null) return pasado >= this.sinReferenciaMs;
    const desde = Math.max(this.inicio, ahora - this.ventanaMs);
    const recientes = this.muestras.filter((m) => m.t >= desde && m.t <= ahora && m.apertura >= CERRADO_SIEMPRE);
    return recientes.length >= MUESTRAS_QUIETA && dispersionIris(recientes) < this.factor * this.referencia;
  }
}

export interface OpcionesSubventana {
  ventanaMs?: number;
  minimoMuestras?: number;
}

/**
 * El tramo de `ventanaMs` con menos dispersión del iris. Si la cámara va lenta
 * y en ese tiempo hay menos de `minimoMuestras`, el tramo se estira hasta
 * tenerlas. null si en total hay menos. A igual dispersión, el primero.
 */
export function mejorSubventana(
  ms: readonly MuestraT[],
  { ventanaMs = 600, minimoMuestras = 8 }: OpcionesSubventana = {},
): { muestras: MuestraT[]; dispersion: number } | null {
  const orden = [...ms].sort((a, b) => a.t - b.t);
  let mejor: { muestras: MuestraT[]; dispersion: number } | null = null;
  for (let i = 0; i + minimoMuestras <= orden.length; i++) {
    let fin = i + minimoMuestras;
    while (fin < orden.length && orden[fin].t - orden[i].t < ventanaMs) fin++;
    const tramo = orden.slice(i, fin);
    const d = dispersionIris(tramo);
    const dispersion = Number.isNaN(d) ? Infinity : d;
    if (!mejor || dispersion < mejor.dispersion) mejor = { muestras: tramo, dispersion };
  }
  return mejor;
}

/**
 * Saca los cuadros con los ojos cerrados: apertura < 0,05 o < 0,5 × la
 * mediana de la apertura del punto. Mirar abajo baja los párpados de todo el
 * punto, así que se compara con su propia mediana y no con un umbral fijo.
 */
export function sinParpadeos<T extends { apertura: number }>(ms: readonly T[]): { quedan: T[]; descartados: number } {
  const validas = ms.map((m) => m.apertura).filter((a) => Number.isFinite(a));
  const limite = validas.length ? Math.max(CERRADO_SIEMPRE, FRACCION_PARPADEO * mediana(validas)) : Infinity;
  const quedan = ms.filter((m) => m.apertura >= limite);
  return { quedan, descartados: ms.length - quedan.length };
}

/**
 * Índices de los puntos a rehacer: primero los marcados (no se aquietaron),
 * después los de dispersión mayor que 2 × la mediana. Los peores primero,
 * como mucho `maximo`.
 */
export function puntosARehacer(p: readonly { dispersion: number; marcado: boolean }[], maximo = 3): number[] {
  if (!p.length) return [];
  const disp = p.map((q) => (Number.isNaN(q.dispersion) ? Infinity : q.dispersion));
  const limite = MULTIPLO_DISPERSO * mediana(disp);
  // Infinity − Infinity da NaN: ahí decide el índice.
  const peorPrimero = (a: number, b: number) => disp[b] - disp[a] || a - b;
  const indices = p.map((_, i) => i);
  const marcados = indices.filter((i) => p[i].marcado).sort(peorPrimero);
  const dispersos = indices.filter((i) => !p[i].marcado && disp[i] > limite).sort(peorPrimero);
  return [...marcados, ...dispersos].slice(0, Math.max(0, maximo));
}
