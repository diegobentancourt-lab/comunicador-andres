// Mapa de precisión: cuánto se corre y cuánto tiembla la mirada en cada celda,
// por eje, y si el tablero de 3×3 alcanza. Usa la fórmula de Feit (2017) para
// el tamaño mínimo de un botón: S = 2(O + 2σ), con O el corrimiento y σ la
// dispersión. La recomendación es para el cuidador: nunca cambia nada sola.

import type { Punto } from './calibracion';
import type { FiltroMirada } from './filtro';

export type Veredicto = 'bien' | 'justo' | 'mal';

/** Lo medido mirando el centro de una celda: lo filtrado y corregido (`puntos`) y lo crudo. */
export interface MedidaCelda {
  centro: Punto;
  puntos: readonly Punto[];
  crudos: readonly Punto[];
}

/** Precisión de una celda, en px. El corrimiento va con signo: dónde cae la mirada respecto del centro. */
export interface PrecisionCelda {
  corrimiento: Punto;
  sigma: Punto;
  sigmaCruda: Punto;
  n: number;
}

export interface MapaPrecision {
  origen: 'calibracion' | 'medicion';
  /** Fecha ISO. */
  fecha: string;
  /** Una por celda del tablero (null si no hubo datos). */
  celdas: (PrecisionCelda | null)[];
  /** Por eje: mediana del |corrimiento| de las celdas (O). */
  corrimiento: Punto;
  /** Por eje: mediana de las σ de las celdas. */
  sigma: Punto;
  sigmaCruda: Punto;
  /** Por eje: S = 2(O + 2σ). */
  tamanoMinimo: Punto;
  celda: { ancho: number; alto: number };
  veredicto: { x: Veredicto; y: Veredicto };
  /** El de cada celda, con su propio O y su σ; el peor de los dos ejes. */
  veredictoCelda: (Veredicto | null)[];
}

export type Recomendacion = 'tres-por-tres' | 'justo' | 'solo-si-no' | 'sin-datos';

/** 1,4826 × MAD es el desvío estándar si el ruido es normal, y aguanta los cuadros que se escapan. */
const K_MAD = 1.4826;
/** Puntos mínimos para medir una celda. */
const PUNTOS_MINIMOS = 5;
/** Celdas con datos que hacen falta para recomendar. */
const CELDAS_MINIMAS = 5;
/** Hasta este múltiplo del lado, el tamaño mínimo es «justo». */
const JUSTO = 1.25;

const TEXTOS = {
  tresPorTres: 'El tablero de 3×3 debería andar bien.',
  justo: (eje: string) =>
    `El 3×3 queda justo en ${eje}: recentrá seguido (R), revisá la ubicación y la luz, y probá el suavizado para mirada inestable.`,
  filas:
    'Las filas no alcanzan: probá el tablero «Solo Sí / No» mientras se mejora la ubicación y la luz. Después recalibrá y medí de nuevo.',
  columnas:
    'La mirada de costado no alcanza: revisá la ubicación y la luz, recalibrá y medí de nuevo. «Solo Sí / No» puede andar, más lento. Si sigue igual, consultá con quien lo atiende.',
  sinDatos: 'Medí de nuevo: faltan celdas.',
} as const;

function mediana(v: readonly number[]): number {
  const o = [...v].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

function desvioRobusto(v: readonly number[]): number {
  const m = mediana(v);
  return K_MAD * mediana(v.map((x) => Math.abs(x - m)));
}

const finito = (p: Punto) => Number.isFinite(p.x) && Number.isFinite(p.y);

/** Corrimiento (mediana − centro) y σ por eje (1,4826·MAD). null con menos de 5 puntos o 5 crudos. */
export function medirCelda(m: MedidaCelda): PrecisionCelda | null {
  const puntos = m.puntos.filter(finito);
  const crudos = m.crudos.filter(finito);
  if (puntos.length < PUNTOS_MINIMOS || crudos.length < PUNTOS_MINIMOS) return null;
  const xs = puntos.map((p) => p.x);
  const ys = puntos.map((p) => p.y);
  return {
    corrimiento: { x: mediana(xs) - m.centro.x, y: mediana(ys) - m.centro.y },
    sigma: { x: desvioRobusto(xs), y: desvioRobusto(ys) },
    sigmaCruda: { x: desvioRobusto(crudos.map((p) => p.x)), y: desvioRobusto(crudos.map((p) => p.y)) },
    n: puntos.length,
  };
}

/** Un cuadro de la calibración: su hora (ms) y lo que predice el modelo para él. */
export interface CuadroPredicho {
  t: number;
  crudo: Punto;
}

/**
 * Una celda de la calibración. La σ sale cuadro a cuadro (Feit): cada cuadro
 * pasa por `filtro`, el del suavizado en uso, y se mide la dispersión de lo
 * filtrado; la cruda, de lo predicho sin filtrar. Nunca de medianas de las
 * ventanas más quietas, que la achican. El corrimiento es el de dejar el punto
 * afuera (`corrimientoFuera`), si lo hay.
 */
export function celdaDeCalibracion(
  centro: Punto,
  cuadros: readonly CuadroPredicho[],
  filtro: FiltroMirada,
  corrimientoFuera: Punto | null,
): PrecisionCelda | null {
  const orden = cuadros.filter((c) => finito(c.crudo)).sort((a, b) => a.t - b.t);
  filtro.reiniciar();
  const puntos = orden.map((c) => filtro.filtrar(c.crudo, c.t));
  const c = medirCelda({ centro, puntos, crudos: orden.map((q) => q.crudo) });
  return c && corrimientoFuera ? { ...c, corrimiento: { ...corrimientoFuera } } : c;
}

/**
 * σ cruda de la calibración, antes de armar el filtro (su umbral de salto sale
 * de ella): por eje, la mediana de las σ de los puntos con datos; null sin ninguno.
 */
export function sigmaCrudaDeCuadros(puntos: readonly (readonly CuadroPredicho[])[]): Punto | null {
  const sigmas = puntos
    .map((cs) => cs.map((c) => c.crudo).filter(finito))
    .filter((cs) => cs.length >= PUNTOS_MINIMOS)
    .map((cs) => ({ x: desvioRobusto(cs.map((p) => p.x)), y: desvioRobusto(cs.map((p) => p.y)) }));
  return sigmas.length ? { x: mediana(sigmas.map((s) => s.x)), y: mediana(sigmas.map((s) => s.y)) } : null;
}

/** S ≤ lado: bien; S ≤ 1,25 × lado: justo; si no (o sin número), mal. */
export function veredicto(S: number, lado: number): Veredicto {
  if (S <= lado) return 'bien';
  if (S <= JUSTO * lado) return 'justo';
  return 'mal';
}

/** Tamaño mínimo de Feit en un eje: S = 2(|O| + 2σ). */
const tamano = (o: number, sigma: number) => 2 * (Math.abs(o) + 2 * sigma);

const GRAVEDAD: Record<Veredicto, number> = { bien: 0, justo: 1, mal: 2 };
const peor = (a: Veredicto, b: Veredicto): Veredicto => (GRAVEDAD[a] >= GRAVEDAD[b] ? a : b);

/**
 * Junta las celdas medidas en un mapa. Por eje: O = mediana de |corrimiento|,
 * σ = mediana de las σ y S = 2(O + 2σ). Sin ninguna celda con datos los
 * números quedan en 0 y el veredicto es «mal»: nunca se dice «bien» sin medir.
 * Con `errorEstimadoPx` (el de dejar uno afuera, al calibrar) un eje tampoco
 * es mejor que lo que da ese error: si pasa la mitad del lado, no es «bien».
 */
export function armarMapa(
  celdas: readonly (PrecisionCelda | null)[],
  celda: { ancho: number; alto: number },
  origen: MapaPrecision['origen'],
  fecha: string,
  errorEstimadoPx?: number,
): MapaPrecision {
  const con = celdas.filter((c): c is PrecisionCelda => c !== null);
  const med = (f: (c: PrecisionCelda) => number) => (con.length ? mediana(con.map(f)) : 0);
  const corrimiento = { x: med((c) => Math.abs(c.corrimiento.x)), y: med((c) => Math.abs(c.corrimiento.y)) };
  const sigma = { x: med((c) => c.sigma.x), y: med((c) => c.sigma.y) };
  const sigmaCruda = { x: med((c) => c.sigmaCruda.x), y: med((c) => c.sigmaCruda.y) };
  const tamanoMinimo = { x: tamano(corrimiento.x, sigma.x), y: tamano(corrimiento.y, sigma.y) };
  // Error ≤ lado/2: bien; ≤ 1,25 × lado/2: justo; si no, mal (como S con S = 2 × error).
  const ejeConError = (S: number, lado: number): Veredicto =>
    errorEstimadoPx === undefined ? veredicto(S, lado) : peor(veredicto(S, lado), veredicto(2 * errorEstimadoPx, lado));
  return {
    origen,
    fecha,
    celdas: celdas.map((c) =>
      c ? { corrimiento: { ...c.corrimiento }, sigma: { ...c.sigma }, sigmaCruda: { ...c.sigmaCruda }, n: c.n } : null),
    corrimiento,
    sigma,
    sigmaCruda,
    tamanoMinimo,
    celda: { ancho: celda.ancho, alto: celda.alto },
    veredicto: con.length
      ? { x: ejeConError(tamanoMinimo.x, celda.ancho), y: ejeConError(tamanoMinimo.y, celda.alto) }
      : { x: 'mal', y: 'mal' },
    veredictoCelda: celdas.map((c) =>
      c
        ? peor(
          veredicto(tamano(c.corrimiento.x, c.sigma.x), celda.ancho),
          veredicto(tamano(c.corrimiento.y, c.sigma.y), celda.alto),
        )
        : null),
  };
}

/** Error estimado mayor que esta fracción del lado menor de la celda: la calibración salió floja. */
const CALIBRACION_FLOJA = 0.25;
export const TEXTO_CALIBRACION_FLOJA =
  'La calibración salió floja: probá con más luz de frente, la cara a ~55 cm y la compu a la altura de los ojos, y calibrá de nuevo.';

/** El consejo si la calibración salió floja; null si está bien. */
export function calidadCalibracion(errorEstimadoPx: number, celda: { ancho: number; alto: number }): string | null {
  const floja = !(errorEstimadoPx <= CALIBRACION_FLOJA * Math.min(celda.ancho, celda.alto));
  return floja ? TEXTO_CALIBRACION_FLOJA : null;
}

/**
 * Qué conviene, para el cuidador. Con menos de 5 celdas medidas, medir de
 * nuevo. Si un eje está «mal» manda el horizontal: sin él tampoco anda bien
 * «Solo Sí / No», que usa columnas.
 */
export function recomendar(m: MapaPrecision): { tipo: Recomendacion; texto: string } {
  if (m.celdas.filter((c) => c !== null).length < CELDAS_MINIMAS) return { tipo: 'sin-datos', texto: TEXTOS.sinDatos };
  const { x, y } = m.veredicto;
  if (x === 'mal') return { tipo: 'solo-si-no', texto: TEXTOS.columnas };
  if (y === 'mal') return { tipo: 'solo-si-no', texto: TEXTOS.filas };
  if (x === 'justo' || y === 'justo') {
    const eje = x === 'justo' && y === 'justo' ? 'horizontal y vertical' : x === 'justo' ? 'horizontal' : 'vertical';
    return { tipo: 'justo', texto: TEXTOS.justo(eje) };
  }
  return { tipo: 'tres-por-tres', texto: TEXTOS.tresPorTres };
}

/** Las dos líneas por eje para Preparación. Sin ninguna celda medida, ninguna. */
export function textoMapa(m: MapaPrecision): string[] {
  if (!m.celdas.some((c) => c !== null)) return [];
  const r = (v: number) => Math.round(v);
  const linea = (eje: string, o: number, s: number, S: number, lado: number, v: Veredicto) =>
    `${eje}: corrimiento ${r(o)} · dispersión ${r(s)} · mínimo ${r(S)} de ${r(lado)} px → ${v}`;
  return [
    linea('Horizontal', m.corrimiento.x, m.sigma.x, m.tamanoMinimo.x, m.celda.ancho, m.veredicto.x),
    linea('Vertical', m.corrimiento.y, m.sigma.y, m.tamanoMinimo.y, m.celda.alto, m.veredicto.y),
  ];
}
