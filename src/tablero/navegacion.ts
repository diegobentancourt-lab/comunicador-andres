// Navegación del tablero como máquina de estados pura: recibe lo que se eligió
// y devuelve el estado nuevo y los efectos (decir, mostrar, redibujar, error),
// que aplica main.ts. No toca el DOM ni la voz.
// «Solo Sí / No» ('sino') es un encierro: lo que sale de ahí vuelve ahí, nunca a
// otro tablero ni al descanso. Solo el cuidador cambia de tablero (estadoInicial).

import {
  buscarEn, conGenero, etiquetaDe, fraseDe, TEXTOS, VOCABULARIO,
  type Genero, type IdPantalla, type Opcion, type Vocabulario, type ZonaCuerpo,
} from './vocabulario';

export type ModoConfirmacion = 'despues' | 'antes' | 'no';

export type Vista =
  | { tipo: 'tablero'; pantalla: IdPantalla }
  | { tipo: 'confirmar'; opcionId: string; desde: IdPantalla; yaDicha: boolean; hasta: number }
  | { tipo: 'descanso' };

export interface EstadoNav {
  vista: Vista;
  refuerzo: { opcionId: string; hasta: number } | null;
  /** La última subpantalla desde la que se llegó a Inicio: adónde lleva el Volver de Inicio. */
  ultima?: IdPantalla;
}

export interface ContextoNav {
  confirmacion: ModoConfirmacion;
  reforzar: boolean;
  genero: Genero;
  ventanaReforzarMs: number;
  plazoConfirmarMs: number;
  /** Las pantallas con los cambios del cuidador; sin esto, el vocabulario original. */
  vocabulario?: Vocabulario;
}

export type Efecto =
  | { tipo: 'decir'; texto: string; urgente: boolean }
  | { tipo: 'mostrar' } // vista nueva: dibujar y exigir salida
  | { tipo: 'redibujar' } // misma vista, cambió una etiqueta (ventana de refuerzo)
  | { tipo: 'error' }; // "No, me equivoqué": deshacer lo aprendido de la selección anterior

export interface ResultadoNav {
  estado: EstadoNav;
  efectos: Efecto[];
}

/** Lugar en la grilla de 3×3 (filas y columnas desde 0). */
export interface Area {
  fila: number;
  columna: number;
  filas: number;
  columnas: number;
}

export type ClaseObjetivo = 'si' | 'no' | 'urgente' | 'frase' | 'categoria' | 'volver';

export interface ObjetivoVista {
  id: string;
  etiqueta: string;
  clase: ClaseObjetivo;
  area: Area;
  mirada: 'normal' | 'larga';
  /** Pictograma de la opción (uno de los dos); no cambia con el refuerzo y nunca se dice. */
  icono?: string;
  cuerpo?: ZonaCuerpo;
  /** Abre otra pantalla: se marca con una flecha. */
  flecha: boolean;
}

export interface VistaArmada {
  titulo: string;
  objetivos: ObjetivoVista[];
  tono: 'normal' | 'descanso';
  texto: { principal: string; ayuda?: string; area: Area } | null;
}

type VistaConfirmar = Extract<Vista, { tipo: 'confirmar' }>;

/** Lo que hace una opción: los efectos y la vista nueva (null: se queda en la misma). */
interface Accion {
  efectos: Efecto[];
  vista: Vista | null;
}

const MOSTRAR: Efecto = { tipo: 'mostrar' };
const REDIBUJAR: Efecto = { tipo: 'redibujar' };
const ERROR: Efecto = { tipo: 'error' };

const tablero = (pantalla: IdPantalla): Vista => ({ tipo: 'tablero', pantalla });
const areaEn = (fila: number, columna: number, filas = 1, columnas = 1): Area => ({ fila, columna, filas, columnas });
const celda = (n: number): Area => areaEn(Math.floor(n / 3), n % 3);
const decirTexto = (texto: string, urgente = false): Efecto => ({ tipo: 'decir', texto, urgente });
const decirOpcion = (o: Opcion, g: Genero): Efecto => decirTexto(fraseDe(o, g), o.urgente === true);

/** El tablero con el que se empieza: el completo (Inicio) o «Solo Sí / No». */
export function estadoInicial(inicio: 'inicio' | 'sino' = 'inicio'): EstadoNav {
  return { vista: tablero(inicio), refuerzo: null };
}

export function elegir(e: EstadoNav, id: string, ahora: number, ctx: ContextoNav): ResultadoNav {
  return conHistoria(e, elegirSinHistoria(e, id, ahora, ctx));
}

function elegirSinHistoria(e: EstadoNav, id: string, ahora: number, ctx: ContextoNav): ResultadoNav {
  const ubicada = disposicion(e.vista, vocabularioDe(ctx)).find((u) => u.opcion.id === id);
  // Lo que no está en la vista actual no hace nada.
  if (!ubicada) return { estado: e, efectos: [] };
  const o = ubicada.opcion;
  const v = e.vista;
  if (v.tipo === 'tablero') return elegirEnTablero(e, v.pantalla, o, ahora, ctx);
  if (v.tipo === 'confirmar') return aplicar(v, encerrar(v, accionAlConfirmar(v, o, ahora, ctx)));
  // Descanso: Seguir vuelve a Inicio, Sí y No se dicen sin refuerzo, la enfermera pide confirmar.
  return aplicar(v, accionDe(o, 'inicio', ahora, ctx));
}

/** Confirmación vencida → vuelve en silencio; refuerzo vencido → la etiqueta vuelve a la normal. */
export function vencer(e: EstadoNav, ahora: number): ResultadoNav {
  return conHistoria(e, vencerSinHistoria(e, ahora));
}

function vencerSinHistoria(e: EstadoNav, ahora: number): ResultadoNav {
  const v = e.vista;
  if (v.tipo === 'confirmar' && ahora >= v.hasta) {
    return { estado: { vista: tablero(v.desde), refuerzo: null }, efectos: [MOSTRAR] };
  }
  if (e.refuerzo !== null && ahora >= e.refuerzo.hasta) {
    return { estado: { vista: v, refuerzo: null }, efectos: [REDIBUJAR] };
  }
  return { estado: e, efectos: [] };
}

export function armarVista(e: EstadoNav, ctx: ContextoNav): VistaArmada {
  const v = e.vista;
  const g = ctx.genero;
  const mirada = v.tipo === 'descanso' ? 'larga' : 'normal';
  // En «Solo Sí / No» nada abre otra pantalla: sin flechas.
  const conFlechas = !enSoloSiNo(v);
  const voc = vocabularioDe(ctx);
  const objetivos = disposicion(v, voc).map(({ opcion, area }): ObjetivoVista => ({
    id: opcion.id,
    etiqueta: etiquetaVisible(opcion, e.refuerzo?.opcionId === opcion.id, g),
    clase: opcion.estilo ?? opcion.tipo,
    area,
    mirada,
    ...(opcion.cuerpo !== undefined ? { cuerpo: opcion.cuerpo } : { icono: opcion.icono }),
    flecha: conFlechas && (opcion.abre !== undefined || opcion.tipo === 'categoria'),
  }));
  if (v.tipo === 'tablero') return { titulo: voc.pantallas[v.pantalla].titulo, objetivos, tono: 'normal', texto: null };
  if (v.tipo === 'descanso') return { titulo: TEXTOS.descanso, objetivos, tono: 'descanso', texto: null };
  const confirmada = buscarEn(voc, v.opcionId);
  return {
    titulo: v.yaDicha ? TEXTOS.confirmarDespues : TEXTOS.confirmarAntes,
    objetivos,
    tono: 'normal',
    // La frase va en el centro, debajo de la enfermera, y no se elige.
    texto: { principal: confirmada ? etiquetaDe(confirmada, g) : '', area: celda(4) },
  };
}

/**
 * Las opciones de una vista con su lugar en la grilla, en el orden de los objetivos.
 * En un tablero de 3×3, el índice es el número de celda.
 */
function disposicion(v: Vista, voc: Vocabulario): { opcion: Opcion; area: Area }[] {
  const { si, no, enfermera, urgente, seguir } = voc.fijas;
  if (v.tipo === 'tablero') {
    const p = voc.pantallas[v.pantalla];
    if (p.disposicion === 'columnas') return enColumnas(p.celdas[0], p.celdas[1], p.celdas[2], voc);
    return p.celdas.map((opcion, n) => ({ opcion, area: celda(n) }));
  }
  // En la confirmación, arriba al medio va la enfermera (o "¡Es urgente!" si lo
  // que se confirma es la enfermera); la frase confirmada queda en el centro, libre.
  if (v.tipo === 'confirmar') return enColumnas(si, v.opcionId === enfermera.id ? urgente : enfermera, no, voc);
  return [
    { opcion: si, area: celda(0) },
    { opcion: enfermera, area: celda(1) },
    { opcion: no, area: celda(2) },
    // Inicio en el lugar de Volver de los tableros: el centro, donde descansa la mirada, queda libre.
    { opcion: seguir, area: celda(6) },
  ];
}

/**
 * La disposición en columnas (la confirmación y «Solo Sí / No»): una opción en
 * toda la columna izquierda, otra arriba al medio, otra en toda la derecha y
 * Volver abajo al medio. El centro queda libre.
 */
function enColumnas(izquierda: Opcion, medio: Opcion, derecha: Opcion, voc: Vocabulario): { opcion: Opcion; area: Area }[] {
  return [
    { opcion: izquierda, area: areaEn(0, 0, 3) },
    { opcion: medio, area: celda(1) },
    { opcion: derecha, area: areaEn(0, 2, 3) },
    { opcion: voc.fijas.volver, area: celda(7) },
  ];
}

function vocabularioDe(ctx: ContextoNav): Vocabulario {
  return ctx.vocabulario ?? VOCABULARIO;
}

function etiquetaVisible(o: Opcion, reforzada: boolean, g: Genero): string {
  return reforzada && o.fuerte !== undefined ? conGenero(o.fuerte, g) : etiquetaDe(o, g);
}

function elegirEnTablero(e: EstadoNav, pantalla: IdPantalla, o: Opcion, ahora: number, ctx: ContextoNav): ResultadoNav {
  const r = e.refuerzo;
  if (o.fuerte !== undefined && r !== null && r.opcionId === o.id && ahora < r.hasta) {
    // Mirar de nuevo dentro de la ventana dice la versión fuerte.
    const fuerte = decirTexto(conGenero(o.fuerte, ctx.genero), o.urgente === true);
    return { estado: { vista: e.vista, refuerzo: null }, efectos: [fuerte, REDIBUJAR] };
  }
  const accion = encerrar(e.vista, accionDe(o, pantalla, ahora, ctx, e.ultima));
  // Cambiar de vista borra el refuerzo: `mostrar` ya dibuja todo de nuevo.
  if (accion.vista !== null) return aplicar(e.vista, accion);
  // Se queda en la pantalla: si tiene versión fuerte, se ofrece un rato en la misma celda.
  const refuerzo = o.fuerte !== undefined && ctx.reforzar ? { opcionId: o.id, hasta: ahora + ctx.ventanaReforzarMs } : null;
  const cambiaLoQueSeVe = refuerzo !== null || r !== null;
  return { estado: { vista: e.vista, refuerzo }, efectos: cambiaLoQueSeVe ? [...accion.efectos, REDIBUJAR] : accion.efectos };
}

/**
 * Lo que hace una opción elegida en el tablero, o la enfermera desde otra vista (`desde`: adónde se vuelve).
 * `ultima`: adónde lleva el Volver de Inicio (sin ella, Inicio se vuelve a mostrar; Seguir no la pasa).
 */
function accionDe(o: Opcion, desde: IdPantalla, ahora: number, ctx: ContextoNav, ultima?: IdPantalla): Accion {
  if (o.tipo === 'categoria') return { efectos: [], vista: o.abre ? tablero(o.abre) : null };
  if (o.tipo === 'volver') return { efectos: [], vista: tablero(destinoVolver(desde, ultima, vocabularioDe(ctx))) };
  const dicha = decirOpcion(o, ctx.genero);
  if (o.descansar) return { efectos: [dicha], vista: { tipo: 'descanso' } };
  if (o.confirmar && ctx.confirmacion !== 'no') {
    // Lo urgente nunca espera: se dice ya aunque la confirmación sea "antes".
    const yaDicha = ctx.confirmacion === 'despues' || o.urgente === true;
    const vista: Vista = { tipo: 'confirmar', opcionId: o.id, desde, yaDicha, hasta: ahora + ctx.plazoConfirmarMs };
    return { efectos: yaDicha ? [dicha] : [], vista };
  }
  if (o.abre) return { efectos: [dicha], vista: tablero(o.abre) };
  return { efectos: [dicha], vista: null };
}

function accionAlConfirmar(v: VistaConfirmar, o: Opcion, ahora: number, ctx: ContextoNav): Accion {
  const { si, no, volver, urgente } = vocabularioDe(ctx).fijas;
  const confirmada = buscarEn(vocabularioDe(ctx), v.opcionId);
  // Por id: con cambios del cuidador, las fijas son objetos nuevos.
  if (o.id === si.id) {
    const dicho = v.yaDicha || !confirmada ? decirTexto(TEXTOS.dichoAlConfirmar) : decirOpcion(confirmada, ctx.genero);
    return { efectos: [dicho], vista: confirmada ? destinoDe(confirmada, v.desde) : tablero(v.desde) };
  }
  if (o.id === no.id) {
    const dicho = v.yaDicha ? [decirTexto(TEXTOS.meEquivoque)] : [];
    return { efectos: [...dicho, ERROR], vista: tablero(v.desde) };
  }
  // Volver: en silencio a la pantalla de la que vino, como cuando vence el plazo.
  if (o.id === volver.id) return { efectos: [], vista: tablero(v.desde) };
  if (o.id === urgente.id) return { efectos: [decirOpcion(urgente, ctx.genero)], vista: tablero('enfermera') };
  // La enfermera, como si se eligiera en la pantalla de la que vino la confirmación.
  return accionDe(o, v.desde, ahora, ctx);
}

/**
 * Adónde lleva Volver: en «Solo Sí / No», a su propio tablero (lo vuelve a mostrar);
 * en Inicio, a la última subpantalla (o a Inicio mismo); en una subpantalla, a la
 * que la abre (`padre`) o a Inicio.
 */
function destinoVolver(desde: IdPantalla, ultima: IdPantalla | undefined, voc: Vocabulario): IdPantalla {
  if (desde === 'sino') return 'sino';
  if (desde === 'inicio') return ultima ?? 'inicio';
  return voc.pantallas[desde].padre ?? 'inicio';
}

/** La pantalla de una vista: la del tablero, o de la que vino la confirmación. */
function pantallaDe(v: Vista): IdPantalla | null {
  if (v.tipo === 'tablero') return v.pantalla;
  if (v.tipo === 'confirmar') return v.desde;
  return null;
}

/**
 * Recuerda la subpantalla desde la que se llega a Inicio (para el Volver de
 * Inicio); en cualquier otro paso, lo recordado sigue igual.
 */
function conHistoria(antes: EstadoNav, r: ResultadoNav): ResultadoNav {
  const llega = r.estado.vista;
  const desde = pantallaDe(antes.vista);
  const llegaAInicio = llega.tipo === 'tablero' && llega.pantalla === 'inicio';
  const ultima = llegaAInicio && desde !== null && desde !== 'inicio' && desde !== 'sino' ? desde : antes.ultima;
  if (ultima === undefined || r.estado.ultima === ultima) return r;
  return { estado: { ...r.estado, ultima }, efectos: r.efectos };
}

/** Adónde lleva una opción después de confirmarla. */
function destinoDe(o: Opcion, desde: IdPantalla): Vista {
  if (o.abre) return tablero(o.abre);
  if (o.descansar) return { tipo: 'descanso' };
  return tablero(desde);
}

/** La vista es de «Solo Sí / No»: su tablero, o una confirmación que salió de ahí. */
function enSoloSiNo(v: Vista): boolean {
  return (v.tipo === 'tablero' && v.pantalla === 'sino') || (v.tipo === 'confirmar' && v.desde === 'sino');
}

/**
 * Encierro de «Solo Sí / No»: desde ahí, un destino que sea otro tablero o el
 * descanso pasa a ser 'sino' (y desde su propio tablero, eso es quedarse). Cubre
 * la enfermera confirmada, «¡Es urgente!» y la enfermera sin confirmación. Las
 * confirmaciones siguen saliendo de 'sino', así que también vuelven ahí.
 */
function encerrar(desde: Vista, accion: Accion): Accion {
  const destino = accion.vista;
  if (destino === null || destino.tipo === 'confirmar' || !enSoloSiNo(desde)) return accion;
  if (destino.tipo === 'tablero' && destino.pantalla === 'sino') return accion;
  return { efectos: accion.efectos, vista: desde.tipo === 'tablero' ? null : tablero('sino') };
}

/** Aplica una acción: si cambia la vista, `mostrar`. El refuerzo no sobrevive. */
function aplicar(vista: Vista, accion: Accion): ResultadoNav {
  if (accion.vista === null) return { estado: { vista, refuerzo: null }, efectos: accion.efectos };
  return { estado: { vista: accion.vista, refuerzo: null }, efectos: [...accion.efectos, MOSTRAR] };
}
