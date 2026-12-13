import { describe, expect, it } from 'vitest';
import {
  dispersionIris, EsperaQuieta, mejorSubventana, puntosARehacer, sinParpadeos, type EstadoEspera, type MuestraT,
} from './estabilidad';

/** Un cuadro con el iris (promedio y de cada ojo) en (ix, iy). */
const muestra = (t: number, ix = 0, iy = 0, apertura = 0.3): MuestraT => ({
  t, rasgos: [ix, iy, 0, 0.6, 0.5, 0.45, ix, iy, ix, iy], apertura,
});

/** Horas de los cuadros a `fps`, redondeadas al ms, de 0 a `hastaMs` (sin incluirlo). */
const horas = (fps: number, hastaMs: number): number[] => {
  const t: number[] = [];
  for (let k = 0; Math.round((k * 1000) / fps) < hastaMs; k++) t.push(Math.round((k * 1000) / fps));
  return t;
};

/** Ruido grande, determinista. */
const ruido = (k: number) => ({ x: 0.05 * Math.sin(k * 2.3), y: 0.05 * Math.cos(k * 1.7) });

describe('dispersionIris', () => {
  it('es hypot de 1,4826·MAD por eje del iris promedio', () => {
    const ms = [0, 0.01, -0.01, 0.02, -0.02].map((x, k) => muestra(k * 67, x, 0));
    expect(dispersionIris(ms)).toBeCloseTo(1.4826 * 0.01, 6);
    const ambos = [0, 0.01, -0.01, 0.02, -0.02].map((v, k) => muestra(k * 67, v, v));
    expect(dispersionIris(ambos)).toBeCloseTo(Math.SQRT2 * 1.4826 * 0.01, 6);
  });

  it('sin muestras es infinita', () => {
    expect(dispersionIris([])).toBe(Infinity);
  });
});

describe('EsperaQuieta', () => {
  /** Pasa los cuadros de 15 fps desde `inicio` como en la calibración: agregar y preguntar el estado. */
  const recorrer = (e: EsperaQuieta, inicio: number, hastaMs: number, cuadro: (k: number, t: number) => MuestraT) =>
    horas(15, hastaMs).map((t, k) => {
      e.agregar(cuadro(k, inicio + t));
      return { t: inicio + t, estado: e.estado(inicio + t) };
    });
  /** El primer estado que no es «esperando», con su hora. */
  const primero = (r: { t: number; estado: EstadoEspera }[]) => r.find((x) => x.estado !== 'esperando') ?? null;
  const quieto = (t: number) => muestra(t, 0.01, -0.02);
  const inquieto = (k: number, t: number) => muestra(t, ruido(k).x, ruido(k).y);

  it('antes de 500 ms está esperando, aunque la mirada esté quieta', () => {
    const e = new EsperaQuieta(1000, 0.01);
    recorrer(e, 1000, 500, (_k, t) => quieto(t));
    expect(e.estado(1499)).toBe('esperando');
    expect(new EsperaQuieta(1000, null).estado(1499)).toBe('esperando');
  });

  it('sin referencia (los 2 primeros puntos), quieta a los 800 ms', () => {
    const e = new EsperaQuieta(0, null);
    expect(e.estado(799)).toBe('esperando');
    expect(e.estado(800)).toBe('quieta');
  });

  it('con referencia 0,01 y la mirada quieta, quieta a los 500 ms', () => {
    const e = new EsperaQuieta(0, 0.01);
    recorrer(e, 0, 500, (_k, t) => quieto(t));
    expect(e.estado(499)).toBe('esperando');
    expect(e.estado(500)).toBe('quieta');
  });

  it('con la mirada inquieta, vencida a los 3000 ms', () => {
    expect(primero(recorrer(new EsperaQuieta(0, 0.01), 0, 3001, inquieto))).toEqual({ t: 3000, estado: 'vencida' });
  });

  it('si la mirada llega tarde, queda quieta cuando se aquieta', () => {
    const r = primero(recorrer(new EsperaQuieta(0, 0.01), 0, 3001, (k, t) => (t < 1500 ? inquieto(k, t) : quieto(t))))!;
    expect(r.estado).toBe('quieta');
    expect(r.t).toBeGreaterThan(1500);
    expect(r.t).toBeLessThanOrEqual(1950);
  });

  it('con menos de 4 cuadros en los últimos 400 ms no decide', () => {
    const e = new EsperaQuieta(0, 0.01);
    for (const t of [0, 200, 400, 600]) e.agregar(quieto(t));
    expect(e.estado(700)).toBe('esperando');
  });

  it('con los ojos cerrados no cuenta como quieta', () => {
    const cerrado = (t: number) => muestra(t, 0.01, -0.02, 0.03);
    expect(primero(recorrer(new EsperaQuieta(0, 0.01), 0, 3001, (_k, t) => cerrado(t)))).toEqual({ t: 3000, estado: 'vencida' });
  });
});

describe('mejorSubventana', () => {
  it('1,8 s a 15 fps, inquieta / quieta / inquieta: elige el tramo de 600 a 1200 ms', () => {
    const e = 0.001;
    // El tramo quieto tiene un poco de ruido, para que no empate con los tramos vecinos.
    const quieto = [0, -4 * e, 3 * e, -2 * e, 4 * e, -e, 2 * e, -3 * e, e];
    const ms = horas(15, 1800).map((t, k) =>
      t >= 600 && t < 1200 ? muestra(t, quieto[k - 9], 0) : muestra(t, ruido(k).x, ruido(k).y));
    const r = mejorSubventana(ms)!;
    expect(r.muestras.map((m) => m.t)).toEqual([600, 667, 733, 800, 867, 933, 1000, 1067, 1133]);
    expect(r.dispersion).toBeCloseTo(1.4826 * 2 * e, 6);
  });

  it('a 12 fps la ventana de 600 ms tiene 8 muestras', () => {
    const r = mejorSubventana(horas(12, 1800).map((t) => muestra(t)))!;
    expect(r.muestras).toHaveLength(8);
    expect(r.muestras[7].t - r.muestras[0].t).toBeLessThan(600);
  });

  it('a 10 fps la ventana se estira hasta 8 muestras', () => {
    const r = mejorSubventana(horas(10, 1800).map((t) => muestra(t)))!;
    expect(r.muestras).toHaveLength(8);
    expect(r.muestras[7].t - r.muestras[0].t).toBe(700);
  });

  it('con menos de 8 muestras en total da null', () => {
    expect(mejorSubventana(horas(10, 700).map((t) => muestra(t)))).toBeNull();
    expect(mejorSubventana([])).toBeNull();
  });

  it('ordena por hora las muestras que llegan desordenadas', () => {
    const ms = horas(15, 600).map((t) => muestra(t));
    const r = mejorSubventana([...ms].reverse())!;
    expect(r.muestras.map((m) => m.t)).toEqual(ms.map((m) => m.t));
  });
});

describe('sinParpadeos', () => {
  it('con mediana 0,14: queda 0,10; salen 0,06 y 0,04', () => {
    const aperturas = [0.14, 0.15, 0.13, 0.14, 0.1, 0.06, 0.04, 0.14, 0.14];
    const ms = aperturas.map((a, k) => muestra(k * 67, 0, 0, a));
    const r = sinParpadeos(ms);
    expect(r.descartados).toBe(2);
    expect(r.quedan.map((m) => m.apertura)).toEqual([0.14, 0.15, 0.13, 0.14, 0.1, 0.14, 0.14]);
    // Devuelve los mismos cuadros, con todos sus datos.
    expect(r.quedan[0]).toBe(ms[0]);
  });

  it('por debajo de 0,05 sale siempre, aunque los párpados estén bajos en todo el punto', () => {
    const r = sinParpadeos([0.06, 0.07, 0.06, 0.049, 0.06].map((apertura) => ({ apertura })));
    expect(r.quedan.map((m) => m.apertura)).toEqual([0.06, 0.07, 0.06, 0.06]);
    expect(r.descartados).toBe(1);
  });

  it('una apertura rota sale; sin muestras no hay nada que sacar', () => {
    expect(sinParpadeos([{ apertura: 0.3 }, { apertura: NaN }, { apertura: 0.3 }]).descartados).toBe(1);
    expect(sinParpadeos([])).toEqual({ quedan: [], descartados: 0 });
  });
});

describe('puntosARehacer', () => {
  const puntos = (disp: number[], marcados: number[] = []) =>
    disp.map((dispersion, i) => ({ dispersion, marcado: marcados.includes(i) }));

  it('primero los marcados, después los muy dispersos', () => {
    expect(puntosARehacer(puntos([1, 1, 1, 1, 5, 1, 1, 1, 1], [2]))).toEqual([2, 4]);
  });

  it('los peores primero y nunca más de 3', () => {
    expect(puntosARehacer(puntos([0, 1, 2, 3, 4, 5, 6, 7, 8], [0, 3, 5, 7]))).toEqual([7, 5, 3]);
    expect(puntosARehacer(puntos([1, 9, 1, 6, 1, 8, 1, 7, 1]))).toEqual([1, 5, 7]);
    expect(puntosARehacer(puntos([1, 9, 1, 6, 1, 8, 1, 7, 1]), 2)).toEqual([1, 5]);
  });

  it('un punto sin datos (dispersión infinita) se rehace', () => {
    expect(puntosARehacer(puntos([1, 1, Infinity, 1, 1, 1, 1, 1, 1]))).toEqual([2]);
  });

  it('si todos están parejos, ninguno', () => {
    expect(puntosARehacer(puntos([1, 1.5, 1, 1.2, 1, 1.9, 1, 1, 1]))).toEqual([]);
    expect(puntosARehacer([])).toEqual([]);
  });
});
