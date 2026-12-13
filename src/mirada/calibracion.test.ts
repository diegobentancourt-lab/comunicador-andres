import { describe, expect, it } from 'vitest';
import { ajustar, errorMedio, predecir, resolver, suavizar, type Muestra } from './calibracion';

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
    const modelo = ajustar(muestras, 1e-6);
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

describe('suavizar', () => {
  it('sin punto previo devuelve el nuevo y luego se acerca de a poco', () => {
    const a = suavizar(null, { x: 100, y: 100 });
    expect(a).toEqual({ x: 100, y: 100 });
    expect(suavizar(a, { x: 200, y: 0 }, 0.5)).toEqual({ x: 150, y: 50 });
  });
});
