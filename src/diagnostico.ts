// Diagnóstico para copiar y mandar después de una prueba (por ejemplo en la
// Mac vieja): texto plano en español, agrupado en secciones.
//
// Privacidad: lleva solo números, nombres técnicos y valores de ajustes.
// Ningún campo lleva frases dichas ni texto que haya escrito alguien.

import type { Punto } from './mirada/calibracion';
import type { Sensibilidad } from './sonido/detector';

export interface Tamano {
  ancho: number;
  alto: number;
}

/** Resultado de medir la precisión sobre celdas del tablero. */
export interface Precision {
  aciertos: number;
  total: number;
  /** Error medio en píxeles (NaN si no se pudo medir). */
  errorPx: number;
}

export interface DatosDiagnostico {
  version: string;
  /** Cuándo se arma el diagnóstico. */
  fecha: Date;
  /** navigator.userAgent: de ahí salen el navegador y el macOS. */
  agenteUsuario: string;
  /** screen.width × screen.height y devicePixelRatio. */
  pantalla: Tamano & { relacionPixeles: number };
  /** window.innerWidth × window.innerHeight. */
  vista: Tamano;
  pantallaCompleta: boolean;
  camara: {
    /** null mientras MediaPipe no cargó. */
    simd: boolean | null;
    webgl2: boolean | null;
    procesadorPedido: 'CPU' | 'GPU';
    /** null mientras MediaPipe no cargó. */
    procesadorActivo: 'CPU' | 'GPU' | null;
    /** Ancho pedido a la cámara (ajuste de la Fase 4B). */
    resolucionPedida?: 640 | 320;
    /** Tamaño real del video. */
    video: Tamano | null;
    cuadrosPorSegundo: number | null;
    msPorCuadro: number | null;
    /** Porcentaje (0 a 100) de cuadros con los ojos cerrados. */
    parpadeoPorcentaje: number | null;
    /** Mediana de la apertura de los ojos y umbral de parpadeo que salen de ella. */
    medianaApertura: number | null;
    umbralParpadeo: number | null;
  };
  /** Calibración en uso, con la fecha ISO como se guarda. */
  calibracion: (Precision & { fecha: string; pantalla: Tamano }) | null;
  /** Última vez que se midió la precisión. */
  medicion: Precision | null;
  /** Desplazamientos de CorreccionDeriva (px). */
  deriva: { base: Punto; auto: Punto };
  ajustes: {
    tiempoMiradaMs: number;
    esperaMs: number;
    toleranciaMs: number;
    confirmacion: 'despues' | 'antes' | 'no';
    reforzar: boolean;
    /** Fase 4B. */
    suavizado?: 'estable' | 'normal' | 'agil';
    /** Fase 4B. */
    correccionAuto?: boolean;
    /** Fase 5. */
    sonido?: boolean;
    /** Fase 5. */
    sensibilidadSonido?: Sensibilidad;
  };
  /** Voz elegida: nombre e idioma de la voz del sistema (por ejemplo "Diego", "es-AR"). */
  voz: { nombre: string; idioma: string } | null;
  vocesLocales: number;
  vocesEnLineaOcultas: number;
  /** Si el navegador deja guardar los ajustes (Almacen.persistente). */
  ajustesGuardados: boolean;
  contadores: {
    selecciones: number;
    /** Veces que se eligió "No" en una confirmación. */
    meEquivoque: number;
    /** Veces que la cara se perdió por más de 1 s. */
    carasPerdidas: number;
    recentrados: number;
    /** Fase 5. */
    sonidosDetectados?: number;
  };
  /** Mensaje técnico del último error (e.message), o null. Nunca una frase. */
  ultimoError: string | null;
}

const SIN_DATO = 'sin dato';
const AVISO_MAC = 'según el navegador (puede no ser la real: mirar en Acerca de esta Mac)';

const CONFIRMACION: Record<DatosDiagnostico['ajustes']['confirmacion'], string> = {
  despues: 'después de decirla',
  antes: 'antes de decirla',
  no: 'no pedir',
};
const SUAVIZADO: Record<NonNullable<DatosDiagnostico['ajustes']['suavizado']>, string> = {
  estable: 'estable',
  normal: 'normal',
  agil: 'ágil',
};

/** Nombre y versión del navegador según el user agent; si no lo reconoce, el user agent entero. */
export function nombreNavegador(ua: string): string {
  let m: RegExpMatchArray | null;
  if ((m = ua.match(/Firefox\/(\d+)/))) return 'Firefox ' + m[1];
  if ((m = ua.match(/Edg\/(\d+)/))) return 'Edge ' + m[1];
  if ((m = ua.match(/Chrome\/(\d+)/))) return 'Chrome ' + m[1];
  if ((m = ua.match(/Version\/([\d.]+).*Safari/))) return 'Safari ' + m[1];
  return ua;
}

/**
 * Versión de macOS que dice el user agent, con el aviso de que puede no ser la
 * real: Safari la congela en 10.15.7 y Firefox en 10.15. null si no es una Mac.
 */
export function macSegunNavegador(ua: string): string | null {
  const m = ua.match(/Mac OS X (\d+(?:[._]\d+)*)/);
  return m ? `${m[1].replace(/_/g, '.')} ${AVISO_MAC}` : null;
}

/** Número con coma decimal y `decimales` fijos; "sin dato" si no hay número. */
function numero(v: number | null, decimales = 0): string {
  if (v === null || !Number.isFinite(v)) return SIN_DATO;
  const redondeado = Number(v.toFixed(decimales)) || 0; // "|| 0" saca el "-0"
  return redondeado.toFixed(decimales).replace('.', ',');
}

/** Hasta dos decimales, sin ceros de más: 2 · 1,5 · 1,25. */
function breve(v: number): string {
  if (!Number.isFinite(v)) return SIN_DATO;
  return String(Number(v.toFixed(2)) || 0).replace('.', ',');
}

function conUnidad(v: number | null, unidad: string, decimales = 0): string {
  const n = numero(v, decimales);
  return n === SIN_DATO ? n : `${n} ${unidad}`;
}

const segundos = (ms: number) => (Number.isFinite(ms) ? `${breve(ms / 1000)} s` : SIN_DATO);
const siNo = (v: boolean | null) => (v === null ? SIN_DATO : v ? 'sí' : 'no');
const tamano = (t: Tamano) => `${numero(t.ancho)} × ${numero(t.alto)}`;
const desplazamiento = (p: Punto) => `x ${conUnidad(p.x, 'px')} · y ${conUnidad(p.y, 'px')}`;
const aciertos = (p: Precision) =>
  `aciertos ${numero(p.aciertos)}/${numero(p.total)} · error ${conUnidad(p.errorPx, 'px')}`;

/** Un texto técnico en una sola línea. */
const unaLinea = (texto: string) => texto.replace(/\s+/g, ' ').trim();

const dos = (n: number) => String(n).padStart(2, '0');

/** dd/mm/aaaa hh:mm en la hora de esta computadora. */
function fechaHora(f: Date): string {
  if (Number.isNaN(f.getTime())) return SIN_DATO;
  return `${dos(f.getDate())}/${dos(f.getMonth() + 1)}/${f.getFullYear()} ${dos(f.getHours())}:${dos(f.getMinutes())}`;
}

function seccion(titulo: string, lineas: string[]): string {
  return [`[${titulo}]`, ...lineas].join('\n');
}

function navegadorYPantalla(d: DatosDiagnostico): string[] {
  return [
    `Navegador: ${unaLinea(nombreNavegador(d.agenteUsuario))}`,
    `macOS: ${macSegunNavegador(d.agenteUsuario) ?? SIN_DATO}`,
    `Pantalla: ${tamano(d.pantalla)} · relación de píxeles ${breve(d.pantalla.relacionPixeles)}`,
    `Vista: ${tamano(d.vista)}`,
    `Pantalla completa: ${siNo(d.pantallaCompleta)}`,
  ];
}

function camaraYRendimiento(c: DatosDiagnostico['camara']): string[] {
  const lineas = [
    `SIMD: ${siNo(c.simd)}`,
    `WebGL2: ${siNo(c.webgl2)}`,
    `Procesador: pedido ${c.procesadorPedido} · activo ${c.procesadorActivo ?? SIN_DATO}`,
  ];
  if (c.resolucionPedida !== undefined) lineas.push(`Resolución pedida: ${numero(c.resolucionPedida)} px de ancho`);
  lineas.push(
    `Video: ${c.video ? tamano(c.video) : SIN_DATO}`,
    `Cuadros por segundo: ${numero(c.cuadrosPorSegundo, 1)}`,
    `Ms por cuadro: ${numero(c.msPorCuadro)}`,
    `Cuadros con parpadeo: ${conUnidad(c.parpadeoPorcentaje, '%', 1)}`,
    `Apertura de ojos: mediana ${numero(c.medianaApertura, 3)} · umbral de parpadeo ${numero(c.umbralParpadeo, 3)}`,
  );
  return lineas;
}

function precision(d: DatosDiagnostico): string[] {
  const c = d.calibracion;
  const calibracion = c
    ? `${fechaHora(new Date(c.fecha))} · ${aciertos(c)} · pantalla ${tamano(c.pantalla)}`
    : 'sin calibrar';
  return [
    `Calibración: ${calibracion}`,
    `Última medición: ${d.medicion ? aciertos(d.medicion) : 'sin medir'}`,
    `Recentrado: ${desplazamiento(d.deriva.base)}`,
    `Corrección automática aprendida: ${desplazamiento(d.deriva.auto)}`,
  ];
}

function ajustes(d: DatosDiagnostico): string[] {
  const a = d.ajustes;
  const lineas = [
    `Tiempo de mirada: ${segundos(a.tiempoMiradaMs)}`,
    `Espera después de elegir: ${segundos(a.esperaMs)}`,
    `Tolerancia: ${conUnidad(a.toleranciaMs, 'ms')}`,
    `Confirmación: ${CONFIRMACION[a.confirmacion] ?? SIN_DATO}`,
    `Reforzar mirando de nuevo: ${siNo(a.reforzar)}`,
  ];
  if (a.suavizado !== undefined) lineas.push(`Suavizado: ${SUAVIZADO[a.suavizado] ?? SIN_DATO}`);
  if (a.correccionAuto !== undefined) lineas.push(`Corrección automática: ${siNo(a.correccionAuto)}`);
  if (a.sonido !== undefined) lineas.push(`Confirmar con un sonido: ${siNo(a.sonido)}`);
  if (a.sensibilidadSonido !== undefined) lineas.push(`Sensibilidad del sonido: ${a.sensibilidadSonido}`);
  lineas.push(
    `Voz: ${d.voz ? `${unaLinea(d.voz.nombre)} (${unaLinea(d.voz.idioma)})` : 'ninguna'}`,
    `Voces locales: ${numero(d.vocesLocales)} · ocultas en línea: ${numero(d.vocesEnLineaOcultas)}`,
    `Ajustes guardados en esta computadora: ${siNo(d.ajustesGuardados)}`,
  );
  return lineas;
}

function contadores(c: DatosDiagnostico['contadores']): string[] {
  const lineas = [
    `Selecciones: ${numero(c.selecciones)}`,
    `«No, me equivoqué»: ${numero(c.meEquivoque)}`,
    `Caras perdidas por más de 1 s: ${numero(c.carasPerdidas)}`,
    `Recentrados: ${numero(c.recentrados)}`,
  ];
  if (c.sonidosDetectados !== undefined) lineas.push(`Sonidos detectados: ${numero(c.sonidosDetectados)}`);
  return lineas;
}

/** Arma el texto del diagnóstico, listo para copiar. */
export function armarDiagnostico(d: DatosDiagnostico): string {
  const encabezado = [
    'Diagnóstico del comunicador por mirada',
    `Versión: ${unaLinea(d.version)}`,
    `Fecha: ${fechaHora(d.fecha)}`,
  ].join('\n');
  return [
    encabezado,
    seccion('Navegador y pantalla', navegadorYPantalla(d)),
    seccion('Cámara y rendimiento', camaraYRendimiento(d.camara)),
    seccion('Precisión', precision(d)),
    seccion('Ajustes', ajustes(d)),
    seccion('Contadores', contadores(d.contadores)),
    seccion('Errores', [`Último error: ${d.ultimoError ? unaLinea(d.ultimoError) : 'ninguno'}`]),
  ].join('\n\n');
}
