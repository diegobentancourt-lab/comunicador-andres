import { describe, expect, it } from 'vitest';
import { FiltroUnEuro } from './filtro';

describe('FiltroUnEuro', () => {
  it('el primer punto pasa tal cual', () => {
    const f = new FiltroUnEuro();
    expect(f.filtrar({ x: 300, y: 200 }, 0)).toEqual({ x: 300, y: 200 });
  });

  it('con la mirada quieta y temblor, el punto queda estable', () => {
    const f = new FiltroUnEuro();
    let max = 0;
    for (let k = 0; k < 120; k++) {
      // Temblor de ±30 px alrededor de (500, 400), a 30 cuadros por segundo.
      const ruido = k % 2 ? 30 : -30;
      const p = f.filtrar({ x: 500 + ruido, y: 400 - ruido }, k * 33);
      if (k > 30) max = Math.max(max, Math.abs(p.x - 500), Math.abs(p.y - 400));
    }
    expect(max).toBeLessThan(15);
  });

  it('después de un salto grande, sigue a la nueva posición', () => {
    const f = new FiltroUnEuro();
    for (let k = 0; k < 30; k++) f.filtrar({ x: 200, y: 200 }, k * 33);
    let p = { x: 200, y: 200 };
    for (let k = 30; k < 60; k++) p = f.filtrar({ x: 1200, y: 700 }, k * 33);
    expect(Math.abs(p.x - 1200)).toBeLessThan(20);
    expect(Math.abs(p.y - 700)).toBeLessThan(20);
  });

  it('reiniciar olvida el punto previo', () => {
    const f = new FiltroUnEuro();
    f.filtrar({ x: 0, y: 0 }, 0);
    f.reiniciar();
    expect(f.filtrar({ x: 900, y: 100 }, 33)).toEqual({ x: 900, y: 100 });
  });
});
