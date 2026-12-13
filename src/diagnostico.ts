// Diagnóstico para copiar y mandar después de una prueba (por ejemplo en la
// Mac vieja): texto plano en español, agrupado en secciones.
//
// Privacidad: lleva solo números, nombres técnicos y valores de ajustes.
// Ningún campo lleva frases dichas ni texto que haya escrito alguien.

import type { Ajustes, Resolucion } from './ajustes';
import type { Punto } from './mirada/calibracion';
import type { Sensibilidad } from './sonido/detector';

export interface Tamano {
  ancho: number;
  alto: number;
}

/** Veredicto de la fórmula de Feit para un eje o una celda. */
export type Veredicto = 'bien' | 'justo' | 'mal';

/**
 * Mapa de precisión de 9 celdas. Lo arma precision.ts: su MapaPrecision tiene
 * que poder asignarse a este tipo (no se importa, así el diagnóstico no depende de él).
 */
export interface MapaDiag {
  origen: 'calibracion' | 'medicion';
  /** Fecha ISO de la medición. */
  fecha: string;
  /** Por eje (px): mediana del |corrimiento| de las celdas. */
  corrimiento: Punto;
  /** Por eje (px): mediana de las dispersiones de las celdas. */
  sigma: Punto;
  /** Por eje (px): tamaño mínimo de Feit, S = 2(O + 2σ). */
  tamanoMinimo: Punto;
  celda: { ancho: number; alto: number };
  veredicto: { x: Veredicto; y: Veredicto };
  /** Las 9 celdas, fila por fila (null: sin datos). */
  veredictoCelda: (Veredicto | null)[];
}

/**
 * Variante del modelo de mirada. La elige modelo.ts: su Variante tiene que poder
 * asignarse a este tipo. Ojo A: el derecho de la persona; B: el izquierdo.
 */
export interface VarianteDiag {
  ojo: 'promedio' | 'a' | 'b';
  cuadratico: boolean;
  cabeza: boolean;
  lambda: number;
}

/** Mouse en lugar de la cámara: sin ruido, o con el ruido de un perfil del simulador. */
export type ModoMouse = 'no' | 'sin-ruido' | 'bueno' | 'webcam' | 'inestable' | 'nistagmo' | 'deriva';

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
    /** Si la cámara está prendida: apagada, los datos de la cámara dicen «cámara apagada». */
    estado: 'apagada' | 'cargando' | 'encendida';
    /** null mientras MediaPipe no cargó. */
    simd: boolean | null;
    webgl2: boolean | null;
    procesadorPedido: 'CPU' | 'GPU';
    /** null mientras MediaPipe no cargó. */
    procesadorActivo: 'CPU' | 'GPU' | null;
    /** Ancho pedido a la cámara. */
    resolucionPedida: Resolucion;
    /** Tamaño real del video. */
    video: Tamano | null;
    cuadrosPorSegundo: number | null;
    msPorCuadro: number | null;
    /** Distancia a la pantalla estimada con la separación de los ojos (cm). */
    distanciaCm: number | null;
    /** Porcentaje (0 a 100) de cuadros con los ojos cerrados. */
    parpadeoPorcentaje: number | null;
    /** Mediana de la apertura de los ojos y umbral de parpadeo que salen de ella. */
    medianaApertura: number | null;
    umbralParpadeo: number | null;
    /** Apertura de cada ojo en el último cuadro con cara (A: el derecho de la persona). */
    aperturaPorOjo: { a: number; b: number } | null;
  };
  /** Parpadeo según la fila mirada, aprendido al calibrar. */
  parpadeo: {
    /** Umbral de cada fila, de arriba abajo. */
    umbralPorFila: number[] | null;
    /** Porcentaje de cuadros descartados en cada punto de calibración, fila por fila. */
    descartadosCalibracion: number[] | null;
  };
  /** Calibración en uso, con la fecha ISO como se guarda. */
  calibracion: { fecha: string; pantalla: Tamano; errorEstimadoPx: number; rehechos: number } | null;
  /** Variante del modelo elegida al calibrar. */
  modelo: VarianteDiag | null;
  /** Último mapa de precisión (de la calibración o medido). */
  mapa: MapaDiag | null;
  /** Dispersión de la mirada por eje (px): la cruda del modelo y la filtrada. */
  sigma: { cruda: Punto | null; filtrada: Punto | null };
  /** Margen de la histéresis por eje (px). */
  margen: Punto;
  /** Umbral de salto del filtro de ventana (px). */
  umbralSaltoPx: number | null;
  /** Desplazamientos de CorreccionDeriva (px) y la sugerencia de recentrar (error en fracciones de celda). */
  deriva: { base: Punto; auto: Punto; sugerirRecentrar: boolean; medianaErrorUltimas: number | null };
  ajustes: {
    tiempoMiradaMs: number;
    esperaMs: number;
    toleranciaMs: number;
    confirmacion: 'despues' | 'antes' | 'no';
    reforzar: boolean;
    tablero: Ajustes['tablero'];
    dwell: Ajustes['dwell'];
    suavizado: Ajustes['suavizado'];
    correccionAuto: boolean;
    pasoAPaso: boolean;
    /** Fase 5. */
    sonido?: boolean;
    /** Fase 5. */
    sensibilidadSonido?: Sensibilidad;
  };
  /** Mouse en lugar de la cámara (es de la sesión: no se guarda). */
  modoMouse: ModoMouse;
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
    /** Minutos con el tablero en uso. */
    minutosDeUso: number;
    /** Veces que se prendió la sugerencia de recentrar. */
    sugerenciasRecentrar: number;
    /** Correcciones automáticas deshechas con "No, me equivoqué". */
    correccionesDeshechas: number;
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
const SUAVIZADO: Record<DatosDiagnostico['ajustes']['suavizado'], string> = {
  estable: 'estable',
  normal: 'normal',
  agil: 'ágil',
  ventana: 'para mirada inestable (ventana)',
};
const SELECCION: Record<DatosDiagnostico['ajustes']['dwell'], string> = {
  clasico: 'clásica',
  acumula: 'acumula',
};
const TABLERO: Record<DatosDiagnostico['ajustes']['tablero'], string> = {
  completo: 'completo (3×3)',
  sino: 'solo Sí / No',
};
const OJO: Record<VarianteDiag['ojo'], string> = {
  promedio: 'promedio de los dos ojos',
  a: 'solo el ojo derecho (A)',
  b: 'solo el ojo izquierdo (B)',
};
const ORIGEN_MAPA: Record<MapaDiag['origen'], string> = {
  medicion: 'medido',
  calibracion: 'de la calibración',
};
/** Una celda del mapa sin datos. */
const CELDA_SIN_DATO = '—';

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
/** Un valor por eje, en px sin decimales: "50 · 48". */
const par = (p: Punto | null) => (p ? `${numero(p.x)} · ${numero(p.y)}` : SIN_DATO);

/** De a 3 por fila, como el tablero: "a b c / d e f / g h i". */
function enFilas(valores: readonly string[], separador: string): string {
  const filas: string[] = [];
  for (let i = 0; i < valores.length; i += 3) filas.push(valores.slice(i, i + 3).join(separador));
  return filas.join(' / ');
}

/** Un texto técnico en una sola línea. */
const unaLinea = (texto: string) => texto.replace(/\s+/g, ' ').trim();

const dos = (n: number) => String(n).padStart(2, '0');

/** dd/mm/aaaa hh:mm en la hora de esta computadora. */
function fechaHora(f: Date): string {
  if (Number.isNaN(f.getTime())) return SIN_DATO;
  return `${dos(f.getDate())}/${dos(f.getMonth() + 1)}/${f.getFullYear()} ${dos(f.getHours())}:${dos(f.getMinutes())}`;
}

/** dd/mm hh:mm en la hora de esta computadora. */
function diaHora(f: Date): string {
  if (Number.isNaN(f.getTime())) return SIN_DATO;
  return `${dos(f.getDate())}/${dos(f.getMonth() + 1)} ${dos(f.getHours())}:${dos(f.getMinutes())}`;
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
  const porOjo = c.aperturaPorOjo;
  // Con la cámara apagada no hay nada que medir: se dice, en lugar de «sin dato».
  const apagada = c.estado !== 'encendida' ? `cámara ${c.estado}` : null;
  const deCamara = (texto: string) => apagada ?? texto;
  return [
    `Cámara: ${c.estado}`,
    `SIMD: ${deCamara(siNo(c.simd))}`,
    `WebGL2: ${siNo(c.webgl2)}`,
    `Procesador: pedido ${c.procesadorPedido} · activo ${deCamara(c.procesadorActivo ?? SIN_DATO)}`,
    `Resolución pedida: ${numero(c.resolucionPedida)} px de ancho`,
    `Video: ${deCamara(c.video ? tamano(c.video) : SIN_DATO)}`,
    `Cuadros por segundo: ${deCamara(numero(c.cuadrosPorSegundo, 1))}`,
    `Ms por cuadro: ${deCamara(numero(c.msPorCuadro))}`,
    `Distancia estimada: ${deCamara(conUnidad(c.distanciaCm, 'cm'))}`,
    `Cuadros con parpadeo: ${deCamara(conUnidad(c.parpadeoPorcentaje, '%', 1))}`,
    `Apertura de ojos: ${apagada ?? `mediana ${numero(c.medianaApertura, 3)} · umbral de parpadeo ${numero(c.umbralParpadeo, 3)}`}`,
    `Apertura por ojo: ${deCamara(porOjo ? `A ${numero(porOjo.a, 3)} · B ${numero(porOjo.b, 3)}` : SIN_DATO)}`,
  ];
}

function parpadeo(p: DatosDiagnostico['parpadeo']): string[] {
  const umbrales = p.umbralPorFila?.length ? p.umbralPorFila.map((u) => numero(u, 3)).join(' · ') : SIN_DATO;
  const descartados = p.descartadosCalibracion?.length
    ? enFilas(p.descartadosCalibracion.map((v) => numero(v)), ' · ')
    : SIN_DATO;
  return [`Umbral por fila: ${umbrales}`, `Descartados al calibrar (%): ${descartados}`];
}

/** "promedio de los dos ojos · lineal · sin cabeza · λ 0,1". */
function variante(v: VarianteDiag): string {
  return [
    OJO[v.ojo] ?? SIN_DATO,
    v.cuadratico ? 'cuadrático' : 'lineal',
    v.cabeza ? 'con cabeza' : 'sin cabeza',
    `λ ${breve(v.lambda)}`,
  ].join(' · ');
}

/** Una línea por eje con el corrimiento, la dispersión y el tamaño mínimo, y los veredictos de las 9 celdas. */
function mapa(m: MapaDiag): string[] {
  const cuando = `${ORIGEN_MAPA[m.origen] ?? SIN_DATO} ${diaHora(new Date(m.fecha))}`;
  const eje = (nombre: string, corrimiento: number, sigma: number, minimo: number, lado: number, v: Veredicto) =>
    `Mapa (${cuando}): ${nombre} corrimiento ${numero(corrimiento)} · dispersión ${numero(sigma)}` +
    ` · mínimo ${numero(minimo)} de ${numero(lado)} px → ${v}`;
  return [
    eje('horizontal', m.corrimiento.x, m.sigma.x, m.tamanoMinimo.x, m.celda.ancho, m.veredicto.x),
    eje('vertical', m.corrimiento.y, m.sigma.y, m.tamanoMinimo.y, m.celda.alto, m.veredicto.y),
    `Celdas: ${enFilas(m.veredictoCelda.map((v) => v ?? CELDA_SIN_DATO), ' ')}`,
  ];
}

function precision(d: DatosDiagnostico): string[] {
  const c = d.calibracion;
  const calibracion = c
    ? `${fechaHora(new Date(c.fecha))} · error estimado ${conUnidad(c.errorEstimadoPx, 'px')}` +
      ` · puntos rehechos ${numero(c.rehechos)} · pantalla ${tamano(c.pantalla)}`
    : 'sin calibrar';
  const deriva = d.deriva;
  return [
    `Calibración: ${calibracion}`,
    `Modelo: ${d.modelo ? variante(d.modelo) : 'sin calibrar'}`,
    ...(d.mapa ? mapa(d.mapa) : ['Mapa: sin medir']),
    `Dispersión: cruda ${par(d.sigma.cruda)} · filtrada ${par(d.sigma.filtrada)} · margen ${par(d.margen)}` +
      ` · salto ${conUnidad(d.umbralSaltoPx, 'px')}`,
    `Recentrado: ${desplazamiento(deriva.base)}`,
    `Corrección automática aprendida: ${desplazamiento(deriva.auto)}`,
    `Sugerir recentrar: ${siNo(deriva.sugerirRecentrar)}` +
      ` (mediana de las últimas 3: ${conUnidad(deriva.medianaErrorUltimas, 'de celda', 2)})`,
  ];
}

/** "Mouse: no", "Mouse: sin ruido" o "Mouse con ruido: inestable". */
function modoMouse(m: ModoMouse): string {
  if (m === 'no') return 'Mouse: no';
  if (m === 'sin-ruido') return 'Mouse: sin ruido';
  return `Mouse con ruido: ${m}`;
}

function ajustes(d: DatosDiagnostico): string[] {
  const a = d.ajustes;
  const lineas = [
    `Tiempo de mirada: ${segundos(a.tiempoMiradaMs)}`,
    `Espera después de elegir: ${segundos(a.esperaMs)}`,
    `Tolerancia: ${conUnidad(a.toleranciaMs, 'ms')}`,
    `Confirmación: ${CONFIRMACION[a.confirmacion] ?? SIN_DATO}`,
    `Reforzar mirando de nuevo: ${siNo(a.reforzar)}`,
    `Tablero: ${TABLERO[a.tablero] ?? SIN_DATO}`,
    `Selección: ${SELECCION[a.dwell] ?? SIN_DATO}`,
    `Suavizado: ${SUAVIZADO[a.suavizado] ?? SIN_DATO}`,
    `Corrección automática: ${siNo(a.correccionAuto)}`,
    `Calibrar paso a paso: ${siNo(a.pasoAPaso)}`,
    modoMouse(d.modoMouse),
  ];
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
    `Minutos de uso: ${numero(c.minutosDeUso)}`,
    `Sugerencias de recentrar: ${numero(c.sugerenciasRecentrar)}`,
    `Correcciones deshechas: ${numero(c.correccionesDeshechas)}`,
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
    seccion('Parpadeo', parpadeo(d.parpadeo)),
    seccion('Precisión', precision(d)),
    seccion('Ajustes', ajustes(d)),
    seccion('Contadores', contadores(d.contadores)),
    seccion('Errores', [`Último error: ${d.ultimoError ? unaLinea(d.ultimoError) : 'ninguno'}`]),
  ].join('\n\n');
}
