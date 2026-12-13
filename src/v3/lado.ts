// Versión 3: hacia qué lado mira (o gira la cabeza) la persona. Mirar o girar
// la cabeza cuenta igual: se usan juntos el iris y el giro de la cabeza
// ([iris x, iris y, giro x, giro y], los 4 primeros de rasgosMirada).
//
// Calibración de 5 puntos: la mediana de los rasgos mirando el centro, la
// izquierda (Sí), la derecha (No), arriba (enfermera) y abajo (Volver).
// u = derecha − izquierda. Un cuadro f se proyecta sobre u desde el centro:
// sx = ((f − centro)·u) / (|u|²/2), así la izquierda da ≈ −1 y la derecha ≈ +1.
// Pesa solo lo que se movió al calibrar: el iris, la cabeza o los dos.
// Lo mismo arriba/abajo con v = abajo − arriba → sy.

import { escribirJson, leerJson, type Almacen } from '../almacen';

export type Zona = 'si' | 'no' | 'enfermera' | 'volver';
export type PuntoCalibracion = 'centro' | 'izquierda' | 'derecha' | 'arriba' | 'abajo';
export const PUNTOS: readonly PuntoCalibracion[] = ['centro', 'izquierda', 'derecha', 'arriba', 'abajo'];

/** Cuántos rasgos se usan (iris x, iris y, giro x, giro y). */
export const N_RASGOS = 4;
export const CLAVE_CALIBRACION = 'comunicador.v3.calibracion';

/** La mediana de los rasgos en cada punto. */
export type CalibracionLado = Record<PuntoCalibracion, number[]>;

/** Menos separación que esto entre los dos lados es ruido, no un movimiento. */
export const SEPARACION_MINIMA = 0.02;
/** Muestras mínimas por punto. */
export const MUESTRAS_MINIMAS = 8;

export const ERRORES = {
  horizontal: 'No noté diferencia entre izquierda y derecha, probemos de nuevo',
  vertical: 'No noté diferencia entre arriba y abajo, probemos de nuevo',
  centro: 'El centro quedó corrido hacia un lado, probemos de nuevo',
  pocas: 'No vi bien la cara en todos los puntos, probemos de nuevo',
} as const;

function mediana(v: readonly number[]): number {
  const o = [...v].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

const resta = (a: readonly number[], b: readonly number[]) => a.map((x, i) => x - b[i]);
const punto = (a: readonly number[], b: readonly number[]) => a.reduce((s, x, i) => s + x * b[i], 0);

/** Proyección de f desde el centro sobre (hasta − desde): desde ≈ −1, hasta ≈ +1. */
function proyectar(f: readonly number[], centro: readonly number[], desde: readonly number[], hasta: readonly number[]): number {
  const u = resta(hasta, desde);
  return punto(resta(f, centro), u) / (punto(u, u) / 2);
}

/** sx (izquierda −1, derecha +1) y sy (arriba −1, abajo +1) de un cuadro. */
export function posicion(c: CalibracionLado, f: readonly number[]): { sx: number; sy: number } {
  return {
    sx: proyectar(f, c.centro, c.izquierda, c.derecha),
    sy: proyectar(f, c.centro, c.arriba, c.abajo),
  };
}

/** Arma la calibración con las muestras de cada punto, o dice qué salió mal. */
export function calibrar(
  muestras: Record<PuntoCalibracion, readonly (readonly number[])[]>,
): { ok: true; calibracion: CalibracionLado } | { ok: false; error: string } {
  const c = {} as CalibracionLado;
  for (const p of PUNTOS) {
    const m = muestras[p].filter((f) => f.length >= N_RASGOS && f.slice(0, N_RASGOS).every(Number.isFinite));
    if (m.length < MUESTRAS_MINIMAS) return { ok: false, error: ERRORES.pocas };
    c[p] = Array.from({ length: N_RASGOS }, (_, i) => mediana(m.map((f) => f[i])));
  }
  const u = resta(c.derecha, c.izquierda);
  if (Math.sqrt(punto(u, u)) < SEPARACION_MINIMA) return { ok: false, error: ERRORES.horizontal };
  const v = resta(c.abajo, c.arriba);
  if (Math.sqrt(punto(v, v)) < SEPARACION_MINIMA) return { ok: false, error: ERRORES.vertical };
  // El centro tiene que quedar entre los dos lados: si no, un lado no se alcanza.
  const izq = posicion(c, c.izquierda).sx;
  const der = posicion(c, c.derecha).sx;
  const arr = posicion(c, c.arriba).sy;
  const aba = posicion(c, c.abajo).sy;
  if (izq > -0.4 || der < 0.4 || arr > -0.4 || aba < 0.4) return { ok: false, error: ERRORES.centro };
  return { ok: true, calibracion: c };
}

export interface OpcionesLado {
  /** Desde cuánto (en |sx| o |sy|) se entra a una zona. */
  entrar: number;
  /** Por debajo de cuánto se sale de la zona en la que se está. */
  salir: number;
  /** Cuadros de la mediana que suaviza sx y sy. */
  ventana: number;
}

export const OPCIONES_LADO: OpcionesLado = { entrar: 0.5, salir: 0.4, ventana: 5 };

/** Cuánto entra el valor (sx, sy) en la zona: positivo hacia el lado de la zona. */
function hacia(z: Zona, sx: number, sy: number): number {
  switch (z) {
    case 'si':
      return -sx;
    case 'no':
      return sx;
    case 'enfermera':
      return -sy;
    case 'volver':
      return sy;
  }
}

/** La zona para (sx, sy) con un umbral, sin memoria: primero los costados, después arriba y abajo. */
export function zonaDe(sx: number, sy: number, umbral: number): Zona | null {
  if (Math.abs(sx) >= umbral) return sx < 0 ? 'si' : 'no';
  if (sy <= -umbral) return 'enfermera';
  if (sy >= umbral) return 'volver';
  return null;
}

/**
 * Sigue el lado cuadro a cuadro: suaviza sx y sy con la mediana de los últimos
 * cuadros y tiene histéresis (se entra con 0,5 y se sale con menos de 0,4),
 * así un temblor en el borde no hace saltar la zona.
 */
export class DetectorLado {
  private readonly xs: number[] = [];
  private readonly ys: number[] = [];
  private zona: Zona | null = null;
  private readonly o: OpcionesLado;

  constructor(
    private readonly c: CalibracionLado,
    opciones: Partial<OpcionesLado> = {},
  ) {
    this.o = { ...OPCIONES_LADO, ...opciones };
  }

  /** Olvida lo suavizado y la zona (cara perdida, cambio de modo). */
  reiniciar(): void {
    this.xs.length = 0;
    this.ys.length = 0;
    this.zona = null;
  }

  /** Recibe los rasgos de un cuadro; null = sin cara (se reinicia). */
  actualizar(f: readonly number[] | null): { zona: Zona | null; sx: number; sy: number } {
    if (!f) {
      this.reiniciar();
      return { zona: null, sx: 0, sy: 0 };
    }
    const p = posicion(this.c, f);
    this.xs.push(p.sx);
    this.ys.push(p.sy);
    if (this.xs.length > this.o.ventana) {
      this.xs.shift();
      this.ys.shift();
    }
    const sx = mediana(this.xs);
    const sy = mediana(this.ys);
    const nueva = zonaDe(sx, sy, this.o.entrar);
    // Histéresis: se sigue en la zona mientras no baje de `salir`, salvo que otra zona entre de lleno.
    if (this.zona !== null && (nueva === null || nueva === this.zona) && hacia(this.zona, sx, sy) >= this.o.salir) {
      return { zona: this.zona, sx, sy };
    }
    this.zona = nueva;
    return { zona: nueva, sx, sy };
  }
}

function esVector(x: unknown): x is number[] {
  return Array.isArray(x) && x.length === N_RASGOS && x.every((n) => typeof n === 'number' && Number.isFinite(n));
}

/** La calibración guardada, o null si no hay o no sirve. */
export function cargarCalibracion(a: Almacen): CalibracionLado | null {
  const x = leerJson(a, CLAVE_CALIBRACION);
  if (typeof x !== 'object' || x === null) return null;
  const r = x as Record<string, unknown>;
  if (!PUNTOS.every((p) => esVector(r[p]))) return null;
  const c = Object.fromEntries(PUNTOS.map((p) => [p, r[p]])) as CalibracionLado;
  // Se vuelve a validar con las mismas reglas que al calibrar.
  const muestras = Object.fromEntries(PUNTOS.map((p) => [p, Array(MUESTRAS_MINIMAS).fill(c[p])])) as Record<
    PuntoCalibracion,
    number[][]
  >;
  return calibrar(muestras).ok ? c : null;
}

export function guardarCalibracion(a: Almacen, c: CalibracionLado): void {
  escribirJson(a, CLAVE_CALIBRACION, c);
}
