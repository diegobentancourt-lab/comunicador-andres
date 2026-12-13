import { describe, expect, it } from 'vitest';
import { armarVista, elegir, estadoInicial, type ContextoNav } from './navegacion';
import {
  aplicarPersonalizacion, celdasEditables, claveDe, conCambio, leerPersonalizacion, PANTALLAS_EDITABLES,
  TEXTOS_EDITOR, validarCambio, type Personalizacion,
} from './personalizacion';
import { CELDA_VOLVER, PANTALLAS, SEGUIR, SI, VOCABULARIO, VOLVER, type IdPantalla, type Opcion } from './vocabulario';

const CTX: ContextoNav = {
  confirmacion: 'despues', reforzar: true, genero: 'masculino', ventanaReforzarMs: 5000, plazoConfirmarMs: 15000,
};
const sed = PANTALLAS.inicio.celdas[4];
const dolorCabeza = PANTALLAS.dolor.celdas[4];

/** Cada celda editable con un cambio de texto, frase y dibujo. */
function todoCambiado(): Personalizacion {
  let p: Personalizacion = {};
  for (const pantalla of PANTALLAS_EDITABLES) {
    for (const { clave, opcion } of celdasEditables(pantalla)) {
      const { cambio } = validarCambio(opcion, { etiqueta: `X ${opcion.id}`.slice(0, 26), frase: '', icono: '⭐' });
      p = conCambio(p, clave, cambio);
    }
  }
  return p;
}

describe('personalización: validar', () => {
  it('recorta, guarda solo lo que cambia y nada si queda igual', () => {
    expect(validarCambio(sed, { etiqueta: '  Quiero tomar algo ', icono: '🥤' }).cambio)
      .toEqual({ etiqueta: 'Quiero tomar algo', icono: '🥤' });
    expect(validarCambio(sed, { etiqueta: 'Tengo sed', frase: '', fuerte: '', icono: '💧' }).cambio).toBeNull();
  });

  it('rechaza etiqueta vacía o larga, frase larga, dibujo largo y llaves sueltas', () => {
    expect(validarCambio(sed, { etiqueta: '   ' }).errores).toEqual([TEXTOS_EDITOR.faltaEtiqueta]);
    expect(validarCambio(sed, { etiqueta: 'a'.repeat(27) }).errores).toEqual([TEXTOS_EDITOR.etiquetaLarga]);
    expect(validarCambio(sed, { etiqueta: 'a'.repeat(26) }).errores).toEqual([]);
    expect(validarCambio(sed, { frase: `Tengo sed ${'a'.repeat(120)}` }).errores).toEqual([TEXTOS_EDITOR.fraseLarga]);
    expect(validarCambio(sed, { icono: '123456789' }).errores).toEqual([TEXTOS_EDITOR.iconoLargo]);
    expect(validarCambio(sed, { etiqueta: 'Tengo {sed' }).errores).toEqual([TEXTOS_EDITOR.llaves]);
    expect(validarCambio(sed, { etiqueta: 'Estoy cansad{o|a}' }).errores).toEqual([]);
  });

  it('avisa (sin impedir guardar) si la frase no incluye el texto del botón', () => {
    const v = validarCambio(sed, { frase: 'Quiero agua' });
    expect(v.avisos).toEqual([TEXTOS_EDITOR.fraseSinEtiqueta]);
    expect(v.cambio).toEqual({ frase: 'Quiero agua' });
    expect(validarCambio(sed, { frase: '¡Tengo sed, por favor!' }).avisos).toEqual([]);
  });

  it('Volver y las categorías no se dicen: no guardan frase ni versión fuerte', () => {
    expect(validarCambio(VOLVER, { etiqueta: 'Atrás', frase: 'Atrás, por favor', fuerte: 'x' }).cambio)
      .toEqual({ etiqueta: 'Atrás' });
  });
});

describe('personalización: aplicar', () => {
  it('cambia texto y dibujo, sin tocar el vocabulario original', () => {
    const antes = JSON.stringify(VOCABULARIO);
    const p = conCambio({}, claveDe('inicio', 'sed'), { etiqueta: 'Quiero tomar algo', icono: '🥤' });
    const v = aplicarPersonalizacion(p);
    expect(v.pantallas.inicio.celdas[4]).toMatchObject({ etiqueta: 'Quiero tomar algo', icono: '🥤', abre: 'sed' });
    expect(JSON.stringify(VOCABULARIO)).toBe(antes);
    expect(PANTALLAS.inicio.celdas[4].etiqueta).toBe('Tengo sed');
  });

  it('frase vacía: se dice la etiqueta; un emoji reemplaza la figura del cuerpo', () => {
    const p = conCambio({}, claveDe('dolor', dolorCabeza.id), { icono: '🤕' });
    const o = aplicarPersonalizacion(p).pantallas.dolor.celdas[4];
    expect(o.icono).toBe('🤕');
    expect(o.cuerpo).toBeUndefined();
    const enf = aplicarPersonalizacion({ 'todas:enfermera': { frase: '' } }).fijas.enfermera;
    expect(enf.frase).toBeUndefined();
  });

  it('las claves desconocidas no hacen nada; deshacer y volver a los originales', () => {
    expect(aplicarPersonalizacion({ 'inicio:nada': { etiqueta: 'X' }, 'dolor:sed': { etiqueta: 'X' } }))
      .toEqual(VOCABULARIO);
    const p = conCambio({}, 'inicio:sed', { etiqueta: 'X' });
    expect(conCambio(p, 'inicio:sed', null)).toEqual({});
    expect(aplicarPersonalizacion({})).toEqual(VOCABULARIO);
  });

  it('las fijas cambian en todas las vistas, con el mismo objeto', () => {
    const v = aplicarPersonalizacion(conCambio({}, claveDe('dolor', 'si'), { etiqueta: 'Sí, sí' }));
    for (const p of Object.values(v.pantallas)) expect(p.celdas[0]).toBe(v.fijas.si);
    expect(v.fijas.si.etiqueta).toBe('Sí, sí');
    expect(SI.etiqueta).toBe('Sí');
  });

  it('con todo cambiado siguen las invariantes: fila fija, Volver en su celda, ≤ 9, nada estructural cambia', () => {
    const p = todoCambiado();
    const v = aplicarPersonalizacion(p);
    for (const [id, pantalla] of Object.entries(v.pantallas) as [IdPantalla, typeof PANTALLAS.inicio][]) {
      const original = PANTALLAS[id];
      expect(pantalla.celdas.length).toBe(original.celdas.length);
      expect(pantalla.celdas.length).toBeLessThanOrEqual(9);
      pantalla.celdas.forEach((o, n) => {
        const b: Opcion = original.celdas[n];
        expect(o.id).toBe(b.id);
        expect([o.tipo, o.abre, o.urgente, o.confirmar, o.estilo, o.descansar, o.refuerzaA])
          .toEqual([b.tipo, b.abre, b.urgente, b.confirmar, b.estilo, b.descansar, b.refuerzaA]);
        expect(o.etiqueta).not.toBe(b.etiqueta);
        expect(o.icono).toBe('⭐');
      });
      if (id !== 'inicio' && id !== 'sino') expect(pantalla.celdas[CELDA_VOLVER]).toBe(v.fijas.volver);
    }
    expect(v.fijas.seguir.etiqueta).toBe('X seguir');
  });

  it('el tablero muestra y dice lo editado; la navegación sigue igual', () => {
    const p = conCambio({}, 'inicio:sed', { etiqueta: 'Quiero tomar algo', frase: 'Quiero tomar algo, por favor' });
    const ctx = { ...CTX, vocabulario: aplicarPersonalizacion(p) };
    const vista = armarVista(estadoInicial(), ctx);
    expect(vista.objetivos[4].etiqueta).toBe('Quiero tomar algo');
    const r = elegir(estadoInicial(), 'sed', 1000, ctx);
    expect(r.efectos[0]).toEqual({ tipo: 'decir', texto: 'Quiero tomar algo, por favor', urgente: false });
    expect(r.estado.vista).toEqual({ tipo: 'tablero', pantalla: 'sed' });
  });

  it('con fijas editadas, Sí confirma y Seguir vuelve a Inicio', () => {
    const v = aplicarPersonalizacion(todoCambiado());
    const ctx = { ...CTX, vocabulario: v };
    const confirmando = elegir(estadoInicial(), 'dolor', 1000, ctx).estado;
    expect(confirmando.vista.tipo).toBe('confirmar');
    const r = elegir(confirmando, 'si', 2000, ctx);
    expect(r.efectos[0]).toEqual({ tipo: 'decir', texto: 'Sí', urgente: false });
    expect(r.estado.vista).toEqual({ tipo: 'tablero', pantalla: 'dolor' });
    const descanso = { vista: { tipo: 'descanso' as const }, refuerzo: null };
    expect(armarVista(descanso, ctx).objetivos[3].etiqueta).toBe('X seguir');
    expect(elegir(descanso, SEGUIR.id, 1000, ctx).estado.vista).toEqual({ tipo: 'tablero', pantalla: 'inicio' });
  });
});

describe('personalización: leer lo guardado', () => {
  it('descarta lo inválido y lo desconocido', () => {
    expect(leerPersonalizacion(null)).toEqual({});
    expect(leerPersonalizacion([1])).toEqual({});
    expect(leerPersonalizacion({
      'inicio:sed': { etiqueta: 'Quiero tomar algo', abre: 'dolor', icono: 5 },
      'inicio:dolor': { etiqueta: '' },
      'inicio:nada': { etiqueta: 'X' },
      'todas:volver': { etiqueta: 'Atrás' },
    })).toEqual({ 'inicio:sed': { etiqueta: 'Quiero tomar algo' }, 'todas:volver': { etiqueta: 'Atrás' } });
  });
});
