import { describe, expect, it } from 'vitest';
import type { Punto } from './calibracion';
import { crearFiltro, FiltroUnEuro, FiltroVentana, SUAVIZADOS, umbralSalto, type FiltroMirada } from './filtro';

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

/** Un cuadro de la cámara a 15 cuadros por segundo. */
const CUADRO = 1000 / 15;

/** Temblor de ±30 px alrededor de (500, 400) durante 2 s; el error máximo después del primer segundo. */
function temblorDespuesDe1s(f: FiltroMirada): number {
  let max = 0;
  for (let k = 0; k < 30; k++) {
    const ruido = k % 2 ? 30 : -30;
    const p = f.filtrar({ x: 500 + ruido, y: 400 - ruido }, k * CUADRO);
    if (k * CUADRO >= 1000) max = Math.max(max, Math.abs(p.x - 500), Math.abs(p.y - 400));
  }
  return max;
}

/** 1 s quieto en (200, 200), después en (1200, 700): la distancia al lugar nuevo en cada cuadro. */
function seguirSalto(f: FiltroMirada): number[] {
  for (let k = 0; k < 15; k++) f.filtrar({ x: 200, y: 200 }, k * CUADRO);
  const distancias: number[] = [];
  for (let k = 15; k < 30; k++) {
    const p = f.filtrar({ x: 1200, y: 700 }, k * CUADRO);
    distancias.push(Math.hypot(p.x - 1200, p.y - 700));
  }
  return distancias;
}

/** Comprueba que dos puntos son iguales, salvo el redondeo de las cuentas. */
function igual(p: Punto, q: Punto): void {
  expect(p.x).toBeCloseTo(q.x, 6);
  expect(p.y).toBeCloseTo(q.y, 6);
}

/** 10 cuadros quietos en (500, 400): devuelve el momento del último. */
function quieto(f: FiltroMirada): number {
  for (let k = 0; k < 10; k++) f.filtrar({ x: 500, y: 400 }, k * CUADRO);
  return 9 * CUADRO;
}

describe('FiltroVentana', () => {
  it('el primer punto pasa tal cual', () => {
    const f = new FiltroVentana({ umbralSaltoPx: 100 });
    expect(f.filtrar({ x: 300, y: 200 }, 0)).toEqual({ x: 300, y: 200 });
  });

  it('con la mirada quieta y temblor de ±30 px, después de 1 s el error es menor de 10 px', () => {
    expect(temblorDespuesDe1s(new FiltroVentana({ umbralSaltoPx: 100 }))).toBeLessThan(10);
  });

  it('un pico de un solo cuadro de 300 px se descarta', () => {
    const f = new FiltroVentana({ umbralSaltoPx: 100 });
    let t = quieto(f);
    const salidas: Punto[] = [f.filtrar({ x: 800, y: 400 }, (t += CUADRO))];
    for (let k = 0; k < 5; k++) salidas.push(f.filtrar({ x: 500, y: 400 }, (t += CUADRO)));
    for (const p of salidas) expect(Math.hypot(p.x - 500, p.y - 400)).toBeLessThan(2);
  });

  it('un salto sostenido: con 2 cuadros en el lugar nuevo, la salida ya está ahí', () => {
    const f = new FiltroVentana({ umbralSaltoPx: 100 });
    let t = quieto(f);
    igual(f.filtrar({ x: 1100, y: 700 }, (t += CUADRO)), { x: 500, y: 400 });
    const segundo = f.filtrar({ x: 1100, y: 700 }, t + CUADRO);
    expect(Math.hypot(segundo.x - 1100, segundo.y - 700)).toBeLessThan(1);
  });

  it('dos cuadros lejos pero lejos entre sí no son un salto: el segundo queda de candidato', () => {
    const f = new FiltroVentana({ umbralSaltoPx: 100 });
    let t = quieto(f);
    igual(f.filtrar({ x: 900, y: 400 }, (t += CUADRO)), { x: 500, y: 400 });
    igual(f.filtrar({ x: 500, y: 900 }, (t += CUADRO)), { x: 500, y: 400 });
    // El tercero confirma el salto: la ventana queda solo con los dos últimos (el de antes pesa menos).
    const peso = Math.exp(-(CUADRO * CUADRO) / (2 * 200 * 200));
    igual(f.filtrar({ x: 500, y: 910 }, t + CUADRO), { x: 500, y: (peso * 900 + 910) / (peso + 1) });
  });

  it('pesa más lo nuevo, y lo de hace más de 600 ms no cuenta', () => {
    const f = new FiltroVentana({ umbralSaltoPx: 100 });
    f.filtrar({ x: 0, y: 0 }, 0);
    // A los 600 ms todavía cuenta, con peso exp(−4,5) frente a 1.
    expect(f.filtrar({ x: 10, y: 0 }, 600).x).toBeCloseTo(10 / (1 + Math.exp(-4.5)));
    const g = new FiltroVentana({ umbralSaltoPx: 100 });
    g.filtrar({ x: 0, y: 0 }, 0);
    expect(g.filtrar({ x: 10, y: 0 }, 601)).toEqual({ x: 10, y: 0 });
  });

  it('reiniciar olvida la ventana y el candidato', () => {
    const f = new FiltroVentana({ umbralSaltoPx: 100 });
    let t = quieto(f);
    f.filtrar({ x: 1100, y: 700 }, (t += CUADRO));
    f.reiniciar();
    expect(f.filtrar({ x: 1100, y: 700 }, (t += CUADRO))).toEqual({ x: 1100, y: 700 });
    expect(f.filtrar({ x: 100, y: 100 }, t + CUADRO)).toEqual({ x: 1100, y: 700 });
  });

  it('configurar cambia el umbral y la ventana sin olvidar lo que ya tiene', () => {
    const f = new FiltroVentana({ umbralSaltoPx: 100 });
    let t = quieto(f);
    f.configurar({ umbralSaltoPx: 400 });
    // Con U = 400, 300 px ya no es un salto: entra en el promedio con lo de antes.
    const p = f.filtrar({ x: 800, y: 400 }, (t += CUADRO));
    expect(p.x).toBeGreaterThan(510);
    expect(p.x).toBeLessThan(800);
    f.configurar({ ventanaMs: 50 });
    expect(f.filtrar({ x: 800, y: 400 }, t + CUADRO)).toEqual({ x: 800, y: 400 });
  });
});

describe('umbralSalto', () => {
  const celda = { ancho: 1360 / 3, alto: 757 / 3 };

  it('sin σ es 0,35 × el lado menor de la celda', () => {
    expect(umbralSalto(null, celda)).toBeCloseTo(88.32, 2);
  });

  it('con σ es 3 × la σ cruda del eje mayor, si pasa el término de la celda', () => {
    expect(umbralSalto({ x: 70, y: 50 }, celda)).toBe(210);
    expect(umbralSalto({ x: 20, y: 25 }, celda)).toBeCloseTo(88.32, 2);
    expect(umbralSalto({ x: Number.NaN, y: 50 }, celda)).toBeCloseTo(88.32, 2);
  });
});

describe('crearFiltro y los suavizados', () => {
  /** La misma serie de puntos (temblor y un salto) para comparar filtros. */
  function salidas(f: FiltroMirada): Punto[] {
    const r: Punto[] = [];
    for (let k = 0; k < 40; k++) {
      const ruido = k % 2 ? 25 : -25;
      const base = k < 20 ? 300 : 900;
      r.push(f.filtrar({ x: base + ruido, y: 450 - ruido }, k * CUADRO));
    }
    return r;
  }

  it('los suavizados del One Euro: normal 1,0/0,007 · estable 0,6/0,004 · ágil 1,6/0,012', () => {
    expect(SUAVIZADOS).toEqual({
      normal: { minCorte: 1.0, beta: 0.007 },
      estable: { minCorte: 0.6, beta: 0.004 },
      agil: { minCorte: 1.6, beta: 0.012 },
    });
  });

  it('devuelve cada clase con sus opciones', () => {
    for (const s of ['normal', 'estable', 'agil'] as const) {
      const f = crearFiltro(s, 100);
      expect(f).toBeInstanceOf(FiltroUnEuro);
      expect(salidas(f)).toEqual(salidas(new FiltroUnEuro(SUAVIZADOS[s])));
    }
    expect(salidas(crearFiltro('normal', 100))).toEqual(salidas(new FiltroUnEuro()));
    expect(salidas(crearFiltro('estable', 100))).not.toEqual(salidas(crearFiltro('agil', 100)));
    const ventana = crearFiltro('ventana', 100);
    expect(ventana).toBeInstanceOf(FiltroVentana);
    expect(salidas(ventana)).toEqual(salidas(new FiltroVentana({ umbralSaltoPx: 100 })));
    expect(salidas(crearFiltro('ventana', 1000))).not.toEqual(salidas(crearFiltro('ventana', 100)));
  });

  it('«estable» tiembla menos que «ágil», y «ágil» sigue antes un salto', () => {
    expect(temblorDespuesDe1s(crearFiltro('estable', 100))).toBeLessThan(temblorDespuesDe1s(crearFiltro('agil', 100)));
    const estable = seguirSalto(crearFiltro('estable', 100));
    const agil = seguirSalto(crearFiltro('agil', 100));
    expect(agil[0]).toBeLessThan(estable[0]);
    expect(agil[1]).toBeLessThan(estable[1]);
  });
});
