// Modelo de la mirada: regresión regularizada de los rasgos del ojo (y, si
// ayuda, de la cabeza) a una posición en pantalla. Se prueban 24 variantes
// (qué ojo, lineal o cuadrático, con o sin cabeza, cuánta regularización) y se
// elige con validación cruzada dejando un punto de calibración afuera: así un
// ojo que anda mal o la cabeza no arrastran el modelo.
//
// Cada rasgo se centra en su media y se divide por una escala FIJA (no por su
// desvío en la calibración): la cabeza casi no se mueve al calibrar y, dividida
// por su desvío, un movimiento real de cabeza haría extrapolar al modelo.

import { resolver, type Punto } from './calibracion';
import { RASGO } from './rasgos';

export type OjoModelo = 'promedio' | 'a' | 'b';

export interface Variante {
  ojo: OjoModelo;
  cuadratico: boolean;
  cabeza: boolean;
  lambda: 0.01 | 0.1;
}

export interface Modelo {
  variante: Variante;
  /** Media de cada rasgo de la variante en la calibración. */
  media: number[];
  /** Escala fija de cada rasgo de la variante. */
  escala: number[];
  /** Coeficientes: constante, rasgos y, si es cuadrático, z², z² y z·z del iris. */
  wx: number[];
  wy: number[];
}

export const ESCALAS = Object.freeze({ iris: 0.1, giro: 0.1, cara: 0.05 } as const);
/** La cabeza (giro y cara) se penaliza este múltiplo de λ. */
const FACTOR_CABEZA = 10;
/** Un ojo solo gana si su mejor puntaje es a lo sumo esta fracción del mejor del promedio. */
const MEJORA_UN_OJO = 0.8;
/** Variantes que quedan a lo sumo este múltiplo del mejor puntaje: gana la más simple. */
const TOLERANCIA_SIMPLE = 1.05;

const OJOS: readonly OjoModelo[] = ['promedio', 'a', 'b'];
const LAMBDAS: readonly Variante['lambda'][] = [0.1, 0.01];

/** 3 ojos × lineal o cuadrático × sin o con cabeza × λ 0,1 o 0,01. A igual simpleza gana la primera. */
export const VARIANTES: readonly Variante[] = Object.freeze(
  OJOS.flatMap((ojo) =>
    [false, true].flatMap((cuadratico) =>
      [false, true].flatMap((cabeza) => LAMBDAS.map((lambda) => Object.freeze({ ojo, cuadratico, cabeza, lambda })))),
  ),
);

/** Un renglón para ajustar: rasgos (rasgosCompletos) y el punto mirado. */
export interface Fila {
  rasgos: number[];
  x: number;
  y: number;
}

/** Un punto de calibración: dónde estaba y sus filas (medianas de ventanas de 300 ms). */
export interface PuntoCalibrado {
  x: number;
  y: number;
  filas: number[][];
}

const IRIS: Record<OjoModelo, readonly [number, number]> = {
  promedio: [RASGO.irisX, RASGO.irisY],
  a: [RASGO.irisAX, RASGO.irisAY],
  b: [RASGO.irisBX, RASGO.irisBY],
};
const CABEZA = [RASGO.giroX, RASGO.giroY, RASGO.caraX, RASGO.caraY] as const;
const ESCALAS_CABEZA = [ESCALAS.giro, ESCALAS.giro, ESCALAS.cara, ESCALAS.cara] as const;

function mediana(v: readonly number[]): number {
  const o = [...v].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

/**
 * Una fila por cada ventana de `ventanaMs` (contadas desde la primera muestra),
 * con la mediana de cada rasgo. Ajustar sobre medianas, y no sobre cuadros
 * sueltos, aguanta los cuadros que se escapan.
 */
export function medianasPorVentana(ms: readonly { t: number; rasgos: number[] }[], ventanaMs = 300): number[][] {
  const orden = [...ms].sort((a, b) => a.t - b.t);
  const grupos: number[][][] = [];
  let ventana = -1;
  for (const m of orden) {
    const k = Math.floor((m.t - orden[0].t) / ventanaMs);
    if (k !== ventana) {
      grupos.push([]);
      ventana = k;
    }
    grupos[grupos.length - 1].push(m.rasgos);
  }
  return grupos.map((g) => g[0].map((_, i) => mediana(g.map((r) => r[i]))));
}

/** Una variante sin λ: las dos λ comparten los términos y la matriz normal. */
type Forma = Pick<Variante, 'ojo' | 'cuadratico' | 'cabeza'>;

/** Los rasgos que usa la variante: el iris de su ojo y, con cabeza, giro y cara. */
export function rasgosDeVariante(rasgos: readonly number[], v: Pick<Variante, 'ojo' | 'cabeza'>): number[] {
  const [ix, iy] = IRIS[v.ojo];
  const f = [rasgos[ix], rasgos[iy]];
  if (v.cabeza) for (const i of CABEZA) f.push(rasgos[i]);
  return f;
}

function escalasDe(v: Pick<Variante, 'cabeza'>): number[] {
  return v.cabeza ? [ESCALAS.iris, ESCALAS.iris, ...ESCALAS_CABEZA] : [ESCALAS.iris, ESCALAS.iris];
}

/** Términos: 1, cada rasgo centrado y escalado (z) y, si es cuadrático, z², z² y z·z del iris. */
function terminos(f: readonly number[], media: readonly number[], escala: readonly number[], cuadratico: boolean): number[] {
  const z = [1];
  for (let i = 0; i < f.length; i++) z.push((f[i] - media[i]) / escala[i]);
  if (cuadratico) z.push(z[1] * z[1], z[2] * z[2], z[1] * z[2]);
  return z;
}

/** Penalización de cada término: nada a la constante, λ al iris y a los cuadráticos, 10·λ a la cabeza. */
function penalizaciones(v: Variante): number[] {
  const p = [0, v.lambda, v.lambda];
  if (v.cabeza) p.push(...CABEZA.map(() => FACTOR_CABEZA * v.lambda));
  if (v.cuadratico) p.push(v.lambda, v.lambda, v.lambda);
  return p;
}

/**
 * Regresión ridge de x e y con las filas `usar`, un modelo por cada λ.
 * `f` tiene los rasgos ya elegidos por la forma (rasgosDeVariante).
 * La matriz normal se arma una vez y cada λ le suma A[i][i] += λᵢ·n.
 */
function ajustarForma(
  f: readonly (readonly number[])[],
  x: readonly number[],
  y: readonly number[],
  usar: readonly number[],
  forma: Forma,
  lambdas: readonly Variante['lambda'][],
): Modelo[] {
  const d = f[usar[0]].length;
  const media = new Array<number>(d).fill(0);
  for (const r of usar) for (let i = 0; i < d; i++) media[i] += f[r][i] / usar.length;
  const escala = escalasDe(forma);
  const n = 1 + d + (forma.cuadratico ? 3 : 0);
  const A = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const bx = new Array<number>(n).fill(0);
  const by = new Array<number>(n).fill(0);
  for (const r of usar) {
    const z = terminos(f[r], media, escala, forma.cuadratico);
    for (let i = 0; i < n; i++) {
      bx[i] += z[i] * x[r];
      by[i] += z[i] * y[r];
      for (let j = i; j < n; j++) A[i][j] += z[i] * z[j];
    }
  }
  // Es simétrica: se arma la mitad de arriba y se copia.
  for (let i = 1; i < n; i++) for (let j = 0; j < i; j++) A[i][j] = A[j][i];
  // resolver no cambia A: para cada λ solo se cambia la diagonal, a partir de la original.
  const diagonal = A.map((fila, i) => fila[i]);
  return lambdas.map((lambda) => {
    const variante: Variante = { ojo: forma.ojo, cuadratico: forma.cuadratico, cabeza: forma.cabeza, lambda };
    const pen = penalizaciones(variante);
    for (let i = 0; i < n; i++) A[i][i] = diagonal[i] + pen[i] * usar.length;
    return { variante, media: [...media], escala: [...escala], wx: resolver(A, bx), wy: resolver(A, by) };
  });
}

/** Regresión ridge de x e y sobre los términos de la variante, con A[i][i] += λᵢ·n. */
export function ajustarVariante(filas: readonly Fila[], v: Variante): Modelo {
  if (!filas.length) throw new Error('No hay filas para ajustar el modelo');
  const f = filas.map((r) => rasgosDeVariante(r.rasgos, v));
  const todas = filas.map((_, i) => i);
  return ajustarForma(f, filas.map((r) => r.x), filas.map((r) => r.y), todas, v, [v.lambda])[0];
}

/** Punto para los rasgos ya elegidos por la variante del modelo. */
function predecirDeRasgos(m: Modelo, f: readonly number[]): Punto {
  const z = terminos(f, m.media, m.escala, m.variante.cuadratico);
  let x = 0;
  let y = 0;
  for (let i = 0; i < z.length; i++) {
    x += m.wx[i] * z[i];
    y += m.wy[i] * z[i];
  }
  return { x, y };
}

/** Punto de pantalla para unos rasgos (rasgosCompletos). */
export function predecir(m: Modelo, rasgos: readonly number[]): Punto {
  return predecirDeRasgos(m, rasgosDeVariante(rasgos, m.variante));
}

/** Mediana de las distancias; una distancia rota (NaN) cuenta como infinita. */
function puntajeDe(corrimientos: readonly (Punto | null)[]): number {
  const distancias = corrimientos
    .filter((c): c is Punto => c !== null)
    .map((c) => {
      const d = Math.hypot(c.x, c.y);
      return Number.isNaN(d) ? Infinity : d;
    });
  return distancias.length ? mediana(distancias) : Infinity;
}

/** Dejar uno afuera para una forma, con cada λ: { puntaje, corrimientos } en el orden de `lambdas`. */
function dejandoUnoAfuera(
  p: readonly PuntoCalibrado[],
  forma: Forma,
  lambdas: readonly Variante['lambda'][],
): { puntaje: number; corrimientos: (Punto | null)[] }[] {
  const f: number[][] = [];
  const x: number[] = [];
  const y: number[] = [];
  const de: number[] = [];
  p.forEach((q, k) => {
    for (const rasgos of q.filas) {
      f.push(rasgosDeVariante(rasgos, forma));
      x.push(q.x);
      y.push(q.y);
      de.push(k);
    }
  });
  const corrimientos: (Punto | null)[][] = lambdas.map(() => []);
  p.forEach((q, k) => {
    const usar = de.flatMap((punto, r) => (punto === k ? [] : [r]));
    const propias = de.flatMap((punto, r) => (punto === k ? [r] : []));
    if (!propias.length || !usar.length) {
      for (const c of corrimientos) c.push(null);
      return;
    }
    ajustarForma(f, x, y, usar, forma, lambdas).forEach((m, l) => {
      const predichos = propias.map((r) => predecirDeRasgos(m, f[r]));
      corrimientos[l].push({
        x: mediana(predichos.map((pr) => pr.x)) - q.x,
        y: mediana(predichos.map((pr) => pr.y)) - q.y,
      });
    });
  });
  return corrimientos.map((c) => ({ puntaje: puntajeDe(c), corrimientos: c }));
}

/**
 * Para cada punto k: ajusta sin k y mide la mediana de lo predicho en k menos
 * el punto (corrimiento con signo). El puntaje es la mediana de las
 * distancias. Un punto sin filas no se mide: su corrimiento es null.
 */
export function errorDejandoUnoAfuera(
  p: readonly PuntoCalibrado[],
  v: Variante,
): { puntaje: number; corrimientos: (Punto | null)[] } {
  return dejandoUnoAfuera(p, v, [v.lambda])[0];
}

/** Cuántas cosas agrega la variante: un solo ojo, cuadrático, con cabeza, la λ más chica (0,01). */
function complejidad(v: Variante): number {
  const menosRegularizada = v.lambda < Math.max(...LAMBDAS);
  return (v.ojo !== 'promedio' ? 1 : 0) + (v.cuadratico ? 1 : 0) + (v.cabeza ? 1 : 0) + (menosRegularizada ? 1 : 0);
}

/**
 * Prueba las 24 variantes dejando un punto afuera y ajusta la elegida con
 * todos los puntos:
 * - un ojo solo entra si su mejor puntaje es ≤ 0,8 × el mejor del promedio;
 * - entre las que quedan a ≤ 5 % del mejor puntaje gana la más simple, y a
 *   igual simpleza la primera de VARIANTES.
 * `tabla` tiene las 24, de menor a mayor puntaje.
 */
export function elegirModelo(p: readonly PuntoCalibrado[]): {
  modelo: Modelo;
  puntaje: number;
  corrimientos: (Punto | null)[];
  tabla: { variante: Variante; puntaje: number }[];
} {
  if (p.filter((q) => q.filas.length > 0).length < 2) throw new Error('Faltan puntos con datos para elegir el modelo');
  // Las variantes que solo cambian en λ son vecinas en VARIANTES y comparten la matriz normal.
  const evaluadas: { variante: Variante; puntaje: number; corrimientos: (Punto | null)[] }[] = [];
  for (let i = 0; i < VARIANTES.length; i += LAMBDAS.length) {
    const grupo = VARIANTES.slice(i, i + LAMBDAS.length);
    dejandoUnoAfuera(p, grupo[0], grupo.map((v) => v.lambda)).forEach((r, l) => evaluadas.push({ variante: grupo[l], ...r }));
  }
  const mejorDe = (ojo: OjoModelo) =>
    Math.min(...evaluadas.filter((e) => e.variante.ojo === ojo).map((e) => e.puntaje));
  const mejorPromedio = mejorDe('promedio');
  const entra = { promedio: true, a: mejorDe('a') <= MEJORA_UN_OJO * mejorPromedio, b: mejorDe('b') <= MEJORA_UN_OJO * mejorPromedio };
  const candidatas = evaluadas.filter((e) => entra[e.variante.ojo]);
  const minimo = Math.min(...candidatas.map((e) => e.puntaje));
  const ganadora = candidatas
    .filter((e) => e.puntaje <= TOLERANCIA_SIMPLE * minimo)
    .reduce((g, e) => (complejidad(e.variante) < complejidad(g.variante) ? e : g));
  const filas: Fila[] = [];
  for (const q of p) for (const rasgos of q.filas) filas.push({ rasgos, x: q.x, y: q.y });
  return {
    modelo: ajustarVariante(filas, ganadora.variante),
    puntaje: ganadora.puntaje,
    corrimientos: ganadora.corrimientos,
    tabla: evaluadas.map((e) => ({ variante: e.variante, puntaje: e.puntaje })).sort((a, b) => a.puntaje - b.puntaje),
  };
}

const NOMBRE_OJO: Record<OjoModelo, string> = {
  promedio: 'promedio de los dos ojos',
  a: 'solo el ojo derecho (A)',
  b: 'solo el ojo izquierdo (B)',
};

/** Por ejemplo «promedio de los dos ojos · lineal · sin cabeza · λ 0,1». */
export function nombreVariante(v: Variante): string {
  return [
    NOMBRE_OJO[v.ojo],
    v.cuadratico ? 'cuadrático' : 'lineal',
    v.cabeza ? 'con cabeza' : 'sin cabeza',
    'λ ' + String(v.lambda).replace('.', ','),
  ].join(' · ');
}

const esNumero = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const numeros = (v: unknown, largo: number): v is number[] =>
  Array.isArray(v) && v.length === largo && v.every(esNumero);

function varianteValida(x: unknown): x is Variante {
  if (typeof x !== 'object' || x === null) return false;
  const v = x as Record<string, unknown>;
  return (
    OJOS.some((o) => o === v.ojo) &&
    typeof v.cuadratico === 'boolean' &&
    typeof v.cabeza === 'boolean' &&
    LAMBDAS.some((l) => l === v.lambda)
  );
}

/** true si `x` es un Modelo usable: variante conocida, largos que coinciden y números finitos. */
export function modeloValido(x: unknown): x is Modelo {
  if (typeof x !== 'object' || x === null) return false;
  const m = x as Record<string, unknown>;
  if (!varianteValida(m.variante)) return false;
  const d = m.variante.cabeza ? 6 : 2;
  const terminosModelo = 1 + d + (m.variante.cuadratico ? 3 : 0);
  return (
    numeros(m.media, d) &&
    numeros(m.escala, d) &&
    m.escala.every((e) => e > 0) &&
    numeros(m.wx, terminosModelo) &&
    numeros(m.wy, terminosModelo)
  );
}
