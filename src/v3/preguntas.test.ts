import { describe, expect, it } from 'vitest';
import { ARBOL, aplicar, estadoInicial, pantallaActual, TEXTOS_V3, type Accion, type EstadoPreguntas } from './preguntas';

/** Aplica varias acciones y devuelve el estado final y todo lo dicho. */
function hacer(acciones: Accion[], e: EstadoPreguntas = estadoInicial()) {
  const dicho: { texto: string; urgente: boolean }[] = [];
  for (const a of acciones) {
    const r = aplicar(e, a);
    e = r.estado;
    dicho.push(...r.decir);
  }
  return { e, dicho, texto: pantallaActual(e).texto };
}

describe('árbol', () => {
  it('tiene las seis preguntas de la raíz en orden', () => {
    expect(ARBOL.map((p) => p.id)).toEqual(['responder', 'dolor', 'sed', 'necesito', 'siento', 'gracias']);
  });

  it('cada hoja tiene frase y cada pregunta un solo dibujo', () => {
    const todas = ARBOL.flatMap((p) => [p, ...(p.hijos ?? [])]);
    for (const p of todas) {
      expect(Number(p.icono !== undefined) + Number(p.cuerpo !== undefined)).toBe(1);
      if (!p.hijos && !p.abreResponder) expect(p.frase).toBeTruthy();
    }
  });
});

describe('preguntas', () => {
  it('empieza en la primera pregunta de la raíz', () => {
    expect(pantallaActual(estadoInicial()).texto).toBe('¿Querés contestar con sí o no?');
  });

  it('No pasa a la siguiente y la dice', () => {
    const { texto, dicho } = hacer(['no']);
    expect(texto).toBe('¿Te duele algo?');
    expect(dicho).toEqual([{ texto: '¿Te duele algo?', urgente: false }]);
  });

  it('Sí en una pregunta con hijos entra a la primera', () => {
    const { texto, e } = hacer(['no', 'si']);
    expect(texto).toBe('¿Es la cabeza?');
    expect(pantallaActual(e).cuerpo).toBe('cabeza');
  });

  it('Sí en una hoja dice la frase y pregunta si la repite', () => {
    const { e, dicho, texto } = hacer(['no', 'si', 'no', 'no', 'si']);
    expect(dicho.slice(-2)).toEqual([
      { texto: 'Me duele la panza', urgente: false },
      { texto: TEXTOS_V3.dicho, urgente: false },
    ]);
    expect(texto).toBe(TEXTOS_V3.dicho);
    expect(pantallaActual(e).detalle).toBe('Me duele la panza');
  });

  it('una hoja urgente se dice urgente', () => {
    const { dicho } = hacer(['no', 'si', 'no', 'no', 'no', 'si']);
    expect(dicho).toContainEqual({ texto: 'Me duele el pecho', urgente: true });
  });

  it('No después de la última pregunta ofrece empezar de nuevo', () => {
    const { e, texto } = hacer(['no', 'no', 'no', 'no', 'no', 'no']);
    expect(e.modo).toBe('fin');
    expect(texto).toBe(TEXTOS_V3.fin);
  });

  it('en el fin, Sí vuelve a la primera de la misma lista', () => {
    const { texto } = hacer(['no', 'no', 'si', 'no', 'no', 'no', 'si']);
    expect(texto).toBe('¿Querés agua?');
  });

  it('en el fin, No vuelve a la pregunta que abrió la lista', () => {
    const { texto } = hacer(['no', 'no', 'si', 'no', 'no', 'no', 'no']);
    expect(texto).toBe('¿Tenés sed?');
  });

  it('en el fin de la raíz, No vuelve a la primera', () => {
    const { texto, e } = hacer(['no', 'no', 'no', 'no', 'no', 'no', 'no']);
    expect(e.modo).toBe('preguntas');
    expect(texto).toBe(ARBOL[0].texto);
  });

  it('Volver sube un nivel, a la pregunta que lo abrió', () => {
    const { texto } = hacer(['no', 'no', 'no', 'si', 'no', 'volver']);
    expect(texto).toBe('¿Necesitás algo?');
  });

  it('Volver en la raíz va a la primera pregunta', () => {
    expect(hacer(['no', 'no', 'no', 'volver']).texto).toBe(ARBOL[0].texto);
  });
});

describe('después de decir', () => {
  const dicho = ['no', 'no', 'si', 'si'] as Accion[]; // Quiero agua

  it('Sí repite la frase sin volver a preguntar', () => {
    const r = hacer(dicho);
    const { decir, estado } = aplicar(r.e, 'si');
    expect(decir).toEqual([{ texto: 'Quiero agua', urgente: false }]);
    expect(estado.modo).toBe('dicho');
  });

  it('No vuelve al principio de la raíz', () => {
    const { e, texto } = hacer([...dicho, 'no']);
    expect(e.pila).toHaveLength(1);
    expect(texto).toBe(ARBOL[0].texto);
  });

  it('Volver vuelve a la lista, en la misma pregunta', () => {
    expect(hacer([...dicho, 'volver']).texto).toBe('¿Querés agua?');
  });
});

describe('responder', () => {
  it('Sí en la primera abre el modo responder', () => {
    const { e, texto } = hacer(['si']);
    expect(e.modo).toBe('responder');
    expect(texto).toBe(TEXTOS_V3.responder);
  });

  it('dice Sí y No y se queda', () => {
    const { e, dicho } = hacer(['si', 'si', 'no', 'si']);
    expect(e.modo).toBe('responder');
    expect(dicho.slice(1)).toEqual([
      { texto: 'Sí', urgente: false },
      { texto: 'No', urgente: false },
      { texto: 'Sí', urgente: false },
    ]);
  });

  it('Volver sale a la raíz', () => {
    const { e, texto } = hacer(['si', 'volver']);
    expect(e.modo).toBe('preguntas');
    expect(texto).toBe(ARBOL[0].texto);
  });
});

describe('enfermera', () => {
  it('se llama desde cualquier lado, urgente, y pregunta si es urgente', () => {
    const { e, dicho, texto } = hacer(['no', 'si', 'enfermera']);
    expect(e.modo).toBe('urgente');
    expect(texto).toBe(TEXTOS_V3.urgente);
    expect(dicho.slice(-2)).toEqual([
      { texto: TEXTOS_V3.enfermera, urgente: true },
      { texto: TEXTOS_V3.urgente, urgente: false },
    ]);
  });

  it('Sí dice que es urgente y vuelve adonde estaba', () => {
    const { dicho, texto } = hacer(['no', 'si', 'no', 'enfermera', 'si']);
    expect(dicho).toContainEqual({ texto: TEXTOS_V3.esUrgente, urgente: true });
    expect(texto).toBe('¿Es la espalda?');
  });

  it('No vuelve sin decir nada urgente', () => {
    const { dicho, e } = hacer(['si', 'enfermera', 'no']);
    expect(e.modo).toBe('responder');
    expect(dicho.filter((d) => d.urgente)).toEqual([{ texto: TEXTOS_V3.enfermera, urgente: true }]);
  });

  it('vuelve también a la pantalla de lo dicho', () => {
    expect(hacer(['no', 'no', 'si', 'si', 'enfermera', 'no']).texto).toBe(TEXTOS_V3.dicho);
  });

  it('Volver vuelve a la lista', () => {
    const { e, texto } = hacer(['no', 'no', 'si', 'si', 'enfermera', 'volver']);
    expect(e.modo).toBe('preguntas');
    expect(texto).toBe('¿Querés agua?');
  });

  it('otra vez en la pantalla urgente la vuelve a llamar sin cambiar de pantalla', () => {
    const r = hacer(['enfermera']);
    const { decir, estado } = aplicar(r.e, 'enfermera');
    expect(decir).toEqual([{ texto: TEXTOS_V3.enfermera, urgente: true }]);
    expect(estado.modo).toBe('urgente');
  });
});
