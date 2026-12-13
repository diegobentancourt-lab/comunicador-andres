import { describe, expect, it } from 'vitest';
import { evaluarUbicacion, textoUbicacion, type DatosUbicacion } from './ubicacion';

/** Rasgos con el medio de los ojos en (caraX, caraY) de la imagen y la cabeza girada `giroX`. */
const rasgos = (caraX = 0.5, caraY = 0.45, giroX = 0): number[] => [0, 0, giroX, 0.6, caraX, caraY];

const BIEN: DatosUbicacion = { rasgos: rasgos(), entreOjos: 0.1, luz: { media: 120, cara: 110 } };
const con = (cambios: Partial<DatosUbicacion>) => evaluarUbicacion({ ...BIEN, ...cambios });

describe('evaluarUbicacion', () => {
  it('cara centrada, a buena distancia, de frente y con luz', () => {
    expect(evaluarUbicacion(BIEN)).toEqual({ cara: 'bien', distancia: 'bien', giro: 'bien', luz: 'bien' });
  });

  it('cara corrida a un costado, arriba o abajo', () => {
    expect(con({ rasgos: rasgos(0.7) }).cara).toBe('corrida');
    expect(con({ rasgos: rasgos(0.3) }).cara).toBe('corrida');
    expect(con({ rasgos: rasgos(0.5, 0.65) }).cara).toBe('corrida');
    expect(con({ rasgos: rasgos(0.5, 0.25) }).cara).toBe('corrida');
    expect(con({ rasgos: rasgos(0.62, 0.55) }).cara).toBe('bien');
  });

  it('muy cerca o muy lejos según la distancia entre ojos', () => {
    expect(con({ entreOjos: 0.2 }).distancia).toBe('cerca');
    expect(con({ entreOjos: 0.05 }).distancia).toBe('lejos');
    expect(con({ entreOjos: 0.07 }).distancia).toBe('bien');
    expect(con({ entreOjos: 0.16 }).distancia).toBe('bien');
  });

  it('cabeza girada para un lado o el otro', () => {
    expect(con({ rasgos: rasgos(0.5, 0.45, 0.3) }).giro).toBe('girada');
    expect(con({ rasgos: rasgos(0.5, 0.45, -0.3) }).giro).toBe('girada');
    expect(con({ rasgos: rasgos(0.5, 0.45, 0.2) }).giro).toBe('bien');
  });

  it('poca luz', () => {
    expect(con({ luz: { media: 40, cara: 40 } }).luz).toBe('poca');
    expect(con({ luz: { media: 50, cara: 50 } }).luz).toBe('bien');
  });

  it('contraluz: la cara bastante más oscura que el resto', () => {
    expect(con({ luz: { media: 150, cara: 100 } }).luz).toBe('contraluz');
    expect(con({ luz: { media: 150, cara: 120 } }).luz).toBe('bien');
    // Con poca luz, eso es lo primero que hay que arreglar.
    expect(con({ luz: { media: 45, cara: 5 } }).luz).toBe('poca');
  });

  it('sin cara: no se ve, sin datos de distancia ni giro, y la luz sale de la media', () => {
    const u = evaluarUbicacion({ rasgos: null, entreOjos: null, luz: { media: 120, cara: null } });
    expect(u).toEqual({ cara: 'no-se-ve', distancia: 'sin-dato', giro: 'sin-dato', luz: 'bien' });
  });

  it('sin medición de luz no opina', () => {
    expect(con({ luz: null }).luz).toBe('sin-dato');
  });

  it('valores rotos (NaN) no cuentan como bien', () => {
    const roto = [NaN, NaN, NaN, NaN, NaN, NaN];
    expect(evaluarUbicacion({ rasgos: roto, entreOjos: NaN, luz: { media: NaN, cara: null } })).toEqual({
      cara: 'no-se-ve', distancia: 'sin-dato', giro: 'sin-dato', luz: 'sin-dato',
    });
  });
});

describe('textoUbicacion', () => {
  it('todo bien', () => {
    expect(textoUbicacion(evaluarUbicacion(BIEN))).toEqual([
      'Cara centrada ✓', 'Distancia bien', 'Mirando de frente', 'Luz bien',
    ]);
  });

  it('dice qué arreglar, en orden', () => {
    expect(textoUbicacion({ cara: 'corrida', distancia: 'cerca', giro: 'girada', luz: 'contraluz' })).toEqual([
      'Corré la compu para que la cara quede en el óvalo', 'Muy cerca', 'Cabeza girada', 'Luz de atrás: mejor luz de frente',
    ]);
    expect(textoUbicacion({ cara: 'bien', distancia: 'lejos', giro: 'bien', luz: 'poca' })).toEqual([
      'Cara centrada ✓', 'Muy lejos', 'Mirando de frente', 'Poca luz',
    ]);
  });

  it('sin cara avisa y no dice nada de lo que no tiene dato', () => {
    expect(textoUbicacion({ cara: 'no-se-ve', distancia: 'sin-dato', giro: 'sin-dato', luz: 'bien' })).toEqual([
      'No veo la cara', 'Luz bien',
    ]);
    expect(textoUbicacion({ cara: 'no-se-ve', distancia: 'sin-dato', giro: 'sin-dato', luz: 'sin-dato' })).toEqual([
      'No veo la cara',
    ]);
  });
});
