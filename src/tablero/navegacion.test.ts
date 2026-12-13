import { describe, expect, it } from 'vitest';
import { ocupacion } from '../mirada/objetivo';
import {
  armarVista, elegir, estadoInicial, vencer,
  type Area, type ContextoNav, type Efecto, type EstadoNav, type Vista,
} from './navegacion';
import { ENFERMERA, NO, PANTALLAS, SEGUIR, SI, TEXTOS, URGENTE, type IdPantalla } from './vocabulario';

const CTX: ContextoNav = {
  confirmacion: 'despues', reforzar: true, genero: 'masculino', ventanaReforzarMs: 5000, plazoConfirmarMs: 15000,
};
const ANTES: ContextoNav = { ...CTX, confirmacion: 'antes' };
const SIN_CONFIRMAR: ContextoNav = { ...CTX, confirmacion: 'no' };
const FEMENINO: ContextoNav = { ...CTX, genero: 'femenino' };

const enPantalla = (pantalla: IdPantalla, refuerzo: EstadoNav['refuerzo'] = null): EstadoNav => ({
  vista: { tipo: 'tablero', pantalla },
  refuerzo,
});
const confirmando = (opcionId: string, desde: IdPantalla, yaDicha = true, hasta = 15000): EstadoNav => ({
  vista: { tipo: 'confirmar', opcionId, desde, yaDicha, hasta },
  refuerzo: null,
});
const DESCANSO: EstadoNav = { vista: { tipo: 'descanso' }, refuerzo: null };

const decir = (texto: string, urgente = false): Efecto => ({ tipo: 'decir', texto, urgente });
const MOSTRAR: Efecto = { tipo: 'mostrar' };
const REDIBUJAR: Efecto = { tipo: 'redibujar' };
const ERROR: Efecto = { tipo: 'error' };
const area = (fila: number, columna: number, filas = 1, columnas = 1): Area => ({ fila, columna, filas, columnas });

/** Elige en orden, cada 2 s, y junta lo que se dijo. Falla si una opción no está en la vista. */
function recorrer(ids: string[], ctx: ContextoNav = CTX, desde: EstadoNav = estadoInicial()) {
  let estado = desde;
  const dicho: string[] = [];
  ids.forEach((id, i) => {
    const r = elegir(estado, id, (i + 1) * 2000, ctx);
    expect(r.efectos, `"${id}" no está en la vista`).not.toEqual([]);
    estado = r.estado;
    for (const ef of r.efectos) if (ef.tipo === 'decir') dicho.push(ef.texto);
  });
  return { estado, dicho };
}

describe('navegación: reglas', () => {
  it('empieza en Inicio sin refuerzo', () => {
    expect(estadoInicial()).toEqual({ vista: { tipo: 'tablero', pantalla: 'inicio' }, refuerzo: null });
  });

  it('N1: una frase sin "abre" se dice, ofrece su versión fuerte y no cambia de vista', () => {
    const r = elegir(enPantalla('dolor'), 'dolor-cabeza', 1000, CTX);
    expect(r.efectos).toEqual([decir('Me duele la cabeza'), REDIBUJAR]);
    expect(r.estado).toEqual(enPantalla('dolor', { opcionId: 'dolor-cabeza', hasta: 6000 }));
  });

  it('N1: sin versión fuerte, o con reforzar apagado, solo se dice', () => {
    expect(elegir(enPantalla('sed'), 'sed-agua', 1000, CTX)).toEqual({
      estado: enPantalla('sed'),
      efectos: [decir('Quiero agua')],
    });
    expect(elegir(enPantalla('dolor'), 'dolor-cabeza', 1000, { ...CTX, reforzar: false })).toEqual({
      estado: enPantalla('dolor'),
      efectos: [decir('Me duele la cabeza')],
    });
  });

  it('N2: mirar de nuevo dentro de la ventana dice la versión fuerte, sin navegar', () => {
    const e = elegir(enPantalla('dolor'), 'dolor-cabeza', 1000, CTX).estado;
    const r = elegir(e, 'dolor-cabeza', 5999, CTX);
    expect(r.efectos).toEqual([decir('Me duele mucho la cabeza'), REDIBUJAR]);
    expect(r.estado).toEqual(enPantalla('dolor'));
  });

  it('N2: la versión fuerte lleva el "urgente" de la opción', () => {
    const e = elegir(enPantalla('dolor'), 'dolor-pecho', 1000, CTX).estado;
    expect(elegir(e, 'dolor-pecho', 2000, CTX).efectos).toEqual([decir('Me duele mucho el pecho', true), REDIBUJAR]);
  });

  it('N2: pasada la ventana vuelve a decir la frase normal', () => {
    const e = elegir(enPantalla('dolor'), 'dolor-cabeza', 1000, CTX).estado;
    const r = elegir(e, 'dolor-cabeza', 6000, CTX);
    expect(r.efectos).toEqual([decir('Me duele la cabeza'), REDIBUJAR]);
    expect(r.estado.refuerzo).toEqual({ opcionId: 'dolor-cabeza', hasta: 11000 });
  });

  it('N3: otra elección en la misma vista borra el refuerzo y redibuja', () => {
    const conRefuerzo = enPantalla('sed', { opcionId: 'sed-boca', hasta: 6000 });
    expect(elegir(conRefuerzo, 'sed-agua', 2000, CTX)).toEqual({
      estado: enPantalla('sed'),
      efectos: [decir('Quiero agua'), REDIBUJAR],
    });
    expect(elegir(conRefuerzo, 'si', 2000, CTX)).toEqual({
      estado: enPantalla('sed', { opcionId: 'si', hasta: 7000 }),
      efectos: [decir('Sí'), REDIBUJAR],
    });
  });

  it('N3: al cambiar de vista el refuerzo se borra y alcanza con mostrar', () => {
    const conRefuerzo = enPantalla('sed', { opcionId: 'sed-boca', hasta: 6000 });
    expect(elegir(conRefuerzo, 'volver', 2000, CTX)).toEqual({ estado: { ...enPantalla('inicio'), ultima: 'sed' }, efectos: [MOSTRAR] });
  });

  it('N4: una categoría abre su pantalla sin decir nada', () => {
    expect(elegir(estadoInicial(), 'necesito', 1000, CTX)).toEqual({ estado: enPantalla('necesito'), efectos: [MOSTRAR] });
  });

  it('N5: Volver vuelve a Inicio sin decir nada (y recuerda de dónde vino)', () => {
    expect(elegir(enPantalla('necesito'), 'volver', 1000, CTX)).toEqual({
      estado: { ...enPantalla('inicio'), ultima: 'necesito' }, efectos: [MOSTRAR],
    });
  });

  it('N5b: Volver en Inicio vuelve a la última subpantalla; sin ninguna, vuelve a mostrar Inicio', () => {
    expect(elegir(estadoInicial(), 'volver', 1000, CTX)).toEqual({ estado: enPantalla('inicio'), efectos: [MOSTRAR] });
    const r = recorrer(['siento', 'volver', 'volver']);
    expect(r.estado.vista).toEqual({ tipo: 'tablero', pantalla: 'siento' });
    // Una confirmación que vino de una subpantalla cuenta como esa subpantalla.
    const conf = elegir(confirmando('enfermera', 'gracias'), 'volver', 2000, CTX).estado;
    expect(conf.vista).toEqual({ tipo: 'tablero', pantalla: 'gracias' });
    // Seguir (descanso) va siempre a Inicio, aunque haya una última.
    expect(elegir({ ...DESCANSO, ultima: 'sed' }, SEGUIR.id, 1000, CTX).estado.vista).toEqual({ tipo: 'tablero', pantalla: 'inicio' });
  });

  it('N5c: «Responder…» está en Necesito; su Volver vuelve a Necesito y de ahí a Inicio', () => {
    const r = recorrer(['necesito', 'responder', 'ruido', 'volver']);
    expect(r.dicho).toEqual(['Hay mucho ruido']);
    expect(r.estado.vista).toEqual({ tipo: 'tablero', pantalla: 'necesito' });
    const enInicio = recorrer(['volver'], CTX, r.estado).estado;
    expect(enInicio).toEqual({ ...enPantalla('inicio'), ultima: 'necesito' });
    expect(recorrer(['volver'], CTX, enInicio).estado.vista).toEqual({ tipo: 'tablero', pantalla: 'necesito' });
  });

  it('N6: una frase que abre una pantalla y no se confirma se dice y abre la pantalla', () => {
    expect(elegir(estadoInicial(), 'gracias', 1000, CTX)).toEqual({
      estado: enPantalla('gracias'),
      efectos: [decir('Gracias'), MOSTRAR],
    });
    expect(elegir(estadoInicial(), 'dolor', 1000, SIN_CONFIRMAR)).toEqual({
      estado: enPantalla('dolor'),
      efectos: [decir('Tengo dolor'), MOSTRAR],
    });
    expect(elegir(estadoInicial(), 'enfermera', 1000, SIN_CONFIRMAR)).toEqual({
      estado: enPantalla('enfermera'),
      efectos: [decir('Llamen a la enfermera, por favor', true), MOSTRAR],
    });
  });

  it('N7: con confirmación "después", se dice y se pregunta', () => {
    expect(elegir(estadoInicial(), 'dolor', 1000, CTX)).toEqual({
      estado: confirmando('dolor', 'inicio', true, 16000),
      efectos: [decir('Tengo dolor'), MOSTRAR],
    });
  });

  it('N7: lo urgente se dice ya aunque la confirmación sea "antes"', () => {
    expect(elegir(enPantalla('sed'), 'enfermera', 1000, ANTES)).toEqual({
      estado: confirmando('enfermera', 'sed', true, 16000),
      efectos: [decir('Llamen a la enfermera, por favor', true), MOSTRAR],
    });
  });

  it('N8: con confirmación "antes" y sin urgencia, no se dice nada todavía', () => {
    expect(elegir(estadoInicial(), 'dolor', 1000, ANTES)).toEqual({
      estado: confirmando('dolor', 'inicio', false, 16000),
      efectos: [MOSTRAR],
    });
  });

  it('N9: Sí en la confirmación dice "Sí" (o la frase, si no se había dicho) y va al destino', () => {
    expect(elegir(confirmando('dolor', 'inicio', true), 'si', 2000, CTX)).toEqual({
      estado: enPantalla('dolor'),
      efectos: [decir('Sí'), MOSTRAR],
    });
    expect(elegir(confirmando('dolor', 'inicio', false), 'si', 2000, ANTES)).toEqual({
      estado: enPantalla('dolor'),
      efectos: [decir('Tengo dolor'), MOSTRAR],
    });
    expect(elegir(confirmando('enfermera', 'sed', true), 'si', 2000, CTX).estado).toEqual(enPantalla('enfermera'));
  });

  it('N10: No en la confirmación dice "No, me equivoqué" si ya se dijo, marca error y vuelve', () => {
    expect(elegir(confirmando('dolor', 'inicio', true), 'no', 2000, CTX)).toEqual({
      estado: enPantalla('inicio'),
      efectos: [decir('No, me equivoqué'), ERROR, MOSTRAR],
    });
    expect(elegir(confirmando('dolor', 'inicio', false), 'no', 2000, ANTES)).toEqual({
      estado: enPantalla('inicio'),
      efectos: [ERROR, MOSTRAR],
    });
    expect(elegir(confirmando('enfermera', 'sed', true), 'no', 2000, CTX).estado).toEqual(enPantalla('sed'));
  });

  it('N11: al confirmar la enfermera, "¡Es urgente!" se dice ya y abre la pantalla de la enfermera', () => {
    expect(elegir(confirmando('enfermera', 'sed'), 'urgente', 2000, CTX)).toEqual({
      estado: enPantalla('enfermera'),
      efectos: [decir('¡Es urgente! Vengan rápido, por favor', true), MOSTRAR],
    });
  });

  it('N11: al confirmar otra cosa, la enfermera se dice ya y pide su propia confirmación', () => {
    expect(elegir(confirmando('dolor', 'necesito'), 'enfermera', 2000, CTX)).toEqual({
      estado: confirmando('enfermera', 'necesito', true, 17000),
      efectos: [decir('Llamen a la enfermera, por favor', true), MOSTRAR],
    });
  });

  it('N12: la confirmación vencida vuelve en silencio a la pantalla de origen', () => {
    const e = confirmando('enfermera', 'sed', true, 16000);
    expect(vencer(e, 15999)).toEqual({ estado: e, efectos: [] });
    expect(vencer(e, 16000)).toEqual({ estado: enPantalla('sed'), efectos: [MOSTRAR] });
  });

  it('N13: el refuerzo vencido se borra y la etiqueta vuelve a la normal', () => {
    const e = enPantalla('dolor', { opcionId: 'dolor-cabeza', hasta: 6000 });
    expect(vencer(e, 5999)).toEqual({ estado: e, efectos: [] });
    expect(vencer(e, 6000)).toEqual({ estado: enPantalla('dolor'), efectos: [REDIBUJAR] });
    const quieto = estadoInicial();
    expect(vencer(quieto, 99999).estado).toBe(quieto);
  });

  it('N14: "Quiero descansar" se dice y entra al descanso', () => {
    expect(elegir(enPantalla('siento'), 'descansar', 1000, CTX)).toEqual({
      estado: DESCANSO,
      efectos: [decir('Quiero descansar'), MOSTRAR],
    });
  });

  it('N14: en descanso, Seguir vuelve a Inicio y Sí o No se dicen sin refuerzo ni cambio de vista', () => {
    expect(elegir(DESCANSO, 'seguir', 1000, CTX)).toEqual({ estado: enPantalla('inicio'), efectos: [MOSTRAR] });
    expect(elegir(DESCANSO, 'si', 1000, CTX)).toEqual({ estado: DESCANSO, efectos: [decir('Sí')] });
    expect(elegir(DESCANSO, 'no', 1000, CTX)).toEqual({ estado: DESCANSO, efectos: [decir('No')] });
  });

  it('N14: en descanso, la enfermera se dice y pide confirmación desde Inicio', () => {
    expect(elegir(DESCANSO, 'enfermera', 1000, CTX)).toEqual({
      estado: confirmando('enfermera', 'inicio', true, 16000),
      efectos: [decir('Llamen a la enfermera, por favor', true), MOSTRAR],
    });
    // Sin confirmación, abre la pantalla de la enfermera como desde cualquier tablero.
    expect(elegir(DESCANSO, 'enfermera', 1000, SIN_CONFIRMAR).estado).toEqual(enPantalla('enfermera'));
  });

  it('N15: un id que no está en la vista actual no cambia nada ni produce efectos', () => {
    const conRefuerzo = enPantalla('dolor', { opcionId: 'dolor-cabeza', hasta: 6000 });
    const casos: [EstadoNav, string][] = [
      [estadoInicial(), 'dolor-cabeza'],
      [estadoInicial(), 'no-existe'],
      [estadoInicial(), 'seguir'],
      [conRefuerzo, 'sed-agua'],
      [confirmando('dolor', 'inicio'), 'urgente'],
      [confirmando('enfermera', 'inicio'), 'enfermera'],
      [DESCANSO, 'dolor'],
      [DESCANSO, 'urgente'],
    ];
    for (const [e, id] of casos) {
      const r = elegir(e, id, 2000, CTX);
      expect(r.estado).toBe(e);
      expect(r.efectos).toEqual([]);
    }
  });

  it('N17: Volver en la confirmación vuelve en silencio a la pantalla de origen, como al vencer', () => {
    expect(elegir(confirmando('dolor', 'inicio'), 'volver', 2000, CTX)).toEqual({ estado: enPantalla('inicio'), efectos: [MOSTRAR] });
    expect(elegir(confirmando('enfermera', 'necesito'), 'volver', 2000, CTX)).toEqual({
      estado: enPantalla('necesito'),
      efectos: [MOSTRAR],
    });
  });

  it('N18: toda vista, salvo el propio Inicio, tiene un Volver o un Inicio, como mucho 9 objetivos y el centro libre fuera de los tableros', () => {
    const pantallas = Object.keys(PANTALLAS) as IdPantalla[];
    const vistas: EstadoNav[] = [
      ...pantallas.filter((p) => p !== 'inicio').map((p) => enPantalla(p)),
      ...pantallas.flatMap((p) => [confirmando('dolor', p), confirmando('enfermera', p)]),
      DESCANSO,
    ];
    for (const e of vistas) {
      const v = armarVista(e, CTX);
      expect(v.objetivos.some((o) => o.clase === 'volver'), JSON.stringify(e.vista)).toBe(true);
      expect(v.objetivos.length).toBeLessThanOrEqual(9);
      const centro = ocupacion(v.objetivos.map((o) => o.area))[4];
      if (e.vista.tipo !== 'tablero' || e.vista.pantalla === 'sino') expect(centro, JSON.stringify(e.vista)).toBeNull();
    }
  });

  it('N16: etiquetas y frases según el género', () => {
    const e = elegir(enPantalla('siento'), 'cansado', 1000, FEMENINO);
    expect(e.efectos).toEqual([decir('Estoy cansada'), REDIBUJAR]);
    expect(armarVista(e.estado, FEMENINO).objetivos[4].etiqueta).toBe('Estoy muy cansada');
    expect(elegir(e.estado, 'cansado', 2000, FEMENINO).efectos).toEqual([decir('Estoy muy cansada'), REDIBUJAR]);
    expect(armarVista(enPantalla('siento'), FEMENINO).objetivos[4].etiqueta).toBe('Estoy cansada');
    expect(armarVista(enPantalla('siento'), CTX).objetivos[4].etiqueta).toBe('Estoy cansado');
  });

  it('N16: "urgente" solo en lo urgente; "Sí" y "No, me equivoqué" nunca', () => {
    const urgenciaDe = (r: { efectos: Efecto[] }) => r.efectos.flatMap((ef) => (ef.tipo === 'decir' ? [ef.urgente] : []));
    expect(urgenciaDe(elegir(enPantalla('dolor'), 'dolor-pecho', 1000, CTX))).toEqual([true]);
    expect(urgenciaDe(elegir(enPantalla('enfermera'), 'enf-aire', 1000, CTX))).toEqual([true]);
    expect(urgenciaDe(elegir(enPantalla('enfermera'), 'urgente', 1000, CTX))).toEqual([true]);
    expect(urgenciaDe(elegir(estadoInicial(), 'enfermera', 1000, CTX))).toEqual([true]);
    expect(urgenciaDe(elegir(estadoInicial(), 'dolor', 1000, CTX))).toEqual([false]);
    expect(urgenciaDe(elegir(estadoInicial(), 'si', 1000, CTX))).toEqual([false]);
    expect(urgenciaDe(elegir(confirmando('enfermera', 'inicio'), 'si', 1000, CTX))).toEqual([false]);
    expect(urgenciaDe(elegir(confirmando('enfermera', 'inicio'), 'no', 1000, CTX))).toEqual([false]);
  });
});

describe('navegación: vistas armadas', () => {
  it('V1: el tablero tiene 9 objetivos en el orden de las celdas, cada uno en su celda, con mirada normal', () => {
    const v = armarVista(estadoInicial(), CTX);
    expect(v.titulo).toBe('Inicio');
    expect(v.tono).toBe('normal');
    expect(v.texto).toBeNull();
    expect(v.objetivos.map((o) => o.id)).toEqual(
      ['si', 'enfermera', 'no', 'dolor', 'sed', 'necesito', 'siento', 'gracias', 'volver'],
    );
    expect(v.objetivos.map((o) => o.clase)).toEqual(
      ['si', 'urgente', 'no', 'frase', 'frase', 'categoria', 'categoria', 'frase', 'volver'],
    );
    v.objetivos.forEach((o, n) => {
      expect(o.area).toEqual(area(Math.floor(n / 3), n % 3));
      expect(o.mirada).toBe('normal');
    });
    expect(v.objetivos[1].etiqueta).toBe('Llamen a la enfermera');
    expect(v.objetivos[5].etiqueta).toBe('Necesito…');
  });

  it('V1: en una subpantalla, Volver tiene su clase y lo urgente la suya', () => {
    const v = armarVista(enPantalla('dolor'), CTX);
    expect(v.titulo).toBe('¿Dónde te duele?');
    expect(v.objetivos[6]).toMatchObject({ id: 'volver', etiqueta: 'Volver', clase: 'volver' });
    expect(v.objetivos[8]).toMatchObject({ id: 'dolor-pecho', clase: 'urgente' });
    expect(v.objetivos[3]).toMatchObject({ id: 'dolor-mucho', clase: 'frase' });
  });

  it('V1: la opción con refuerzo activo muestra su versión fuerte', () => {
    const v = armarVista(enPantalla('dolor', { opcionId: 'dolor-cabeza', hasta: 6000 }), CTX);
    expect(v.objetivos.map((o) => o.etiqueta)).toEqual([
      'Sí', 'Llamen a la enfermera', 'No',
      'Me duele mucho', 'Me duele mucho la cabeza', 'Me duele la espalda',
      'Volver', 'Me duele la panza', 'Me duele el pecho',
    ]);
  });

  it('V2: la confirmación pone Sí y No en columnas, la enfermera arriba al medio, la frase en el centro y Volver abajo', () => {
    const v = armarVista(confirmando('dolor', 'inicio', true), CTX);
    expect(v.titulo).toBe(TEXTOS.confirmarDespues);
    expect(v.tono).toBe('normal');
    expect(v.objetivos).toEqual([
      { id: 'si', etiqueta: 'Sí', clase: 'si', area: area(0, 0, 3), mirada: 'normal', icono: SI.icono, flecha: false },
      {
        id: 'enfermera', etiqueta: 'Llamen a la enfermera', clase: 'urgente', area: area(0, 1), mirada: 'normal',
        icono: ENFERMERA.icono, flecha: true,
      },
      { id: 'no', etiqueta: 'No', clase: 'no', area: area(0, 2, 3), mirada: 'normal', icono: NO.icono, flecha: false },
      { id: 'volver', etiqueta: 'Volver', clase: 'volver', area: area(2, 1), mirada: 'normal', icono: '←', flecha: false },
    ]);
    expect(v.texto).toEqual({ principal: 'Tengo dolor', area: area(1, 1) });
    expect(v.texto).not.toHaveProperty('ayuda');
  });

  it('V2: al confirmar la enfermera, arriba al medio va "¡Es urgente!"; "antes" pregunta "¿Lo digo?"', () => {
    const v = armarVista(confirmando('enfermera', 'sed', true), CTX);
    expect(v.objetivos[1]).toMatchObject({ id: 'urgente', etiqueta: '¡Es urgente!', clase: 'urgente', area: area(0, 1) });
    expect(v.texto?.principal).toBe('Llamen a la enfermera');
    expect(armarVista(confirmando('dolor', 'inicio', false), ANTES).titulo).toBe(TEXTOS.confirmarAntes);
  });

  it('V3: el descanso tiene la fila fija e Inicio abajo a la izquierda, todos con mirada larga y tono apagado', () => {
    const v = armarVista(DESCANSO, CTX);
    expect(v.titulo).toBe(TEXTOS.descanso);
    expect(v.tono).toBe('descanso');
    expect(v.texto).toBeNull();
    expect(v.objetivos).toEqual([
      { id: 'si', etiqueta: 'Sí', clase: 'si', area: area(0, 0), mirada: 'larga', icono: SI.icono, flecha: false },
      {
        id: 'enfermera', etiqueta: 'Llamen a la enfermera', clase: 'urgente', area: area(0, 1), mirada: 'larga',
        icono: ENFERMERA.icono, flecha: true,
      },
      { id: 'no', etiqueta: 'No', clase: 'no', area: area(0, 2), mirada: 'larga', icono: NO.icono, flecha: false },
      { id: 'seguir', etiqueta: 'Inicio', clase: 'volver', area: area(2, 0), mirada: 'larga', icono: '🏠', flecha: false },
    ]);
  });

  it('V4: cada objetivo lleva el pictograma de su opción y flecha si abre otra pantalla', () => {
    const inicio = armarVista(estadoInicial(), CTX);
    expect(inicio.objetivos.map((o) => o.icono)).toEqual(PANTALLAS.inicio.celdas.map((o) => o.icono));
    // Abren otra pantalla: la enfermera, las frases con "abre" y las categorías.
    expect(inicio.objetivos.filter((o) => o.flecha).map((o) => o.id)).toEqual(
      ['enfermera', 'dolor', 'sed', 'necesito', 'siento', 'gracias'],
    );
    const dolor = armarVista(enPantalla('dolor'), CTX);
    expect(dolor.objetivos.filter((o) => o.flecha).map((o) => o.id)).toEqual(['enfermera']);
    expect(dolor.objetivos[4]).toMatchObject({ id: 'dolor-cabeza', cuerpo: 'cabeza' });
    expect(dolor.objetivos[4]).not.toHaveProperty('icono');
    expect(dolor.objetivos[6]).toMatchObject({ id: 'volver', icono: '←', flecha: false });
    // En la pantalla de la enfermera, "¡Es urgente!" no abre nada.
    expect(armarVista(enPantalla('enfermera'), CTX).objetivos[1]).toMatchObject({ id: 'urgente', icono: URGENTE.icono, flecha: false });
  });

  it('V4: con el refuerzo cambia la etiqueta pero no el pictograma', () => {
    const normal = armarVista(enPantalla('dolor'), CTX).objetivos[4];
    const reforzada = armarVista(enPantalla('dolor', { opcionId: 'dolor-cabeza', hasta: 6000 }), CTX).objetivos[4];
    expect(reforzada.etiqueta).toBe('Me duele mucho la cabeza');
    expect(reforzada).toEqual({ ...normal, etiqueta: 'Me duele mucho la cabeza' });
    const si = armarVista(enPantalla('sed', { opcionId: 'si', hasta: 6000 }), CTX).objetivos[0];
    expect(si).toMatchObject({ etiqueta: '¡Sí, seguro!', icono: SI.icono });
  });

  it('V4: los pictogramas nunca se dicen', () => {
    const pictos = new Set(Object.values(PANTALLAS).flatMap((p) => p.celdas.map((o) => o.icono)).filter(Boolean));
    const dicho = [
      ...recorrer(['dolor', 'si', 'dolor-mucho', 'dolor-mucho', 'volver', 'gracias', 'gracias-muchas']).dicho,
      ...recorrer(['enfermera', 'urgente', 'enf-aire']).dicho,
    ];
    for (const texto of dicho) for (const p of pictos) expect(texto).not.toContain(p);
  });
});

describe('navegación: recorridos', () => {
  it('Inicio → Tengo dolor → Sí → dolor → Me duele mucho → otra vez → "Me duele muchísimo"', () => {
    const { estado, dicho } = recorrer(['dolor', 'si', 'dolor-mucho', 'dolor-mucho']);
    expect(dicho).toEqual(['Tengo dolor', 'Sí', 'Me duele mucho', 'Me duele muchísimo']);
    expect(estado).toEqual(enPantalla('dolor'));
  });

  it('la enfermera desde una subpantalla: se dice ya y en la confirmación aparece "¡Es urgente!"', () => {
    const { estado, dicho } = recorrer(['necesito', 'enfermera']);
    expect(dicho).toEqual(['Llamen a la enfermera, por favor']);
    expect(estado.vista).toMatchObject({ tipo: 'confirmar', opcionId: 'enfermera', desde: 'necesito' });
    expect(armarVista(estado, CTX).objetivos.map((o) => o.id)).toEqual(['si', 'urgente', 'no', 'volver']);
    const urgente = recorrer(['urgente'], CTX, estado);
    expect(urgente.dicho).toEqual(['¡Es urgente! Vengan rápido, por favor']);
    expect(urgente.estado).toEqual(enPantalla('enfermera'));
  });

  it('Gracias → misma celda → "Muchísimas gracias"', () => {
    const celdaGracias = armarVista(estadoInicial(), CTX).objetivos.findIndex((o) => o.id === 'gracias');
    const { estado, dicho } = recorrer(['gracias']);
    expect(armarVista(estado, CTX).objetivos[celdaGracias].id).toBe('gracias-muchas');
    expect(recorrer(['gracias-muchas'], CTX, estado).dicho).toEqual(['Muchísimas gracias']);
    expect(dicho).toEqual(['Gracias']);
  });

  it('los tres modos de confirmación', () => {
    expect(recorrer(['dolor', 'si']).dicho).toEqual(['Tengo dolor', 'Sí']);
    expect(recorrer(['dolor', 'no']).dicho).toEqual(['Tengo dolor', 'No, me equivoqué']);
    expect(recorrer(['dolor', 'si'], ANTES).dicho).toEqual(['Tengo dolor']);
    expect(recorrer(['dolor', 'no'], ANTES)).toEqual({ estado: enPantalla('inicio'), dicho: [] });
    expect(recorrer(['dolor', 'dolor-cabeza'], SIN_CONFIRMAR).dicho).toEqual(['Tengo dolor', 'Me duele la cabeza']);
  });

  it('la confirmación sin respuesta vence a los 15 s y vuelve sin decir nada', () => {
    const { estado } = recorrer(['necesito', 'enfermera']);
    expect(vencer(estado, 4000 + 15000)).toEqual({ estado: enPantalla('necesito'), efectos: [MOSTRAR] });
  });

  it('género femenino: "Estoy cansada" y reforzado "Estoy muy cansada"', () => {
    expect(recorrer(['siento', 'cansado', 'cansado'], FEMENINO).dicho).toEqual(['Estoy cansada', 'Estoy muy cansada']);
  });

  it('Me siento… → Quiero descansar → Seguir vuelve a Inicio', () => {
    const { estado, dicho } = recorrer(['siento', 'descansar', 'seguir']);
    expect(dicho).toEqual(['Quiero descansar']);
    expect(estado).toEqual(enPantalla('inicio'));
  });
});

describe('navegación: «Solo Sí / No»', () => {
  const SINO = estadoInicial('sino');
  const enfermeraDicha = decir('Llamen a la enfermera, por favor', true);

  it('empieza en «Solo Sí / No» si así se pide; si no, en Inicio', () => {
    expect(SINO).toEqual({ vista: { tipo: 'tablero', pantalla: 'sino' }, refuerzo: null });
    expect(estadoInicial('inicio')).toEqual(estadoInicial());
  });

  it('SN1: Sí a la izquierda, la enfermera arriba al medio, No a la derecha y Volver abajo; centro libre; sin flechas', () => {
    const v = armarVista(SINO, CTX);
    expect(v.titulo).toBe('Sí o No');
    expect(v.tono).toBe('normal');
    expect(v.texto).toBeNull();
    expect(v.objetivos).toEqual([
      { id: 'si', etiqueta: 'Sí', clase: 'si', area: area(0, 0, 3), mirada: 'normal', icono: SI.icono, flecha: false },
      {
        id: 'enfermera', etiqueta: 'Llamen a la enfermera', clase: 'urgente', area: area(0, 1), mirada: 'normal',
        icono: ENFERMERA.icono, flecha: false,
      },
      { id: 'no', etiqueta: 'No', clase: 'no', area: area(0, 2, 3), mirada: 'normal', icono: NO.icono, flecha: false },
      { id: 'volver', etiqueta: 'Volver', clase: 'volver', area: area(2, 1), mirada: 'normal', icono: '←', flecha: false },
    ]);
    const ocupadas = ocupacion(v.objetivos.map((o) => o.area));
    expect(ocupadas).toEqual([0, 1, 2, 0, null, 2, 0, 3, 2]);
    expect(ocupadas.flatMap((o, n) => (o === null ? [n] : []))).toEqual([4]);
  });

  it('SN2: Sí dice «Sí» y se queda; mirar de nuevo dentro de la ventana dice «¡Sí, seguro!»', () => {
    const r = elegir(SINO, 'si', 1000, CTX);
    expect(r.efectos).toEqual([decir('Sí'), REDIBUJAR]);
    expect(r.estado).toEqual(enPantalla('sino', { opcionId: 'si', hasta: 6000 }));
    expect(armarVista(r.estado, CTX).objetivos[0].etiqueta).toBe('¡Sí, seguro!');
    expect(elegir(r.estado, 'si', 3000, CTX)).toEqual({ estado: SINO, efectos: [decir('¡Sí, seguro!'), REDIBUJAR] });
    expect(elegir(SINO, 'no', 1000, CTX)).toEqual({
      estado: enPantalla('sino', { opcionId: 'no', hasta: 6000 }),
      efectos: [decir('No'), REDIBUJAR],
    });
  });

  it('SN3: la enfermera se dice ya y pide confirmación desde «Solo Sí / No», sin flechas', () => {
    const r = elegir(SINO, 'enfermera', 1000, CTX);
    expect(r).toEqual({ estado: confirmando('enfermera', 'sino', true, 16000), efectos: [enfermeraDicha, MOSTRAR] });
    expect(armarVista(r.estado, CTX).objetivos.map((o) => [o.id, o.flecha])).toEqual([
      ['si', false], ['urgente', false], ['no', false], ['volver', false],
    ]);
  });

  it('SN-V: Volver en «Solo Sí / No» la vuelve a mostrar; en su confirmación vuelve en silencio', () => {
    const conRefuerzo = enPantalla('sino', { opcionId: 'si', hasta: 6000 });
    expect(elegir(conRefuerzo, 'volver', 2000, CTX)).toEqual({ estado: SINO, efectos: [MOSTRAR] });
    expect(elegir(confirmando('enfermera', 'sino'), 'volver', 2000, CTX)).toEqual({ estado: SINO, efectos: [MOSTRAR] });
  });

  it('SN4: enfermera, confirmar después, Sí: vuelve a «Solo Sí / No», no a la pantalla de la enfermera', () => {
    expect(elegir(confirmando('enfermera', 'sino'), 'si', 2000, CTX)).toEqual({ estado: SINO, efectos: [decir('Sí'), MOSTRAR] });
    const { estado, dicho } = recorrer(['enfermera', 'si'], CTX, SINO);
    expect(estado).toEqual(SINO);
    expect(dicho).toEqual(['Llamen a la enfermera, por favor', 'Sí']);
  });

  it('SN5: enfermera, No: dice «No, me equivoqué», marca error y vuelve a «Solo Sí / No»', () => {
    expect(elegir(confirmando('enfermera', 'sino'), 'no', 2000, CTX)).toEqual({
      estado: SINO,
      efectos: [decir('No, me equivoqué'), ERROR, MOSTRAR],
    });
  });

  it('SN6: «¡Es urgente!» en la confirmación se dice ya y vuelve a «Solo Sí / No»', () => {
    expect(elegir(confirmando('enfermera', 'sino'), 'urgente', 2000, CTX)).toEqual({
      estado: SINO,
      efectos: [decir('¡Es urgente! Vengan rápido, por favor', true), MOSTRAR],
    });
  });

  it('SN7: la confirmación vencida vuelve en silencio a «Solo Sí / No»', () => {
    const e = confirmando('enfermera', 'sino', true, 16000);
    expect(vencer(e, 15999)).toEqual({ estado: e, efectos: [] });
    expect(vencer(e, 16000)).toEqual({ estado: SINO, efectos: [MOSTRAR] });
  });

  it('SN8: con «no pedir», la enfermera se dice y se queda en «Solo Sí / No»', () => {
    expect(elegir(SINO, 'enfermera', 1000, SIN_CONFIRMAR)).toEqual({ estado: SINO, efectos: [enfermeraDicha] });
    const conRefuerzo = enPantalla('sino', { opcionId: 'si', hasta: 6000 });
    expect(elegir(conRefuerzo, 'enfermera', 2000, SIN_CONFIRMAR)).toEqual({ estado: SINO, efectos: [enfermeraDicha, REDIBUJAR] });
  });

  it('SN9: lo que no está en la vista no hace nada', () => {
    for (const id of ['dolor', 'seguir', 'urgente', 'no-existe']) {
      const r = elegir(SINO, id, 1000, CTX);
      expect(r.estado).toBe(SINO);
      expect(r.efectos).toEqual([]);
    }
  });

  /** Todos los ids del vocabulario (también Seguir), para probar cada opción en cada vista. */
  const TODOS_LOS_IDS = [...new Set([...Object.values(PANTALLAS).flatMap((p) => p.celdas.map((o) => o.id)), SEGUIR.id])];
  /** Los 3 modos de confirmación × reforzar sí o no. */
  const MODOS: ContextoNav[] = (['despues', 'antes', 'no'] as const).flatMap((confirmacion) =>
    [true, false].map((reforzar) => ({ ...CTX, confirmacion, reforzar })),
  );

  /** Las vistas a las que se llega eligiendo cualquier cosa (a los 1 s o mucho después) y dejando vencer. */
  function vistasAlcanzables(desde: EstadoNav, ctx: ContextoNav): Vista[] {
    const vistos = new Map<string, EstadoNav>();
    const pendientes = [desde];
    while (pendientes.length) {
      const e = pendientes.pop() as EstadoNav;
      const clave = JSON.stringify(e);
      if (vistos.has(clave)) continue;
      vistos.set(clave, e);
      for (const id of TODOS_LOS_IDS) {
        for (const ahora of [1000, 1e9]) pendientes.push(elegir(e, id, ahora, ctx).estado);
      }
      pendientes.push(vencer(e, 2e9).estado);
    }
    return [...vistos.values()].map((e) => e.vista);
  }
  const deSoloSiNo = (v: Vista) =>
    (v.tipo === 'tablero' && v.pantalla === 'sino') || (v.tipo === 'confirmar' && v.desde === 'sino');

  it('SN10: recorrido exhaustivo: desde «Solo Sí / No» solo se llega a «Solo Sí / No» y a confirmar desde ahí', () => {
    for (const ctx of MODOS) {
      const vistas = vistasAlcanzables(SINO, ctx);
      for (const v of vistas) expect(deSoloSiNo(v), `${ctx.confirmacion}/${ctx.reforzar}: ${JSON.stringify(v)}`).toBe(true);
      expect(vistas.some((v) => v.tipo === 'confirmar')).toBe(ctx.confirmacion !== 'no');
    }
  });

  it('SN11: nunca cambia solo de disposición: desde Inicio nunca se llega a «Solo Sí / No»', () => {
    for (const ctx of MODOS) {
      const vistas = vistasAlcanzables(estadoInicial(), ctx);
      expect(vistas.some((v) => v.tipo === 'descanso')).toBe(true);
      for (const v of vistas) expect(deSoloSiNo(v), JSON.stringify(v)).toBe(false);
    }
  });
});
