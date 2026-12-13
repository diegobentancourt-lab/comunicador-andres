import { describe, expect, it } from 'vitest';
import {
  CALIBRE_UBICACION, estimarDistanciaCm, evaluarUbicacion, GUIA_UBICACION, textoUbicacion, type DatosUbicacion,
} from './ubicacion';

/** Rasgos con el medio de los ojos en (caraX, caraY) de la imagen y la cabeza girada `giroX`. */
const rasgos = (caraX = 0.5, caraY = 0.45, giroX = 0): number[] => [0, 0, giroX, 0.6, caraX, caraY];

const BIEN: DatosUbicacion = { rasgos: rasgos(), distanciaCm: 57, luz: { media: 120, cara: 110 } };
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

  it('distancia bien entre 50 y 65 cm, estimada con la distancia entre ojos', () => {
    const distancia = (entreOjosAlto: number) => con({ distanciaCm: estimarDistanciaCm(entreOjosAlto) }).distancia;
    expect(estimarDistanciaCm(0.136)).toBeCloseTo(55.15, 2);
    expect(distancia(0.136)).toBe('bien');
    expect(estimarDistanciaCm(0.15)).toBeCloseTo(50);
    expect(distancia(0.15)).toBe('bien');
    expect(distancia(0.151)).toBe('cerca');
    expect(estimarDistanciaCm(0.1154)).toBeCloseTo(65, 1);
    expect(distancia(0.1154)).toBe('bien');
    expect(distancia(0.115)).toBe('lejos');
  });

  it('la estimación sale de 6,3 cm entre ojos y tan del medio campo vertical 0,42: 7,5 / entre ojos', () => {
    expect(CALIBRE_UBICACION.entreOjosCm).toBe(6.3);
    expect(CALIBRE_UBICACION.tanMedioCampoVertical).toBe(0.42);
    expect(CALIBRE_UBICACION.distanciaBienCm).toEqual({ minimo: 50, maximo: 65 });
    expect(estimarDistanciaCm(0.1)).toBeCloseTo(75);
  });

  it('sin una distancia entre ojos válida no estima nada', () => {
    for (const v of [0, -0.1, NaN, Infinity]) expect(estimarDistanciaCm(v)).toBeNull();
    expect(con({ distanciaCm: null }).distancia).toBe('sin-dato');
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
    const u = evaluarUbicacion({ rasgos: null, distanciaCm: null, luz: { media: 120, cara: null } });
    expect(u).toEqual({ cara: 'no-se-ve', distancia: 'sin-dato', giro: 'sin-dato', luz: 'bien' });
  });

  it('sin medición de luz no opina', () => {
    expect(con({ luz: null }).luz).toBe('sin-dato');
  });

  it('valores rotos (NaN) no cuentan como bien', () => {
    const roto = [NaN, NaN, NaN, NaN, NaN, NaN];
    expect(evaluarUbicacion({ rasgos: roto, distanciaCm: NaN, luz: { media: NaN, cara: null } })).toEqual({
      cara: 'no-se-ve', distancia: 'sin-dato', giro: 'sin-dato', luz: 'sin-dato',
    });
  });
});

describe('textoUbicacion', () => {
  it('todo bien', () => {
    expect(textoUbicacion(evaluarUbicacion(BIEN), BIEN.distanciaCm)).toEqual([
      'Cara centrada ✓', 'Distancia bien (≈ 57 cm)', 'Mirando de frente', 'Luz bien',
    ]);
  });

  it('dice qué arreglar, en orden', () => {
    expect(textoUbicacion({ cara: 'corrida', distancia: 'cerca', giro: 'girada', luz: 'contraluz' }, 44.4)).toEqual([
      'Corré la compu para que la cara quede en el óvalo', 'Muy cerca (≈ 44 cm): alejá la compu hasta unos 55 cm',
      'Cabeza girada', 'Luz de atrás: mejor luz de frente',
    ]);
    expect(textoUbicacion({ cara: 'bien', distancia: 'lejos', giro: 'bien', luz: 'poca' }, 74.6)).toEqual([
      'Cara centrada ✓', 'Muy lejos (≈ 75 cm): acercá la compu hasta unos 55 cm', 'Mirando de frente', 'Poca luz',
    ]);
  });

  it('sin los centímetros, la distancia se dice igual, sin el número', () => {
    expect(textoUbicacion({ cara: 'bien', distancia: 'bien', giro: 'bien', luz: 'bien' })[1]).toBe('Distancia bien');
    expect(textoUbicacion({ cara: 'bien', distancia: 'cerca', giro: 'bien', luz: 'bien' }, null)[1]).toBe(
      'Muy cerca: alejá la compu hasta unos 55 cm');
    expect(textoUbicacion({ cara: 'bien', distancia: 'lejos', giro: 'bien', luz: 'bien' }, NaN)[1]).toBe(
      'Muy lejos: acercá la compu hasta unos 55 cm');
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

describe('GUIA_UBICACION', () => {
  it('las cuatro guías para el cuidador', () => {
    expect(GUIA_UBICACION).toEqual([
      'Cámara a la altura de los ojos: el borde de arriba de la pantalla, a la altura de las cejas.',
      'Luz de frente y pareja, sin una ventana detrás de la persona.',
      'A unos 55 cm, más o menos un brazo.',
      'Con anteojos: los de media distancia, sin reflejos.',
    ]);
  });
});
