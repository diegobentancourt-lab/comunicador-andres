// Personalización de los botones (la hace el cuidador en Preparación).
// Un cambio por botón, guardado aparte del vocabulario original: se puede
// deshacer uno o volver a los originales. Solo se cambia lo que se ve y se
// dice (etiqueta, frase, versión fuerte y dibujo): nunca el tipo, adónde
// lleva, la urgencia, la confirmación ni la celda. Aplicar no toca el
// vocabulario original: arma uno nuevo.
// Las fijas (Sí, No, la enfermera, «¡Es urgente!», Volver e Inicio) son las
// mismas en todas las vistas: su cambio vale para todas (clave 'todas:<id>').

import {
  VOCABULARIO, type Fijas, type IdPantalla, type Opcion, type Pantalla, type Vocabulario,
} from './vocabulario';

export interface Cambio {
  etiqueta?: string;
  /** '' = sin frase aparte: se dice la etiqueta. */
  frase?: string;
  /** '' = sin versión fuerte. */
  fuerte?: string;
  /** Un emoji; reemplaza también la figura del cuerpo. */
  icono?: string;
}

/** Clave 'pantalla:id' (o 'todas:id' para las fijas) → cambio. */
export type Personalizacion = Readonly<Record<string, Cambio>>;

/** Las pantallas que se pueden editar, en el orden del editor. 'descanso' tiene solo las fijas e Inicio. */
export type PantallaEditable = Exclude<IdPantalla, 'sino'> | 'descanso';

export const PANTALLAS_EDITABLES: readonly PantallaEditable[] = [
  'inicio', 'dolor', 'enfermera', 'sed', 'necesito', 'siento', 'gracias', 'responder', 'descanso',
];

export const MAX_ETIQUETA = 26;
export const MAX_FRASE = 120;
export const MAX_ICONO = 8;

export const TEXTOS_EDITOR = {
  faltaEtiqueta: 'Falta el texto del botón',
  etiquetaLarga: `El texto del botón tiene más de ${MAX_ETIQUETA} letras`,
  fraseLarga: `La frase tiene más de ${MAX_FRASE} letras`,
  fuerteLarga: `La versión fuerte tiene más de ${MAX_FRASE} letras`,
  iconoLargo: 'El dibujo tiene que ser un solo emoji',
  llaves: 'No uses { ni } (solo en {o|a})',
  fraseSinEtiqueta: 'La frase no incluye el texto del botón',
} as const;

const IDS_FIJAS: readonly (keyof Fijas)[] = ['si', 'no', 'enfermera', 'urgente', 'volver', 'seguir'];

export function esFija(id: string): boolean {
  return (IDS_FIJAS as readonly string[]).includes(id);
}

export function claveDe(pantalla: PantallaEditable, id: string): string {
  return `${esFija(id) ? 'todas' : pantalla}:${id}`;
}

/** Las celdas de una pantalla del editor, con su clave (en el descanso: Sí, la enfermera, No e Inicio). */
export function celdasEditables(pantalla: PantallaEditable, v: Vocabulario = VOCABULARIO): { clave: string; opcion: Opcion }[] {
  const f = v.fijas;
  const celdas = pantalla === 'descanso' ? [f.si, f.enfermera, f.no, f.seguir] : v.pantallas[pantalla].celdas;
  return celdas.map((opcion) => ({ clave: claveDe(pantalla, opcion.id), opcion }));
}

/** Las opciones que no se dicen (categorías, Volver, Inicio) no tienen frase ni versión fuerte. */
export function seDice(o: Opcion): boolean {
  return o.tipo === 'frase';
}

export interface Validacion {
  /** El cambio limpio (null: hay errores, o no cambia nada respecto del original). */
  cambio: Cambio | null;
  errores: string[];
  avisos: string[];
}

/**
 * Valida lo que escribió el cuidador para la opción `original` (con espacios
 * recortados). Lo que queda igual al original no se guarda.
 */
export function validarCambio(original: Opcion, entrada: Cambio): Validacion {
  const errores: string[] = [];
  const avisos: string[] = [];
  const etiqueta = (entrada.etiqueta ?? original.etiqueta).trim();
  const frase = seDice(original) ? (entrada.frase ?? original.frase ?? '').trim() : '';
  const fuerte = seDice(original) ? (entrada.fuerte ?? original.fuerte ?? '').trim() : '';
  const icono = (entrada.icono ?? '').trim();

  if (!etiqueta) errores.push(TEXTOS_EDITOR.faltaEtiqueta);
  if (etiqueta.length > MAX_ETIQUETA) errores.push(TEXTOS_EDITOR.etiquetaLarga);
  if (frase.length > MAX_FRASE) errores.push(TEXTOS_EDITOR.fraseLarga);
  if (fuerte.length > MAX_FRASE) errores.push(TEXTOS_EDITOR.fuerteLarga);
  if (icono.length > MAX_ICONO) errores.push(TEXTOS_EDITOR.iconoLargo);
  if ([etiqueta, frase, fuerte, icono].some(llavesSueltas)) errores.push(TEXTOS_EDITOR.llaves);
  if (frase && !normalizar(frase).includes(normalizar(etiqueta))) avisos.push(TEXTOS_EDITOR.fraseSinEtiqueta);
  if (errores.length) return { cambio: null, errores, avisos };

  const cambio: Cambio = {};
  if (etiqueta !== original.etiqueta) cambio.etiqueta = etiqueta;
  if (seDice(original) && frase !== (original.frase ?? '')) cambio.frase = frase;
  if (seDice(original) && fuerte !== (original.fuerte ?? '')) cambio.fuerte = fuerte;
  if (icono && icono !== original.icono) cambio.icono = icono;
  return { cambio: Object.keys(cambio).length ? cambio : null, errores, avisos };
}

/** Guarda (o borra, si `cambio` es null) el cambio de una clave. No modifica `p`. */
export function conCambio(p: Personalizacion, clave: string, cambio: Cambio | null): Personalizacion {
  const nueva: Record<string, Cambio> = {};
  for (const k of Object.keys(p)) if (k !== clave) nueva[k] = p[k];
  if (cambio) nueva[clave] = cambio;
  return nueva;
}

/**
 * Lee lo guardado: descarta lo que no es un cambio válido, las claves que no
 * existen y los campos que no corresponden. Nunca falla.
 */
export function leerPersonalizacion(x: unknown, v: Vocabulario = VOCABULARIO): Personalizacion {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return {};
  const originales = new Map<string, Opcion>();
  for (const pantalla of PANTALLAS_EDITABLES) {
    for (const { clave, opcion } of celdasEditables(pantalla, v)) originales.set(clave, opcion);
  }
  let p: Personalizacion = {};
  for (const [clave, valor] of Object.entries(x as Record<string, unknown>)) {
    const original = originales.get(clave);
    if (!original || typeof valor !== 'object' || valor === null) continue;
    const entrada: Cambio = {};
    for (const campo of ['etiqueta', 'frase', 'fuerte', 'icono'] as const) {
      const t = (valor as Record<string, unknown>)[campo];
      if (typeof t === 'string') entrada[campo] = t;
    }
    const { cambio } = validarCambio(original, entrada);
    if (cambio) p = conCambio(p, clave, cambio);
  }
  return p;
}

/** Arma un vocabulario nuevo con los cambios; `base` no se toca. Las claves desconocidas no hacen nada. */
export function aplicarPersonalizacion(p: Personalizacion, base: Vocabulario = VOCABULARIO): Vocabulario {
  const b = base.fijas;
  const fija = (o: Opcion) => aplicarA(o, p[`todas:${o.id}`]);
  const fijas: Fijas = {
    si: fija(b.si), no: fija(b.no), enfermera: fija(b.enfermera),
    urgente: fija(b.urgente), volver: fija(b.volver), seguir: fija(b.seguir),
  };
  const porId = new Map<string, Opcion>(IDS_FIJAS.map((id) => [b[id].id, fijas[id]]));
  const pantallas = {} as Record<IdPantalla, Pantalla>;
  for (const [id, pantalla] of Object.entries(base.pantallas) as [IdPantalla, Pantalla][]) {
    // Las fijas siguen siendo el mismo objeto en todas las pantallas.
    const celdas = pantalla.celdas.map((o) => porId.get(o.id) ?? aplicarA(o, p[`${id}:${o.id}`]));
    pantallas[id] = { ...pantalla, celdas };
  }
  return { pantallas, fijas };
}

/** Una copia de `o` con el cambio (o `o` mismo si no hay cambio). Solo texto y dibujo. */
function aplicarA(o: Opcion, c: Cambio | undefined): Opcion {
  if (!c) return o;
  const n: Opcion = { ...o };
  if (c.etiqueta) n.etiqueta = c.etiqueta;
  if (seDice(o) && c.frase !== undefined) {
    if (c.frase) n.frase = c.frase;
    else delete n.frase;
  }
  if (seDice(o) && c.fuerte !== undefined) {
    if (c.fuerte) n.fuerte = c.fuerte;
    else delete n.fuerte;
  }
  if (c.icono) {
    n.icono = c.icono;
    delete n.cuerpo;
  }
  return n;
}

/** Llaves que no forman una plantilla {o|a} completa. */
function llavesSueltas(texto: string): boolean {
  return /[{}]/.test(texto.replace(/\{[^{}|]*\|[^{}|]*\}/g, ''));
}

/** Minúsculas, sin ¡!¿?.,…, sin plantillas {o|a} y con espacios simples. */
function normalizar(texto: string): string {
  return texto
    .replace(/\{([^{}|]*)\|[^{}|]*\}/g, '$1')
    .toLowerCase()
    .replace(/[¡!¿?.,…]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
