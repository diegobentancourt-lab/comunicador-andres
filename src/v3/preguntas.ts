// Versión 3: todo se elige con preguntas de sí o no. Cada pantalla es una sola
// pregunta; Sí entra (o dice la frase), No pasa a la siguiente pregunta de la
// misma lista. La navegación es un reductor puro: recibe el estado y una
// acción, devuelve el estado nuevo y lo que hay que decir en voz alta.
// Las frases y los dibujos salen del vocabulario de la versión 2.
// Solo emoji de Unicode 12 o anterior (la Mac vieja no dibuja los más nuevos).

import type { ZonaCuerpo } from '../tablero/vocabulario';

export interface Pregunta {
  id: string;
  /** Lo que se ve y se dice en la pantalla, por ejemplo '¿Te duele algo?'. */
  texto: string;
  icono?: string;
  cuerpo?: ZonaCuerpo;
  /** Lo que se dice al contestar Sí, si la pregunta no tiene hijos. */
  frase?: string;
  hijos?: readonly Pregunta[];
  /** La frase corta la voz y se dice ya. */
  urgente?: boolean;
  /** Sí abre el modo «Contestá con Sí o No». */
  abreResponder?: boolean;
}

export type Accion = 'si' | 'no' | 'volver' | 'enfermera';
export type Modo = 'preguntas' | 'responder' | 'dicho' | 'fin' | 'urgente';

export interface Nivel {
  lista: readonly Pregunta[];
  indice: number;
}

export interface Dicho {
  texto: string;
  urgente: boolean;
}

export interface EstadoPreguntas {
  /** La lista de cada nivel, de la raíz a la actual, con la pregunta que se ve en cada una. */
  pila: readonly Nivel[];
  modo: Modo;
  /** La última frase dicha (para «¿Lo digo otra vez?»). */
  ultimaFrase?: Dicho;
  /** En modo urgente: adónde se vuelve. */
  vuelveA?: Modo;
}

export interface Pantalla {
  texto: string;
  icono?: string;
  cuerpo?: ZonaCuerpo;
  /** Texto chico debajo de la pregunta (la frase dicha). */
  detalle?: string;
}

export const TEXTOS_V3 = {
  responder: 'Contestá con Sí o No',
  dicho: '¿Lo digo otra vez?',
  fin: '¿Empezamos de nuevo?',
  urgente: '¿Es urgente?',
  enfermera: 'Llamen a la enfermera, por favor',
  esUrgente: '¡Es urgente! Vengan rápido, por favor',
  si: 'Sí',
  no: 'No',
} as const;

const hoja = (id: string, texto: string, frase: string, extra: Partial<Pregunta> = {}): Pregunta => ({
  id, texto, frase, ...extra,
});

export const ARBOL: readonly Pregunta[] = [
  { id: 'responder', texto: '¿Querés contestar con sí o no?', icono: '💬', abreResponder: true },
  { id: 'dolor', texto: '¿Te duele algo?', icono: '😣', hijos: [
    hoja('dolor-cabeza', '¿Es la cabeza?', 'Me duele la cabeza', { cuerpo: 'cabeza' }),
    hoja('dolor-espalda', '¿Es la espalda?', 'Me duele la espalda', { cuerpo: 'espalda' }),
    hoja('dolor-panza', '¿Es la panza?', 'Me duele la panza', { cuerpo: 'panza' }),
    hoja('dolor-pecho', '¿Es el pecho?', 'Me duele el pecho', { cuerpo: 'pecho', urgente: true }),
  ] },
  { id: 'sed', texto: '¿Tenés sed?', icono: '💧', hijos: [
    hoja('sed-agua', '¿Querés agua?', 'Quiero agua', { icono: '🚰' }),
    hoja('sed-fresco', '¿Algo fresco?', 'Quiero algo fresco', { icono: '🧊' }),
    hoja('sed-calentito', '¿Algo calentito?', 'Quiero algo calentito', { icono: '☕' }),
  ] },
  { id: 'necesito', texto: '¿Necesitás algo?', icono: '🙋', hijos: [
    hoja('bano', '¿Querés ir al baño?', 'Necesito ir al baño', { icono: '🚽' }),
    hoja('frio', '¿Tenés frío?', 'Tengo frío', { icono: '🥶' }),
    hoja('calor', '¿Tenés calor?', 'Tengo calor', { icono: '🥵' }),
    hoja('acomodar', '¿Querés que te acomoden?', 'Necesito que me acomoden', { icono: '🛏️' }),
  ] },
  { id: 'siento', texto: '¿Querés decir cómo te sentís?', icono: '🙂', hijos: [
    hoja('bien', '¿Estás bien?', 'Estoy bien', { icono: '😊' }),
    hoja('cansado', '¿Estás cansado?', 'Estoy cansado', { icono: '🥱' }),
    hoja('mal', '¿Te sentís mal?', 'Me siento mal', { icono: '🤒' }),
    hoja('miedo', '¿Tenés miedo?', 'Tengo miedo', { icono: '😨' }),
  ] },
  { id: 'gracias', texto: '¿Querés dar las gracias?', icono: '🙏', hijos: [
    hoja('gracias-ayudarme', '¿Digo «Gracias por ayudarme»?', 'Gracias por ayudarme', { icono: '🤝' }),
    hoja('gracias-aca', '¿Digo «Gracias por estar acá»?', 'Gracias por estar acá', { icono: '🤗' }),
    hoja('te-quiero', '¿Digo «Te quiero mucho»?', 'Te quiero mucho', { icono: '❤️' }),
    hoja('gracias-muchas', '¿Digo «Muchísimas gracias»?', 'Muchísimas gracias', { icono: '🙏' }),
  ] },
];

/** Empieza en la primera pregunta de la raíz. */
export function estadoInicial(arbol: readonly Pregunta[] = ARBOL): EstadoPreguntas {
  return { pila: [{ lista: arbol, indice: 0 }], modo: 'preguntas' };
}

function tope(e: EstadoPreguntas): Nivel {
  return e.pila[e.pila.length - 1];
}

/** La pregunta que se ve (o la última que se vio, fuera del modo preguntas). */
export function preguntaActual(e: EstadoPreguntas): Pregunta {
  const n = tope(e);
  return n.lista[Math.min(n.indice, n.lista.length - 1)];
}

/** Lo que muestra la pantalla en este estado. */
export function pantallaActual(e: EstadoPreguntas): Pantalla {
  switch (e.modo) {
    case 'responder':
      return { texto: TEXTOS_V3.responder, icono: '💬' };
    case 'fin':
      return { texto: TEXTOS_V3.fin, icono: '🔄' };
    case 'urgente':
      return { texto: TEXTOS_V3.urgente, icono: '🚨' };
    case 'dicho': {
      const p = preguntaActual(e);
      return { texto: TEXTOS_V3.dicho, icono: p.icono, cuerpo: p.cuerpo, detalle: e.ultimaFrase?.texto };
    }
    case 'preguntas': {
      const p = preguntaActual(e);
      return { texto: p.texto, icono: p.icono, cuerpo: p.cuerpo };
    }
  }
}

/** Identifica la pantalla: si cambia, la pregunta nueva se dice. */
function clave(e: EstadoPreguntas): string {
  return `${e.modo}:${e.pila.map((n) => n.indice).join('/')}:${e.pila.length}`;
}

const conIndice = (e: EstadoPreguntas, indice: number): readonly Nivel[] => [
  ...e.pila.slice(0, -1),
  { lista: tope(e).lista, indice },
];

/** Vuelve un nivel (a la pregunta que abrió esta lista); en la raíz, a la primera pregunta. */
function subir(e: EstadoPreguntas): EstadoPreguntas {
  const pila = e.pila.length > 1 ? e.pila.slice(0, -1) : [{ lista: tope(e).lista, indice: 0 }];
  return { pila, modo: 'preguntas', ultimaFrase: e.ultimaFrase };
}

/** A la lista en la que se estaba, en modo preguntas. */
function aLaLista(e: EstadoPreguntas): EstadoPreguntas {
  return { pila: e.pila, modo: 'preguntas', ultimaFrase: e.ultimaFrase };
}

function paso(e: EstadoPreguntas, accion: Accion, decir: Dicho[]): EstadoPreguntas {
  if (accion === 'enfermera') {
    decir.push({ texto: TEXTOS_V3.enfermera, urgente: true });
    if (e.modo === 'urgente') return e;
    return { ...e, modo: 'urgente', vuelveA: e.modo };
  }
  switch (e.modo) {
    case 'urgente': {
      if (accion === 'si') decir.push({ texto: TEXTOS_V3.esUrgente, urgente: true });
      if (accion === 'volver') return aLaLista(e);
      return { pila: e.pila, modo: e.vuelveA ?? 'preguntas', ultimaFrase: e.ultimaFrase };
    }
    case 'responder':
      if (accion === 'volver') return aLaLista(e);
      decir.push({ texto: accion === 'si' ? TEXTOS_V3.si : TEXTOS_V3.no, urgente: false });
      return e;
    case 'dicho':
      if (accion === 'volver') return aLaLista(e);
      if (accion === 'no') return { pila: [{ lista: e.pila[0].lista, indice: 0 }], modo: 'preguntas' };
      if (e.ultimaFrase) decir.push(e.ultimaFrase);
      return e;
    case 'fin':
      if (accion === 'si') return { pila: conIndice(e, 0), modo: 'preguntas', ultimaFrase: e.ultimaFrase };
      if (accion === 'no') return subir(e);
      return aLaLista(e);
    case 'preguntas': {
      if (accion === 'volver') return subir(e);
      const n = tope(e);
      if (accion === 'no') {
        if (n.indice + 1 >= n.lista.length) return { ...e, modo: 'fin' };
        return { ...e, pila: conIndice(e, n.indice + 1) };
      }
      const p = preguntaActual(e);
      if (p.abreResponder) return { ...e, modo: 'responder' };
      if (p.hijos?.length) return { ...e, pila: [...e.pila, { lista: p.hijos, indice: 0 }] };
      const dicho = { texto: p.frase ?? p.texto, urgente: p.urgente === true };
      decir.push(dicho);
      return { pila: e.pila, modo: 'dicho', ultimaFrase: dicho };
    }
  }
}

/**
 * Aplica una acción. `decir` trae, en orden, lo que hay que decir: la frase
 * (si hubo) y, si la pantalla cambió, su pregunta (nunca urgente).
 */
export function aplicar(e: EstadoPreguntas, accion: Accion): { estado: EstadoPreguntas; decir: Dicho[] } {
  const decir: Dicho[] = [];
  const estado = paso(e, accion, decir);
  if (clave(estado) !== clave(e)) decir.push({ texto: pantallaActual(estado).texto, urgente: false });
  return { estado, decir };
}
