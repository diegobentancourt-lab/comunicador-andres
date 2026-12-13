import { describe, expect, it } from 'vitest';
import { ColaVoz, duracionEstimadaMs, elegirVoz, ordenarVoces, type Sintetizador, type VozBasica } from './voz';

const voz = (name: string, lang: string, localService = true): VozBasica => ({
  name, lang, localService, voiceURI: `uri:${name}`,
});

describe('ordenarVoces', () => {
  it('deja solo las voces locales en español y cuenta las en línea que oculta', () => {
    const { locales, enLineaOcultas } = ordenarVoces([
      voz('Samantha', 'en-US'),
      voz('Mónica', 'es-ES'),
      voz('Google español', 'es-ES', false),
      voz('Google US English', 'en-US', false),
      voz('Thomas', 'fr-FR'),
    ]);
    expect(locales.map((v) => v.name)).toEqual(['Mónica']);
    expect(enLineaOcultas).toBe(1);
  });

  it('ordena es-AR, es-UY, es-419, es-MX, es-US, es-ES, el resto, y después por nombre', () => {
    const { locales } = ordenarVoces([
      voz('Eddy', 'es-ES'),
      voz('Mónica', 'es-ES'),
      voz('Raquel', 'es-CL'),
      voz('Juan', 'es-MX'),
      voz('Paulina', 'es-MX'),
      voz('Diego', 'es-AR'),
      voz('Grandpa', 'es-US'),
      voz('Elena', 'es-419'),
      voz('Uy', 'es-UY'),
      voz('Neutro', 'es'),
    ]);
    expect(locales.map((v) => v.name)).toEqual(
      ['Diego', 'Uy', 'Elena', 'Juan', 'Paulina', 'Grandpa', 'Eddy', 'Mónica', 'Neutro', 'Raquel'],
    );
  });

  it('entiende "es_AR" como es-AR y no confunde otros idiomas que empiezan con "es"', () => {
    const { locales } = ordenarVoces([voz('Mónica', 'es-ES'), voz('Diego', 'es_AR'), voz('Estonia', 'est')]);
    expect(locales.map((v) => v.name)).toEqual(['Diego', 'Mónica']);
  });
});

describe('elegirVoz', () => {
  const locales = [voz('Diego', 'es-AR'), voz('Mónica', 'es-ES')];

  it('elige por voiceURI', () => {
    expect(elegirVoz(locales, 'uri:Mónica')?.name).toBe('Mónica');
  });

  it('si la guardada ya no está, la primera; sin voces, null', () => {
    expect(elegirVoz(locales, 'uri:otra')?.name).toBe('Diego');
    expect(elegirVoz(locales, '')?.name).toBe('Diego');
    expect(elegirVoz([], 'uri:Diego')).toBeNull();
  });
});

describe('duracionEstimadaMs', () => {
  it('"Sí" a velocidad 1 tarda 550 ms y una frase de 32 letras a 0,9 unos 3111 ms', () => {
    expect(duracionEstimadaMs('Sí', 1)).toBe(550);
    expect(duracionEstimadaMs('x'.repeat(32), 0.9)).toBe(3111);
  });
});

/** Sintetizador falso: anota lo que dice y deja terminar cada frase a mano. */
function falso() {
  const dichos: string[] = [];
  const fines: (() => void)[] = [];
  let calladas = 0;
  const s: Sintetizador = {
    hablar(texto, alTerminar) {
      dichos.push(texto);
      fines.push(alTerminar);
    },
    callar() {
      calladas++;
    },
  };
  return { s, dichos, fines, calladas: () => calladas, terminar: (i = fines.length - 1) => fines[i]() };
}

describe('ColaVoz', () => {
  it('si no está hablando, habla ya', () => {
    const f = falso();
    const cola = new ColaVoz(f.s, () => 0);
    expect(cola.hablando).toBe(false);
    cola.decir('Tengo sed', false);
    expect(f.dichos).toEqual(['Tengo sed']);
    expect(cola.hablando).toBe(true);
  });

  it('mientras habla queda una sola frase esperando: la más nueva reemplaza a la anterior', () => {
    const f = falso();
    const cola = new ColaVoz(f.s, () => 0);
    cola.decir('Tengo dolor', false);
    cola.decir('Sí', false);
    cola.decir('No', false);
    expect(f.dichos).toEqual(['Tengo dolor']);
    f.terminar();
    expect(f.dichos).toEqual(['Tengo dolor', 'No']);
    f.terminar();
    expect(cola.hablando).toBe(false);
    expect(f.dichos).toEqual(['Tengo dolor', 'No']);
    expect(f.calladas()).toBe(0);
  });

  it('lo urgente calla lo que suena, borra lo que espera y se dice ya', () => {
    const f = falso();
    const cola = new ColaVoz(f.s, () => 0);
    cola.decir('Gracias por todo', false);
    cola.decir('Sí', false);
    cola.decir('Llamen a la enfermera, por favor', true);
    expect(f.calladas()).toBe(1);
    expect(f.dichos).toEqual(['Gracias por todo', 'Llamen a la enfermera, por favor']);
    f.terminar();
    expect(f.dichos).toHaveLength(2);
    expect(cola.hablando).toBe(false);
  });

  it('el aviso tardío de una frase cortada se ignora', () => {
    const f = falso();
    const cola = new ColaVoz(f.s, () => 0);
    cola.decir('Gracias por todo', false);
    cola.decir('¡Es urgente! Vengan rápido, por favor', true);
    cola.decir('Sí', false);
    // Llega tarde el fin de la frase cortada: no tiene que adelantar "Sí".
    f.terminar(0);
    expect(cola.hablando).toBe(true);
    expect(f.dichos).toEqual(['Gracias por todo', '¡Es urgente! Vengan rápido, por favor']);
    f.terminar(1);
    expect(f.dichos).toEqual(['Gracias por todo', '¡Es urgente! Vengan rápido, por favor', 'Sí']);
  });

  it('hablando y terminoEn siguen a la última frase', () => {
    const f = falso();
    let ahora = 1000;
    const cola = new ColaVoz(f.s, () => ahora);
    expect(cola.terminoEn).toBe(-Infinity);
    cola.decir('Tengo sed', false);
    ahora = 2500;
    f.terminar();
    expect(cola.hablando).toBe(false);
    expect(cola.terminoEn).toBe(2500);
    cola.decir('Quiero agua', false);
    ahora = 4000;
    cola.callar();
    expect(cola.hablando).toBe(false);
    expect(cola.terminoEn).toBe(4000);
  });
});
