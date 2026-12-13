import { describe, expect, it } from 'vitest';
import {
  AJUSTES_INICIALES, cargarAjustes, contextoNav, guardarAjustes, PLAZO_CONFIRMAR_MS, tiemposDerivados, TOLERANCIA_MS,
  validarAjustes, type Ajustes,
} from './ajustes';
import { CLAVES, crearAlmacen, type Almacenamiento } from './almacen';

const OTROS: Ajustes = {
  tiempoMiradaMs: 2000,
  esperaMs: 1500,
  confirmacion: 'antes',
  reforzar: false,
  vozUri: 'com.apple.voice.compact.es-MX.Paulina',
  velocidadVoz: 1,
  genero: 'femenino',
  mostrarPunto: true,
  mostrarCamara: true,
  suavizado: 'ventana',
  dwell: 'acumula',
  resolucion: 1280,
  procesador: 'GPU',
  correccionAuto: true,
  tablero: 'sino',
  pasoAPaso: true,
};

function storageEnMapa(): Almacenamiento {
  const datos = new Map<string, string>();
  return {
    getItem: (k) => datos.get(k) ?? null,
    setItem: (k, v) => {
      datos.set(k, v);
    },
    removeItem: (k) => {
      datos.delete(k);
    },
  };
}

describe('ajustes', () => {
  it('valores iniciales: los del plan', () => {
    expect(AJUSTES_INICIALES).toEqual({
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
    expect(TOLERANCIA_MS).toBe(300);
    expect(PLAZO_CONFIRMAR_MS).toBe(15000);
  });

  it('valores válidos quedan como están', () => {
    expect(validarAjustes(OTROS)).toEqual(OTROS);
    expect(validarAjustes(AJUSTES_INICIALES)).toEqual(AJUSTES_INICIALES);
  });

  it('números fuera de rango se acotan y se redondean al paso', () => {
    const tiempo = (x: number) => validarAjustes({ tiempoMiradaMs: x }).tiempoMiradaMs;
    expect(tiempo(100)).toBe(800);
    expect(tiempo(99999)).toBe(3000);
    expect(tiempo(1234)).toBe(1200);
    const espera = (x: number) => validarAjustes({ esperaMs: x }).esperaMs;
    expect(espera(0)).toBe(500);
    expect(espera(10000)).toBe(3000);
    expect(espera(1100)).toBe(1000);
    const velocidad = (x: number) => validarAjustes({ velocidadVoz: x }).velocidadVoz;
    expect(velocidad(0.2)).toBe(0.7);
    expect(velocidad(3)).toBe(1.1);
    expect(velocidad(0.93)).toBe(0.95);
    expect(velocidad(0.9)).toBe(0.9);
  });

  it('un campo inválido vuelve a su valor inicial', () => {
    const r = validarAjustes({
      tiempoMiradaMs: '2000',
      esperaMs: Number.NaN,
      confirmacion: 'siempre',
      reforzar: 'no',
      vozUri: 42,
      velocidadVoz: null,
      genero: 'otro',
      mostrarPunto: 1,
      mostrarCamara: undefined,
      suavizado: 'suave',
      dwell: 'rapido',
      resolucion: '1280',
      procesador: 'TPU',
      correccionAuto: 'sí',
      tablero: 'medio',
      pasoAPaso: 0,
    });
    expect(r).toEqual(AJUSTES_INICIALES);
  });

  it('los ajustes nuevos aceptan todas sus opciones', () => {
    for (const suavizado of ['normal', 'estable', 'agil', 'ventana']) expect(validarAjustes({ suavizado }).suavizado).toBe(suavizado);
    for (const dwell of ['clasico', 'acumula']) expect(validarAjustes({ dwell }).dwell).toBe(dwell);
    for (const resolucion of [640, 1280]) expect(validarAjustes({ resolucion }).resolucion).toBe(resolucion);
    for (const procesador of ['CPU', 'GPU']) expect(validarAjustes({ procesador }).procesador).toBe(procesador);
    for (const tablero of ['completo', 'sino']) expect(validarAjustes({ tablero }).tablero).toBe(tablero);
    expect(validarAjustes({ correccionAuto: true, pasoAPaso: true })).toMatchObject({ correccionAuto: true, pasoAPaso: true });
  });

  it('una resolución de 320 guardada de antes vuelve a 640', () => {
    expect(validarAjustes({ resolucion: 320 }).resolucion).toBe(640);
    expect(validarAjustes({ ...OTROS, resolucion: 320 })).toEqual({ ...OTROS, resolucion: 640 });
  });

  it('lo que no es un objeto da los valores iniciales', () => {
    for (const x of [null, undefined, 42, 'texto', true, []]) expect(validarAjustes(x)).toEqual(AJUSTES_INICIALES);
  });

  it('las claves que sobran se descartan', () => {
    const r = validarAjustes({ ...OTROS, usarMouse: true, extra: 'x' });
    expect(Object.keys(r).sort()).toEqual(Object.keys(AJUSTES_INICIALES).sort());
    expect(r).toEqual(OTROS);
  });

  it('devuelve un objeto nuevo: cambiarlo no toca los valores iniciales', () => {
    const r = validarAjustes(null);
    r.tiempoMiradaMs = 2500;
    expect(AJUSTES_INICIALES.tiempoMiradaMs).toBe(1500);
  });

  it('ida y vuelta por el almacén, también con un almacén en memoria', () => {
    const storage = storageEnMapa();
    guardarAjustes(crearAlmacen(storage), OTROS);
    expect(cargarAjustes(crearAlmacen(storage))).toEqual(OTROS);
    const enMemoria = crearAlmacen(null);
    guardarAjustes(enMemoria, OTROS);
    expect(cargarAjustes(enMemoria)).toEqual(OTROS);
  });

  it('sin nada guardado, o con algo roto, carga los valores iniciales', () => {
    expect(cargarAjustes(crearAlmacen(null))).toEqual(AJUSTES_INICIALES);
    const storage = storageEnMapa();
    storage.setItem(CLAVES.ajustes, '{"tiempoMiradaMs":');
    expect(cargarAjustes(crearAlmacen(storage))).toEqual(AJUSTES_INICIALES);
  });

  it('tiemposDerivados: mirada larga y ventana para reforzar', () => {
    const con = (tiempoMiradaMs: number) => tiemposDerivados({ ...AJUSTES_INICIALES, tiempoMiradaMs });
    expect(con(800)).toEqual({ miradaLargaMs: 2500, ventanaReforzarMs: 5000 });
    expect(con(1500)).toEqual({ miradaLargaMs: 3000, ventanaReforzarMs: 5000 });
    expect(con(3000)).toEqual({ miradaLargaMs: 6000, ventanaReforzarMs: 8000 });
  });

  it('contextoNav lleva la confirmación, el refuerzo, el género y los tiempos', () => {
    expect(contextoNav(AJUSTES_INICIALES)).toEqual({
      confirmacion: 'despues',
      reforzar: true,
      genero: 'masculino',
      ventanaReforzarMs: 5000,
      plazoConfirmarMs: 15000,
    });
    expect(contextoNav(OTROS)).toEqual({
      confirmacion: 'antes',
      reforzar: false,
      genero: 'femenino',
      ventanaReforzarMs: 6000,
      plazoConfirmarMs: 15000,
    });
  });
});
