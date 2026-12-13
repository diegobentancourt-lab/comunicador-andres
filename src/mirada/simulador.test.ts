import { describe, expect, it } from 'vitest';
import type { Punto } from './calibracion';
import {
  CUADROS_POR_SEGUNDO,
  PERFILES,
  SIN_RUIDO,
  SimuladorMirada,
  crearAzar,
  normal,
  type MuestraSimulada,
  type PerfilMirada,
} from './simulador';

const MIRA: Punto = { x: 720, y: 450 };
const PASO_60HZ = 1000 / 60;

interface Cuadro {
  ms: number;
  m: MuestraSimulada;
}

/** Las muestras nuevas (una por cuadro) mirando `real` quieto, llamando cada `pasoMs` desde `desdeMs`. */
function cuadros(sim: SimuladorMirada, hastaMs: number, real: Punto = MIRA, desdeMs = 0, pasoMs = PASO_60HZ): Cuadro[] {
  const nuevos: Cuadro[] = [];
  for (let n = 0; desdeMs + n * pasoMs < hastaMs; n++) {
    const ms = desdeMs + n * pasoMs;
    const m = sim.muestra(real, ms);
    if (m.nuevo) nuevos.push({ ms, m });
  }
  return nuevos;
}

const puntos = (cs: readonly Cuadro[]): Punto[] => cs.flatMap((c) => (c.m.punto ? [c.m.punto] : []));

function mediana(v: readonly number[]): number {
  const o = [...v].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

/** 1,4826 × la mediana de los desvíos absolutos: estima σ en una normal. */
const sigmaRobusta = (v: readonly number[]): number => {
  const m = mediana(v);
  return 1.4826 * mediana(v.map((x) => Math.abs(x - m)));
};

function desvioEstandar(v: readonly number[]): number {
  const media = v.reduce((a, b) => a + b, 0) / v.length;
  return Math.sqrt(v.reduce((a, b) => a + (b - media) ** 2, 0) / v.length);
}

/** Cuántas veces `prendido` pasa de false a true, cuadro a cuadro. */
function subidas(cs: readonly Cuadro[], prendido: (m: MuestraSimulada) => boolean): number {
  let n = 0;
  let antes = false;
  for (const c of cs) {
    const ahora = prendido(c.m);
    if (ahora && !antes) n++;
    antes = ahora;
  }
  return n;
}

describe('crearAzar y normal', () => {
  it('la misma semilla da la misma serie, y otra semilla, otra', () => {
    const serie = (semilla: number) => {
      const azar = crearAzar(semilla);
      return Array.from({ length: 20 }, () => azar());
    };
    expect(serie(1)).toEqual(serie(1));
    expect(serie(2)).not.toEqual(serie(1));
  });

  it('crearAzar da números en [0, 1)', () => {
    const azar = crearAzar(3);
    for (let i = 0; i < 10000; i++) {
      const u = azar();
      expect(u).toBeGreaterThanOrEqual(0);
      expect(u).toBeLessThan(1);
    }
  });

  it('normal tiene media 0 y desvío 1', () => {
    const azar = crearAzar(4);
    const v = Array.from({ length: 20000 }, () => normal(azar));
    expect(Math.abs(v.reduce((a, b) => a + b, 0) / v.length)).toBeLessThan(0.03);
    expect(desvioEstandar(v)).toBeCloseTo(1, 1);
  });
});

describe('SimuladorMirada', () => {
  it('la misma semilla da la misma serie, y otra semilla, otra', () => {
    const serie = (semilla: number) => cuadros(new SimuladorMirada(PERFILES.inestable, semilla), 10000);
    expect(serie(7)).toEqual(serie(7));
    expect(serie(8)).not.toEqual(serie(7));
  });

  it('en 1 s a 60 Hz hay 15 ± 1 cuadros nuevos; entre cuadros repite la muestra con nuevo: false', () => {
    const sim = new SimuladorMirada(PERFILES.webcam, 1);
    let nuevos = 0;
    let anterior: MuestraSimulada | null = null;
    for (let n = 0; n < 60; n++) {
      const m = sim.muestra(MIRA, n * PASO_60HZ);
      if (m.nuevo) nuevos++;
      else expect(m).toEqual({ ...anterior, nuevo: false });
      anterior = m;
    }
    expect(Math.abs(nuevos - CUADROS_POR_SEGUNDO)).toBeLessThanOrEqual(1);
  });

  it('la serie depende del número de cuadro, no de cada cuánto se llama', () => {
    const porCuadro = (cs: readonly Cuadro[]) => new Map(cs.map((c) => [Math.floor((c.ms * 15) / 1000), c.m]));
    const rapido = porCuadro(cuadros(new SimuladorMirada(PERFILES.inestable, 5), 20000));
    const lento = porCuadro(cuadros(new SimuladorMirada(PERFILES.inestable, 5), 20000, MIRA, 0, 250));
    expect(lento.size).toBeGreaterThan(70);
    for (const [cuadro, m] of lento) expect(rapido.get(cuadro)).toEqual(m);
  });

  it('sin ruido, la app ve lo que la persona mira, y nunca con los ojos cerrados', () => {
    const sim = new SimuladorMirada(SIN_RUIDO, 1);
    for (let n = 0; n < 600; n++) {
      const real = { x: 100 + n, y: 900 - n };
      const m = sim.muestra(real, n * 100);
      expect(m.punto).toEqual(real);
      expect(m.ojosCerrados).toBe(false);
    }
  });

  it('«bueno», 30 s mirando (720, 450): la mediana del desvío es (24, 18) ± 5 y 1,4826·MAD por eje da 25 ± 4', () => {
    const ps = puntos(cuadros(new SimuladorMirada(PERFILES.bueno, 1), 30000));
    const dx = ps.map((p) => p.x - MIRA.x);
    const dy = ps.map((p) => p.y - MIRA.y);
    expect(Math.abs(mediana(dx) - 24)).toBeLessThanOrEqual(5);
    expect(Math.abs(mediana(dy) - 18)).toBeLessThanOrEqual(5);
    expect(Math.abs(sigmaRobusta(dx) - 25)).toBeLessThanOrEqual(4);
    expect(Math.abs(sigmaRobusta(dy) - 25)).toBeLessThanOrEqual(4);
  });

  it('«nistagmo»: el desvío estándar en x supera al de y por más de 10 px', () => {
    const ps = puntos(cuadros(new SimuladorMirada(PERFILES.nistagmo, 1), 60000));
    expect(desvioEstandar(ps.map((p) => p.x)) - desvioEstandar(ps.map((p) => p.y))).toBeGreaterThan(10);
  });

  it('«inestable»: 60 s dan 30 ± 10 saltos de 120 px', () => {
    const cs = cuadros(new SimuladorMirada(PERFILES.inestable, 1), 60000);
    expect(Math.abs(subidas(cs, (m) => m.enSalto) - 30)).toBeLessThanOrEqual(10);
    // Sin el temblor, un salto corre la mirada 120 px.
    const soloSaltos: PerfilMirada = { ...PERFILES.inestable, sigma: 0, parpadeos: false };
    const enSalto = cuadros(new SimuladorMirada(soloSaltos, 1), 60000).filter((c) => c.m.enSalto);
    expect(enSalto.length).toBeGreaterThan(0);
    for (const { m } of enSalto) {
      const p = m.punto as Punto;
      const c = soloSaltos.corrimiento;
      expect(Math.hypot(p.x - MIRA.x - c.x, p.y - MIRA.y - c.y)).toBeCloseTo(120, 6);
    }
  });

  it('«deriva»: a los 60 s la mediana en y bajó 300 ± 30 px', () => {
    const cs = cuadros(new SimuladorMirada(PERFILES.deriva, 1), 63000).filter((c) => c.ms >= 57000);
    const sinDeriva = MIRA.y + PERFILES.deriva.corrimiento.y;
    expect(Math.abs(sinDeriva - mediana(puntos(cs).map((p) => p.y)) - 300)).toBeLessThanOrEqual(30);
  });

  it('parpadeos: 15 ± 2 en 60 s, cada uno de 2 o 3 cuadros con punto: null', () => {
    const cs = cuadros(new SimuladorMirada(PERFILES.bueno, 1), 60500);
    const tramos: number[] = [];
    let largo = 0;
    for (const { ms, m } of cs) {
      expect(m.ojosCerrados).toBe(m.punto === null);
      if (m.ojosCerrados) {
        if (largo === 0 && ms >= 60000) break;
        largo++;
      } else if (largo > 0) {
        tramos.push(largo);
        largo = 0;
      }
    }
    expect(Math.abs(tramos.length - 15)).toBeLessThanOrEqual(2);
    for (const t of tramos) expect([2, 3]).toContain(t);
  });

  it('reiniciar vuelve la deriva a 0', () => {
    const soloDeriva: PerfilMirada = { ...PERFILES.deriva, sigma: 0, parpadeos: false };
    const sim = new SimuladorMirada(soloDeriva, 1);
    const enY = (ms: number) => (sim.muestra(MIRA, ms).punto as Punto).y - MIRA.y - soloDeriva.corrimiento.y;
    expect(enY(0)).toBe(0);
    expect(enY(60000)).toBeCloseTo(-300, 6);
    sim.reiniciar(60000);
    expect(enY(60000)).toBeCloseTo(-300, 6); // el cuadro retenido no cambia
    expect(enY(60100)).toBeCloseTo(-5 / 15, 6); // el cuadro siguiente es 1/15 s después del reinicio
    expect(enY(70000)).toBeCloseTo(-50, 6);
  });
});
