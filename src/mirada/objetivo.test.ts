import { describe, expect, it } from 'vitest';
import {
  dentro, dentroMargen, distanciaARect, margenHisteresis, objetivoCercano, objetivoConHisteresis, ocupacion,
  rejillaUniforme, type AreaRejilla, type Rect,
} from './objetivo';

// Dos botones lado a lado con 20 px de separación.
const rects: Rect[] = [
  { left: 0, top: 0, right: 100, bottom: 100 },
  { left: 120, top: 0, right: 220, bottom: 100 },
];

describe('dentro', () => {
  it('respeta el margen', () => {
    expect(dentro({ x: 110, y: 50 }, rects[0])).toBe(false);
    expect(dentro({ x: 110, y: 50 }, rects[0], 40)).toBe(true);
  });
});

describe('objetivoConHisteresis', () => {
  it('sin objetivo actual devuelve el botón que contiene el punto', () => {
    expect(objetivoConHisteresis({ x: 50, y: 50 }, rects, null)).toBe(0);
    expect(objetivoConHisteresis({ x: 150, y: 50 }, rects, null)).toBe(1);
    expect(objetivoConHisteresis({ x: 110, y: 50 }, rects, null)).toBeNull();
  });

  it('mantiene el botón actual si la mirada sale apenas de él', () => {
    expect(objetivoConHisteresis({ x: 110, y: 50 }, rects, 0)).toBe(0);
    // Ya dentro del vecino pero a menos de 40 px del actual: sigue el actual.
    expect(objetivoConHisteresis({ x: 130, y: 50 }, rects, 0)).toBe(0);
  });

  it('cambia de botón cuando la mirada se aleja más que el margen', () => {
    expect(objetivoConHisteresis({ x: 150, y: 50 }, rects, 0)).toBe(1);
    expect(objetivoConHisteresis({ x: 50, y: 300 }, rects, 0)).toBeNull();
  });

  it('sin punto de mirada no hay objetivo', () => {
    expect(objetivoConHisteresis(null, rects, 0)).toBeNull();
  });
});

// Tablero de la pantalla de 1440×900 en uso: debajo del encabezado (63 px), con
// relleno de 20 px y huecos de 20 px. Cada celda mide 453,3 × 252,3.
const REJILLA = rejillaUniforme({ left: 20, top: 83, right: 1420, bottom: 880 }, 20);
const CELDA = { ancho: 1360 / 3, alto: 757 / 3 };
const area = (fila: number, columna: number, filas = 1, columnas = 1): AreaRejilla => ({ fila, columna, filas, columnas });
/** El rect de un objetivo que ocupa `a`: de la esquina de su primera celda a la de la última. */
const rectDe = (a: AreaRejilla): Rect => {
  const primera = REJILLA[a.fila * 3 + a.columna];
  const ultima = REJILLA[(a.fila + a.filas - 1) * 3 + a.columna + a.columnas - 1];
  return { left: primera.left, top: primera.top, right: ultima.right, bottom: ultima.bottom };
};

const TRES_POR_TRES = Array.from({ length: 9 }, (_, n) => area(Math.floor(n / 3), n % 3));
// Confirmación (y «Solo Sí / No»): Sí en la columna izquierda, la enfermera arriba al medio, No a la derecha.
const CONFIRMACION = [area(0, 0, 3), area(0, 1), area(0, 2, 3)];
// Descanso: la fila de arriba y Seguir en el centro.
const DESCANSO = [area(0, 0), area(0, 1), area(0, 2), area(1, 1)];

/** objetivoCercano sobre una vista armada con esas áreas. */
function cercano(areas: AreaRejilla[], x: number, y: number, actual: number | null = null, margen = { x: 40, y: 40 }) {
  const rects = areas.map(rectDe);
  return objetivoCercano({ x, y }, rects, actual, { rejilla: REJILLA, ocupadas: ocupacion(areas), margen });
}

describe('rejillaUniforme', () => {
  it('divide la caja en 3×3 con huecos, fila por fila', () => {
    expect(REJILLA).toHaveLength(9);
    const [c0, c8] = [REJILLA[0], REJILLA[8]];
    expect(c0.left).toBeCloseTo(20);
    expect(c0.top).toBeCloseTo(83);
    expect(c0.right).toBeCloseTo(473.33, 2);
    expect(c0.bottom).toBeCloseTo(335.33, 2);
    expect(c8.left).toBeCloseTo(966.67, 2);
    expect(c8.top).toBeCloseTo(627.67, 2);
    expect(c8.right).toBeCloseTo(1420);
    expect(c8.bottom).toBeCloseTo(880);
    expect(REJILLA[1].left - REJILLA[0].right).toBeCloseTo(20);
    expect(REJILLA[3].top - REJILLA[0].bottom).toBeCloseTo(20);
  });

  it('acepta otras columnas y filas', () => {
    const dos = rejillaUniforme({ left: 0, top: 0, right: 210, bottom: 100 }, 10, 2, 1);
    expect(dos).toEqual([
      { left: 0, top: 0, right: 100, bottom: 100 },
      { left: 110, top: 0, right: 210, bottom: 100 },
    ]);
  });
});

describe('ocupacion', () => {
  it('el 3×3 ocupa cada celda con su objetivo', () => {
    expect(ocupacion(TRES_POR_TRES)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('en la confirmación quedan libres el centro y la de abajo al medio', () => {
    expect(ocupacion(CONFIRMACION)).toEqual([0, 1, 2, 0, null, 2, 0, null, 2]);
  });

  it('en el descanso quedan libres todas menos la fila de arriba y el centro', () => {
    expect(ocupacion(DESCANSO)).toEqual([0, 1, 2, null, 3, null, null, null, null]);
  });
});

describe('distanciaARect y dentroMargen', () => {
  const r: Rect = { left: 100, top: 100, right: 200, bottom: 150 };

  it('distanciaARect: 0 adentro, al borde en línea recta y la hipotenusa en una esquina', () => {
    expect(distanciaARect({ x: 150, y: 120 }, r)).toBe(0);
    expect(distanciaARect({ x: 100, y: 100 }, r)).toBe(0);
    expect(distanciaARect({ x: 150, y: 170 }, r)).toBe(20);
    expect(distanciaARect({ x: 70, y: 130 }, r)).toBe(30);
    expect(distanciaARect({ x: 230, y: 190 }, r)).toBe(50);
  });

  it('dentroMargen agranda distinto a los costados y arriba y abajo', () => {
    expect(dentroMargen({ x: 230, y: 120 }, r, { x: 30, y: 0 })).toBe(true);
    expect(dentroMargen({ x: 231, y: 120 }, r, { x: 30, y: 0 })).toBe(false);
    expect(dentroMargen({ x: 150, y: 60 }, r, { x: 0, y: 40 })).toBe(true);
    expect(dentroMargen({ x: 150, y: 59 }, r, { x: 0, y: 40 })).toBe(false);
  });
});

describe('margenHisteresis', () => {
  it('sin σ es de 40 px por eje', () => {
    expect(margenHisteresis(null, CELDA)).toEqual({ x: 40, y: 40 });
  });

  it('es 2σ por eje, con un mínimo de 40 px', () => {
    expect(margenHisteresis({ x: 10, y: 10 }, CELDA)).toEqual({ x: 40, y: 40 });
    expect(margenHisteresis({ x: 25, y: 30 }, CELDA)).toEqual({ x: 50, y: 60 });
  });

  it('nunca pasa de un cuarto del lado menor de la celda', () => {
    const m = margenHisteresis({ x: 50, y: 50 }, { ancho: 453.3, alto: 252.3 });
    expect(m.x).toBeCloseTo(63.08, 2);
    expect(m.y).toBeCloseTo(63.08, 2);
  });
});

describe('objetivoCercano', () => {
  it('sin punto, o con un punto sin número, no hay objetivo', () => {
    const o = { rejilla: REJILLA, ocupadas: ocupacion(TRES_POR_TRES), margen: { x: 40, y: 40 } };
    expect(objetivoCercano(null, REJILLA, 4, o)).toBeNull();
    expect(objetivoCercano({ x: Number.NaN, y: 400 }, REJILLA, 4, o)).toBeNull();
    expect(objetivoCercano({ x: 400, y: Infinity }, REJILLA, null, o)).toBeNull();
  });

  it('adentro de una celda da su objetivo', () => {
    expect(cercano(TRES_POR_TRES, 720, 480)).toBe(4);
    expect(cercano(TRES_POR_TRES, 100, 800)).toBe(6);
  });

  it('en el hueco entre celdas da la más cercana', () => {
    expect(cercano(TRES_POR_TRES, 476, 200)).toBe(0);
    expect(cercano(TRES_POR_TRES, 490, 200)).toBe(1);
  });

  it('a la izquierda del tablero da la celda de al lado', () => {
    expect(cercano(TRES_POR_TRES, 10, 200)).toBe(0);
  });

  it('abajo del tablero alcanza hasta medio lado menor de la celda (126 px)', () => {
    expect(cercano(TRES_POR_TRES, 720, 1000)).toBe(7);
    expect(cercano(TRES_POR_TRES, 720, 1010)).toBeNull();
  });

  it('el alcance de afuera se puede cambiar', () => {
    const o = { rejilla: REJILLA, ocupadas: ocupacion(TRES_POR_TRES), margen: { x: 40, y: 40 }, alcanceAfuera: 0.1 };
    expect(objetivoCercano({ x: 720, y: 900 }, REJILLA, null, o)).toBe(7);
    expect(objetivoCercano({ x: 720, y: 910 }, REJILLA, null, o)).toBeNull();
  });

  it('hacia el encabezado nunca, salvo que siga el actual dentro de su margen', () => {
    expect(cercano(TRES_POR_TRES, 720, 80)).toBeNull();
    expect(cercano(TRES_POR_TRES, 720, 80, 1)).toBe(1);
    expect(cercano(TRES_POR_TRES, 720, 30, 1)).toBeNull();
  });

  it('el actual sigue dentro de su margen y lo suelta al pasarlo', () => {
    expect(cercano(TRES_POR_TRES, 980, 480, 4)).toBe(4);
    expect(cercano(TRES_POR_TRES, 990, 480, 4)).toBe(5);
  });

  it('el margen es por eje', () => {
    expect(cercano(TRES_POR_TRES, 720, 390, 1, { x: 40, y: 63 })).toBe(1);
    expect(cercano(TRES_POR_TRES, 720, 390, 1, { x: 40, y: 40 })).toBe(4);
  });

  it('en la confirmación, el centro libre no elige y los costados son Sí y No', () => {
    expect(cercano(CONFIRMACION, 720, 480)).toBeNull();
    expect(cercano(CONFIRMACION, 480, 480)).toBe(0);
    expect(cercano(CONFIRMACION, 488, 480)).toBeNull();
    expect(cercano(CONFIRMACION, 1200, 800)).toBe(2);
    expect(cercano(CONFIRMACION, 720, 200)).toBe(1);
    expect(cercano(CONFIRMACION, 720, 800)).toBeNull();
  });

  it('en el descanso, las celdas vacías no eligen', () => {
    expect(cercano(DESCANSO, 200, 750)).toBeNull();
    expect(cercano(DESCANSO, 720, 480)).toBe(3);
  });

  it('sin rejilla no hay objetivo', () => {
    expect(objetivoCercano({ x: 1, y: 1 }, [], null, { rejilla: [], ocupadas: [], margen: { x: 40, y: 40 } })).toBeNull();
  });
});
