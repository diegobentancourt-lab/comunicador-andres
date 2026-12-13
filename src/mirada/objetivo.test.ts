import { describe, expect, it } from 'vitest';
import { dentro, objetivoConHisteresis, type Rect } from './objetivo';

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
