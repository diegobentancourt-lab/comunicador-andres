import { describe, expect, it } from 'vitest';
import type { Punto } from './calibracion';
import { SelectorDwell } from './dwell';
import { FiltroUnEuro } from './filtro';
import { objetivoConHisteresis, type Rect } from './objetivo';
import { PERFILES, SIN_RUIDO, type NombrePerfil, type PerfilMirada } from './simulador';
import {
  DATOS_CORRIDA,
  PLAZO_ELEGIR_MS,
  correrSesion,
  escenarioColumnas,
  escenarioTresPorTres,
  guionDePrueba,
  medirSigma,
  rejillaDePrueba,
  sumar,
  tablaBanco,
  type Escenario,
  type Metricas,
  type Paso,
  type Tuberia,
} from './banco';

const { miradaMs, esperaMs, toleranciaMs } = DATOS_CORRIDA;
const NOMBRES = Object.keys(PERFILES) as NombrePerfil[];
const CENTRO_4: Punto = { x: 720, y: 481.5 };

/** La tubería de hoy (main.ts): One Euro normal, histéresis de 40 px y dwell clásico. */
function tuberiaDeHoy(e: Escenario): Tuberia {
  return {
    filtro: new FiltroUnEuro(),
    objetivo: (p, actual) => objetivoConHisteresis(p, e.objetivos, actual, 40),
    selector: new SelectorDwell<number>({ tiempoMs: miradaMs, esperaMs, toleranciaMs }),
  };
}

function sesion(perfil: PerfilMirada, semilla: number, e = escenarioTresPorTres(guionDePrueba(semilla))): Metricas {
  return correrSesion(perfil, semilla, tuberiaDeHoy(e), e, { esperaMs });
}

/** Selector de mentira: cada `cadaMs` elige `que(bajo)`, sin espera ni "salir y volver". Anota lo que recibe. */
function selectorDePrueba(cadaMs: number, que: (bajo: number | null) => number | null = (b) => b) {
  const recibidos: (number | null)[] = [];
  let proxima = cadaMs;
  const selector: Tuberia['selector'] = {
    actualizar(bajo, ahora) {
      recibidos.push(bajo);
      if (ahora < proxima) return { elegido: null, objetivo: bajo, progreso: 0 };
      proxima += cadaMs;
      const elegido = que(bajo);
      return { elegido, objetivo: elegido, progreso: 1 };
    },
    exigirSalida: () => undefined,
  };
  return { selector, recibidos };
}

function mediana(v: readonly number[]): number {
  const o = [...v].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

const centroDe = (r: Rect): Punto => ({ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 });

const metricas = (cambios: Partial<Metricas>): Metricas => ({
  intentos: 0,
  aciertos: 0,
  sinQuerer: 0,
  perdidas: 0,
  repetidas: 0,
  tiempos: [],
  seleccionesEnCierre: 0,
  menorSeparacionMs: Infinity,
  primeraPerdidaMs: null,
  ...cambios,
});

describe('escenarios', () => {
  it('rejillaDePrueba: 3×3 en 1440×900 con encabezado de 63, relleno 20 y hueco 20', () => {
    const r = rejillaDePrueba();
    expect(r).toHaveLength(9);
    const cerca = (a: Rect, b: Rect) => {
      for (const k of ['left', 'top', 'right', 'bottom'] as const) expect(a[k]).toBeCloseTo(b[k], 1);
    };
    cerca(r[0], { left: 20, top: 83, right: 473.3, bottom: 335.3 });
    cerca(r[4], { left: 493.3, top: 355.3, right: 946.7, bottom: 607.7 });
    cerca(r[8], { left: 966.7, top: 627.7, right: 1420, bottom: 880 });
    for (const c of r) {
      expect(c.right - c.left).toBeCloseTo(453.3, 1);
      expect(c.bottom - c.top).toBeCloseTo(252.3, 1);
    }
  });

  it('guionDePrueba: 40 «elegir», cada celda 4 o 5 veces y nunca seguida; cada 4, un «recorrer» de 4 centros de 700 ms', () => {
    const centros = rejillaDePrueba().map(centroDe);
    for (let semilla = 1; semilla <= 30; semilla++) {
      const guion = guionDePrueba(semilla);
      expect(guion.map((p) => p.tipo)).toEqual(
        Array.from({ length: 10 }, () => ['elegir', 'elegir', 'elegir', 'elegir', 'recorrer']).flat(),
      );
      const objetivos: number[] = [];
      for (const p of guion) {
        if (p.tipo === 'elegir') {
          expect(p.punto).toEqual(centros[p.objetivo]);
          expect(p.quedarseMs).toBeUndefined();
          objetivos.push(p.objetivo);
        } else if (p.tipo === 'recorrer') {
          expect(p.msPorPunto).toBe(700);
          expect(p.puntos).toHaveLength(4);
          expect(p.puntos[2]).toEqual(p.puntos[0]);
          expect(new Set(p.puntos.map((q) => centros.findIndex((c) => c.x === q.x && c.y === q.y))).size).toBe(3);
        }
      }
      for (let i = 1; i < objetivos.length; i++) expect(objetivos[i]).not.toBe(objetivos[i - 1]);
      const veces = centros.map((_, k) => objetivos.filter((o) => o === k).length);
      for (const v of veces) expect([4, 5]).toContain(v);
    }
  });

  it('guionDePrueba: la misma semilla da el mismo guion, y otra, otro; con 9 elecciones, cada celda una vez', () => {
    expect(guionDePrueba(3)).toEqual(guionDePrueba(3));
    expect(guionDePrueba(4)).not.toEqual(guionDePrueba(3));
    const nueve = guionDePrueba(1, 9).flatMap((p) => (p.tipo === 'elegir' ? [p.objetivo] : []));
    expect([...nueve].sort()).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('escenarioColumnas: Sí y No en columnas, la enfermera arriba al medio y 10 × [Sí, descansar 5 s, No, descansar 5 s]', () => {
    const e = escenarioColumnas();
    const r = rejillaDePrueba();
    expect(e.rejilla).toEqual(r);
    expect(e.objetivos).toEqual([
      { left: r[0].left, top: r[0].top, right: r[6].right, bottom: r[6].bottom },
      r[1],
      { left: r[2].left, top: r[2].top, right: r[8].right, bottom: r[8].bottom },
    ]);
    expect(e.ocupadas).toEqual([0, 1, 2, 0, null, 2, 0, null, 2]);
    const vuelta: Paso[] = [
      { tipo: 'elegir', objetivo: 0, punto: centroDe(e.objetivos[0]) },
      { tipo: 'descansar', punto: centroDe(r[4]), ms: 5000 },
      { tipo: 'elegir', objetivo: 2, punto: centroDe(e.objetivos[2]) },
      { tipo: 'descansar', punto: centroDe(r[4]), ms: 5000 },
    ];
    expect(e.guion).toEqual(Array.from({ length: 10 }, () => vuelta).flat());
  });

  it('escenarioTresPorTres: un objetivo por celda', () => {
    const guion = guionDePrueba(1);
    const e = escenarioTresPorTres(guion);
    expect(e.objetivos).toEqual(rejillaDePrueba());
    expect(e.ocupadas).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
    expect(e.guion).toBe(guion);
  });
});

describe('correrSesion', () => {
  it('con SIN_RUIDO y la tubería de hoy: 40/40 aciertos, 0 sin querer, 0 perdidas y tiempo mediano entre 1500 y 1700 ms', () => {
    const m = sesion(SIN_RUIDO, 1);
    expect(m).toMatchObject({ intentos: 40, aciertos: 40, sinQuerer: 0, perdidas: 0, repetidas: 0, primeraPerdidaMs: null });
    expect(m.tiempos).toHaveLength(40);
    expect(mediana(m.tiempos)).toBeGreaterThanOrEqual(1500);
    expect(mediana(m.tiempos)).toBeLessThanOrEqual(1700);
    expect(m.menorSeparacionMs).toBeGreaterThanOrEqual(esperaMs);
  });

  it('la misma semilla da las mismas métricas, y otra, otras', () => {
    expect(sesion(PERFILES.inestable, 3)).toEqual(sesion(PERFILES.inestable, 3));
    expect(sesion(PERFILES.inestable, 4)).not.toEqual(sesion(PERFILES.inestable, 3));
  });

  it('un «elegir» que nunca se elige es una perdida a los 8 s de la llegada', () => {
    const e = escenarioTresPorTres(guionDePrueba(1));
    const m = correrSesion(SIN_RUIDO, 1, { ...tuberiaDeHoy(e), objetivo: () => null }, e, { esperaMs });
    expect(m).toMatchObject({ intentos: 40, aciertos: 0, perdidas: 40, sinQuerer: 0, tiempos: [] });
    expect(m.primeraPerdidaMs).toBe(SIN_RUIDO.latenciaMs + PLAZO_ELEGIR_MS);
  });

  it('lo elegido al descansar, recorrer o con los ojos cerrados es sin querer; con los ojos cerrados el selector recibe null', () => {
    const guion: Paso[] = [
      { tipo: 'descansar', punto: CENTRO_4, ms: 3000 },
      { tipo: 'recorrer', puntos: [CENTRO_4, CENTRO_4], msPorPunto: 1000 },
      { tipo: 'cerrar', punto: CENTRO_4, ms: 3000 },
    ];
    const e = escenarioTresPorTres(guion);
    // Elige cada 1 s lo que está bajo la mirada, y la celda 4 cuando no hay nada.
    const { selector, recibidos } = selectorDePrueba(1000, (bajo) => bajo ?? 4);
    const m = correrSesion(SIN_RUIDO, 1, { ...tuberiaDeHoy(e), selector }, e, { esperaMs });
    expect(m).toMatchObject({ intentos: 0, aciertos: 0, sinQuerer: 7, seleccionesEnCierre: 3, perdidas: 0 });
    expect(m.menorSeparacionMs).toBeCloseTo(1000, 6);
    const cerrado = recibidos.slice(-180); // 3 s a 60 Hz
    expect(cerrado.every((b) => b === null)).toBe(true);
    expect(recibidos.slice(0, -180).every((b) => b === 4)).toBe(true);
  });

  it('con quedarseMs, cada selección más de lo mismo es repetida; el dwell de hoy no repite', () => {
    const e = escenarioTresPorTres([{ tipo: 'elegir', objetivo: 4, punto: CENTRO_4, quedarseMs: 5000 }]);
    // Sin "salir y volver": acierta a los 1000 ms y repite a los 2000, 3000, 4000 y 5000.
    const sinBloqueo = { ...tuberiaDeHoy(e), selector: selectorDePrueba(1000).selector };
    const m = correrSesion(SIN_RUIDO, 1, sinBloqueo, e, { esperaMs: 0 });
    expect(m).toMatchObject({ intentos: 1, aciertos: 1, repetidas: 4, sinQuerer: 4 });
    expect(m.tiempos).toHaveLength(1);
    expect(m.tiempos[0]).toBeCloseTo(1000 - SIN_RUIDO.latenciaMs, 6);
    expect(sesion(SIN_RUIDO, 1, e)).toMatchObject({ aciertos: 1, repetidas: 0, sinQuerer: 0 });
  });

  it('alElegir recibe lo filtrado sin corregir de los últimos 600 ms; corregir cambia lo que ve el objetivo', () => {
    const e = escenarioTresPorTres([{ tipo: 'elegir', objetivo: 4, punto: CENTRO_4 }]);
    const llamadas: { indice: number; filtrados: readonly Punto[]; ahora: number }[] = [];
    const t: Tuberia = {
      ...tuberiaDeHoy(e),
      corregir: (p) => ({ x: p.x + 100, y: p.y }),
      alElegir: (indice, filtrados, ahora) => llamadas.push({ indice, filtrados, ahora }),
    };
    const m = correrSesion(SIN_RUIDO, 1, t, e, { esperaMs });
    expect(m.aciertos).toBe(1);
    expect(llamadas).toHaveLength(1);
    const [{ indice, filtrados, ahora }] = llamadas;
    expect(indice).toBe(4);
    expect(ahora).toBeGreaterThan(miradaMs);
    expect(filtrados).toHaveLength(9); // 600 ms a 15 cuadros por segundo
    for (const p of filtrados) expect(Math.abs(p.x - CENTRO_4.x)).toBeLessThan(80); // sin los +100

    const lejos = escenarioTresPorTres(guionDePrueba(1));
    const afuera = { ...tuberiaDeHoy(lejos), corregir: (p: Punto) => ({ x: p.x - 10000, y: p.y }) };
    expect(correrSesion(SIN_RUIDO, 1, afuera, lejos, { esperaMs })).toMatchObject({ aciertos: 0, perdidas: 40 });
  });
});

describe('medirSigma', () => {
  it('con SIN_RUIDO da {0, 0}', () => {
    expect(medirSigma(SIN_RUIDO, 1, new FiltroUnEuro(), CENTRO_4)).toEqual({ cruda: { x: 0, y: 0 }, filtrada: { x: 0, y: 0 } });
  });

  it('con «webcam», en los 2 s del banco la filtrada es menor que la cruda', () => {
    for (const semilla of DATOS_CORRIDA.semillas) {
      const { cruda, filtrada } = medirSigma(PERFILES.webcam, semilla, new FiltroUnEuro(), CENTRO_4);
      expect(filtrada.x).toBeLessThan(cruda.x);
      expect(filtrada.y).toBeLessThan(cruda.y);
    }
  });

  it('con «webcam», la cruda es 50 ± 6 mirando 60 s (en 2 s son 30 cuadros y varía unos ±10 px)', () => {
    const { cruda, filtrada } = medirSigma(PERFILES.webcam, 1, new FiltroUnEuro(), CENTRO_4, 60000);
    expect(Math.abs(cruda.x - 50)).toBeLessThanOrEqual(6);
    expect(Math.abs(cruda.y - 50)).toBeLessThanOrEqual(6);
    expect(filtrada.x).toBeLessThan(cruda.x);
    expect(filtrada.y).toBeLessThan(cruda.y);
  });
});

describe('sumar y tablaBanco', () => {
  it('sumar suma las cuentas, junta los tiempos y se queda con la menor separación y la primera perdida', () => {
    const a = metricas({ intentos: 40, aciertos: 39, perdidas: 1, sinQuerer: 2, repetidas: 1, tiempos: [1500], seleccionesEnCierre: 1, menorSeparacionMs: 1200, primeraPerdidaMs: 9000 });
    const b = metricas({ intentos: 40, aciertos: 40, sinQuerer: 1, tiempos: [1600, 1700], menorSeparacionMs: 1100 });
    expect(sumar([a, b])).toEqual(
      metricas({ intentos: 80, aciertos: 79, perdidas: 1, sinQuerer: 3, repetidas: 1, tiempos: [1500, 1600, 1700], seleccionesEnCierre: 1, menorSeparacionMs: 1100, primeraPerdidaMs: 9000 }),
    );
    expect(sumar([])).toEqual(metricas({}));
  });

  it('tablaBanco: título, encabezado y columnas alineadas, con tiempos en segundos', () => {
    const tiempos = [1400, 1450, 1500, 1550, 1550, 1550, 1600, 1650, 1700, 1700, 1700];
    const tabla = tablaBanco([
      { configuracion: 'base', perfil: 'bueno', m: metricas({ intentos: 200, aciertos: 200, tiempos }) },
      { configuracion: 'base', perfil: 'inestable', m: metricas({ intentos: 200, aciertos: 0, perdidas: 200, sinQuerer: 12 }) },
    ]);
    expect(tabla.split('\n')).toEqual([
      'Banco de selección · 5 semillas × 40 elecciones · 1440×900 · mirada 1,5 s · espera 1 s',
      'configuración | perfil    | aciertos | sin querer | perdidas | t. mediano | t. p90',
      'base          | bueno     | 200/200  | 0          | 0        | 1,55 s     | 1,70 s',
      'base          | inestable | 0/200    | 12         | 200      | —          | —',
    ]);
  });
});

describe('banco de selección', () => {
  it('tabla de base: la tubería de hoy con los 5 perfiles y 5 semillas', { timeout: 60000 }, () => {
    const filas = NOMBRES.map((perfil) => ({
      configuracion: 'antes',
      perfil,
      m: sumar(DATOS_CORRIDA.semillas.map((semilla) => sesion(PERFILES[perfil], semilla))),
    }));
    console.info(tablaBanco(filas));
    for (const { m } of filas) {
      expect(m.intentos).toBe(DATOS_CORRIDA.semillas.length * DATOS_CORRIDA.elecciones);
      expect(m.aciertos + m.perdidas).toBe(m.intentos);
      expect(m.tiempos).toHaveLength(m.aciertos);
    }
  });
});
