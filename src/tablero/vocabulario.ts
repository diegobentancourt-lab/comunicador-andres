// Vocabulario del tablero: las pantallas como datos. Cada pantalla es una
// grilla de 3×3 (celdas 0 a 8, fila por fila) con la fila de arriba fija:
// Sí, Llamen a la enfermera, No. Lo que se ve es lo que se dice: la frase
// dicha puede agregar algo ("por favor"), pero siempre contiene la etiqueta.
// Las categorías ("Necesito…") y "Volver" no se dicen. Volver está en todas,
// también en Inicio (celda 8), donde vuelve a la última subpantalla.
// «Responder…» está dentro de «Necesito…»: su Volver vuelve ahí (`padre`).
// Aparte está el tablero «Solo Sí / No» ('sino'), que elige el cuidador: Sí, la
// enfermera y No en columnas, como la confirmación, para cuando la mirada no
// alcanza para el 3×3. Ninguna opción lo abre.

export type Genero = 'masculino' | 'femenino';
export type IdPantalla =
  | 'inicio' | 'dolor' | 'enfermera' | 'sed' | 'necesito' | 'siento' | 'gracias' | 'responder' | 'sino';
/** Zona marcada en la figura del cuerpo (la espalda se ve de atrás). */
export type ZonaCuerpo = 'cabeza' | 'espalda' | 'panza' | 'pecho';

export interface Opcion {
  id: string;
  /** Lo que se ve; admite {o|a}. */
  etiqueta: string;
  /** Lo que se dice si no es igual a la etiqueta; tiene que contenerla. Admite {o|a}. */
  frase?: string;
  tipo: 'frase' | 'categoria' | 'volver';
  abre?: IdPantalla;
  confirmar?: boolean;
  /** Corta la voz y se dice ya; nunca se confirma "antes". */
  urgente?: boolean;
  /** Entra en la pantalla de descanso. */
  descansar?: boolean;
  /** Versión reforzada (etiqueta = frase). */
  fuerte?: string;
  /** Es la versión fuerte de la opción con este id, que abre esta pantalla desde la misma celda. */
  refuerzaA?: string;
  estilo?: 'si' | 'no' | 'urgente';
  /**
   * Pictograma: cada opción tiene exactamente uno de los dos, `icono` (un emoji
   * o una flecha de texto) o `cuerpo` (una figura con la zona marcada). Se ve
   * arriba de la etiqueta y nunca se dice.
   * Solo emoji de Unicode Emoji 12.0 o anterior: la Mac vieja puede tener
   * macOS 10.15, que no dibuja los más nuevos.
   */
  icono?: string;
  cuerpo?: ZonaCuerpo;
}

export interface Pantalla {
  id: IdPantalla;
  titulo: string;
  /** 9 celdas, fila por fila; en columnas, las 3 opciones de izquierda a derecha. */
  celdas: readonly Opcion[];
  /** En columnas: la primera opción en toda la columna izquierda, la segunda arriba al medio y la tercera en toda la derecha. */
  disposicion?: 'columnas';
  /** Adónde lleva Volver si no es a Inicio (la pantalla que abre esta). */
  padre?: IdPantalla;
}

/** "Volver" va abajo a la izquierda en las subpantallas. */
export const CELDA_VOLVER = 6;
/** En Inicio, "Volver" va abajo a la derecha y vuelve a la última subpantalla. */
export const CELDA_VOLVER_INICIO = 8;

export const SI: Opcion = { id: 'si', etiqueta: 'Sí', tipo: 'frase', fuerte: '¡Sí, seguro!', estilo: 'si', icono: '👍' };
export const NO: Opcion = { id: 'no', etiqueta: 'No', tipo: 'frase', fuerte: '¡No, para nada!', estilo: 'no', icono: '👎' };
export const ENFERMERA: Opcion = {
  id: 'enfermera', etiqueta: 'Llamen a la enfermera', frase: 'Llamen a la enfermera, por favor',
  tipo: 'frase', urgente: true, confirmar: true, abre: 'enfermera', estilo: 'urgente', icono: '👩‍⚕️',
};
export const URGENTE: Opcion = {
  id: 'urgente', etiqueta: '¡Es urgente!', frase: '¡Es urgente! Vengan rápido, por favor',
  tipo: 'frase', urgente: true, refuerzaA: 'enfermera', estilo: 'urgente', icono: '🚨',
};
// Volver y Seguir llevan flechas de texto (U+2190 y U+2192), no emoji.
export const VOLVER: Opcion = { id: 'volver', etiqueta: 'Volver', tipo: 'volver', icono: '←' };
/** Sale del descanso al Inicio (mirada larga). */
export const SEGUIR: Opcion = { id: 'seguir', etiqueta: 'Inicio', tipo: 'volver', icono: '🏠' };

const f = (id: string, etiqueta: string, extra: Partial<Opcion> = {}): Opcion => ({ id, etiqueta, tipo: 'frase', ...extra });
const cat = (id: string, etiqueta: string, abre: IdPantalla, icono: string): Opcion => ({
  id, etiqueta, tipo: 'categoria', abre, icono,
});

export const PANTALLAS: Readonly<Record<IdPantalla, Pantalla>> = {
  inicio: { id: 'inicio', titulo: 'Inicio', celdas: [
    SI, ENFERMERA, NO,
    f('dolor', 'Tengo dolor', { icono: '😣', confirmar: true, abre: 'dolor' }),
    f('sed', 'Tengo sed', { icono: '💧', abre: 'sed' }),
    cat('necesito', 'Necesito…', 'necesito', '🙋'),
    cat('siento', 'Me siento…', 'siento', '🙂'),
    f('gracias', 'Gracias', { icono: '🙏', abre: 'gracias' }),
    VOLVER,
  ] },
  dolor: { id: 'dolor', titulo: '¿Dónde te duele?', celdas: [
    SI, ENFERMERA, NO,
    f('dolor-mucho', 'Me duele mucho', { icono: '😫', refuerzaA: 'dolor', fuerte: 'Me duele muchísimo' }),
    f('dolor-cabeza', 'Me duele la cabeza', { cuerpo: 'cabeza', fuerte: 'Me duele mucho la cabeza' }),
    f('dolor-espalda', 'Me duele la espalda', { cuerpo: 'espalda', fuerte: 'Me duele mucho la espalda' }),
    VOLVER,
    f('dolor-panza', 'Me duele la panza', { cuerpo: 'panza', fuerte: 'Me duele mucho la panza' }),
    f('dolor-pecho', 'Me duele el pecho', { cuerpo: 'pecho', urgente: true, estilo: 'urgente', fuerte: 'Me duele mucho el pecho' }),
  ] },
  enfermera: { id: 'enfermera', titulo: 'Enfermera: ¿para qué?', celdas: [
    SI, URGENTE, NO,
    f('enf-dolor', 'Tengo dolor', { icono: '😣', fuerte: 'Me duele mucho' }),
    f('enf-bano', 'Necesito ir al baño', { icono: '🚽', fuerte: 'Necesito ir al baño ya' }),
    f('enf-mal', 'Me siento mal', { icono: '🤒', fuerte: 'Me siento muy mal' }),
    VOLVER,
    f('enf-aire', 'Me falta el aire', { icono: '😮', urgente: true, estilo: 'urgente' }),
    f('enf-nauseas', 'Tengo náuseas', { icono: '🤢' }),
  ] },
  sed: { id: 'sed', titulo: 'Sed', celdas: [
    SI, ENFERMERA, NO,
    f('sed-agua', 'Quiero agua', { icono: '🚰' }),
    f('sed-mucha', 'Tengo mucha sed', { icono: '💧', refuerzaA: 'sed' }),
    f('sed-boca', 'Tengo la boca seca', { icono: '👄', fuerte: 'Tengo la boca muy seca' }),
    VOLVER,
    f('sed-fresco', 'Quiero algo fresco', { icono: '🧊' }),
    f('sed-calentito', 'Quiero algo calentito', { icono: '☕' }),
  ] },
  necesito: { id: 'necesito', titulo: 'Necesito…', celdas: [
    SI, ENFERMERA, NO,
    f('frio', 'Tengo frío', { icono: '🥶', fuerte: 'Tengo mucho frío' }),
    f('bano', 'Necesito ir al baño', { icono: '🚽', fuerte: 'Necesito ir al baño ya' }),
    f('calor', 'Tengo calor', { icono: '🥵', fuerte: 'Tengo mucho calor' }),
    VOLVER,
    f('acomodar', 'Necesito que me acomoden', { icono: '🛏️' }),
    cat('responder', 'Responder…', 'responder', '💬'),
  ] },
  siento: { id: 'siento', titulo: 'Me siento…', celdas: [
    SI, ENFERMERA, NO,
    f('bien', 'Estoy bien', { icono: '😊', fuerte: 'Estoy muy bien' }),
    f('cansado', 'Estoy cansad{o|a}', { icono: '🥱', fuerte: 'Estoy muy cansad{o|a}' }),
    f('mal', 'Me siento mal', { icono: '🤒', fuerte: 'Me siento muy mal' }),
    VOLVER,
    f('miedo', 'Tengo miedo', { icono: '😨', fuerte: 'Tengo mucho miedo' }),
    f('descansar', 'Quiero descansar', { icono: '😴', descansar: true }),
  ] },
  gracias: { id: 'gracias', titulo: 'Gracias', celdas: [
    SI, ENFERMERA, NO,
    f('te-quiero', 'Te quiero mucho', { icono: '❤️', fuerte: 'Te quiero muchísimo' }),
    f('gracias-ayudarme', 'Gracias por ayudarme', { icono: '🤝' }),
    f('gracias-aca', 'Gracias por estar acá', { icono: '🤗' }),
    VOLVER,
    f('gracias-muchas', 'Muchísimas gracias', { icono: '🙏', refuerzaA: 'gracias' }),
    f('gracias-todo', 'Gracias por todo', { icono: '💐' }),
  ] },
  responder: { id: 'responder', titulo: 'Responder', padre: 'necesito', celdas: [
    SI, ENFERMERA, NO,
    f('momento', 'Un momento, por favor', { icono: '⏳' }),
    f('no-se', 'No sé', { icono: '🤷' }),
    f('ruido', 'Hay mucho ruido', { icono: '🔊', fuerte: 'Hay demasiado ruido' }),
    VOLVER,
    f('mas-o-menos', 'Más o menos', { icono: '😐' }),
    f('despacio', 'Más despacio, por favor', { icono: '🐢' }),
  ] },
  sino: { id: 'sino', titulo: 'Sí o No', celdas: [SI, ENFERMERA, NO], disposicion: 'columnas' },
};

export const TEXTOS = {
  confirmarDespues: '¿Es lo que querés decir?',
  confirmarAntes: '¿Lo digo?',
  dichoAlConfirmar: 'Sí',
  meEquivoque: 'No, me equivoqué',
  descanso: 'Descansando. Mirá «Inicio» un rato para volver.',
  noVeoLaCara: 'No veo la cara',
  enPausa: 'En pausa',
  /** El aviso del centro en la pausa, con las teclas para el cuidador. */
  enPausaTeclas: 'En pausa — P: preparación · Espacio: seguir',
  dijo: 'Dijo:',
  sinPantallaCompleta: 'Sin pantalla completa: la mirada puede fallar',
  // Fase 5: ayudaSonido: 'También podés hacer un sonido para decir que sí.',
} as const;

/** Resuelve las plantillas {masculino|femenino}: 'cansad{o|a}' → 'cansado' o 'cansada'. */
export function conGenero(texto: string, genero: Genero): string {
  return texto.replace(/\{([^{}|]*)\|([^{}|]*)\}/g, (_, masculino: string, femenino: string) =>
    genero === 'masculino' ? masculino : femenino,
  );
}

export function etiquetaDe(o: Opcion, g: Genero): string {
  return conGenero(o.etiqueta, g);
}

/** Lo que se dice: la frase, o la etiqueta si no hay frase. */
export function fraseDe(o: Opcion, g: Genero): string {
  return conGenero(o.frase ?? o.etiqueta, g);
}

const OPCIONES_POR_ID: ReadonlyMap<string, Opcion> = new Map(
  [...Object.values(PANTALLAS).flatMap((p) => p.celdas), SEGUIR].map((o): [string, Opcion] => [o.id, o]),
);

/** Cualquier opción del vocabulario por su id (incluye Seguir, que no está en ninguna pantalla). */
export function buscarOpcion(id: string): Opcion | null {
  return OPCIONES_POR_ID.get(id) ?? null;
}

/** Las opciones fijas: las mismas en todas las vistas (la fila de arriba, Volver y Seguir). */
export interface Fijas {
  si: Opcion;
  no: Opcion;
  enfermera: Opcion;
  urgente: Opcion;
  volver: Opcion;
  seguir: Opcion;
}

/** Todo lo que el tablero muestra: las pantallas y las fijas (con los cambios del cuidador, si hay). */
export interface Vocabulario {
  pantallas: Readonly<Record<IdPantalla, Pantalla>>;
  fijas: Readonly<Fijas>;
}

/** El vocabulario original, sin cambios. */
export const VOCABULARIO: Vocabulario = {
  pantallas: PANTALLAS,
  fijas: { si: SI, no: NO, enfermera: ENFERMERA, urgente: URGENTE, volver: VOLVER, seguir: SEGUIR },
};

/** Una opción de `v` por su id (incluye Seguir). */
export function buscarEn(v: Vocabulario, id: string): Opcion | null {
  if (id === v.fijas.seguir.id) return v.fijas.seguir;
  for (const p of Object.values(v.pantallas)) {
    for (const o of p.celdas) if (o.id === id) return o;
  }
  return null;
}
