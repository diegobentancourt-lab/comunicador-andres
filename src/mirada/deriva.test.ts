import { describe, expect, it } from 'vitest';
import type { Punto } from './calibracion';
import { calcularRecentrado, CorreccionDeriva, DISPERSION_MAXIMA, dispersion, medianaPuntos } from './deriva';

/** `n` puntos repartidos en un círculo de radio `radio`: su dispersión es `radio`. */
function circulo(centro: Punto, n: number, radio: number): Punto[] {
  return Array.from({ length: n }, (_, k) => ({
    x: centro.x + radio * Math.cos((2 * Math.PI * k) / n),
    y: centro.y + radio * Math.sin((2 * Math.PI * k) / n),
  }));
}

/** `n` veces el mismo punto (mirada quieta). */
const quieto = (p: Punto, n: number): Punto[] => Array.from({ length: n }, () => ({ ...p }));

// Celda de 300 × 200 px: tope de lo automático 90 px en x y 60 px en y;
// dispersión máxima para aprender 0,35 × 200 = 70 px.
const CELDA = { ancho: 300, alto: 200 };
const CENTRO: Punto = { x: 450, y: 300 };

describe('medianaPuntos', () => {
  it('sin puntos devuelve null', () => {
    expect(medianaPuntos([])).toBeNull();
  });

  it('toma la mediana de cada eje por separado', () => {
    expect(medianaPuntos([{ x: 1, y: 30 }, { x: 5, y: 10 }, { x: 3, y: 20 }])).toEqual({ x: 3, y: 20 });
    expect(medianaPuntos([{ x: 1, y: 8 }, { x: 4, y: 2 }, { x: 2, y: 6 }, { x: 10, y: 4 }])).toEqual({ x: 3, y: 5 });
  });
});

describe('dispersion', () => {
  it('es la mediana de la distancia a la mediana', () => {
    expect(dispersion(quieto({ x: 10, y: 10 }, 5))).toBe(0);
    expect(dispersion(circulo({ x: 500, y: 400 }, 8, 25))).toBeCloseTo(25);
  });

  it('sin puntos es infinita, así nunca pasa un control', () => {
    expect(dispersion([])).toBe(Infinity);
  });
});

describe('calcularRecentrado', () => {
  const blanco: Punto = { x: 720, y: 450 };
  // Diez muestras cerca de (700, 470) y dos miradas que se escaparon lejos.
  const buenas: Punto[] = [
    { x: 698, y: 468 }, { x: 702, y: 471 }, { x: 700, y: 470 }, { x: 699, y: 472 }, { x: 701, y: 469 },
    { x: 700, y: 468 }, { x: 703, y: 470 }, { x: 697, y: 471 }, { x: 700, y: 470 }, { x: 701, y: 472 },
  ];
  const atipicas: Punto[] = [{ x: 1200, y: 100 }, { x: 50, y: 900 }];

  it('desplaza la mediana de lo predicho hasta el blanco, sin que la muevan 2 atípicos', () => {
    expect(calcularRecentrado([...buenas, ...atipicas], blanco, 70)).toEqual({ x: 20, y: -20 });
  });

  it('pide al menos 8 muestras', () => {
    expect(calcularRecentrado(quieto({ x: 700, y: 470 }, 7), blanco, 70)).toBeNull();
    expect(calcularRecentrado(quieto({ x: 700, y: 470 }, 8), blanco, 70)).toEqual({ x: 20, y: -20 });
  });

  it('con la mirada dispersa no recentra', () => {
    expect(calcularRecentrado(circulo({ x: 700, y: 470 }, 12, 100), blanco, 70)).toBeNull();
    expect(calcularRecentrado(circulo({ x: 700, y: 470 }, 12, 60), blanco, 70)).not.toBeNull();
  });
});

describe('CorreccionDeriva: base', () => {
  it('empieza sin corregir nada', () => {
    const d = new CorreccionDeriva();
    expect(d.base).toEqual({ x: 0, y: 0 });
    expect(d.auto).toEqual({ x: 0, y: 0 });
    expect(d.aplicar({ x: 300, y: 200 })).toEqual({ x: 300, y: 200 });
  });

  it('aplicar suma la base medida al recentrar', () => {
    const d = new CorreccionDeriva();
    const muestras = quieto({ x: 700, y: 470 }, 10);
    const desplazamiento = calcularRecentrado(muestras, { x: 720, y: 450 }, 70)!;
    d.fijarBase(desplazamiento);
    expect(d.base).toEqual({ x: 20, y: -20 });
    expect(d.aplicar({ x: 700, y: 470 })).toEqual({ x: 720, y: 450 });
  });

  it('lo que devuelven base y auto son copias', () => {
    const d = new CorreccionDeriva();
    d.fijarBase({ x: 5, y: 5 });
    const base = d.base;
    base.x = 999;
    expect(d.base).toEqual({ x: 5, y: 5 });
  });
});

describe('CorreccionDeriva: aprender', () => {
  it('mueve lo automático un 20 % del error que queda después de la base', () => {
    const d = new CorreccionDeriva();
    d.fijarBase({ x: 10, y: 0 });
    // La mirada sin corregir quedó en (480, 290): corregida, (490, 290).
    expect(d.aprender(quieto({ x: 480, y: 290 }, 6), CENTRO, CELDA)).toBe(true);
    expect(d.auto.x).toBeCloseTo(0.2 * (450 - 490));
    expect(d.auto.y).toBeCloseTo(0.2 * (300 - 290));
  });

  it('con 0,2 corrige unos 2/3 de un sesgo fijo en 5 selecciones', () => {
    const d = new CorreccionDeriva();
    const sesgada = { x: CENTRO.x + 60, y: CENTRO.y };
    for (let k = 0; k < 5; k++) d.aprender(quieto(sesgada, 6), CENTRO, CELDA);
    const resto = d.aplicar(sesgada).x - CENTRO.x;
    expect(resto).toBeCloseTo(60 * 0.8 ** 5);
    expect(resto / 60).toBeLessThan(0.34);
  });

  it('respeta el tope de 0,3 × celda en cada eje', () => {
    const d = new CorreccionDeriva();
    // Mirada siempre corrida (+120, +80) dentro de la celda: el error pide más que el tope.
    const corrida = { x: CENTRO.x + 120, y: CENTRO.y + 80 };
    for (let k = 0; k < 40; k++) d.aprender(quieto(corrida, 6), CENTRO, CELDA);
    expect(d.auto.x).toBeCloseTo(-90);
    expect(d.auto.y).toBeCloseTo(-60);
  });

  it('no aprende con menos de 5 muestras', () => {
    const d = new CorreccionDeriva();
    expect(d.aprender(quieto({ x: 480, y: 290 }, 4), CENTRO, CELDA)).toBe(false);
    expect(d.auto).toEqual({ x: 0, y: 0 });
    expect(d.aprender(quieto({ x: 480, y: 290 }, 5), CENTRO, CELDA)).toBe(true);
  });

  it('no aprende si la dispersión pasa 0,35 × el lado menor de la celda', () => {
    const d = new CorreccionDeriva();
    expect(DISPERSION_MAXIMA * Math.min(CELDA.ancho, CELDA.alto)).toBeCloseTo(70);
    expect(d.aprender(circulo({ x: 480, y: 290 }, 8, 80), CENTRO, CELDA)).toBe(false);
    expect(d.auto).toEqual({ x: 0, y: 0 });
    expect(d.aprender(circulo({ x: 480, y: 290 }, 8, 60), CENTRO, CELDA)).toBe(true);
  });

  it('las opciones cambian alfa, tope y dispersión', () => {
    const d = new CorreccionDeriva({ alfa: 0.5, maxFraccion: 0.1, maxDispersionFraccion: 0.5 });
    expect(d.aprender(circulo({ x: 460, y: 300 }, 8, 80), CENTRO, CELDA)).toBe(true);
    expect(d.auto.x).toBeCloseTo(-5);
    d.aprender(quieto({ x: 600, y: 300 }, 6), CENTRO, CELDA);
    expect(d.auto.x).toBeCloseTo(-30);
  });
});

describe('CorreccionDeriva: deshacer, fijarBase y reiniciar', () => {
  it('deshacer vuelve lo automático exacto a como estaba, una sola vez', () => {
    const d = new CorreccionDeriva();
    d.aprender(quieto({ x: 480, y: 290 }, 6), CENTRO, CELDA);
    const antes = d.auto;
    d.aprender(quieto({ x: 470, y: 320 }, 6), CENTRO, CELDA);
    expect(d.auto).not.toEqual(antes);
    d.deshacer();
    expect(d.auto).toEqual(antes);
    d.deshacer();
    expect(d.auto).toEqual(antes);
  });

  it('si la última selección no enseñó nada, deshacer no toca lo aprendido antes', () => {
    const d = new CorreccionDeriva();
    d.aprender(quieto({ x: 480, y: 290 }, 6), CENTRO, CELDA);
    const aprendido = d.auto;
    expect(d.aprender(quieto({ x: 470, y: 320 }, 3), CENTRO, CELDA)).toBe(false);
    d.deshacer();
    expect(d.auto).toEqual(aprendido);
  });

  it('fijarBase pone lo automático en 0 y deshacer no lo trae de vuelta', () => {
    const d = new CorreccionDeriva();
    d.aprender(quieto({ x: 480, y: 290 }, 6), CENTRO, CELDA);
    d.fijarBase({ x: -15, y: 8 });
    expect(d.auto).toEqual({ x: 0, y: 0 });
    d.deshacer();
    expect(d.auto).toEqual({ x: 0, y: 0 });
    expect(d.base).toEqual({ x: -15, y: 8 });
  });

  it('reiniciar olvida la base, lo automático y lo que se podía deshacer', () => {
    const d = new CorreccionDeriva();
    d.fijarBase({ x: 30, y: -10 });
    d.aprender(quieto({ x: 480, y: 290 }, 6), CENTRO, CELDA);
    d.reiniciar();
    d.deshacer();
    expect(d.base).toEqual({ x: 0, y: 0 });
    expect(d.auto).toEqual({ x: 0, y: 0 });
    expect(d.aplicar({ x: 1, y: 2 })).toEqual({ x: 1, y: 2 });
  });
});
