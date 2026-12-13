import { describe, expect, it } from 'vitest';
import { CLAVES, crearAlmacen, leerJson, type Almacen } from '../almacen';
import {
  calibracionCompatible, cargarCalibracion, guardarCalibracion, type CalibracionGuardada,
} from './calibracionGuardada';
import { elegirModelo, type PuntoCalibrado, type Variante } from './modelo';
import { armarMapa, type PrecisionCelda } from './precision';
import { aperturasPorFila } from './rasgos';

const XS = [246.67, 720, 1193.33];
const YS = [209.17, 481.5, 753.83];

/** 9 puntos con la verdad lineal del plan, dos filas por punto. */
const puntos: PuntoCalibrado[] = YS.flatMap((y) => XS.map((x) => {
  const ix = (x - 720) / 7200;
  const iy = (y - 481.5) / 9000;
  const r = [ix, iy, 0, 0.6, 0.5, 0.45, ix, iy, ix, iy];
  return { x, y, filas: [r, r] };
}));

const celda = (o: number, sigma: number): PrecisionCelda => ({
  corrimiento: { x: -o, y: o }, sigma: { x: sigma, y: sigma }, sigmaCruda: { x: 2 * sigma, y: 2 * sigma }, n: 9,
});

/** Una calibración completa, como la guardaría 4.7. */
function calibracion(): CalibracionGuardada {
  const { modelo, puntaje } = elegirModelo(puntos);
  return {
    modelo,
    pantalla: { ancho: 1440, alto: 900 },
    fecha: '2026-12-13T14:32:00.000Z',
    errorEstimadoPx: puntaje,
    rehechos: 2,
    descartados: [0, 0, 3, 0, 2, 0, 8, 12, 10],
    aperturas: aperturasPorFila(
      [{ y: 209.17, apertura: 0.3 }, { y: 481.5, apertura: 0.25 }, { y: 753.83, apertura: 0.14 }],
      YS,
    ),
    sigma: { cruda: { x: 50, y: 62.5 }, filtrada: null },
    mapa: armarMapa([celda(40, 30), null, ...Array.from({ length: 7 }, () => celda(95, 43))],
      { ancho: 453.33, alto: 252.33 }, 'calibracion', '2026-12-13T14:32:00.000Z'),
  };
}

/** Un almacén en memoria con `valor` guardado tal cual, como JSON. */
function conGuardado(valor: unknown): Almacen {
  const a = crearAlmacen(null);
  a.escribir(CLAVES.calibracion, JSON.stringify(valor));
  return a;
}

describe('guardar y cargar la calibración', () => {
  it('ida y vuelta por un almacén en memoria', () => {
    const a = crearAlmacen(null);
    const c = calibracion();
    guardarCalibracion(a, c);
    expect(leerJson(a, CLAVES.calibracion)).not.toBeNull();
    expect(cargarCalibracion(a)).toEqual(c);
  });

  it('ida y vuelta sin aperturas, sin dispersión y sin mapa', () => {
    const a = crearAlmacen(null);
    const c = { ...calibracion(), aperturas: null, sigma: { cruda: null, filtrada: null }, mapa: null };
    guardarCalibracion(a, c);
    expect(cargarCalibracion(a)).toEqual(c);
  });

  it('sin nada guardado o con JSON roto: null', () => {
    expect(cargarCalibracion(crearAlmacen(null))).toBeNull();
    const a = crearAlmacen(null);
    a.escribir(CLAVES.calibracion, '{"modelo": {roto');
    expect(cargarCalibracion(a)).toBeNull();
  });

  it('con el modelo inválido: null', () => {
    const c = calibracion();
    expect(cargarCalibracion(conGuardado({ ...c, modelo: { ...c.modelo, wx: [1, 2] } }))).toBeNull();
    expect(cargarCalibracion(conGuardado({ ...c, modelo: null }))).toBeNull();
  });

  it('con un NaN en el mapa: null (JSON lo guarda como null)', () => {
    const a = crearAlmacen(null);
    const c = calibracion();
    guardarCalibracion(a, { ...c, mapa: { ...c.mapa!, sigma: { x: NaN, y: 43 } } });
    expect(cargarCalibracion(a)).toBeNull();
  });

  it('cualquier otro campo inválido: null', () => {
    const c = calibracion();
    const mapa = c.mapa!;
    const rotos: unknown[] = [
      null, 'calibración', [],
      { ...c, pantalla: { ancho: 0, alto: 900 } },
      { ...c, pantalla: undefined },
      { ...c, fecha: 'ayer' },
      { ...c, errorEstimadoPx: -1 },
      { ...c, errorEstimadoPx: '85' },
      { ...c, rehechos: 1.5 },
      { ...c, descartados: [0, 120] },
      { ...c, descartados: 'nada' },
      { ...c, aperturas: { centrosY: [209.17, 481.5], aperturas: [0.3] } },
      { ...c, aperturas: { centrosY: [481.5, 209.17], aperturas: [0.25, 0.3] } },
      { ...c, aperturas: undefined },
      { ...c, sigma: { cruda: { x: -1, y: 5 }, filtrada: null } },
      { ...c, sigma: null },
      { ...c, mapa: { ...mapa, origen: 'adivinado' } },
      { ...c, mapa: { ...mapa, fecha: 12 } },
      { ...c, mapa: { ...mapa, veredicto: { x: 'bien', y: 'regular' } } },
      { ...c, mapa: { ...mapa, veredictoCelda: mapa.veredictoCelda.slice(1) } },
      { ...c, mapa: { ...mapa, celdas: [{ ...mapa.celdas[0]!, n: -1 }, ...mapa.celdas.slice(1)] } },
      { ...c, mapa: { ...mapa, celda: { ancho: 453.33 } } },
      { ...c, mapa: undefined },
    ];
    for (const roto of rotos) expect(cargarCalibracion(conGuardado(roto))).toBeNull();
  });

  it('lo que sobra en lo guardado no se carga', () => {
    const c = calibracion();
    const cargada = cargarCalibracion(conGuardado({ ...c, extra: 'algo', modelo: { ...c.modelo, extra: 1 } }));
    expect(cargada).toEqual(c);
  });
});

describe('calibracionCompatible', () => {
  it('sirve solo con la misma pantalla', () => {
    const c = calibracion();
    expect(calibracionCompatible(c, { ancho: 1440, alto: 900 })).toBe(true);
    expect(calibracionCompatible(c, { ancho: 1280, alto: 800 })).toBe(false);
    expect(calibracionCompatible(c, { ancho: 1440, alto: 875 })).toBe(false);
  });
});

describe('contrato con el diagnóstico (4.5)', () => {
  it('Variante se puede asignar a VarianteDiag', () => {
    // Copia del contrato fijo del plan: si no compila, se rompió.
    interface VarianteDiag { ojo: 'promedio' | 'a' | 'b'; cuadratico: boolean; cabeza: boolean; lambda: number }
    const variante: Variante = calibracion().modelo.variante;
    const diag: VarianteDiag = variante;
    expect(diag.ojo).toBe('promedio');
  });
});
