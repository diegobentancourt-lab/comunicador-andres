import { describe, expect, it } from 'vitest';
import type { Punto } from './calibracion';
import {
  armarMapa, medirCelda, recomendar, textoMapa, veredicto, type MapaPrecision, type PrecisionCelda,
} from './precision';

/** Celda del 3×3 en la pantalla de 1440×900. */
const CELDA = { ancho: 453.33, alto: 252.33 };
const FECHA = '2026-12-13T14:32:00.000Z';

/** Una celda con corrimiento O y dispersión σ iguales en los dos ejes (el signo del corrimiento alterna). */
const celda = (o: number, sigma: number, i = 0): PrecisionCelda => ({
  corrimiento: { x: i % 2 ? o : -o, y: i % 3 ? -o : o },
  sigma: { x: sigma, y: sigma },
  sigmaCruda: { x: 1.5 * sigma, y: 1.5 * sigma },
  n: 9,
});
const nueve = (o: number, sigma: number) => Array.from({ length: 9 }, (_, i) => celda(o, sigma, i));

describe('medirCelda', () => {
  const centro = { x: 720, y: 481.5 };
  const alrededor = (c: Punto, dx: number[], dy: number[]) => dx.map((d, i) => ({ x: c.x + d, y: c.y + dy[i] }));
  const puntos = alrededor({ x: 700, y: 500 }, [-20, -10, 0, 10, 20], [6, -3, 0, 3, -6]);
  const crudos = alrededor({ x: 700, y: 500 }, [-40, -20, 0, 20, 40], [-20, 10, 0, -10, 20]);

  it('corrimiento con signo y σ = 1,4826·MAD por eje', () => {
    const c = medirCelda({ centro, puntos, crudos })!;
    expect(c.corrimiento.x).toBeCloseTo(-20);
    expect(c.corrimiento.y).toBeCloseTo(18.5);
    expect(c.sigma.x).toBeCloseTo(1.4826 * 10);
    expect(c.sigma.y).toBeCloseTo(1.4826 * 3);
    expect(c.sigmaCruda.x).toBeCloseTo(1.4826 * 20);
    expect(c.sigmaCruda.y).toBeCloseTo(1.4826 * 10);
    expect(c.n).toBe(5);
  });

  it('null con menos de 5 puntos (o 5 crudos); los puntos rotos no cuentan', () => {
    expect(medirCelda({ centro, puntos: puntos.slice(0, 4), crudos })).toBeNull();
    expect(medirCelda({ centro, puntos, crudos: crudos.slice(0, 4) })).toBeNull();
    expect(medirCelda({ centro, puntos: [...puntos.slice(0, 4), { x: NaN, y: 500 }], crudos })).toBeNull();
  });
});

describe('veredicto', () => {
  it('con lado 252,33: 252 bien, 315 justo, 316 mal', () => {
    expect(veredicto(252, 252.33)).toBe('bien');
    expect(veredicto(315, 252.33)).toBe('justo');
    expect(veredicto(316, 252.33)).toBe('mal');
    expect(veredicto(NaN, 252.33)).toBe('mal');
  });
});

describe('armarMapa y recomendar', () => {
  it('el ejemplo del informe: O 95 px y σ 43 px dan S = 362; horizontal bien, vertical mal', () => {
    const m = armarMapa(nueve(95, 43), CELDA, 'medicion', FECHA);
    expect(m.corrimiento).toEqual({ x: 95, y: 95 });
    expect(m.sigma).toEqual({ x: 43, y: 43 });
    expect(m.tamanoMinimo).toEqual({ x: 362, y: 362 });
    expect(m.veredicto).toEqual({ x: 'bien', y: 'mal' });
    const r = recomendar(m);
    expect(r.tipo).toBe('solo-si-no');
    expect(r.texto).toMatch(/^Las filas no alcanzan/);
  });

  it('con O y σ a la mitad (47,5 y 21,5): S = 181, los dos ejes bien, 3×3', () => {
    const m = armarMapa(nueve(47.5, 21.5), CELDA, 'calibracion', FECHA);
    expect(m.tamanoMinimo).toEqual({ x: 181, y: 181 });
    expect(m.veredicto).toEqual({ x: 'bien', y: 'bien' });
    expect(recomendar(m)).toEqual({ tipo: 'tres-por-tres', texto: 'El tablero de 3×3 debería andar bien.' });
  });

  it('la fila de abajo mala da «mal» en las celdas 6 a 8', () => {
    const celdas = [...nueve(20, 10).slice(0, 6), celda(150, 60), celda(150, 60), celda(150, 60)];
    const m = armarMapa(celdas, CELDA, 'medicion', FECHA);
    expect(m.veredictoCelda).toEqual(['bien', 'bien', 'bien', 'bien', 'bien', 'bien', 'mal', 'mal', 'mal']);
  });

  it('el veredicto de una celda es el peor de sus dos ejes', () => {
    const solo = (corrimiento: Punto, sigma: Punto): PrecisionCelda => ({ corrimiento, sigma, sigmaCruda: sigma, n: 9 });
    // Horizontal 2(100 + 2·30) = 320 de 453 (bien); vertical 320 de 252 (mal).
    expect(armarMapa([solo({ x: 100, y: 0 }, { x: 30, y: 0 })], CELDA, 'medicion', FECHA).veredictoCelda).toEqual(['bien']);
    expect(armarMapa([solo({ x: 0, y: -100 }, { x: 0, y: 30 })], CELDA, 'medicion', FECHA).veredictoCelda).toEqual(['mal']);
    expect(armarMapa([solo({ x: 0, y: 90 }, { x: 0, y: 22 })], CELDA, 'medicion', FECHA).veredictoCelda).toEqual(['justo']);
  });

  it('una celda sin datos queda null y no cuenta para las medianas', () => {
    const celdas = [...nueve(20, 10).slice(0, 8), null];
    const m = armarMapa(celdas, CELDA, 'medicion', FECHA);
    expect(m.celdas[8]).toBeNull();
    expect(m.veredictoCelda[8]).toBeNull();
    expect(m.corrimiento).toEqual({ x: 20, y: 20 });
    expect(m.sigmaCruda).toEqual({ x: 15, y: 15 });
  });

  it('con menos de 5 celdas con datos: «sin-datos»', () => {
    const celdas = [...nueve(20, 10).slice(0, 4), null, null, null, null, null];
    expect(recomendar(armarMapa(celdas, CELDA, 'medicion', FECHA))).toEqual({
      tipo: 'sin-datos', texto: 'Medí de nuevo: faltan celdas.',
    });
  });

  it('sin ninguna celda con datos nunca dice «bien»', () => {
    const m = armarMapa(new Array(9).fill(null), CELDA, 'medicion', FECHA);
    expect(m.veredicto).toEqual({ x: 'mal', y: 'mal' });
    expect(m.tamanoMinimo).toEqual({ x: 0, y: 0 });
    expect(recomendar(m).tipo).toBe('sin-datos');
    expect(textoMapa(m)).toEqual([]);
  });

  it('guarda una copia de las celdas, el origen, la fecha y el tamaño de la celda', () => {
    const celdas = nueve(20, 10);
    const m = armarMapa(celdas, CELDA, 'calibracion', FECHA);
    expect(m.celdas).toEqual(celdas);
    expect(m.celdas[0]).not.toBe(celdas[0]);
    expect(m.origen).toBe('calibracion');
    expect(m.fecha).toBe(FECHA);
    expect(m.celda).toEqual(CELDA);
  });

  it('la mirada de costado «mal» manda, aunque las filas también estén mal', () => {
    const textoColumnas = 'La mirada de costado no alcanza: revisá la ubicación y la luz, recalibrá y medí de nuevo. ' +
      '«Solo Sí / No» puede andar, más lento. Si sigue igual, consultá con quien lo atiende.';
    // S = 2(200 + 2·80) = 720: mal en los dos ejes.
    expect(recomendar(armarMapa(nueve(200, 80), CELDA, 'medicion', FECHA))).toEqual({ tipo: 'solo-si-no', texto: textoColumnas });
    const soloX: PrecisionCelda[] = nueve(0, 0).map((c) => ({ ...c, corrimiento: { x: 200, y: 10 }, sigma: { x: 80, y: 10 } }));
    expect(recomendar(armarMapa(soloX, CELDA, 'medicion', FECHA)).texto).toBe(textoColumnas);
  });

  it('justo en un eje o en los dos', () => {
    const con = (x: Punto, s: Punto) => nueve(0, 0).map((c) => ({ ...c, corrimiento: x, sigma: s }));
    const texto = (eje: string) =>
      `El 3×3 queda justo en ${eje}: recentrá seguido (R), revisá la ubicación y la luz, y probá el suavizado para mirada inestable.`;
    // Vertical: 2(90 + 2·22) = 268 de 252 (justo). Horizontal: 2(160 + 2·60) = 560 de 453 (justo).
    expect(recomendar(armarMapa(con({ x: 10, y: 90 }, { x: 10, y: 22 }), CELDA, 'medicion', FECHA))).toEqual({ tipo: 'justo', texto: texto('vertical') });
    expect(recomendar(armarMapa(con({ x: 160, y: 10 }, { x: 60, y: 10 }), CELDA, 'medicion', FECHA)).texto).toBe(texto('horizontal'));
    expect(recomendar(armarMapa(con({ x: 160, y: 90 }, { x: 60, y: 22 }), CELDA, 'medicion', FECHA)).texto).toBe(texto('horizontal y vertical'));
  });
});

describe('textoMapa', () => {
  it('una línea por eje, en px redondeados', () => {
    expect(textoMapa(armarMapa(nueve(95, 43), CELDA, 'medicion', FECHA))).toEqual([
      'Horizontal: corrimiento 95 · dispersión 43 · mínimo 362 de 453 px → bien',
      'Vertical: corrimiento 95 · dispersión 43 · mínimo 362 de 252 px → mal',
    ]);
  });
});

describe('contrato con el diagnóstico (4.5)', () => {
  it('MapaPrecision se puede asignar a MapaDiag', () => {
    // Copia del contrato fijo del plan: si no compila, se rompió.
    type Veredicto = 'bien' | 'justo' | 'mal';
    interface MapaDiag {
      origen: 'calibracion' | 'medicion'; fecha: string;
      corrimiento: Punto; sigma: Punto; tamanoMinimo: Punto; celda: { ancho: number; alto: number };
      veredicto: { x: Veredicto; y: Veredicto }; veredictoCelda: (Veredicto | null)[];
    }
    const mapa: MapaPrecision = armarMapa(nueve(20, 10), CELDA, 'medicion', FECHA);
    const diag: MapaDiag = mapa;
    expect(diag.veredictoCelda).toHaveLength(9);
  });
});
