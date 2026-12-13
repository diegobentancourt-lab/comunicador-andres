// Calibración de la mirada: regresión (con regularización suave) de los
// rasgos del ojo y la cabeza a una posición en pantalla. Puede sumar términos
// cuadráticos del iris, porque el ojo gira y la relación no es del todo lineal.

export interface Muestra {
  rasgos: number[];
  x: number;
  y: number;
}

export interface Modelo {
  media: number[];
  desvio: number[];
  wx: number[];
  wy: number[];
  /** Si se agregaron irisX², irisY² e irisX·irisY a los rasgos. */
  cuadratico: boolean;
}

export interface OpcionesAjuste {
  cuadratico?: boolean;
  regularizacion?: number;
}

export interface Punto {
  x: number;
  y: number;
}

/** Puntos de calibración, como fracción del ancho y alto de la pantalla. */
export const PUNTOS_CALIBRACION: ReadonlyArray<readonly [number, number]> = [
  [0.1, 0.12], [0.5, 0.12], [0.9, 0.12],
  [0.1, 0.5], [0.5, 0.5], [0.9, 0.5],
  [0.1, 0.88], [0.5, 0.88], [0.9, 0.88],
];

// Posición de los rasgos del iris en el vector (ver rasgos.ts).
const IRIS_X = 0;
const IRIS_Y = 1;

/** Agrega los términos cuadráticos del iris si el modelo los usa. */
function conTerminos(rasgos: number[], cuadratico: boolean): number[] {
  if (!cuadratico) return rasgos;
  const x = rasgos[IRIS_X];
  const y = rasgos[IRIS_Y];
  return [...rasgos, x * x, y * y, x * y];
}

function mediana(v: number[]): number {
  const o = [...v].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

/**
 * Descarta las muestras de un punto cuyo iris (x o y) esté a más de `k`
 * desvíos robustos (MAD) de la mediana: miradas que se escaparon o cuadros malos.
 */
export function depurar(muestras: Muestra[], k = 2.5): Muestra[] {
  if (muestras.length < 3) return muestras;
  const lejos = (i: number): ((m: Muestra) => boolean) => {
    const valores = muestras.map((m) => m.rasgos[i]);
    const med = mediana(valores);
    const desvio = Math.max(1.4826 * mediana(valores.map((v) => Math.abs(v - med))), 1e-9);
    return (m) => Math.abs(m.rasgos[i] - med) > k * desvio;
  };
  const lejosX = lejos(IRIS_X);
  const lejosY = lejos(IRIS_Y);
  return muestras.filter((m) => !lejosX(m) && !lejosY(m));
}

function expandir(rasgos: number[], m: Pick<Modelo, 'media' | 'desvio'>): number[] {
  const z = [1];
  rasgos.forEach((f, i) => z.push((f - m.media[i]) / m.desvio[i]));
  return z;
}

/** Resuelve A·x = b por eliminación de Gauss con pivoteo parcial. */
export function resolver(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((fila, i) => [...fila, b[i]]);
  for (let c = 0; c < n; c++) {
    let piv = c;
    for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[piv][c])) piv = r;
    [M[c], M[piv]] = [M[piv], M[c]];
    for (let r = c + 1; r < n; r++) {
      const k = M[r][c] / M[c][c];
      for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j];
    }
  }
  const x = new Array<number>(n).fill(0);
  for (let i = n - 1; i >= 0; i--) {
    let s = M[i][n];
    for (let j = i + 1; j < n; j++) s -= M[i][j] * x[j];
    x[i] = s / M[i][i];
  }
  return x;
}

export function ajustar(datos: Muestra[], opciones: OpcionesAjuste = {}): Modelo {
  if (!datos.length) throw new Error('No hay muestras para calibrar');
  const { cuadratico = false, regularizacion = 1e-2 } = opciones;
  const filas = datos.map((o) => conTerminos(o.rasgos, cuadratico));
  const d = filas[0].length;
  const media: number[] = [];
  const desvio: number[] = [];
  for (let i = 0; i < d; i++) {
    let s = 0;
    let s2 = 0;
    for (const f of filas) { s += f[i]; s2 += f[i] * f[i]; }
    const mu = s / datos.length;
    media.push(mu);
    desvio.push(Math.sqrt(Math.max(s2 / datos.length - mu * mu, 1e-12)));
  }
  const n = d + 1;
  const A = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const bx = new Array<number>(n).fill(0);
  const by = new Array<number>(n).fill(0);
  datos.forEach((o, k) => {
    const z = expandir(filas[k], { media, desvio });
    for (let r = 0; r < n; r++) {
      bx[r] += z[r] * o.x;
      by[r] += z[r] * o.y;
      for (let c = 0; c < n; c++) A[r][c] += z[r] * z[c];
    }
  });
  for (let i = 1; i < n; i++) A[i][i] += regularizacion * datos.length;
  return { media, desvio, wx: resolver(A, bx), wy: resolver(A, by), cuadratico };
}

export function predecir(modelo: Modelo, rasgos: number[]): Punto {
  const z = expandir(conTerminos(rasgos, modelo.cuadratico), modelo);
  let x = 0;
  let y = 0;
  z.forEach((v, i) => { x += modelo.wx[i] * v; y += modelo.wy[i] * v; });
  return { x, y };
}

/** Error medio, en píxeles, entre lo predicho y los puntos mirados. */
export function errorMedio(modelo: Modelo, validacion: Muestra[]): number {
  if (!validacion.length) return NaN;
  let total = 0;
  for (const m of validacion) {
    const p = predecir(modelo, m.rasgos);
    total += Math.hypot(p.x - m.x, p.y - m.y);
  }
  return total / validacion.length;
}
