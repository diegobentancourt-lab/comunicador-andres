import { describe, expect, it } from 'vitest';
import { Demora } from './demora';

/** Actualiza cada 50 ms con `activo` hasta `hasta` (inclusive) y devuelve la última salida. */
function recorrer(d: Demora, activo: boolean, desde: number, hasta: number): boolean {
  let salida = false;
  for (let t = desde; t <= hasta; t += 50) salida = d.actualizar(activo, t);
  return salida;
}

describe('Demora', () => {
  it('empieza apagada', () => {
    expect(new Demora(1000, 500).actualizar(false, 0)).toBe(false);
  });

  it('prende a los 1000 ms seguidos de causa', () => {
    const d = new Demora(1000, 500);
    expect(recorrer(d, true, 0, 950)).toBe(false);
    expect(d.actualizar(true, 1000)).toBe(true);
  });

  it('apaga a los 500 ms seguidos sin causa', () => {
    const d = new Demora(1000, 500);
    recorrer(d, true, 0, 1000);
    expect(recorrer(d, false, 1050, 1500)).toBe(true);
    expect(d.actualizar(false, 1550)).toBe(false);
  });

  it('un cambio corto no lo prende ni lo apaga', () => {
    const d = new Demora(1000, 500);
    expect(recorrer(d, true, 0, 900)).toBe(false);
    // Vuelve la cara un momento: la cuenta para prender empieza de nuevo.
    expect(d.actualizar(false, 950)).toBe(false);
    expect(recorrer(d, true, 1000, 1950)).toBe(false);
    expect(d.actualizar(true, 2000)).toBe(true);
    // Encendido: una vuelta corta de la cara no lo apaga.
    expect(recorrer(d, false, 2050, 2450)).toBe(true);
    expect(recorrer(d, true, 2500, 4000)).toBe(true);
  });
});
