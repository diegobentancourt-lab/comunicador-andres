import { describe, expect, it } from 'vitest';
import type { Punto } from './calibracion';
import {
  calcularRecentrado, CorreccionDeriva, DISPERSION_MAXIMA, dispersion, errorSeleccion, medianaPuntos, SugerenciaRecentrar,
} from './deriva';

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
  it('mueve lo automático un 10 % del error que queda después de la base', () => {
    const d = new CorreccionDeriva();
    d.fijarBase({ x: 10, y: 0 });
    // La mirada sin corregir quedó en (480, 290): corregida, (490, 290).
    expect(d.aprender(quieto({ x: 480, y: 290 }, 6), CENTRO, CELDA, 0)).toBe(true);
    expect(d.auto.x).toBeCloseTo(0.1 * (450 - 490));
    expect(d.auto.y).toBeCloseTo(0.1 * (300 - 290));
  });

  it('con un error de 100 px, lo automático pasa a 10 px', () => {
    const d = new CorreccionDeriva();
    expect(d.aprender(quieto({ x: CENTRO.x + 100, y: CENTRO.y }, 6), CENTRO, CELDA, 0)).toBe(true);
    expect(d.auto.x).toBeCloseTo(-10);
    expect(d.auto.y).toBeCloseTo(0);
  });

  it('5 selecciones con un sesgo fijo de 100 px corrigen 40,95 px (1 − 0,9⁵)', () => {
    const d = new CorreccionDeriva();
    const sesgada = { x: CENTRO.x + 100, y: CENTRO.y };
    for (let k = 0; k < 5; k++) d.aprender(quieto(sesgada, 6), CENTRO, CELDA, k * 2000);
    expect(-d.auto.x).toBeCloseTo(100 * (1 - 0.9 ** 5));
    expect(-d.auto.x).toBeCloseTo(40.95, 2);
  });

  it('respeta el tope de 0,3 × celda en cada eje', () => {
    const d = new CorreccionDeriva();
    // Mirada siempre corrida (+120, +80) dentro de la celda: el error pide más que el tope.
    const corrida = { x: CENTRO.x + 120, y: CENTRO.y + 80 };
    for (let k = 0; k < 40; k++) d.aprender(quieto(corrida, 6), CENTRO, CELDA, k * 2000);
    expect(d.auto.x).toBeCloseTo(-90);
    expect(d.auto.y).toBeCloseTo(-60);
  });

  it('no aprende con menos de 5 muestras', () => {
    const d = new CorreccionDeriva();
    expect(d.aprender(quieto({ x: 480, y: 290 }, 4), CENTRO, CELDA, 0)).toBe(false);
    expect(d.auto).toEqual({ x: 0, y: 0 });
    expect(d.aprender(quieto({ x: 480, y: 290 }, 5), CENTRO, CELDA, 0)).toBe(true);
  });

  it('no aprende si la dispersión pasa 0,35 × el lado menor de la celda', () => {
    const d = new CorreccionDeriva();
    expect(DISPERSION_MAXIMA * Math.min(CELDA.ancho, CELDA.alto)).toBeCloseTo(70);
    expect(d.aprender(circulo({ x: 480, y: 290 }, 8, 80), CENTRO, CELDA, 0)).toBe(false);
    expect(d.auto).toEqual({ x: 0, y: 0 });
    expect(d.aprender(circulo({ x: 480, y: 290 }, 8, 60), CENTRO, CELDA, 0)).toBe(true);
  });

  it('las opciones cambian alfa, tope y dispersión', () => {
    const d = new CorreccionDeriva({ alfa: 0.5, maxFraccion: 0.1, maxDispersionFraccion: 0.5 });
    expect(d.aprender(circulo({ x: 460, y: 300 }, 8, 80), CENTRO, CELDA, 0)).toBe(true);
    expect(d.auto.x).toBeCloseTo(-5);
    d.aprender(quieto({ x: 600, y: 300 }, 6), CENTRO, CELDA, 2000);
    expect(d.auto.x).toBeCloseTo(-30);
  });
});

describe('CorreccionDeriva: deshacer, fijarBase y reiniciar', () => {
  it('deshacer a los 4 s vuelve lo automático exacto a como estaba, una sola vez', () => {
    const d = new CorreccionDeriva();
    d.aprender(quieto({ x: 480, y: 290 }, 6), CENTRO, CELDA, 1000);
    const antes = d.auto;
    d.aprender(quieto({ x: 470, y: 320 }, 6), CENTRO, CELDA, 10000);
    expect(d.auto).not.toEqual(antes);
    expect(d.deshacer(14000)).toBe(true);
    expect(d.auto).toEqual(antes);
    expect(d.deshacer(14500)).toBe(false);
    expect(d.auto).toEqual(antes);
  });

  it('deshacer a los 6 s no hace nada; a los 5 s justos, sí', () => {
    const d = new CorreccionDeriva();
    d.aprender(quieto({ x: 480, y: 290 }, 6), CENTRO, CELDA, 10000);
    const aprendido = d.auto;
    expect(d.deshacer(16000)).toBe(false);
    expect(d.auto).toEqual(aprendido);
    const otra = new CorreccionDeriva();
    otra.aprender(quieto({ x: 480, y: 290 }, 6), CENTRO, CELDA, 10000);
    expect(otra.deshacer(15000)).toBe(true);
    expect(otra.auto).toEqual({ x: 0, y: 0 });
  });

  it('el plazo para deshacer se puede cambiar', () => {
    const d = new CorreccionDeriva({ plazoDeshacerMs: 1000 });
    d.aprender(quieto({ x: 480, y: 290 }, 6), CENTRO, CELDA, 0);
    expect(d.deshacer(1001)).toBe(false);
    expect(d.auto).not.toEqual({ x: 0, y: 0 });
  });

  it('si la última selección no enseñó nada, deshacer no toca lo aprendido antes', () => {
    const d = new CorreccionDeriva();
    d.aprender(quieto({ x: 480, y: 290 }, 6), CENTRO, CELDA, 0);
    const aprendido = d.auto;
    expect(d.aprender(quieto({ x: 470, y: 320 }, 3), CENTRO, CELDA, 1000)).toBe(false);
    expect(d.deshacer(2000)).toBe(false);
    expect(d.auto).toEqual(aprendido);
  });

  it('fijarBase pone lo automático en 0 y deshacer no lo trae de vuelta', () => {
    const d = new CorreccionDeriva();
    d.aprender(quieto({ x: 480, y: 290 }, 6), CENTRO, CELDA, 0);
    d.fijarBase({ x: -15, y: 8 });
    expect(d.auto).toEqual({ x: 0, y: 0 });
    expect(d.deshacer(1000)).toBe(false);
    expect(d.auto).toEqual({ x: 0, y: 0 });
    expect(d.base).toEqual({ x: -15, y: 8 });
  });

  it('reiniciar olvida la base, lo automático y lo que se podía deshacer', () => {
    const d = new CorreccionDeriva();
    d.fijarBase({ x: 30, y: -10 });
    d.aprender(quieto({ x: 480, y: 290 }, 6), CENTRO, CELDA, 0);
    d.reiniciar();
    expect(d.deshacer(1000)).toBe(false);
    expect(d.base).toEqual({ x: 0, y: 0 });
    expect(d.auto).toEqual({ x: 0, y: 0 });
    expect(d.aplicar({ x: 1, y: 2 })).toEqual({ x: 1, y: 2 });
  });
});

describe('errorSeleccion', () => {
  const celda = { ancho: 453.3, alto: 252.3 };
  const centro: Punto = { x: 720, y: 481.5 };

  it('es el mayor de los dos ejes, en fracciones de celda', () => {
    expect(errorSeleccion({ x: centro.x + 60, y: centro.y }, centro, celda)).toBeCloseTo(0.132, 3);
    expect(errorSeleccion({ x: centro.x - 60, y: centro.y + 60 }, centro, celda)).toBeCloseTo(60 / 252.3, 6);
    expect(errorSeleccion(centro, centro, celda)).toBe(0);
  });
});

describe('SugerenciaRecentrar', () => {
  const con = (errores: number[], o?: { ultimas?: number; umbral?: number }) => {
    const s = new SugerenciaRecentrar(o);
    for (const e of errores) s.agregar(e);
    return s;
  };

  it('sugiere con 3 cargadas y la mediana por encima de 0,25', () => {
    expect(con([0.3, 0.1, 0.4]).sugerir).toBe(true);
    expect(con([0.3, 0.1, 0.4]).medianaUltimas).toBeCloseTo(0.3);
    expect(con([0.3, 0.1, 0.2]).sugerir).toBe(false);
    expect(con([0.25, 0.25, 0.25]).sugerir).toBe(false);
  });

  it('con menos de 3 no sugiere ni tiene mediana', () => {
    const s = con([0.9, 0.9]);
    expect(s.sugerir).toBe(false);
    expect(s.medianaUltimas).toBeNull();
  });

  it('usa solo las 3 últimas', () => {
    expect(con([0.9, 0.9, 0.1, 0.1, 0.1]).sugerir).toBe(false);
    expect(con([0.1, 0.1, 0.4, 0.3, 0.4]).sugerir).toBe(true);
    expect(con([0.1, 0.1, 0.4, 0.3, 0.4]).medianaUltimas).toBeCloseTo(0.4);
  });

  it('un error sin número no cuenta', () => {
    const s = con([0.3, Number.NaN, 0.4, Infinity]);
    expect(s.medianaUltimas).toBeNull();
    s.agregar(0.5);
    expect(s.sugerir).toBe(true);
  });

  it('reiniciar la apaga', () => {
    const s = con([0.3, 0.1, 0.4]);
    s.reiniciar();
    expect(s.sugerir).toBe(false);
    expect(s.medianaUltimas).toBeNull();
  });

  it('las opciones cambian cuántas mira y el umbral', () => {
    expect(con([0.2, 0.2], { ultimas: 2, umbral: 0.1 }).sugerir).toBe(true);
    expect(con([0.2, 0.2, 0.2], { umbral: 0.2 }).sugerir).toBe(false);
  });
});
