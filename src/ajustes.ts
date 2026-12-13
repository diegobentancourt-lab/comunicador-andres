// Ajustes del comunicador: valores iniciales, validación y guardado local.
// Lo que viene guardado se revisa campo por campo: un campo inválido vuelve a
// su valor inicial y los números se acotan a su rango.
// "Usar mouse" no se guarda: es de la sesión (si quedara prendido, la mirada
// no andaría al día siguiente).

import { CLAVES, escribirJson, leerJson, type Almacen } from './almacen';
import type { ModoDwell } from './mirada/dwell';
import type { Suavizado } from './mirada/filtro';
import type { ContextoNav, ModoConfirmacion } from './tablero/navegacion';
import type { Genero } from './tablero/vocabulario';

/** Ancho que se le pide a la cámara: 640 × 480, o 1280 × 720 (experimental). */
export type Resolucion = 640 | 1280;

export interface Ajustes {
  tiempoMiradaMs: number;
  esperaMs: number;
  confirmacion: ModoConfirmacion;
  reforzar: boolean;
  /** `voiceURI` de la voz elegida ('' = la primera voz local). */
  vozUri: string;
  velocidadVoz: number;
  genero: Genero;
  mostrarPunto: boolean;
  mostrarCamara: boolean;
  /** Suavizado de la mirada: tres del One Euro o la ventana para mirada inestable. */
  suavizado: Suavizado;
  /** Cómo carga la selección: clásica (se reinicia al salir) o que acumula. */
  dwell: ModoDwell;
  resolucion: Resolucion;
  /** Dónde corre MediaPipe; si la GPU falla, vuelve sola a la CPU. */
  procesador: 'CPU' | 'GPU';
  /** Corrección automática de la deriva (experimental). */
  correccionAuto: boolean;
  /** Tablero con el que se empieza; lo elige el cuidador y nunca cambia solo. */
  tablero: 'completo' | 'sino';
  /** Calibrar paso a paso: el cuidador aprieta Espacio cuando lo ve mirando el círculo. */
  pasoAPaso: boolean;
}

export const AJUSTES_INICIALES: Ajustes = Object.freeze({
  tiempoMiradaMs: 1500,
  esperaMs: 1000,
  confirmacion: 'despues',
  reforzar: true,
  vozUri: '',
  velocidadVoz: 0.9,
  genero: 'masculino',
  mostrarPunto: false,
  mostrarCamara: false,
  suavizado: 'normal',
  dwell: 'clasico',
  resolucion: 640,
  procesador: 'CPU',
  correccionAuto: false,
  tablero: 'completo',
  pasoAPaso: false,
});

/** Salida o pérdida corta de la mirada que no reinicia la selección (fija). */
export const TOLERANCIA_MS = 300;
/** Tiempo para contestar la confirmación antes de volver sin decir nada (fijo). */
export const PLAZO_CONFIRMAR_MS = 15000;

interface Rango {
  minimo: number;
  maximo: number;
  paso: number;
}
const RANGOS: Record<'tiempoMiradaMs' | 'esperaMs' | 'velocidadVoz', Rango> = {
  tiempoMiradaMs: { minimo: 800, maximo: 3000, paso: 100 },
  esperaMs: { minimo: 500, maximo: 3000, paso: 250 },
  velocidadVoz: { minimo: 0.7, maximo: 1.1, paso: 0.05 },
};

const CONFIRMACIONES: readonly ModoConfirmacion[] = ['despues', 'antes', 'no'];
const GENEROS: readonly Genero[] = ['masculino', 'femenino'];
const SUAVIZADOS: readonly Suavizado[] = ['normal', 'estable', 'agil', 'ventana'];
const MODOS_DWELL: readonly ModoDwell[] = ['clasico', 'acumula'];
const RESOLUCIONES: readonly Resolucion[] = [640, 1280];
const PROCESADORES: readonly Ajustes['procesador'][] = ['CPU', 'GPU'];
const TABLEROS: readonly Ajustes['tablero'][] = ['completo', 'sino'];

export function validarAjustes(x: unknown): Ajustes {
  const dato = (typeof x === 'object' && x !== null ? x : {}) as Record<string, unknown>;
  const inicial = AJUSTES_INICIALES;
  return {
    tiempoMiradaMs: numero(dato.tiempoMiradaMs, inicial.tiempoMiradaMs, RANGOS.tiempoMiradaMs),
    esperaMs: numero(dato.esperaMs, inicial.esperaMs, RANGOS.esperaMs),
    confirmacion: unoDe(dato.confirmacion, CONFIRMACIONES, inicial.confirmacion),
    reforzar: booleano(dato.reforzar, inicial.reforzar),
    vozUri: typeof dato.vozUri === 'string' ? dato.vozUri : inicial.vozUri,
    velocidadVoz: numero(dato.velocidadVoz, inicial.velocidadVoz, RANGOS.velocidadVoz),
    genero: unoDe(dato.genero, GENEROS, inicial.genero),
    mostrarPunto: booleano(dato.mostrarPunto, inicial.mostrarPunto),
    mostrarCamara: booleano(dato.mostrarCamara, inicial.mostrarCamara),
    suavizado: unoDe(dato.suavizado, SUAVIZADOS, inicial.suavizado),
    dwell: unoDe(dato.dwell, MODOS_DWELL, inicial.dwell),
    // Un 320 guardado de antes también vuelve a 640: con 320 el iris se ve peor.
    resolucion: unoDe(dato.resolucion, RESOLUCIONES, inicial.resolucion),
    procesador: unoDe(dato.procesador, PROCESADORES, inicial.procesador),
    correccionAuto: booleano(dato.correccionAuto, inicial.correccionAuto),
    tablero: unoDe(dato.tablero, TABLEROS, inicial.tablero),
    pasoAPaso: booleano(dato.pasoAPaso, inicial.pasoAPaso),
  };
}

export function cargarAjustes(a: Almacen): Ajustes {
  return validarAjustes(leerJson(a, CLAVES.ajustes));
}

export function guardarAjustes(a: Almacen, ajustes: Ajustes): void {
  escribirJson(a, CLAVES.ajustes, ajustes);
}

/**
 * Tiempos que salen del tiempo de mirada:
 * - mirada larga (descanso) = máx(2 × mirada, 2,5 s);
 * - ventana para reforzar = máx(5 s, 2 × mirada + 2 s).
 */
export function tiemposDerivados(a: Ajustes): { miradaLargaMs: number; ventanaReforzarMs: number } {
  return {
    miradaLargaMs: Math.max(2 * a.tiempoMiradaMs, 2500),
    ventanaReforzarMs: Math.max(5000, 2 * a.tiempoMiradaMs + 2000),
  };
}

export function contextoNav(a: Ajustes): ContextoNav {
  return {
    confirmacion: a.confirmacion,
    reforzar: a.reforzar,
    genero: a.genero,
    ventanaReforzarMs: tiemposDerivados(a).ventanaReforzarMs,
    plazoConfirmarMs: PLAZO_CONFIRMAR_MS,
  };
}

/** Un número válido se redondea al paso y se acota al rango; si no es un número, el valor inicial. */
function numero(x: unknown, inicial: number, { minimo, maximo, paso }: Rango): number {
  if (typeof x !== 'number' || !Number.isFinite(x)) return inicial;
  // Redondeo en dos pasos para que 18 × 0,05 dé 0,9 y no 0,9000000000000001.
  const redondeado = Math.round(Math.round(x / paso) * paso * 1e6) / 1e6;
  return Math.min(maximo, Math.max(minimo, redondeado));
}

function unoDe<T extends string | number>(x: unknown, opciones: readonly T[], inicial: T): T {
  return opciones.find((o) => o === x) ?? inicial;
}

function booleano(x: unknown, inicial: boolean): boolean {
  return typeof x === 'boolean' ? x : inicial;
}
