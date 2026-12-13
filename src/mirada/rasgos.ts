// Rasgos de la mirada a partir de los 478 puntos de MediaPipe Face Landmarker:
// posición del iris dentro de cada ojo y pose de la cabeza.
//
// Todo se normaliza por el ANCHO del ojo (distancia entre comisuras) o por la
// distancia entre ojos, que casi no cambian al parpadear ni al acercarse a la
// cámara. La apertura de los párpados solo se usa para detectar parpadeos.

export interface PuntoCara {
  x: number;
  y: number;
}

// Índices de la malla de MediaPipe. Ojo A = 33/133/468 (ojo derecho de la
// persona); ojo B = 362/263/473 (ojo izquierdo). Falta confirmarlo con la
// prueba de guiñar un ojo mirando la apertura por ojo.
const OJO_A = { iris: 468, extremo1: 33, extremo2: 133, arriba: 159, abajo: 145 };
const OJO_B = { iris: 473, extremo1: 362, extremo2: 263, arriba: 386, abajo: 374 };
type Ojo = typeof OJO_A;
const NARIZ = 1;

/** Posición de cada rasgo en el vector de rasgosCompletos. Los 6 primeros son los de rasgosMirada. */
export const RASGO = {
  irisX: 0, irisY: 1, giroX: 2, giroY: 3, caraX: 4, caraY: 5, irisAX: 6, irisAY: 7, irisBX: 8, irisBY: 9,
} as const;

/** Con menos apertura que esto los ojos están cerrados, mire donde mire. */
export const CERRADO_SIEMPRE = 0.05;
/** Umbral de parpadeo más alto (el mismo tope que el umbral propio de DetectorParpadeo). */
const UMBRAL_MAXIMO = 0.12;
/** El umbral de una fila es esta fracción de la apertura de esa fila al calibrar. */
const FACTOR_FILA = 0.5;

function centroOjo(p: PuntoCara[], o: Ojo): PuntoCara {
  return { x: (p[o.extremo1].x + p[o.extremo2].x) / 2, y: (p[o.extremo1].y + p[o.extremo2].y) / 2 };
}

function anchoOjo(p: PuntoCara[], o: Ojo): number {
  return Math.hypot(p[o.extremo2].x - p[o.extremo1].x, p[o.extremo2].y - p[o.extremo1].y) || 1e-6;
}

/** Iris relativo al centro del ojo, en anchos de ojo. */
function iris(p: PuntoCara[], o: Ojo): [number, number] {
  const c = centroOjo(p, o);
  const ancho = anchoOjo(p, o);
  return [(p[o.iris].x - c.x) / ancho, (p[o.iris].y - c.y) / ancho];
}

/**
 * Devuelve [iris x, iris y, giro x, giro y, cara x, cara y], o null si faltan
 * los puntos del iris.
 * - iris: promedio de los dos ojos, relativo al centro del ojo.
 * - giro: nariz relativa al punto medio entre los ojos, en distancias entre ojos.
 * - cara: punto medio entre los ojos, en coordenadas de la imagen (0 a 1).
 */
export function rasgosMirada(p: PuntoCara[]): number[] | null {
  if (p.length < 478) return null;
  const a = iris(p, OJO_A);
  const b = iris(p, OJO_B);
  const ca = centroOjo(p, OJO_A);
  const cb = centroOjo(p, OJO_B);
  const medio = { x: (ca.x + cb.x) / 2, y: (ca.y + cb.y) / 2 };
  const entreOjos = Math.hypot(cb.x - ca.x, cb.y - ca.y) || 1e-6;
  return [
    (a[0] + b[0]) / 2,
    (a[1] + b[1]) / 2,
    (p[NARIZ].x - medio.x) / entreOjos,
    (p[NARIZ].y - medio.y) / entreOjos,
    medio.x,
    medio.y,
  ];
}

/**
 * Los 6 rasgos de rasgosMirada más el iris de cada ojo por separado:
 * [..., iris A x, iris A y, iris B x, iris B y] (ver RASGO). null si faltan
 * los puntos del iris.
 */
export function rasgosCompletos(p: PuntoCara[]): number[] | null {
  const base = rasgosMirada(p);
  if (!base) return null;
  return [...base, ...iris(p, OJO_A), ...iris(p, OJO_B)];
}

/** (párpado inferior − superior) / ancho del ojo. */
function apertura(p: PuntoCara[], o: Ojo): number {
  return (p[o.abajo].y - p[o.arriba].y) / anchoOjo(p, o);
}

/** Apertura promedio de los ojos: (párpado inferior − superior) / ancho del ojo. */
export function aperturaOjos(p: PuntoCara[]): number {
  return (apertura(p, OJO_A) + apertura(p, OJO_B)) / 2;
}

/** Apertura de cada ojo por separado (A y B, como en RASGO). */
export function aperturaPorOjo(p: PuntoCara[]): { a: number; b: number } {
  return { a: apertura(p, OJO_A), b: apertura(p, OJO_B) };
}

/**
 * Distancia entre los centros de los ojos, en fracciones del ALTO de la imagen.
 * `relacion` = ancho / alto del video: los puntos de MediaPipe van de 0 a 1 en
 * cada eje, así que lo horizontal se pasa a unidades del alto. Se usa el alto
 * porque 640×480 y 1280×720 tienen distinta relación de aspecto y el campo
 * vertical de la cámara cambia menos que el horizontal.
 */
export function distanciaEntreOjos(p: PuntoCara[], relacion: number): number {
  const a = centroOjo(p, OJO_A);
  const b = centroOjo(p, OJO_B);
  return Math.hypot((b.x - a.x) * relacion, b.y - a.y);
}

/** Caja que encierra todos los puntos de la cara, en coordenadas de la imagen (0 a 1). */
export function cajaCara(p: PuntoCara[]): { izq: number; arriba: number; der: number; abajo: number } {
  let izq = Infinity;
  let arriba = Infinity;
  let der = -Infinity;
  let abajo = -Infinity;
  for (const q of p) {
    if (!Number.isFinite(q.x) || !Number.isFinite(q.y)) continue;
    izq = Math.min(izq, q.x);
    der = Math.max(der, q.x);
    arriba = Math.min(arriba, q.y);
    abajo = Math.max(abajo, q.y);
  }
  if (izq > der || arriba > abajo) return { izq: 0, arriba: 0, der: 0, abajo: 0 };
  const acotar = (v: number) => Math.min(1, Math.max(0, v));
  return { izq: acotar(izq), arriba: acotar(arriba), der: acotar(der), abajo: acotar(abajo) };
}

/** Apertura habitual de cada fila del tablero, medida al calibrar. */
export interface AperturaPorFila {
  /** y (px) del centro de cada fila con datos, de arriba abajo. */
  centrosY: number[];
  /** Mediana de la apertura mirando cada fila. */
  aperturas: number[];
}

function mediana(v: readonly number[]): number {
  const o = [...v].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

/**
 * Apertura mediana mirando cada fila. Cada muestra va a la fila con el centro
 * más cercano a su `y`. Las filas sin muestras no aparecen en el resultado.
 */
export function aperturasPorFila(
  m: readonly { y: number; apertura: number }[],
  centrosY: readonly number[],
): AperturaPorFila {
  const grupos: number[][] = centrosY.map(() => []);
  for (const { y, apertura: a } of m) {
    if (!Number.isFinite(y) || !Number.isFinite(a)) continue;
    let fila = -1;
    let menor = Infinity;
    centrosY.forEach((c, i) => {
      const d = Math.abs(y - c);
      if (d < menor) {
        menor = d;
        fila = i;
      }
    });
    if (fila >= 0) grupos[fila].push(a);
  }
  const filas = centrosY
    .map((c, i) => ({ c, aperturas: grupos[i] }))
    .filter((f) => Number.isFinite(f.c) && f.aperturas.length > 0)
    .sort((a, b) => a.c - b.c);
  return { centrosY: filas.map((f) => f.c), aperturas: filas.map((f) => mediana(f.aperturas)) };
}

/**
 * Umbral de parpadeo para quien mira a la altura `y` (px):
 * acotar(0,5 × apertura interpolada en y, 0,05, 0,12). Mirar abajo baja los
 * párpados y no es tener los ojos cerrados. null sin datos o sin `y`.
 * Afuera de las filas medidas no extrapola: usa la fila de la punta.
 */
export function umbralDeFila(y: number | null, porFila: AperturaPorFila | null): number | null {
  if (y === null || !Number.isFinite(y) || !porFila) return null;
  const c = porFila.centrosY;
  const a = porFila.aperturas;
  const n = Math.min(c.length, a.length);
  if (!n) return null;
  let ap: number;
  if (y <= c[0]) ap = a[0];
  else if (y >= c[n - 1]) ap = a[n - 1];
  else {
    let i = 0;
    while (i < n - 2 && y >= c[i + 1]) i++;
    const tramo = c[i + 1] - c[i];
    ap = tramo > 0 ? a[i] + ((a[i + 1] - a[i]) * (y - c[i])) / tramo : a[i];
  }
  if (!Number.isFinite(ap)) return null;
  return Math.min(UMBRAL_MAXIMO, Math.max(CERRADO_SIEMPRE, FACTOR_FILA * ap));
}

/** true si los ojos están casi cerrados (parpadeo): ese cuadro no sirve para la mirada. */
export function parpadeando(p: PuntoCara[], umbral = 0.12): boolean {
  if (p.length < 478) return false;
  return aperturaOjos(p) < umbral;
}

export interface OpcionesParpadeo {
  /** Cuántas aperturas recientes se miran. */
  muestras?: number;
  /** Fracción de la apertura habitual (mediana) por debajo de la cual el ojo está cerrado. */
  factor?: number;
  minimo?: number;
  maximo?: number;
}

/** Con menos aperturas que esto todavía no hay mediana confiable: se usa el máximo. */
const MUESTRAS_MINIMAS = 15;

/**
 * Parpadeo con umbral propio: acotar(0,55 × mediana de las últimas 150
 * aperturas, 0,08, 0,12). Con un párpado caído o los ojos entrecerrados el
 * umbral fijo de 0,12 tomaría todo como parpadeo. Los ojos cerrados (< 0,08)
 * siempre cuentan, aunque estén cerrados mucho rato.
 */
export class DetectorParpadeo {
  private readonly cantidad: number;
  private readonly factor: number;
  private readonly minimo: number;
  private readonly maximo: number;
  private readonly aperturas: number[] = [];
  private siguiente = 0;
  private medianaActual: number | null = null;
  private umbralUsado: number;

  constructor({ muestras = 150, factor = 0.55, minimo = 0.08, maximo = 0.12 }: OpcionesParpadeo = {}) {
    this.cantidad = muestras;
    this.factor = factor;
    this.minimo = minimo;
    this.maximo = maximo;
    this.umbralUsado = maximo;
  }

  /** El umbral con el que se decidió el último cuadro (con el de la fila, si hubo). */
  get ultimoUmbral(): number {
    return this.umbralUsado;
  }

  /** Mediana de las aperturas recientes (null si todavía no hay). */
  get mediana(): number | null {
    return this.medianaActual;
  }

  get umbral(): number {
    if (this.medianaActual === null || this.aperturas.length < MUESTRAS_MINIMAS) return this.maximo;
    return Math.min(this.maximo, Math.max(this.minimo, this.factor * this.medianaActual));
  }

  /**
   * Suma la apertura de este cuadro; true = ojos cerrados en este cuadro.
   * `umbralFila` (de umbralDeFila) baja el umbral mirando abajo, pero nunca
   * lo sube por encima del umbral propio, y por debajo de 0,05 los ojos
   * siempre están cerrados. Sin umbral de fila es igual que antes.
   */
  actualizar(apertura: number, umbralFila: number | null = null): boolean {
    if (this.aperturas.length < this.cantidad) this.aperturas.push(apertura);
    else this.aperturas[this.siguiente] = apertura;
    this.siguiente = (this.siguiente + 1) % this.cantidad;
    const orden = [...this.aperturas].sort((a, b) => a - b);
    const m = Math.floor(orden.length / 2);
    this.medianaActual = orden.length % 2 ? orden[m] : (orden[m - 1] + orden[m]) / 2;
    const fila = umbralFila !== null && Number.isFinite(umbralFila) ? umbralFila : null;
    this.umbralUsado = Math.max(CERRADO_SIEMPRE, fila === null ? this.umbral : Math.min(fila, this.umbral));
    return apertura < this.umbralUsado;
  }
}
