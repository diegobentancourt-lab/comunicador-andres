import { describe, expect, it } from 'vitest';
import { crearAlmacen } from '../almacen';
import {
  calibrar, cargarCalibracion, CLAVE_CALIBRACION, DetectorLado, ERRORES, guardarCalibracion, posicion, zonaDe,
  type CalibracionLado, type PuntoCalibracion,
} from './lado';

// Rasgos: [iris x, iris y, giro x, giro y].
const CENTRO = [0, 0, 0, 0];
/** Persona que gira la cabeza para los costados y mueve los ojos para arriba y abajo. */
const CAL: CalibracionLado = {
  centro: CENTRO,
  izquierda: [0.01, 0, -0.2, 0],
  derecha: [-0.01, 0, 0.2, 0],
  arriba: [0, -0.06, 0, -0.01],
  abajo: [0, 0.06, 0, 0.01],
};

function muestrasDe(c: CalibracionLado, n = 10): Record<PuntoCalibracion, number[][]> {
  // Ruido chico alrededor de cada punto; la mediana lo saca.
  const ruido = (i: number) => ((i % 3) - 1) * 0.002;
  const de = (v: number[]) => Array.from({ length: n }, (_, i) => v.map((x) => x + ruido(i)));
  return { centro: de(c.centro), izquierda: de(c.izquierda), derecha: de(c.derecha), arriba: de(c.arriba), abajo: de(c.abajo) };
}

describe('calibrar', () => {
  it('arma la calibración con las medianas', () => {
    const r = calibrar(muestrasDe(CAL));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.calibracion.izquierda[2]).toBeCloseTo(-0.2);
  });

  it('la izquierda da −1 y la derecha +1; arriba −1 y abajo +1', () => {
    expect(posicion(CAL, CAL.izquierda).sx).toBeCloseTo(-1);
    expect(posicion(CAL, CAL.derecha).sx).toBeCloseTo(1);
    expect(posicion(CAL, CAL.arriba).sy).toBeCloseTo(-1);
    expect(posicion(CAL, CAL.abajo).sy).toBeCloseTo(1);
    expect(posicion(CAL, CENTRO)).toEqual({ sx: 0, sy: 0 });
  });

  it('rechaza si izquierda y derecha casi no difieren', () => {
    const r = calibrar(muestrasDe({ ...CAL, izquierda: [0.001, 0, 0, 0], derecha: [-0.001, 0, 0, 0] }));
    expect(r).toEqual({ ok: false, error: ERRORES.horizontal });
  });

  it('rechaza si arriba y abajo casi no difieren', () => {
    const r = calibrar(muestrasDe({ ...CAL, arriba: [0, 0, 0, 0.001], abajo: [0, 0, 0, -0.001] }));
    expect(r).toEqual({ ok: false, error: ERRORES.vertical });
  });

  it('rechaza un centro que no queda entre los lados', () => {
    const r = calibrar(muestrasDe({ ...CAL, centro: [0, 0, 0.25, 0] }));
    expect(r).toEqual({ ok: false, error: ERRORES.centro });
  });

  it('rechaza si faltan muestras en un punto', () => {
    const m = muestrasDe(CAL);
    m.arriba = m.arriba.slice(0, 3);
    expect(calibrar(m)).toEqual({ ok: false, error: ERRORES.pocas });
  });
});

describe('zonaDe', () => {
  it('los costados primero, después arriba y abajo, y el centro es descanso', () => {
    expect(zonaDe(-0.8, -0.8, 0.5)).toBe('si');
    expect(zonaDe(0.6, 0, 0.5)).toBe('no');
    expect(zonaDe(0.2, -0.6, 0.5)).toBe('enfermera');
    expect(zonaDe(0.2, 0.6, 0.5)).toBe('volver');
    expect(zonaDe(0.3, 0.3, 0.5)).toBeNull();
  });
});

describe('DetectorLado', () => {
  /** Un cuadro a una fracción del camino del centro hacia un punto. */
  const hacia = (p: number[], t: number) => p.map((x) => x * t);

  it('girar la cabeza o mover solo los ojos cuentan si se calibró así', () => {
    const d = new DetectorLado(CAL, { ventana: 1 });
    expect(d.actualizar(hacia(CAL.izquierda, 0.9)).zona).toBe('si');
    expect(d.actualizar(hacia(CAL.derecha, 0.9)).zona).toBe('no');
    expect(d.actualizar(hacia(CAL.arriba, 0.9)).zona).toBe('enfermera');
    expect(d.actualizar(hacia(CAL.abajo, 0.9)).zona).toBe('volver');
    expect(d.actualizar(CENTRO).zona).toBeNull();
  });

  it('histéresis: entra con 0,5 y sale por debajo de 0,4', () => {
    const d = new DetectorLado(CAL, { ventana: 1 });
    expect(d.actualizar(hacia(CAL.izquierda, 0.45)).zona).toBeNull();
    expect(d.actualizar(hacia(CAL.izquierda, 0.55)).zona).toBe('si');
    expect(d.actualizar(hacia(CAL.izquierda, 0.45)).zona).toBe('si');
    expect(d.actualizar(hacia(CAL.izquierda, 0.35)).zona).toBeNull();
  });

  it('suaviza: un cuadro suelto no cambia la zona', () => {
    const d = new DetectorLado(CAL);
    for (let i = 0; i < 5; i++) d.actualizar(CENTRO);
    expect(d.actualizar(CAL.derecha).zona).toBeNull();
    expect(d.actualizar(CENTRO).zona).toBeNull();
  });

  it('sin cara no hay zona y se olvida lo anterior', () => {
    const d = new DetectorLado(CAL, { ventana: 1 });
    d.actualizar(CAL.izquierda);
    expect(d.actualizar(null).zona).toBeNull();
  });
});

describe('guardado', () => {
  it('guarda y vuelve a cargar la calibración', () => {
    const a = crearAlmacen(null);
    guardarCalibracion(a, CAL);
    expect(cargarCalibracion(a)).toEqual(CAL);
  });

  it('sin calibración, o rota, da null', () => {
    const a = crearAlmacen(null);
    expect(cargarCalibracion(a)).toBeNull();
    a.escribir(CLAVE_CALIBRACION, '{"centro":[1,2]}');
    expect(cargarCalibracion(a)).toBeNull();
    a.escribir(CLAVE_CALIBRACION, 'no es json');
    expect(cargarCalibracion(a)).toBeNull();
  });
});
