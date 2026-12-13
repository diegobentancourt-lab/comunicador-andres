import { describe, expect, it } from 'vitest';
import {
  DetectorSonido, nivelDb, nivelDbBytes, SENSIBILIDADES,
  type EstadoSonido, type Sensibilidad,
} from './detector';

const PASO = 10; // ms entre cuadros
const RUIDO = -60; // ruido de la pieza (dBFS)
const VOZ = -20; // un "sí" de cerca

/** Simula el micrófono: un cuadro cada 10 ms, con un reloj que sigue entre tramos. */
function simulador(sensibilidad: Sensibilidad = 'media') {
  const detector = new DetectorSonido(sensibilidad);
  const detecciones: number[] = [];
  let t = 0;
  let ultimo: EstadoSonido | null = null;
  /** Pasa `ms` con un nivel fijo y devuelve el estado del último cuadro. */
  const pasar = (ms: number, nivel: number, ignorar = false): EstadoSonido => {
    for (const fin = t + ms; t < fin; t += PASO) {
      ultimo = detector.actualizar(nivel, t, ignorar);
      if (ultimo.detectado) detecciones.push(t);
    }
    if (!ultimo) throw new Error('tramo vacío');
    return ultimo;
  };
  return { detector, detecciones, pasar, ahora: () => t };
}

/** Simulador con el piso ya asentado en el ruido de la pieza (3 s). */
function asentado(sensibilidad: Sensibilidad = 'media') {
  const s = simulador(sensibilidad);
  s.pasar(3000, RUIDO);
  return s;
}

/** `n` muestras de una senoidal de 8 ciclos enteros. */
const senoidal = (amplitud: number, n = 2048) =>
  Float32Array.from({ length: n }, (_, i) => amplitud * Math.sin((2 * Math.PI * 8 * i) / n));

describe('nivelDb', () => {
  it('silencio y nada dan el piso de −100', () => {
    expect(nivelDb(new Float32Array(2048))).toBe(-100);
    expect(nivelDb(new Float32Array(0))).toBe(-100);
    expect(nivelDb(senoidal(1e-7))).toBe(-100);
  });

  it('una senoidal de amplitud 1 da ≈ −3 dBFS, y 10 veces menos, 20 dB menos', () => {
    expect(nivelDb(senoidal(1))).toBeCloseTo(-3.01, 2);
    expect(nivelDb(senoidal(0.1))).toBeCloseTo(-23.01, 2);
  });

  it('con bytes, 128 es silencio y la senoidal da lo mismo', () => {
    expect(nivelDbBytes(new Uint8Array(2048).fill(128))).toBe(-100);
    expect(nivelDbBytes(new Uint8Array(0))).toBe(-100);
    const bytes = Uint8Array.from(senoidal(1), (v) => Math.round(128 + 127 * v));
    expect(nivelDbBytes(bytes)).toBeCloseTo(nivelDb(senoidal(127 / 128)), 1);
  });
});

describe('DetectorSonido: piso y umbral', () => {
  it('el piso arranca arriba de todo y baja enseguida hasta un ruido parejo', () => {
    const s = simulador();
    const primero = s.pasar(PASO, RUIDO);
    expect(primero.piso).toBe(-30);
    const quieto = s.pasar(3000, RUIDO);
    expect(quieto.piso).toBeCloseTo(RUIDO, 0);
    expect(quieto.umbral).toBeCloseTo(RUIDO + 12, 0);
    expect(s.detecciones).toEqual([]);
  });

  it('sube despacio (τ 4 s) y baja rápido (τ 0,5 s)', () => {
    const s = asentado();
    const desde = s.pasar(PASO, RUIDO).piso;
    const subio = s.pasar(4000, -52).piso; // −52 queda debajo del umbral: no es un sonido
    expect((subio - desde) / (-52 - desde)).toBeCloseTo(1 - 1 / Math.E, 2);
    const bajo = s.pasar(500, RUIDO).piso;
    expect((subio - bajo) / (subio - RUIDO)).toBeCloseTo(1 - 1 / Math.E, 2);
  });

  it('el piso queda entre −90 y −30, y el umbral nunca baja de −50', () => {
    const silencio = simulador().pasar(5000, -100);
    expect(silencio.piso).toBe(-90);
    expect(silencio.umbral).toBe(-50);
    expect(simulador().pasar(5000, -25).piso).toBe(-30);
  });

  it('un nivel inválido cuenta como silencio y no rompe el piso', () => {
    const s = asentado();
    const e = s.pasar(100, NaN);
    expect(e.nivel).toBe(-100);
    expect(Number.isFinite(e.piso)).toBe(true);
  });
});

describe('DetectorSonido: qué cuenta como sonido', () => {
  it('un sonido de 400 ms se detecta una vez, 200 ms después de terminar', () => {
    const s = asentado();
    expect(s.pasar(400, VOZ).sonando).toBe(true);
    expect(s.pasar(100, RUIDO).sonando).toBe(true); // todavía falta silencio para decidir
    s.pasar(1000, RUIDO);
    expect(s.detecciones).toEqual([3000 + 400 + 200]);
  });

  it('un sonido de 1500 ms también', () => {
    const s = asentado();
    s.pasar(1500, VOZ);
    s.pasar(1000, RUIDO);
    expect(s.detecciones).toEqual([3000 + 1500 + 200]);
  });

  it('150 ms es muy corto y 3000 ms muy largo', () => {
    const corto = asentado();
    corto.pasar(150, VOZ);
    corto.pasar(1000, RUIDO);
    expect(corto.detecciones).toEqual([]);

    const largo = asentado();
    largo.pasar(3000, VOZ);
    largo.pasar(1000, RUIDO);
    expect(largo.detecciones).toEqual([]);
  });

  it('mientras suena el piso no se mueve', () => {
    const s = asentado();
    const antes = s.pasar(PASO, RUIDO);
    const durante = s.pasar(3000, VOZ);
    expect(durante.sonando).toBe(true);
    expect(durante.piso).toBe(antes.piso);
  });

  it('un hueco de 100 ms se une: dos tramos de 200 ms cuentan como un sonido de 500 ms', () => {
    const s = asentado();
    s.pasar(200, VOZ);
    s.pasar(100, RUIDO);
    s.pasar(200, VOZ);
    s.pasar(1000, RUIDO);
    expect(s.detecciones).toEqual([3000 + 500 + 200]);
  });

  it('un hueco de 300 ms corta: cada tramo de 200 ms es muy corto solo', () => {
    const s = asentado();
    s.pasar(200, VOZ);
    s.pasar(300, RUIDO);
    s.pasar(200, VOZ);
    s.pasar(1000, RUIDO);
    expect(s.detecciones).toEqual([]);
  });

  it('un hueco de 170 ms no se une y lo de antes no cuenta: faltaron los 200 ms de silencio', () => {
    const s = asentado();
    s.pasar(400, VOZ);
    s.pasar(170, RUIDO);
    s.pasar(250, VOZ); // otro sonido, muy corto solo
    s.pasar(1000, RUIDO);
    expect(s.detecciones).toEqual([]);
  });

  it('después de detectar, 1000 ms sin detectar otra vez', () => {
    const s = asentado();
    s.pasar(400, VOZ);
    s.pasar(400, RUIDO); // detecta a los 3600
    s.pasar(400, VOZ);
    s.pasar(400, RUIDO); // se decidiría a los 4400: dentro de la pausa
    s.pasar(400, VOZ);
    s.pasar(1000, RUIDO); // se decide a los 5200: ya pasó la pausa
    expect(s.detecciones).toEqual([3600, 5200]);
  });
});

describe('DetectorSonido: ignorar mientras habla la app', () => {
  it('no detecta, no hay sonido en curso y el piso no se mueve', () => {
    const s = asentado();
    const antes = s.pasar(PASO, RUIDO);
    const hablando = s.pasar(400, VOZ, true);
    expect(hablando.sonando).toBe(false);
    expect(s.pasar(2000, -40, true).piso).toBe(antes.piso);
    s.pasar(1000, RUIDO);
    expect(s.detecciones).toEqual([]);
  });

  it('lo que venía sonando se descarta al empezar a ignorar', () => {
    const s = asentado();
    s.pasar(300, VOZ);
    s.pasar(200, VOZ, true);
    s.pasar(1000, RUIDO);
    expect(s.detecciones).toEqual([]);
  });

  it('lo que suena después de ignorar cuenta desde ahí', () => {
    const s = asentado();
    s.pasar(1000, VOZ, true);
    s.pasar(400, VOZ);
    s.pasar(1000, RUIDO);
    expect(s.detecciones).toEqual([3000 + 1000 + 400 + 200]);
  });
});

describe('DetectorSonido: sensibilidades', () => {
  it('usan sus valores', () => {
    expect(SENSIBILIDADES).toEqual({
      baja: { margenDb: 18, minimoMs: 400 },
      media: { margenDb: 12, minimoMs: 300 },
      alta: { margenDb: 8, minimoMs: 250 },
    });
  });

  it('el margen sobre el piso es el de cada una', () => {
    for (const [sensibilidad, margen] of [['baja', 18], ['media', 12], ['alta', 8]] as const) {
      const e = simulador(sensibilidad).pasar(3000, -55);
      expect(e.umbral - e.piso).toBeCloseTo(margen);
    }
  });

  it('la duración mínima es la de cada una', () => {
    const detecta = (sensibilidad: Sensibilidad, ms: number) => {
      const s = asentado(sensibilidad);
      s.pasar(ms, VOZ);
      s.pasar(1000, RUIDO);
      return s.detecciones.length === 1;
    };
    expect([detecta('alta', 350), detecta('media', 350), detecta('baja', 350)]).toEqual([true, true, false]);
    expect([detecta('alta', 280), detecta('media', 280), detecta('baja', 280)]).toEqual([true, false, false]);
  });

  it('configurar cambia la sensibilidad sin perder el piso', () => {
    const s = asentado('media');
    const antes = s.pasar(PASO, RUIDO);
    s.detector.configurar('baja');
    const despues = s.pasar(PASO, RUIDO);
    expect(despues.piso).toBeCloseTo(antes.piso, 1);
    expect(despues.umbral - despues.piso).toBeCloseTo(18);
    s.pasar(350, VOZ);
    s.pasar(1000, RUIDO);
    expect(s.detecciones).toEqual([]);
  });
});

describe('DetectorSonido: reiniciar', () => {
  it('vuelve al piso inicial, sin sonido en curso ni pausa, con la misma sensibilidad', () => {
    const s = asentado('alta');
    s.pasar(400, VOZ);
    s.pasar(300, RUIDO); // detecta a los 3600 y empieza la pausa hasta 4600
    s.detector.reiniciar();
    const recien = s.pasar(PASO, -10);
    expect(recien.piso).toBe(-30);
    expect(recien.umbral).toBe(-30 + 8);
    s.pasar(390, -10); // fuerte: pasa el umbral inicial de −22
    s.pasar(1000, RUIDO);
    expect(s.detecciones).toEqual([3600, 4300]);
  });
});
