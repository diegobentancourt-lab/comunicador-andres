import { describe, expect, it } from 'vitest';
import type { Punto } from './calibracion';
import { crearFiltro, type FiltroMirada } from './filtro';
import {
  armarMapa, calidadCalibracion, celdaDeCalibracion, medirCelda, recomendar, sigmaCrudaDeCuadros, textoMapa, veredicto,
  TEXTO_CALIBRACION_FLOJA, type CuadroPredicho, type MapaPrecision, type PrecisionCelda,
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

describe('calibración: σ cuadro a cuadro y veredicto con el error estimado', () => {
  /** Ruido normal reproducible (LCG + Box-Muller). */
  function ruido(semilla: number): () => number {
    let s = semilla;
    const u = () => ((s = (s * 1664525 + 1013904223) % 4294967296) + 1) / 4294967297;
    return () => Math.sqrt(-2 * Math.log(u())) * Math.cos(2 * Math.PI * u());
  }
  /** 60 cuadros a 30 por segundo alrededor de `c`, con σ por eje. */
  function cuadrosAlrededor(c: Punto, sigma: number, semilla: number): CuadroPredicho[] {
    const n = ruido(semilla);
    return Array.from({ length: 60 }, (_, i) => ({ t: 1000 + i * 33.3, crudo: { x: c.x + sigma * n(), y: c.y + sigma * n() } }));
  }
  const identidad: FiltroMirada = { filtrar: (p) => p, reiniciar: () => {} };
  const centro = { x: 720, y: 450 };

  it('sin filtro, la σ es la de todos los cuadros (≈ la del ruido), no la de medianas por ventana', () => {
    const cuadros = cuadrosAlrededor(centro, 40, 7);
    const c = celdaDeCalibracion(centro, cuadros, identidad, { x: 62, y: -42 })!;
    expect(c.sigma.x).toBeGreaterThan(30);
    expect(c.sigma.x).toBeLessThan(50);
    expect(c.sigma.y).toBeGreaterThan(30);
    expect(c.sigma).toEqual(c.sigmaCruda);
    expect(c.corrimiento).toEqual({ x: 62, y: -42 });
    expect(c.n).toBe(60);
  });

  it('con el filtro en uso, la σ filtrada es menor que la cruda pero no se achica a unos pocos px', () => {
    const cuadros = cuadrosAlrededor(centro, 40, 11).reverse(); // el orden de llegada no importa
    const c = celdaDeCalibracion(centro, cuadros, crearFiltro('normal', 100), null)!;
    expect(c.sigma.x).toBeLessThan(c.sigmaCruda.x);
    expect(c.sigma.x).toBeGreaterThan(5);
    expect(c.sigma.y).toBeGreaterThan(5);
  });

  it('sigmaCrudaDeCuadros: mediana por eje de los puntos con datos; null sin ninguno', () => {
    const puntos = [10, 40, 70].map((sigma, i) => cuadrosAlrededor(centro, sigma, i + 1));
    const s = sigmaCrudaDeCuadros([...puntos, cuadrosAlrededor(centro, 500, 9).slice(0, 4)])!;
    expect(s.x).toBeGreaterThan(30);
    expect(s.x).toBeLessThan(50);
    expect(sigmaCrudaDeCuadros([[]])).toBeNull();
  });

  // El caso de la primera prueba con la cámara: error estimado 151 px, celda de 453 × 253,
  // y una σ de 2–4 px que salía de medianas de las ventanas más quietas.
  const celdasDelCaso = Array.from({ length: 9 }, (_, i): PrecisionCelda => ({
    corrimiento: { x: i % 2 ? 62 : -62, y: i % 3 ? -42 : 42 },
    sigma: { x: 2, y: 4 },
    sigmaCruda: { x: 3, y: 3 },
    n: 20,
  }));
  const CELDA_CASO = { ancho: 453, alto: 253 };

  it('sin el error estimado, esa σ chica daba «bien» en los dos ejes', () => {
    const m = armarMapa(celdasDelCaso, CELDA_CASO, 'calibracion', FECHA);
    expect(m.veredicto).toEqual({ x: 'bien', y: 'bien' });
  });

  it('con el error estimado, un eje no es «bien» si el error pasa la mitad del lado', () => {
    const m = armarMapa(celdasDelCaso, CELDA_CASO, 'calibracion', FECHA, 151);
    expect(m.veredicto.x).toBe('bien'); // 151 ≤ 453 / 2
    expect(m.veredicto.y).toBe('justo'); // 151 > 253 / 2, pero ≤ 1,25 × 253 / 2
    expect(armarMapa(celdasDelCaso, CELDA_CASO, 'calibracion', FECHA, 200).veredicto.y).toBe('mal');
    expect(armarMapa(celdasDelCaso, CELDA_CASO, 'calibracion', FECHA, 100).veredicto).toEqual({ x: 'bien', y: 'bien' });
  });

  it('con la σ cuadro a cuadro del caso, el mínimo de Feit crece y el vertical deja de ser «bien»', () => {
    const celdas = Array.from({ length: 9 }, (_, i) =>
      celdaDeCalibracion(centro, cuadrosAlrededor(centro, 40, 20 + i), identidad, celdasDelCaso[i].corrimiento));
    const m = armarMapa(celdas, CELDA_CASO, 'calibracion', FECHA, 151);
    expect(m.sigma.x).toBeGreaterThan(30);
    expect(m.tamanoMinimo.y).toBeGreaterThan(200); // con σ 4 era 2(42 + 8) = 100
    expect(m.veredicto.y).not.toBe('bien');
  });

  it('calidadCalibracion: floja si el error pasa 1/4 del lado menor de la celda', () => {
    expect(calidadCalibracion(151, CELDA_CASO)).toBe(TEXTO_CALIBRACION_FLOJA);
    expect(calidadCalibracion(63, CELDA_CASO)).toBeNull();
    expect(calidadCalibracion(64, CELDA_CASO)).toBe(TEXTO_CALIBRACION_FLOJA);
    expect(calidadCalibracion(NaN, CELDA_CASO)).toBe(TEXTO_CALIBRACION_FLOJA);
    expect(TEXTO_CALIBRACION_FLOJA).toBe(
      'La calibración salió floja: probá con más luz de frente, la cara a ~55 cm y la compu a la altura de los ojos, y calibrá de nuevo.',
    );
  });
});
