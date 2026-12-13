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

// Índices de la malla de MediaPipe.
const OJO_A = { iris: 468, extremo1: 33, extremo2: 133, arriba: 159, abajo: 145 };
const OJO_B = { iris: 473, extremo1: 362, extremo2: 263, arriba: 386, abajo: 374 };
type Ojo = typeof OJO_A;
const NARIZ = 1;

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

/** Apertura promedio de los ojos: (párpado inferior − superior) / ancho del ojo. */
export function aperturaOjos(p: PuntoCara[]): number {
  const apertura = (o: Ojo) => (p[o.abajo].y - p[o.arriba].y) / anchoOjo(p, o);
  return (apertura(OJO_A) + apertura(OJO_B)) / 2;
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

  constructor({ muestras = 150, factor = 0.55, minimo = 0.08, maximo = 0.12 }: OpcionesParpadeo = {}) {
    this.cantidad = muestras;
    this.factor = factor;
    this.minimo = minimo;
    this.maximo = maximo;
  }

  /** Mediana de las aperturas recientes (null si todavía no hay). */
  get mediana(): number | null {
    return this.medianaActual;
  }

  get umbral(): number {
    if (this.medianaActual === null || this.aperturas.length < MUESTRAS_MINIMAS) return this.maximo;
    return Math.min(this.maximo, Math.max(this.minimo, this.factor * this.medianaActual));
  }

  /** Suma la apertura de este cuadro; true = ojos cerrados en este cuadro. */
  actualizar(apertura: number): boolean {
    if (this.aperturas.length < this.cantidad) this.aperturas.push(apertura);
    else this.aperturas[this.siguiente] = apertura;
    this.siguiente = (this.siguiente + 1) % this.cantidad;
    const orden = [...this.aperturas].sort((a, b) => a - b);
    const m = Math.floor(orden.length / 2);
    this.medianaActual = orden.length % 2 ? orden[m] : (orden[m - 1] + orden[m]) / 2;
    return apertura < this.umbral;
  }
}
