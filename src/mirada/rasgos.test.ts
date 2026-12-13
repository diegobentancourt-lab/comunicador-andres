import { describe, expect, it } from 'vitest';
import { aperturaOjos, DetectorParpadeo, parpadeando, rasgosMirada, type PuntoCara } from './rasgos';

interface Pose {
  /** Desplazamiento de la cara en la imagen. */
  dx?: number;
  dy?: number;
  /** Tamaño de la cara (más cerca de la cámara = más grande). */
  escala?: number;
  /** Iris respecto del centro del ojo, en anchos de ojo. */
  irisX?: number;
  irisY?: number;
  /** Apertura de los párpados, en anchos de ojo. */
  apertura?: number;
}

/** Cara sintética con los puntos que usa rasgos.ts. */
function cara({ dx = 0, dy = 0, escala = 1, irisX = 0, irisY = 0, apertura = 0.3 }: Pose = {}): PuntoCara[] {
  const p: PuntoCara[] = Array.from({ length: 478 }, () => ({ x: 0, y: 0 }));
  const pon = (i: number, x: number, y: number) => { p[i] = { x: 0.5 + dx + escala * x, y: 0.5 + dy + escala * y }; };
  const ancho = 0.06;
  const ojo = (cx: number, e1: number, e2: number, arriba: number, abajo: number, iris: number) => {
    pon(e1, cx - ancho / 2, 0);
    pon(e2, cx + ancho / 2, 0);
    pon(arriba, cx, -(apertura * ancho) / 2);
    pon(abajo, cx, (apertura * ancho) / 2);
    pon(iris, cx + irisX * ancho, irisY * ancho);
  };
  ojo(-0.05, 33, 133, 159, 145, 468);
  ojo(0.05, 362, 263, 386, 374, 473);
  pon(1, 0, 0.06); // nariz
  return p;
}

const redondear = (v: number[] | null) => v?.map((x) => Number(x.toFixed(6)));

describe('rasgosMirada', () => {
  it('sin los puntos del iris devuelve null', () => {
    expect(rasgosMirada(cara().slice(0, 468))).toBeNull();
  });

  it('mide el iris respecto del centro del ojo, en anchos de ojo', () => {
    const r = rasgosMirada(cara({ irisX: 0.1, irisY: -0.05 }))!;
    expect(r[0]).toBeCloseTo(0.1);
    expect(r[1]).toBeCloseTo(-0.05);
  });

  it('el iris y el giro no cambian si la cara se mueve o se acerca', () => {
    const base = rasgosMirada(cara({ irisX: 0.08 }))!;
    const movida = rasgosMirada(cara({ irisX: 0.08, dx: 0.1, dy: -0.05, escala: 1.4 }))!;
    expect(redondear(movida.slice(0, 4))).toEqual(redondear(base.slice(0, 4)));
    // La posición de la cara sí cambia.
    expect(movida[4]).toBeCloseTo(base[4] + 0.1);
    expect(movida[5]).toBeCloseTo(base[5] - 0.05);
  });

  it('el iris no depende de la apertura de los párpados', () => {
    const abierto = rasgosMirada(cara({ irisY: 0.04, apertura: 0.35 }))!;
    const entornado = rasgosMirada(cara({ irisY: 0.04, apertura: 0.18 }))!;
    expect(redondear(entornado)).toEqual(redondear(abierto));
  });

  it('el giro mide la nariz en distancias entre ojos', () => {
    const r = rasgosMirada(cara())!;
    expect(r[2]).toBeCloseTo(0);
    expect(r[3]).toBeCloseTo(0.6);
  });
});

describe('parpadeo', () => {
  it('mide la apertura en anchos de ojo', () => {
    expect(aperturaOjos(cara({ apertura: 0.3 }))).toBeCloseTo(0.3);
  });

  it('detecta ojos casi cerrados', () => {
    expect(parpadeando(cara({ apertura: 0.3 }))).toBe(false);
    expect(parpadeando(cara({ apertura: 0.05 }))).toBe(true);
    expect(parpadeando(cara({ apertura: 0.2 }), 0.25)).toBe(true);
  });
});

describe('DetectorParpadeo', () => {
  /** Detector que ya vio `n` cuadros con esta apertura. */
  const conAperturas = (apertura: number, n = 150) => {
    const d = new DetectorParpadeo();
    for (let i = 0; i < n; i++) d.actualizar(apertura);
    return d;
  };

  it('con ojos normales (0,3) el umbral es 0,12 y 0,05 es parpadeo', () => {
    const d = conAperturas(0.3);
    expect(d.mediana).toBeCloseTo(0.3);
    expect(d.umbral).toBeCloseTo(0.12);
    expect(d.actualizar(0.05)).toBe(true);
    expect(d.actualizar(0.3)).toBe(false);
  });

  it('con ojos entrecerrados (mediana 0,16) el umbral baja a ≈ 0,088', () => {
    const d = conAperturas(0.16);
    expect(d.umbral).toBeCloseTo(0.088);
    expect(d.actualizar(0.14)).toBe(false);
    expect(d.actualizar(0.04)).toBe(true);
  });

  it('con los ojos cerrados 150 cuadros el umbral no baja de 0,08 y siguen contando como cerrados', () => {
    const d = conAperturas(0.3);
    let cerrados = 0;
    for (let i = 0; i < 150; i++) if (d.actualizar(0.03)) cerrados++;
    expect(cerrados).toBe(150);
    expect(d.mediana).toBeCloseTo(0.03);
    expect(d.umbral).toBeCloseTo(0.08);
  });

  it('con menos de 15 muestras el umbral es 0,12', () => {
    const d = new DetectorParpadeo();
    expect(d.umbral).toBeCloseTo(0.12);
    expect(d.mediana).toBeNull();
    for (let i = 0; i < 14; i++) d.actualizar(0.16);
    expect(d.umbral).toBeCloseTo(0.12);
    expect(d.actualizar(0.1)).toBe(false);
    expect(d.umbral).toBeCloseTo(0.088);
  });

  it('solo mira las últimas aperturas', () => {
    const d = conAperturas(0.3);
    for (let i = 0; i < 150; i++) d.actualizar(0.16);
    expect(d.mediana).toBeCloseTo(0.16);
  });
});
