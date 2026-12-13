// Calibración de la mirada: regresión lineal (con regularización suave)
// de los rasgos del ojo y la cabeza a una posición en pantalla.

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

/** Puntos para medir la precisión después de calibrar. */
export const PUNTOS_VALIDACION: ReadonlyArray<readonly [number, number]> = [
  [0.3, 0.3], [0.7, 0.3], [0.5, 0.5], [0.3, 0.7], [0.7, 0.7],
];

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

export function ajustar(datos: Muestra[], regularizacion = 1e-3): Modelo {
  if (!datos.length) throw new Error('No hay muestras para calibrar');
  const d = datos[0].rasgos.length;
  const media: number[] = [];
  const desvio: number[] = [];
  for (let i = 0; i < d; i++) {
    let s = 0;
    let s2 = 0;
    for (const o of datos) { s += o.rasgos[i]; s2 += o.rasgos[i] * o.rasgos[i]; }
    const mu = s / datos.length;
    media.push(mu);
    desvio.push(Math.sqrt(Math.max(s2 / datos.length - mu * mu, 1e-12)));
  }
  const n = d + 1;
  const A = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const bx = new Array<number>(n).fill(0);
  const by = new Array<number>(n).fill(0);
  for (const o of datos) {
    const z = expandir(o.rasgos, { media, desvio });
    for (let r = 0; r < n; r++) {
      bx[r] += z[r] * o.x;
      by[r] += z[r] * o.y;
      for (let c = 0; c < n; c++) A[r][c] += z[r] * z[c];
    }
  }
  for (let i = 1; i < n; i++) A[i][i] += regularizacion * datos.length;
  return { media, desvio, wx: resolver(A, bx), wy: resolver(A, by) };
}

export function predecir(modelo: Modelo, rasgos: number[]): Punto {
  const z = expandir(rasgos, modelo);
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

/** Suavizado exponencial del punto de mirada (0 = quieto, 1 = sin suavizar). */
export function suavizar(previo: Punto | null, nuevo: Punto, alfa = 0.3): Punto {
  if (!previo) return nuevo;
  return { x: previo.x + alfa * (nuevo.x - previo.x), y: previo.y + alfa * (nuevo.y - previo.y) };
}
