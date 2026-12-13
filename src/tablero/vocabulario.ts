// Vocabulario del tablero: las pantallas como datos. Cada pantalla es una
// grilla de 3×3 (celdas 0 a 8, fila por fila) con la fila de arriba fija:
// Sí, Llamen a la enfermera, No. Lo que se ve es lo que se dice: la frase
// dicha puede agregar algo ("por favor"), pero siempre contiene la etiqueta.
// Las categorías ("Necesito…") y "Volver" no se dicen.

export type Genero = 'masculino' | 'femenino';
export type IdPantalla = 'inicio' | 'dolor' | 'enfermera' | 'sed' | 'necesito' | 'siento' | 'gracias' | 'responder';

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
}

export interface Pantalla {
  id: IdPantalla;
  titulo: string;
  /** 9 celdas, fila por fila. */
  celdas: readonly Opcion[];
}

/** "Volver" va siempre abajo a la izquierda. */
export const CELDA_VOLVER = 6;

export const SI: Opcion = { id: 'si', etiqueta: 'Sí', tipo: 'frase', fuerte: '¡Sí, seguro!', estilo: 'si' };
export const NO: Opcion = { id: 'no', etiqueta: 'No', tipo: 'frase', fuerte: '¡No, para nada!', estilo: 'no' };
export const ENFERMERA: Opcion = {
  id: 'enfermera', etiqueta: 'Llamen a la enfermera', frase: 'Llamen a la enfermera, por favor',
  tipo: 'frase', urgente: true, confirmar: true, abre: 'enfermera', estilo: 'urgente',
};
export const URGENTE: Opcion = {
  id: 'urgente', etiqueta: '¡Es urgente!', frase: '¡Es urgente! Vengan rápido, por favor',
  tipo: 'frase', urgente: true, refuerzaA: 'enfermera', estilo: 'urgente',
};
export const VOLVER: Opcion = { id: 'volver', etiqueta: 'Volver', tipo: 'volver' };
export const SEGUIR: Opcion = { id: 'seguir', etiqueta: 'Seguir', tipo: 'volver' };

const f = (id: string, etiqueta: string, extra: Partial<Opcion> = {}): Opcion => ({ id, etiqueta, tipo: 'frase', ...extra });
const cat = (id: string, etiqueta: string, abre: IdPantalla): Opcion => ({ id, etiqueta, tipo: 'categoria', abre });

export const PANTALLAS: Readonly<Record<IdPantalla, Pantalla>> = {
  inicio: { id: 'inicio', titulo: 'Inicio', celdas: [
    SI, ENFERMERA, NO,
    f('dolor', 'Tengo dolor', { confirmar: true, abre: 'dolor' }),
    f('sed', 'Tengo sed', { abre: 'sed' }),
    cat('necesito', 'Necesito…', 'necesito'),
    cat('siento', 'Me siento…', 'siento'),
    f('gracias', 'Gracias', { abre: 'gracias' }),
    cat('responder', 'Responder…', 'responder'),
  ] },
  dolor: { id: 'dolor', titulo: '¿Dónde te duele?', celdas: [
    SI, ENFERMERA, NO,
    f('dolor-mucho', 'Me duele mucho', { refuerzaA: 'dolor', fuerte: 'Me duele muchísimo' }),
    f('dolor-cabeza', 'Me duele la cabeza', { fuerte: 'Me duele mucho la cabeza' }),
    f('dolor-espalda', 'Me duele la espalda', { fuerte: 'Me duele mucho la espalda' }),
    VOLVER,
    f('dolor-panza', 'Me duele la panza', { fuerte: 'Me duele mucho la panza' }),
    f('dolor-pecho', 'Me duele el pecho', { urgente: true, estilo: 'urgente', fuerte: 'Me duele mucho el pecho' }),
  ] },
  enfermera: { id: 'enfermera', titulo: 'Enfermera: ¿para qué?', celdas: [
    SI, URGENTE, NO,
    f('enf-dolor', 'Tengo dolor', { fuerte: 'Me duele mucho' }),
    f('enf-bano', 'Necesito ir al baño', { fuerte: 'Necesito ir al baño ya' }),
    f('enf-mal', 'Me siento mal', { fuerte: 'Me siento muy mal' }),
    VOLVER,
    f('enf-aire', 'Me falta el aire', { urgente: true, estilo: 'urgente' }),
    f('enf-nauseas', 'Tengo náuseas'),
  ] },
  sed: { id: 'sed', titulo: 'Sed', celdas: [
    SI, ENFERMERA, NO,
    f('sed-agua', 'Quiero agua'),
    f('sed-mucha', 'Tengo mucha sed', { refuerzaA: 'sed' }),
    f('sed-boca', 'Tengo la boca seca', { fuerte: 'Tengo la boca muy seca' }),
    VOLVER,
    f('sed-fresco', 'Quiero algo fresco'),
    f('sed-calentito', 'Quiero algo calentito'),
  ] },
  necesito: { id: 'necesito', titulo: 'Necesito…', celdas: [
    SI, ENFERMERA, NO,
    f('frio', 'Tengo frío', { fuerte: 'Tengo mucho frío' }),
    f('bano', 'Necesito ir al baño', { fuerte: 'Necesito ir al baño ya' }),
    f('calor', 'Tengo calor', { fuerte: 'Tengo mucho calor' }),
    VOLVER,
    f('acomodar', 'Necesito que me acomoden'),
    f('ruido', 'Hay mucho ruido', { fuerte: 'Hay demasiado ruido' }),
  ] },
  siento: { id: 'siento', titulo: 'Me siento…', celdas: [
    SI, ENFERMERA, NO,
    f('bien', 'Estoy bien', { fuerte: 'Estoy muy bien' }),
    f('cansado', 'Estoy cansad{o|a}', { fuerte: 'Estoy muy cansad{o|a}' }),
    f('mal', 'Me siento mal', { fuerte: 'Me siento muy mal' }),
    VOLVER,
    f('miedo', 'Tengo miedo', { fuerte: 'Tengo mucho miedo' }),
    f('descansar', 'Quiero descansar', { descansar: true }),
  ] },
  gracias: { id: 'gracias', titulo: 'Gracias', celdas: [
    SI, ENFERMERA, NO,
    f('te-quiero', 'Te quiero mucho', { fuerte: 'Te quiero muchísimo' }),
    f('gracias-ayudarme', 'Gracias por ayudarme'),
    f('gracias-aca', 'Gracias por estar acá'),
    VOLVER,
    f('gracias-muchas', 'Muchísimas gracias', { refuerzaA: 'gracias' }),
    f('gracias-todo', 'Gracias por todo'),
  ] },
  responder: { id: 'responder', titulo: 'Responder', celdas: [
    SI, ENFERMERA, NO,
    f('momento', 'Un momento, por favor'),
    f('no-se', 'No sé'),
    f('otra-cosa', 'Otra cosa'),
    VOLVER,
    f('mas-o-menos', 'Más o menos'),
    f('despacio', 'Más despacio, por favor'),
  ] },
};

export const TEXTOS = {
  confirmarDespues: '¿Es lo que querés decir?',
  confirmarAntes: '¿Lo digo?',
  dichoAlConfirmar: 'Sí',
  meEquivoque: 'No, me equivoqué',
  descanso: 'Descansando. Mirá «Seguir» un rato para volver.',
  noVeoLaCara: 'No veo la cara',
  enPausa: 'En pausa',
  dijo: 'Dijo:',
  // Fase 3: sinPantallaCompleta: 'Sin pantalla completa: la mirada puede fallar',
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
