// Comunicador por mirada: cámara, mirada, tablero por pantallas y voz.
// main.ts solo conecta los módulos: la lógica está en módulos puros con pruebas.
// Dos modos: Preparación (para el cuidador) y uso (pantalla completa, solo el
// tablero y un encabezado fino). Los ajustes y la calibración se guardan en esta computadora.
// Todo corre en esta computadora: la imagen de la cámara no se envía a ningún lado.
// Solo se descargan de internet la librería MediaPipe y el modelo de la cara.
//
// Tubería por cuadro: rasgos → parpadeo (umbral por fila) → modelo → filtro →
// corrección de la deriva → objetivo más cercano (con histéresis por σ) → selección.

import './estilos.css';
import { cargarAjustes, contextoNav, tiemposDerivados, TOLERANCIA_MS, type Ajustes } from './ajustes';
import { crearAlmacen } from './almacen';
import { Demora } from './demora';
import { armarDiagnostico, nombreNavegador, type DatosDiagnostico } from './diagnostico';
import type { Punto } from './mirada/calibracion';
import {
  calibracionCompatible, cargarCalibracion, guardarCalibracion, type CalibracionGuardada,
} from './mirada/calibracionGuardada';
import {
  calcularRecentrado, CorreccionDeriva, errorSeleccion, medianaPuntos, SugerenciaRecentrar,
} from './mirada/deriva';
import { crearSelector, type Selector } from './mirada/dwell';
import { crearFiltro, umbralSalto, type FiltroMirada } from './mirada/filtro';
import { elegirModelo, medianasPorVentana, nombreVariante, predecir, type Modelo } from './mirada/modelo';
import { margenHisteresis, objetivoCercano, ocupacion, type Rect } from './mirada/objetivo';
import {
  armarMapa, calidadCalibracion, celdaDeCalibracion, medirCelda, recomendar, sigmaCrudaDeCuadros, textoMapa, type MapaPrecision,
} from './mirada/precision';
import {
  aperturaOjos, aperturaPorOjo, aperturasPorFila, DetectorParpadeo, distanciaEntreOjos, rasgosCompletos, umbralDeFila,
  type PuntoCara,
} from './mirada/rasgos';
import { estimarDistanciaCm } from './mirada/ubicacion';
import {
  armarVista, elegir, estadoInicial, vencer,
  type ContextoNav, type EstadoNav, type ResultadoNav, type VistaArmada,
} from './tablero/navegacion';
import { SEGUIR, TEXTOS } from './tablero/vocabulario';
import { crearCalibrador, type PuntoMedido } from './ui/calibrar';
import { iniciarCamara, type Camara } from './ui/camara';
import {
  $, alCambiarPantallaCompleta, almacenamientoLocal, enPantallaCompleta, esControl, pantallaCompleta,
} from './ui/dom';
import { copiarTexto } from './ui/portapapeles';
import { crearEditorBotones } from './ui/editorBotones';
import { crearPreparacion } from './ui/preparacion';
import { crearTablero } from './ui/tablero';
import { VERSION } from './version';
import {
  ColaVoz, desbloquearVoz, elegirVoz, ordenarVoces, sintetizadorDelNavegador, vocesDelNavegador,
} from './voz';

const video = $<HTMLVideoElement>('video');
const punto = $('punto');
const aviso = $('aviso');

// Sin cara (o sin cuadros nuevos de la cámara) por más de esto: se reinicia el filtro.
const REINICIO_FILTRO_MS = 500;
/** Lo filtrado de los últimos 600 ms: para la corrección automática y la sugerencia de recentrar. */
const VENTANA_ELEGIDO_MS = 600;
/** Recentrar: dispersión máxima como fracción del lado menor de la celda. */
const DISPERSION_RECENTRAR = 0.35;
/** Al Empezar se recentra si pasó más de esto desde la última calibración, recentrado o medición. */
const RECENTRAR_AL_EMPEZAR_MS = 60_000;
/** El aviso de que no se pudo recentrar dura esto. */
const AVISO_RECENTRAR_MS = 2000;
/** Píxeles CSS por centímetro, aproximado para una MacBook Pro (≈ 110 px por pulgada). */
const PX_POR_CM = 110 / 2.54;

const TEXTOS_MAIN = {
  recentrar: 'Mirá el centro del círculo, sin mover la cabeza',
  noRecentro: 'No se pudo recentrar: mirá el círculo sin mover la cabeza (R para probar de nuevo)',
  noRecentroPreparacion: 'No se pudo recentrar: mirá el círculo sin mover la cabeza y apretá Empezar de nuevo',
  sugerenciaEncabezado: 'Para el cuidador: conviene recentrar (R)',
  sugerenciaPreparacion: 'Las últimas selecciones quedaron corridas: conviene recentrar.',
  otraPantalla: 'La calibración guardada es de otra pantalla: calibrá de nuevo.',
} as const;

/** Preparación (cuidador), uso (tablero) o calibración. Se elige solo en uso. */
type Modo = 'preparando' | 'usando' | 'calibrando';
let modo: Modo = 'preparando';

// Ajustes guardados en esta computadora (en memoria si el navegador no deja guardar).
const almacen = crearAlmacen(almacenamientoLocal());
let ajustes: Ajustes = cargarAjustes(almacen);
// Los botones editados por el cuidador: el tablero se arma con ellos.
const editorBotones = crearEditorBotones(almacen, () => dibujar());
function ctxNav(): ContextoNav {
  return { ...contextoNav(ajustes), vocabulario: editorBotones.vocabulario };
}

const tableroInicial = () => (ajustes.tablero === 'sino' ? 'sino' : 'inicio');
let nav: EstadoNav = estadoInicial(tableroInicial());
let vista: VistaArmada = armarVista(nav, ctxNav());
let ocupadas: (number | null)[] = [];

function nuevoSelector(): Selector<number> {
  return crearSelector<number>(ajustes.dwell, {
    tiempoMs: ajustes.tiempoMiradaMs,
    esperaMs: ajustes.esperaMs,
    toleranciaMs: TOLERANCIA_MS,
    tiempoDe: (i) =>
      vista.objetivos[i]?.mirada === 'larga' ? tiemposDerivados(ajustes).miradaLargaMs : ajustes.tiempoMiradaMs,
  });
}
let selector = nuevoSelector();
const parpadeo = new DetectorParpadeo();
const deriva = new CorreccionDeriva();
const sugerencia = new SugerenciaRecentrar();
const demoraCara = new Demora(1000, 500);
const calibrador = crearCalibrador({ capa: $('calib'), blanco: $('blanco'), texto: $('calibTexto') });
const tablero = crearTablero($('tablero'), { titulo: $('hTitulo'), ultima: $('hUltima'), estado: $('hEstado') });

const estado = {
  camara: null as Camara | null,
  camaraLista: false,
  pausado: false,
  modelo: null as Modelo | null,
  /** La calibración en uso (con su mapa), guardada o recién hecha. */
  calib: null as CalibracionGuardada | null,
  /** La calibración vino guardada y todavía no se recentró: Empezar recentra. */
  cargada: false,
  /** Última calibración, recentrado o medición (performance.now). */
  ultimaPrecision: -Infinity,
  /** Empezar ya falló una vez al recentrar: la próxima empieza igual. */
  falloRecentrar: false,
  avisoHasta: -Infinity,
  sigma: { cruda: null as Punto | null, filtrada: null as Punto | null },
  margen: { x: 40, y: 40 } as Punto,
  suave: null as Punto | null,
  /** Lo filtrado (sin corregir) y lo corregido de los últimos cuadros. */
  historial: [] as { t: number; filtrado: Punto; punto: Punto }[],
  /** Si en el último cuadro de la cámara había cara, y si los ojos estaban cerrados. */
  cara: false,
  ojosCerrados: false,
  ultimaCaraPuntos: null as PuntoCara[] | null,
  /** Cuándo llegó el último cuadro con cara (para reiniciar el filtro una sola vez). */
  ultimaCara: -Infinity,
  filtroReiniciado: true,
  ultimoCuadro: -Infinity,
  /** Índice del objetivo que se está mirando (para la histéresis). */
  objetivo: null as number | null,
  /** Índice del último elegido en esta vista (se marca en el tablero). */
  elegido: null as number | null,
  mouse: null as Punto | null,
  msProm: 0,
  fpsMostrado: null as number | null,
  cuadrosConCara: 0,
  cuadrosCerrados: 0,
  avisoCara: false,
  sugeria: false,
  ultimoCiclo: 0,
  usoMs: 0,
  ultimoError: null as string | null,
  contadores: {
    selecciones: 0, meEquivoque: 0, carasPerdidas: 0, recentrados: 0, sugerenciasRecentrar: 0, correccionesDeshechas: 0,
  },
};

let filtro: FiltroMirada = crearFiltro(ajustes.suavizado, umbralSalto(null, { ancho: 1, alto: 1 }));

// ---------- Diagnóstico ----------
function setDiag(id: string, txt: string, malo = false): void {
  const el = $(id);
  el.textContent = txt;
  el.className = malo ? 'bad' : '';
}
function mensajeError(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
function anotarError(e: unknown): void {
  estado.ultimoError = mensajeError(e);
  setDiag('dEstado', 'error: ' + estado.ultimoError, true);
}
const mac = navigator.userAgent.match(/Mac OS X ([\d_]+)/);
setDiag('dNav', nombreNavegador(navigator.userAgent) + (mac ? ' · macOS ' + mac[1].replace(/_/g, '.') : ''));
window.addEventListener('error', (e) => anotarError(e.message));
window.addEventListener('unhandledrejection', (e) => anotarError(e.reason));

let avisoActual = '';
function mostrarAviso(txt: string): void {
  if (txt === avisoActual) return;
  avisoActual = txt;
  aviso.textContent = txt;
  aviso.style.display = txt ? 'block' : 'none';
}
function log(txt: string): void {
  $('log').textContent = txt;
}

// ---------- Voz ----------
let vocesLocales: SpeechSynthesisVoice[] = [];
let vocesOcultas = 0;
const voz = new ColaVoz(
  sintetizadorDelNavegador(() => ({ voz: elegirVoz(vocesLocales, ajustes.vozUri), velocidad: ajustes.velocidadVoz })),
  () => performance.now(),
);

// ---------- Preparación ----------

const preparacion = crearPreparacion(almacen, ajustes, {
  alCambiarAjustes(nuevos) {
    const antes = ajustes;
    ajustes = nuevos;
    if (nuevos.dwell !== antes.dwell) selector = nuevoSelector();
    else selector.configurar({ tiempoMs: ajustes.tiempoMiradaMs, esperaMs: ajustes.esperaMs });
    if (nuevos.suavizado !== antes.suavizado) rehacerFiltro();
    // Solo el cuidador cambia de tablero, y solo acá.
    if (nuevos.tablero !== antes.tablero) nav = estadoInicial(tableroInicial());
    // El género cambia las etiquetas; el tablero está armado debajo de Preparación.
    dibujar();
    mostrarVideo();
  },
  alEncenderCamara: () => void encenderCamara(),
  alCalibrar: () => void calibrar(),
  alRecentrar: () => void recentrarDesdePreparacion(),
  alMedir: () => void medirPrecision(),
  alCopiarDiagnostico: () => void copiarDiagnostico(),
  alCambiarMouse(conMouse) {
    soltarSeleccion();
    document.body.classList.toggle('con-mouse', conMouse);
    if (conMouse) preparacion.avisarQueFalta(false);
  },
  alProbarVoz: () => voz.decir('Hola. Esta es la voz que se va a usar.', false),
  alEmpezar: () => void empezar(),
});

/** Solo voces locales en español: una voz en línea mandaría lo que se dice afuera de la Mac. */
function cargarVoces(): void {
  if (!('speechSynthesis' in window)) {
    setDiag('dVoces', 'no disponible', true);
    return;
  }
  const { locales, enLineaOcultas } = ordenarVoces(vocesDelNavegador());
  vocesLocales = locales;
  vocesOcultas = enLineaOcultas;
  preparacion.mostrarVoces(locales);
  const ocultas = enLineaOcultas ? ` · ${enLineaOcultas} en línea, ocultas` : '';
  setDiag('dVoces', (locales.length ? `${locales.length} locales` : 'ninguna local') + ocultas, !locales.length);
}
cargarVoces();
if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = cargarVoces;
// Algunos navegadores dan la lista de voces un rato después.
for (const ms of [250, 1000, 3000]) {
  window.setTimeout(() => {
    if (!vocesLocales.length) cargarVoces();
  }, ms);
}
document.addEventListener('click', desbloquearVoz, { once: true });

// ---------- Tablero y navegación ----------
function dibujar(): void {
  vista = armarVista(nav, ctxNav());
  ocupadas = ocupacion(vista.objetivos.map((o) => o.area));
  tablero.mostrar(vista);
}

/** Aplica lo que devolvió la navegación: decir, mostrar (y exigir salir y volver), redibujar, error. */
function aplicar(res: ResultadoNav, ahora: number): void {
  nav = res.estado;
  for (const ef of res.efectos) {
    if (ef.tipo === 'decir') {
      voz.decir(ef.texto, ef.urgente);
      tablero.encabezado({ ultima: `${TEXTOS.dijo} ${ef.texto}` });
    } else if (ef.tipo === 'mostrar') {
      dibujar();
      selector.exigirSalida(ahora);
      estado.objetivo = null;
      estado.elegido = null;
    } else if (ef.tipo === 'redibujar') {
      dibujar();
      tablero.marcarElegido(estado.elegido);
    } else {
      // "No, me equivoqué": se deshace lo aprendido de la selección anterior.
      estado.contadores.meEquivoque++;
      if (deriva.deshacer(ahora)) estado.contadores.correccionesDeshechas++;
    }
  }
}

const centro = (r: Rect): Punto => ({ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 });

/** Con la cámara, al elegir una celda de 1×1 del tablero: error para la sugerencia y, si está prendida, la corrección. */
function aprenderDeSeleccion(indice: number, ahora: number): void {
  const o = vista.objetivos[indice];
  const r = tablero.rects()[indice];
  if (preparacion.conMouse || !estado.modelo || nav.vista.tipo !== 'tablero' || !o || !r) return;
  if (o.area.filas !== 1 || o.area.columnas !== 1) return;
  const recientes = estado.historial.filter((h) => h.t >= ahora - VENTANA_ELEGIDO_MS);
  const mediana = medianaPuntos(recientes.map((h) => h.punto));
  const celda = tablero.celda();
  if (mediana) sugerencia.agregar(errorSeleccion(mediana, centro(r), celda));
  if (ajustes.correccionAuto) deriva.aprender(recientes.map((h) => h.filtrado), centro(r), celda, ahora);
  mostrarSugerencia();
}

function mostrarSugerencia(): void {
  const sugerir = sugerencia.sugerir;
  if (sugerir && !estado.sugeria) estado.contadores.sugerenciasRecentrar++;
  estado.sugeria = sugerir;
  $('hCuidador').textContent = sugerir ? TEXTOS_MAIN.sugerenciaEncabezado : '';
  preparacion.sugerencia(sugerir ? TEXTOS_MAIN.sugerenciaPreparacion : '');
}

function seleccionar(indice: number, ahora: number): void {
  const objetivo = vista.objetivos[indice];
  if (!objetivo) return;
  estado.contadores.selecciones++;
  estado.elegido = indice;
  tablero.marcarElegido(indice);
  aprenderDeSeleccion(indice, ahora);
  aplicar(elegir(nav, objetivo.id, ahora, ctxNav()), ahora);
}

/** Corta la selección en curso (pausa, calibración, cambio de modo). */
function soltarSeleccion(): void {
  selector.reiniciar();
  estado.objetivo = null;
  tablero.pintar(null, 0);
}

// ---------- Modos ----------
const mostrarVideo = () =>
  video.classList.toggle('visible', modo === 'usando' && ajustes.mostrarCamara && estado.camaraLista);

function ponerModo(m: Modo): void {
  modo = m;
  for (const c of ['preparando', 'usando', 'calibrando'] as const) document.body.classList.toggle(c, c === m);
  // Fuera de Preparación nada queda con el foco: las teclas son para el tablero.
  if (m !== 'preparando' && document.activeElement instanceof HTMLElement) document.activeElement.blur();
  preparacion.ubicarVideo(m === 'preparando');
  mostrarVideo();
}

/**
 * Empezar: hace falta la cámara con un modelo, o probar con el mouse. Con la
 * calibración guardada, o si pasó más de 1 min, recentra antes; si falla se
 * queda en Preparación con el aviso, y la segunda vez empieza igual.
 */
async function empezar(): Promise<void> {
  const conMouse = preparacion.conMouse;
  if (!conMouse && (estado.modelo === null || estado.camara === null)) {
    preparacion.avisarQueFalta(true);
    return;
  }
  preparacion.avisarQueFalta(false);
  pantallaCompleta();
  desbloquearVoz();
  const ahora = performance.now();
  if (!conMouse && (estado.cargada || ahora - estado.ultimaPrecision > RECENTRAR_AL_EMPEZAR_MS)) {
    const r = await recentrarSobreTablero();
    if (r === 'cancelada') return;
    if (!r && !estado.falloRecentrar) {
      estado.falloRecentrar = true;
      preparacion.estadoCalibracion(TEXTOS_MAIN.noRecentroPreparacion, true);
      return;
    }
  }
  estado.falloRecentrar = false;
  estado.pausado = false;
  ponerModo('usando');
  selector.exigirSalida(performance.now());
  estado.objetivo = null;
}

function volverAPreparacion(): void {
  soltarSeleccion();
  ponerModo('preparando');
}

function alternarPausa(): void {
  estado.pausado = !estado.pausado;
  if (estado.pausado) soltarSeleccion();
  else selector.exigirSalida(performance.now());
}

// Teclas, solo en uso y nunca con el foco en un control: Espacio pausa (en el descanso es
// "Inicio"), R recentra y P vuelve a Preparación. Esc cancela la calibración; en paso a paso,
// Espacio confirma que mira el círculo.
document.addEventListener('keydown', (e) => {
  if (e.code === 'Escape' && calibrador.activo) {
    cancelarCalibracion();
    return;
  }
  if (e.code === 'Space' && calibrador.esperandoEspacio) {
    e.preventDefault();
    calibrador.confirmarEspacio();
    return;
  }
  if (modo !== 'usando' || calibrador.activo || e.repeat || e.metaKey || e.ctrlKey || e.altKey || esControl(e.target)) return;
  if (e.code === 'Space') {
    e.preventDefault();
    if (nav.vista.tipo === 'descanso' && !estado.pausado) {
      const ahora = performance.now();
      aplicar(elegir(nav, SEGUIR.id, ahora, ctxNav()), ahora);
    } else {
      alternarPausa();
    }
  } else if (e.code === 'KeyR') {
    e.preventDefault();
    void recentrarEnUso();
  } else if (e.code === 'KeyP') {
    e.preventDefault();
    volverAPreparacion();
  }
});
document.addEventListener('mousemove', (e) => {
  estado.mouse = { x: e.clientX, y: e.clientY };
});

// Sin pantalla completa la mirada puede fallar: en uso, el encabezado lo avisa con un
// botón para el cuidador (con el mouse; no es objetivo de mirada). La selección sigue.
$('hPantallaTexto').textContent = TEXTOS.sinPantallaCompleta;
const bPantalla = $<HTMLButtonElement>('bPantalla');
bPantalla.onclick = () => {
  pantallaCompleta();
  bPantalla.blur();
};
function alCambiarPantalla(): void {
  const completa = enPantallaCompleta();
  document.body.classList.toggle('sin-pantalla-completa', !completa);
  // Al salir de pantalla completa los puntos ya no están donde se miraba: se cancela.
  if (!completa && calibrador.activo) cancelarCalibracion();
}
alCambiarPantallaCompleta(alCambiarPantalla);
alCambiarPantalla();

// ---------- Cámara + MediaPipe ----------
async function encenderCamara(): Promise<void> {
  preparacion.habilitarCamara(false);
  try {
    const opciones = { resolucion: 640, procesador: 'CPU' } as const;
    const camara = await iniciarCamara(video, $<HTMLCanvasElement>('lienzo'), opciones, (fase) => {
      if (fase === 'pidiendo-permiso') {
        setDiag('dEstado', 'pidiendo permiso de cámara…');
        return;
      }
      estado.camaraLista = true;
      mostrarVideo();
      setDiag('dEstado', 'cargando MediaPipe (la primera vez tarda)…');
    });
    estado.camara = camara;
    setDiag('dSimd', camara.simd ? 'sí' : 'no (usa la versión lenta)', !camara.simd);
    setDiag('dEstado', 'listo: mirá a la cámara y calibrá');
    preparacion.habilitarCalibrar(true);
    preparacion.habilitarRecentrarYMedir(estado.modelo !== null);
  } catch (e) {
    anotarError(e);
    estado.camaraLista = false;
    preparacion.habilitarCamara(true);
  }
}

function procesarCuadro(ahora: number): void {
  const camara = estado.camara;
  const cuadro = camara?.procesar(ahora);
  if (!camara || !cuadro) return;
  estado.ultimoCuadro = ahora;
  estado.msProm = estado.msProm ? estado.msProm * 0.9 + cuadro.ms * 0.1 : cuadro.ms;
  if (camara.fps !== null && camara.fps !== estado.fpsMostrado) {
    estado.fpsMostrado = camara.fps;
    setDiag('dFps', camara.fps.toFixed(1), camara.fps < 15);
    setDiag('dMs', estado.msProm.toFixed(0));
  }
  const cara = cuadro.cara;
  const rasgos = cara ? rasgosCompletos(cara) : null;
  estado.cara = rasgos !== null;
  if (!cara || !rasgos) {
    estado.ojosCerrados = false;
    return;
  }
  estado.ultimaCara = ahora;
  estado.ultimaCaraPuntos = cara;
  estado.filtroReiniciado = false;
  const apertura = aperturaOjos(cara);
  // Mirar abajo baja los párpados: el umbral sale de la fila que se miraba.
  const umbralFila = umbralDeFila(estado.suave?.y ?? null, estado.calib?.aperturas ?? null);
  estado.ojosCerrados = parpadeo.actualizar(apertura, umbralFila);
  estado.cuadrosConCara++;
  if (estado.ojosCerrados) estado.cuadrosCerrados++;
  let crudo: Punto | undefined;
  let corregido: Punto | undefined;
  // Con los ojos cerrados el iris no se ve bien: no se toca la mirada.
  if (estado.modelo && !estado.ojosCerrados) {
    crudo = predecir(estado.modelo, rasgos);
    const filtrado = filtro.filtrar(crudo, ahora);
    corregido = deriva.aplicar(filtrado);
    estado.suave = corregido;
    estado.historial.push({ t: ahora, filtrado, punto: corregido });
    while (estado.historial.length && estado.historial[0].t < ahora - VENTANA_ELEGIDO_MS) estado.historial.shift();
  }
  // El calibrador recibe todos los cuadros con cara: saca los parpadeos él.
  calibrador.recibir({ t: ahora, rasgos, apertura, crudo, punto: corregido });
}

/** Hay cara si el último cuadro la tenía y la cámara sigue mandando cuadros. */
function hayCara(ahora: number): boolean {
  return estado.cara && ahora - estado.ultimoCuadro <= REINICIO_FILTRO_MS;
}

/** El filtro del suavizado elegido, con el umbral de salto según la σ cruda. */
function rehacerFiltro(): void {
  filtro = crearFiltro(ajustes.suavizado, umbralSalto(estado.sigma.cruda, tablero.celda()));
  estado.historial = [];
}

function actualizarMargen(): void {
  estado.margen = margenHisteresis(estado.sigma.filtrada ?? estado.sigma.cruda, tablero.celda());
}

// ---------- Calibración, recentrar y medir ----------
const hora = (f: Date) => f.toLocaleTimeString('es-UY', { hour: '2-digit', minute: '2-digit' });
const diaHora = (f: Date) =>
  `${String(f.getDate()).padStart(2, '0')}/${String(f.getMonth() + 1).padStart(2, '0')} ${hora(f)}`;
const pantallaActual = () => ({ ancho: window.screen.width, alto: window.screen.height });
const errorTexto = (px: number) => `error estimado ${Math.round(px)} px (≈ ${(px / PX_POR_CM).toFixed(1).replace('.', ',')} cm)`;

function cancelarCalibracion(): void {
  calibrador.cancelar();
  setDiag('dEstado', 'calibración cancelada');
}

/** Usa una calibración: modelo, parpadeo por fila, σ y mapa. */
function usarCalibracion(c: CalibracionGuardada): void {
  estado.calib = c;
  estado.modelo = c.modelo;
  estado.sigma = { ...c.sigma };
  estado.suave = null;
  sugerencia.reiniciar();
  deriva.reiniciar();
  mostrarSugerencia();
  rehacerFiltro();
  actualizarMargen();
  if (c.mapa) mostrarMapa(c.mapa);
  preparacion.avisarQueFalta(false);
  preparacion.habilitarRecentrarYMedir(estado.camara !== null);
  setDiag('dPrec', errorTexto(c.errorEstimadoPx));
}

function mostrarMapa(m: MapaPrecision): void {
  preparacion.mostrarMapa(m.veredictoCelda, textoMapa(m), recomendar(m).texto);
}

const porcentaje = (p: PuntoMedido) => (p.total ? (100 * p.descartados) / p.total : 0);

async function calibrar(): Promise<void> {
  if (calibrador.activo) return;
  soltarSeleccion();
  ponerModo('calibrando');
  pantallaCompleta();
  let r;
  try {
    r = await calibrador.calibrar(() => tablero.rejilla().map(centro), { pasoAPaso: ajustes.pasoAPaso });
  } finally {
    ponerModo('preparando');
  }
  selector.exigirSalida(performance.now());
  if (r.tipo === 'pocos-datos') {
    const texto = `no se vio bien la cara en ${r.puntosSinCara} puntos: repetí con más luz de frente`;
    setDiag('dEstado', texto, true);
    preparacion.estadoCalibracion(texto.charAt(0).toUpperCase() + texto.slice(1), true);
    return;
  }
  if (r.tipo !== 'lista') return;
  const puntos = r.puntos;
  let eleccion;
  try {
    eleccion = elegirModelo(puntos.map((p) => ({ x: p.x, y: p.y, filas: medianasPorVentana(p.muestras) })));
  } catch (e) {
    anotarError(e);
    preparacion.estadoCalibracion('No se pudo calcular la mirada: calibrá de nuevo', true);
    return;
  }
  const modelo = eleccion.modelo;
  // Mapa de la calibración: el corrimiento dejando el punto afuera y la σ cuadro a cuadro
  // (todos los cuadros sin parpadeo, con el modelo completo y el filtro en uso).
  const cuadros = puntos.map((p) => p.cuadros.map((m) => ({ t: m.t, crudo: predecir(modelo, m.rasgos) })));
  const filtroCalib = crearFiltro(ajustes.suavizado, umbralSalto(sigmaCrudaDeCuadros(cuadros), tablero.celda()));
  const celdas = puntos.map((p, i) => celdaDeCalibracion(p, cuadros[i], filtroCalib, eleccion.corrimientos[i] ?? null));
  const fecha = new Date();
  const mapa = armarMapa(celdas, tablero.celda(), 'calibracion', fecha.toISOString(), eleccion.puntaje);
  const centrosY = [0, 3, 6].map((i) => centro(tablero.rejilla()[i]).y);
  const aperturas = aperturasPorFila(puntos.flatMap((p) => p.muestras.map((m) => ({ y: p.y, apertura: m.apertura }))), centrosY);
  const calib: CalibracionGuardada = {
    modelo,
    pantalla: pantallaActual(),
    fecha: fecha.toISOString(),
    errorEstimadoPx: eleccion.puntaje,
    rehechos: r.rehechos,
    descartados: puntos.map(porcentaje),
    aperturas: aperturas.centrosY.length ? aperturas : null,
    sigma: { cruda: mapa.sigmaCruda, filtrada: mapa.sigma },
    mapa,
  };
  guardarCalibracion(almacen, calib);
  usarCalibracion(calib);
  estado.cargada = false;
  estado.ultimaPrecision = performance.now();
  const calibrado = `Calibrado ${hora(fecha)} · ${nombreVariante(modelo.variante)} · ${errorTexto(calib.errorEstimadoPx)}`;
  const floja = calidadCalibracion(calib.errorEstimadoPx, tablero.celda());
  preparacion.estadoCalibracion(floja ? `${calibrado}. ${floja}` : calibrado, floja !== null);
  setDiag('dEstado', 'calibrado');
  log(calibrado);
}

/**
 * Recentrar: un punto en el centro de la celda del medio, sobre la vista actual.
 * true si quedó recentrado, false si no se pudo, 'cancelada' con Esc.
 */
async function recentrar(): Promise<boolean | 'cancelada'> {
  if (calibrador.activo || !estado.modelo) return false;
  soltarSeleccion();
  const r = await calibrador.fijar(() => centro(tablero.rejilla()[4]), TEXTOS_MAIN.recentrar, { pasoAPaso: ajustes.pasoAPaso });
  // Mientras duró no se eligió nada; al terminar, hay que salir y volver.
  selector.exigirSalida(performance.now());
  estado.objetivo = null;
  if (r === 'cancelada') return r;
  const celda = tablero.celda();
  const crudos = r ? r.muestras.flatMap((m) => (m.crudo ? [m.crudo] : [])) : [];
  const desplazamiento = r
    ? calcularRecentrado(crudos, { x: r.x, y: r.y }, DISPERSION_RECENTRAR * Math.min(celda.ancho, celda.alto))
    : null;
  if (!desplazamiento) return false;
  deriva.fijarBase(desplazamiento);
  filtro.reiniciar();
  estado.historial = [];
  sugerencia.reiniciar();
  mostrarSugerencia();
  estado.contadores.recentrados++;
  estado.cargada = false;
  estado.ultimaPrecision = performance.now();
  return true;
}

/** Desde Preparación (o al Empezar): el tablero se ve debajo de la capa transparente. */
async function recentrarSobreTablero(): Promise<boolean | 'cancelada'> {
  ponerModo('calibrando');
  pantallaCompleta();
  try {
    return await recentrar();
  } finally {
    ponerModo('preparando');
  }
}

async function recentrarDesdePreparacion(): Promise<void> {
  const r = await recentrarSobreTablero();
  if (r === 'cancelada') return;
  preparacion.estadoCalibracion(r ? `Recentrado ${hora(new Date())}` : TEXTOS_MAIN.noRecentro, !r);
}

async function recentrarEnUso(): Promise<void> {
  if (preparacion.conMouse) return;
  const r = await recentrar();
  if (r === false) estado.avisoHasta = performance.now() + AVISO_RECENTRAR_MS;
}

async function medirPrecision(): Promise<void> {
  if (calibrador.activo || !estado.modelo || !estado.calib) return;
  soltarSeleccion();
  ponerModo('calibrando');
  pantallaCompleta();
  let r;
  try {
    r = await calibrador.medir(() => tablero.rejilla().map(centro));
  } finally {
    ponerModo('preparando');
  }
  selector.exigirSalida(performance.now());
  if (r === 'cancelada') return;
  const celdas = r.map((p) =>
    medirCelda({
      centro: p,
      puntos: p.muestras.flatMap((m) => (m.punto ? [m.punto] : [])),
      crudos: p.muestras.flatMap((m) => (m.crudo ? [m.crudo] : [])),
    }));
  const mapa = armarMapa(celdas, tablero.celda(), 'medicion', new Date().toISOString());
  estado.sigma = { cruda: mapa.sigmaCruda, filtrada: mapa.sigma };
  rehacerFiltro();
  actualizarMargen();
  estado.calib = { ...estado.calib, sigma: { ...estado.sigma }, mapa };
  guardarCalibracion(almacen, estado.calib);
  estado.ultimaPrecision = performance.now();
  mostrarMapa(mapa);
  setDiag('dPrec', `${mapa.veredicto.x} en horizontal · ${mapa.veredicto.y} en vertical`, mapa.veredicto.x === 'mal' || mapa.veredicto.y === 'mal');
}

// Calibración guardada al abrir: solo si es de esta pantalla.
const guardada = cargarCalibracion(almacen);
if (guardada) {
  if (calibracionCompatible(guardada, pantallaActual())) {
    usarCalibracion(guardada);
    estado.cargada = true;
    const floja = calidadCalibracion(guardada.errorEstimadoPx, tablero.celda());
    const texto =
      `Calibración guardada del ${diaHora(new Date(guardada.fecha))} · ${nombreVariante(guardada.modelo.variante)} · ` +
      `error estimado ${Math.round(guardada.errorEstimadoPx)} px`;
    preparacion.estadoCalibracion(floja ? `${texto}. ${floja}` : texto, floja !== null);
  } else {
    preparacion.estadoCalibracion(TEXTOS_MAIN.otraPantalla, true);
  }
}

// ---------- Diagnóstico para copiar ----------
const webgl2 = (() => {
  try {
    return document.createElement('canvas').getContext('webgl2') !== null;
  } catch {
    return false;
  }
})();

function datosDiagnostico(): DatosDiagnostico {
  const camara = estado.camara;
  const tamano = camara?.tamanoVideo() ?? null;
  const cara = estado.ultimaCaraPuntos;
  const c = estado.calib;
  const aperturas = c?.aperturas ?? null;
  const elegida = elegirVoz(vocesLocales, ajustes.vozUri);
  return {
    version: VERSION,
    fecha: new Date(),
    agenteUsuario: navigator.userAgent,
    pantalla: { ancho: window.screen.width, alto: window.screen.height, relacionPixeles: window.devicePixelRatio },
    vista: { ancho: window.innerWidth, alto: window.innerHeight },
    pantallaCompleta: enPantallaCompleta(),
    camara: {
      estado: camara ? 'encendida' : estado.camaraLista ? 'cargando' : 'apagada',
      simd: camara ? camara.simd : null,
      webgl2,
      procesadorPedido: 'CPU',
      procesadorActivo: camara ? camara.delegado : null,
      resolucionPedida: 640,
      video: tamano,
      cuadrosPorSegundo: camara?.fps ?? null,
      msPorCuadro: estado.msProm || null,
      distanciaCm: cara && tamano && tamano.alto ? estimarDistanciaCm(distanciaEntreOjos(cara, tamano.ancho / tamano.alto)) : null,
      parpadeoPorcentaje: estado.cuadrosConCara ? (100 * estado.cuadrosCerrados) / estado.cuadrosConCara : null,
      medianaApertura: parpadeo.mediana,
      umbralParpadeo: estado.cuadrosConCara ? parpadeo.ultimoUmbral : null,
      aperturaPorOjo: cara ? aperturaPorOjo(cara) : null,
    },
    parpadeo: {
      umbralPorFila: aperturas ? aperturas.centrosY.map((y) => umbralDeFila(y, aperturas) ?? NaN) : null,
      descartadosCalibracion: c ? c.descartados : null,
    },
    calibracion: c ? { fecha: c.fecha, pantalla: c.pantalla, errorEstimadoPx: c.errorEstimadoPx, rehechos: c.rehechos } : null,
    modelo: c ? c.modelo.variante : null,
    mapa: c?.mapa ?? null,
    sigma: estado.sigma,
    margen: estado.margen,
    umbralSaltoPx: ajustes.suavizado === 'ventana' ? umbralSalto(estado.sigma.cruda, tablero.celda()) : null,
    deriva: {
      base: deriva.base,
      auto: deriva.auto,
      sugerirRecentrar: sugerencia.sugerir,
      medianaErrorUltimas: sugerencia.medianaUltimas,
    },
    ajustes: {
      tiempoMiradaMs: ajustes.tiempoMiradaMs,
      esperaMs: ajustes.esperaMs,
      toleranciaMs: TOLERANCIA_MS,
      confirmacion: ajustes.confirmacion,
      reforzar: ajustes.reforzar,
      tablero: ajustes.tablero,
      dwell: ajustes.dwell,
      suavizado: ajustes.suavizado,
      correccionAuto: ajustes.correccionAuto,
      pasoAPaso: ajustes.pasoAPaso,
    },
    modoMouse: preparacion.conMouse ? 'sin-ruido' : 'no',
    voz: elegida ? { nombre: elegida.name, idioma: elegida.lang } : null,
    vocesLocales: vocesLocales.length,
    vocesEnLineaOcultas: vocesOcultas,
    ajustesGuardados: almacen.persistente,
    contadores: { ...estado.contadores, minutosDeUso: estado.usoMs / 60_000 },
    ultimoError: estado.ultimoError,
  };
}

async function copiarDiagnostico(): Promise<void> {
  const copiado = await copiarTexto(armarDiagnostico(datosDiagnostico()), $<HTMLTextAreaElement>('tDiag'));
  preparacion.estadoCopia(copiado ? 'Copiado ✓' : 'Copiá con Cmd+C');
}

// ---------- Cada cuadro ----------
function dibujarPunto(mirada: Punto | null): void {
  if (ajustes.mostrarPunto && mirada) {
    punto.style.display = 'block';
    punto.style.left = mirada.x + 'px';
    punto.style.top = mirada.y + 'px';
  } else {
    punto.style.display = 'none';
  }
}

function ciclo(ahora: number): void {
  try {
    procesarCuadro(ahora);
  } catch (e) {
    anotarError(e);
  }
  if (!estado.filtroReiniciado && ahora - estado.ultimaCara > REINICIO_FILTRO_MS) {
    filtro.reiniciar();
    estado.filtroReiniciado = true;
  }
  if (modo === 'usando' && estado.ultimoCiclo) estado.usoMs += Math.min(1000, ahora - estado.ultimoCiclo);
  estado.ultimoCiclo = ahora;

  const conMouse = preparacion.conMouse;
  const cara = hayCara(ahora);
  let mirada: Punto | null = null;
  if (conMouse) mirada = estado.mouse;
  else if (estado.modelo && cara) mirada = estado.suave;
  // Solo se elige en uso: en Preparación y al calibrar o recentrar, nada.
  const enUso = modo === 'usando' && !calibrador.activo;
  dibujarPunto(enUso ? mirada : null);

  // "No veo la cara": aparece al segundo sin cara y se va al medio segundo con cara.
  const sinCara = enUso && !conMouse && estado.modelo !== null && !cara && !estado.pausado;
  const avisoCara = demoraCara.actualizar(sinCara, ahora);
  if (avisoCara && !estado.avisoCara) estado.contadores.carasPerdidas++;
  estado.avisoCara = avisoCara;
  const textoEstado = !enUso ? '' : estado.pausado ? TEXTOS.enPausa : avisoCara ? TEXTOS.noVeoLaCara : '';
  const avisoRecentrar = enUso && ahora < estado.avisoHasta ? TEXTOS_MAIN.noRecentro : '';
  mostrarAviso(avisoRecentrar || (enUso && estado.pausado ? TEXTOS.enPausaTeclas : textoEstado));
  tablero.encabezado({ estado: textoEstado });

  aplicar(vencer(nav, ahora), ahora);

  if (enUso && !estado.pausado) {
    // Sin mirada, o con los ojos cerrados, no carga nada: nunca se elige así.
    let bajo: number | null = null;
    if (mirada && (conMouse || !estado.ojosCerrados)) {
      estado.objetivo = objetivoCercano(mirada, tablero.rects(), estado.objetivo, {
        rejilla: tablero.rejilla(),
        ocupadas,
        margen: estado.margen,
      });
      bajo = estado.objetivo;
    } else if (!mirada) {
      estado.objetivo = null;
    }
    const r = selector.actualizar(bajo, ahora);
    tablero.pintar(r.elegido === null ? r.objetivo : null, r.progreso);
    if (r.elegido !== null) seleccionar(r.elegido, ahora);
  }

  requestAnimationFrame(ciclo);
}

ponerModo('preparando');
dibujar();
actualizarMargen();
requestAnimationFrame(ciclo);
