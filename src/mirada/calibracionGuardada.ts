// Calibración guardada en esta computadora, para no tener que calibrar cada
// vez: el modelo, el parpadeo por fila, la dispersión y el mapa de precisión.
// Al cargar se revisa todo, campo por campo: si algo no está bien, no se usa
// nada (mejor calibrar de nuevo que mirar con un modelo roto).

import { CLAVES, escribirJson, leerJson, type Almacen } from '../almacen';
import type { Punto } from './calibracion';
import { modeloValido, type Modelo } from './modelo';
import type { MapaPrecision, PrecisionCelda, Veredicto } from './precision';
import type { AperturaPorFila } from './rasgos';

export interface CalibracionGuardada {
  modelo: Modelo;
  /** Pantalla con la que se calibró (px). */
  pantalla: { ancho: number; alto: number };
  /** Fecha ISO. */
  fecha: string;
  errorEstimadoPx: number;
  /** Puntos que se rehicieron al calibrar. */
  rehechos: number;
  /** Porcentaje (0 a 100) de cuadros descartados en cada punto. */
  descartados: number[];
  aperturas: AperturaPorFila | null;
  sigma: { cruda: Punto | null; filtrada: Punto | null };
  mapa: MapaPrecision | null;
}

export function guardarCalibracion(a: Almacen, c: CalibracionGuardada): void {
  escribirJson(a, CLAVES.calibracion, c);
}

/** La calibración guardada, o null si no hay o si algo no es válido. */
export function cargarCalibracion(a: Almacen): CalibracionGuardada | null {
  return leerCalibracion(leerJson(a, CLAVES.calibracion)) ?? null;
}

/** Solo sirve en la misma pantalla con la que se calibró. */
export function calibracionCompatible(c: CalibracionGuardada, pantalla: { ancho: number; alto: number }): boolean {
  return c.pantalla.ancho === pantalla.ancho && c.pantalla.alto === pantalla.alto;
}

// Cada lector devuelve una copia limpia del dato, o undefined si no es válido
// (null es un valor válido donde se permite).

type Dato = Record<string, unknown>;
const esObjeto = (x: unknown): x is Dato => typeof x === 'object' && x !== null && !Array.isArray(x);
const esNumero = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const esFecha = (x: unknown): x is string => typeof x === 'string' && Number.isFinite(Date.parse(x));
const VEREDICTOS: readonly Veredicto[] = ['bien', 'justo', 'mal'];
const esVeredicto = (x: unknown): x is Veredicto => VEREDICTOS.some((v) => v === x);

/** Un punto con números finitos, y si se pide, no negativos. */
function leerPunto(x: unknown, noNegativo = false): Punto | undefined {
  if (!esObjeto(x) || !esNumero(x.x) || !esNumero(x.y)) return undefined;
  if (noNegativo && (x.x < 0 || x.y < 0)) return undefined;
  return { x: x.x, y: x.y };
}

function leerTamano(x: unknown): { ancho: number; alto: number } | undefined {
  if (!esObjeto(x) || !esNumero(x.ancho) || !esNumero(x.alto) || x.ancho <= 0 || x.alto <= 0) return undefined;
  return { ancho: x.ancho, alto: x.alto };
}

function leerModelo(x: unknown): Modelo | undefined {
  if (!modeloValido(x)) return undefined;
  return { variante: { ...x.variante }, media: [...x.media], escala: [...x.escala], wx: [...x.wx], wy: [...x.wy] };
}

function leerAperturas(x: unknown): AperturaPorFila | null | undefined {
  if (x === null) return null;
  if (!esObjeto(x) || !Array.isArray(x.centrosY) || !Array.isArray(x.aperturas)) return undefined;
  const { centrosY, aperturas } = x;
  if (centrosY.length !== aperturas.length) return undefined;
  if (!centrosY.every(esNumero) || !aperturas.every((a) => esNumero(a) && a >= 0)) return undefined;
  // umbralDeFila interpola entre filas: tienen que ir de arriba abajo.
  if (centrosY.some((c, i) => i > 0 && c <= centrosY[i - 1])) return undefined;
  return { centrosY: [...centrosY], aperturas: [...aperturas] };
}

function leerSigma(x: unknown): CalibracionGuardada['sigma'] | undefined {
  if (!esObjeto(x)) return undefined;
  const cruda = x.cruda === null ? null : leerPunto(x.cruda, true);
  const filtrada = x.filtrada === null ? null : leerPunto(x.filtrada, true);
  if (cruda === undefined || filtrada === undefined) return undefined;
  return { cruda, filtrada };
}

function leerCelda(x: unknown): PrecisionCelda | null | undefined {
  if (x === null) return null;
  if (!esObjeto(x) || !Number.isInteger(x.n) || (x.n as number) < 0) return undefined;
  const corrimiento = leerPunto(x.corrimiento);
  const sigma = leerPunto(x.sigma, true);
  const sigmaCruda = leerPunto(x.sigmaCruda, true);
  if (!corrimiento || !sigma || !sigmaCruda) return undefined;
  return { corrimiento, sigma, sigmaCruda, n: x.n as number };
}

function leerMapa(x: unknown): MapaPrecision | null | undefined {
  if (x === null) return null;
  if (!esObjeto(x) || (x.origen !== 'calibracion' && x.origen !== 'medicion') || !esFecha(x.fecha)) return undefined;
  if (!Array.isArray(x.celdas) || !Array.isArray(x.veredictoCelda) || x.celdas.length !== x.veredictoCelda.length) {
    return undefined;
  }
  const celdas = x.celdas.map(leerCelda);
  if (celdas.some((c) => c === undefined)) return undefined;
  if (!x.veredictoCelda.every((v) => v === null || esVeredicto(v))) return undefined;
  const corrimiento = leerPunto(x.corrimiento, true);
  const sigma = leerPunto(x.sigma, true);
  const sigmaCruda = leerPunto(x.sigmaCruda, true);
  const tamanoMinimo = leerPunto(x.tamanoMinimo, true);
  const celda = leerTamano(x.celda);
  const veredicto = esObjeto(x.veredicto) && esVeredicto(x.veredicto.x) && esVeredicto(x.veredicto.y)
    ? { x: x.veredicto.x, y: x.veredicto.y }
    : undefined;
  if (!corrimiento || !sigma || !sigmaCruda || !tamanoMinimo || !celda || !veredicto) return undefined;
  return {
    origen: x.origen,
    fecha: x.fecha,
    celdas: celdas as (PrecisionCelda | null)[],
    corrimiento,
    sigma,
    sigmaCruda,
    tamanoMinimo,
    celda,
    veredicto,
    veredictoCelda: [...(x.veredictoCelda as (Veredicto | null)[])],
  };
}

function leerCalibracion(x: unknown): CalibracionGuardada | undefined {
  if (!esObjeto(x)) return undefined;
  const modelo = leerModelo(x.modelo);
  const pantalla = leerTamano(x.pantalla);
  const aperturas = leerAperturas(x.aperturas);
  const sigma = leerSigma(x.sigma);
  const mapa = leerMapa(x.mapa);
  const { fecha, errorEstimadoPx, rehechos, descartados } = x;
  if (!modelo || !pantalla || aperturas === undefined || !sigma || mapa === undefined) return undefined;
  if (!esFecha(fecha) || !esNumero(errorEstimadoPx) || errorEstimadoPx < 0) return undefined;
  if (!Number.isInteger(rehechos) || (rehechos as number) < 0) return undefined;
  if (!Array.isArray(descartados) || !descartados.every((d) => esNumero(d) && d >= 0 && d <= 100)) return undefined;
  return {
    modelo,
    pantalla,
    fecha,
    errorEstimadoPx,
    rehechos: rehechos as number,
    descartados: [...descartados],
    aperturas,
    sigma,
    mapa,
  };
}
