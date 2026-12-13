import { describe, expect, it } from 'vitest';
import { ajustar, depurar, errorMedio, predecir, resolver, type Muestra } from './calibracion';

describe('resolver', () => {
  it('resuelve un sistema 3x3', () => {
    const x = resolver([[2, 1, 0], [1, 3, 1], [0, 1, 4]], [3, 5, 5]);
    expect(x.map((v) => Number(v.toFixed(6)))).toEqual([1, 1, 1]);
  });
});

describe('ajustar y predecir', () => {
  // Pantalla de 1440x900; la mirada real es una función lineal de los rasgos.
  const verdad = (f: number[]) => ({
    x: 200 + 1500 * f[0] + 300 * f[2],
    y: 100 + 900 * f[1] - 200 * f[3],
  });
  // Rasgos pseudoaleatorios pero repetibles (generador congruencial simple).
  let semilla = 42;
  const azar = () => ((semilla = (semilla * 1103515245 + 12345) % 2147483648) / 2147483648);
  const muestras: Muestra[] = [];
  for (let k = 0; k < 180; k++) {
    const f = [0.3 + 0.2 * azar(), 0.4 + 0.2 * azar(), 0.45 + 0.1 * azar(), 0.4 + 0.1 * azar()];
    muestras.push({ rasgos: f, ...verdad(f) });
  }

  it('recupera la relación lineal con error menor a 5 px', () => {
    const modelo = ajustar(muestras, { regularizacion: 1e-6 });
    const f = [0.35, 0.45, 0.51, 0.445];
    const p = predecir(modelo, f);
    const v = verdad(f);
    expect(Math.hypot(p.x - v.x, p.y - v.y)).toBeLessThan(5);
    expect(errorMedio(modelo, muestras)).toBeLessThan(5);
  });

  it('falla claro si no hay muestras', () => {
    expect(() => ajustar([])).toThrow('No hay muestras');
  });
});

describe('ajuste cuadrático', () => {
  // La mirada depende del iris en forma cuadrática (el ojo gira).
  const verdad = (f: number[]) => ({
    x: 720 + 4000 * f[0] + 9000 * f[0] * f[0] + 3000 * f[0] * f[1],
    y: 450 + 3000 * f[1] - 8000 * f[1] * f[1],
  });
  let semilla = 7;
  const azar = () => ((semilla = (semilla * 1103515245 + 12345) % 2147483648) / 2147483648);
  const muestras: Muestra[] = [];
  for (let k = 0; k < 200; k++) {
    const f = [-0.1 + 0.2 * azar(), -0.08 + 0.16 * azar(), 0.2 * azar(), 0.1 * azar()];
    muestras.push({ rasgos: f, ...verdad(f) });
  }

  it('recupera la relación cuadrática y mejora al lineal', () => {
    const cuadratico = ajustar(muestras, { cuadratico: true, regularizacion: 1e-8 });
    const lineal = ajustar(muestras, { regularizacion: 1e-8 });
    expect(cuadratico.cuadratico).toBe(true);
    expect(errorMedio(cuadratico, muestras)).toBeLessThan(1);
    expect(errorMedio(lineal, muestras)).toBeGreaterThan(10);
    const f = [0.05, -0.04, 0.1, 0.05];
    const p = predecir(cuadratico, f);
    const v = verdad(f);
    expect(Math.hypot(p.x - v.x, p.y - v.y)).toBeLessThan(1);
  });
});

describe('depurar', () => {
  const m = (ix: number, iy: number): Muestra => ({ rasgos: [ix, iy, 0, 0], x: 0, y: 0 });

  it('descarta las muestras atípicas del iris y deja las demás', () => {
    const buenas = [0.01, 0.012, 0.009, 0.011, 0.01, 0.013, 0.008, 0.01].map((v) => m(v, -v));
    const malas = [m(0.2, -0.01), m(0.01, 0.15)];
    const r = depurar([...buenas, ...malas]);
    expect(r).toHaveLength(buenas.length);
    expect(r).not.toContain(malas[0]);
    expect(r).not.toContain(malas[1]);
  });

  it('con pocas muestras no descarta nada', () => {
    const pocas = [m(0, 0), m(1, 1)];
    expect(depurar(pocas)).toEqual(pocas);
  });
});
