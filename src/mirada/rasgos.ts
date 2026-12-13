// Rasgos de la mirada a partir de los 478 puntos de MediaPipe Face Landmarker:
// posición del iris dentro de cada ojo y posición de la nariz (cabeza).

export interface PuntoCara {
  x: number;
  y: number;
}

// Índices de la malla de MediaPipe.
const OJO_A = { iris: 468, extremo1: 33, extremo2: 133, arriba: 159, abajo: 145 };
const OJO_B = { iris: 473, extremo1: 362, extremo2: 263, arriba: 386, abajo: 374 };
const NARIZ = 1;

function proporcion(p: PuntoCara[], o: typeof OJO_A): [number, number] {
  const ancho = p[o.extremo2].x - p[o.extremo1].x || 1e-6;
  const alto = p[o.abajo].y - p[o.arriba].y || 1e-6;
  return [(p[o.iris].x - p[o.extremo1].x) / ancho, (p[o.iris].y - p[o.arriba].y) / alto];
}

/** Devuelve [iris x, iris y, nariz x, nariz y], o null si faltan los puntos del iris. */
export function rasgosMirada(p: PuntoCara[]): number[] | null {
  if (p.length < 478) return null;
  const a = proporcion(p, OJO_A);
  const b = proporcion(p, OJO_B);
  return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, p[NARIZ].x, p[NARIZ].y];
}
