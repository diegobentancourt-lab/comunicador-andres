// Comunicador por mirada: cámara, mirada, tablero por pantallas y voz.
// main.ts solo conecta los módulos: la lógica está en módulos puros con pruebas.
// Todo corre en esta computadora: la imagen de la cámara no se envía a ningún lado.
// Solo se descargan de internet la librería MediaPipe y el modelo de la cara.

import './estilos.css';
import { AJUSTES_INICIALES, contextoNav, tiemposDerivados, TOLERANCIA_MS, type Ajustes } from './ajustes';
import { Demora } from './demora';
import { predecir, PUNTOS_CALIBRACION, type Modelo, type Punto } from './mirada/calibracion';
import { SelectorDwell } from './mirada/dwell';
import { FiltroUnEuro } from './mirada/filtro';
import { objetivoConHisteresis } from './mirada/objetivo';
import { aperturaOjos, DetectorParpadeo, rasgosMirada } from './mirada/rasgos';
import {
  armarVista, elegir, estadoInicial, vencer,
  type EstadoNav, type ResultadoNav, type VistaArmada,
} from './tablero/navegacion';
import { SEGUIR, TEXTOS } from './tablero/vocabulario';
import { crearCalibrador } from './ui/calibrar';
import { iniciarCamara, type Camara } from './ui/camara';
import { $, alCambiarPantallaCompleta, pantallaCompleta } from './ui/dom';
import { crearTablero } from './ui/tablero';
import {
  ColaVoz, desbloquearVoz, elegirVoz, ordenarVoces, sintetizadorDelNavegador, vocesDelNavegador,
} from './voz';

const video = $<HTMLVideoElement>('video');
const punto = $('punto');
const aviso = $('aviso');
const rDwell = $<HTMLInputElement>('rDwell');
const sVoz = $<HTMLSelectElement>('sVoz');
const cPunto = $<HTMLInputElement>('cPunto');
const cVideo = $<HTMLInputElement>('cVideo');
const cMouse = $<HTMLInputElement>('cMouse');

// Margen (px) para no soltar la celda que se está mirando por temblor en el borde.
const MARGEN_HISTERESIS = 40;
// Celdas de Inicio para medir la precisión: esquinas y centro de la grilla 3×3.
const CELDAS_VALIDACION = [0, 2, 4, 6, 8];
// Sin cara (o sin cuadros nuevos de la cámara) por más de esto: se reinicia el filtro.
const REINICIO_FILTRO_MS = 500;

// Ajustes en memoria (se guardan desde la Fase 3); el tiempo de mirada sale del control.
const ajustes: Ajustes = { ...AJUSTES_INICIALES, tiempoMiradaMs: Math.round(Number(rDwell.value) * 1000) };

let nav: EstadoNav = estadoInicial();
let vista: VistaArmada = armarVista(nav, contextoNav(ajustes));

const selector = new SelectorDwell<number>({
  tiempoMs: ajustes.tiempoMiradaMs,
  esperaMs: ajustes.esperaMs,
  toleranciaMs: TOLERANCIA_MS,
  tiempoDe: (i) =>
    vista.objetivos[i]?.mirada === 'larga' ? tiemposDerivados(ajustes).miradaLargaMs : ajustes.tiempoMiradaMs,
});
const filtro = new FiltroUnEuro();
const parpadeo = new DetectorParpadeo();
const demoraCara = new Demora(1000, 500);
const calibrador = crearCalibrador({ capa: $('calib'), blanco: $('blanco'), texto: $('calibTexto') });
const tablero = crearTablero($('tablero'), { titulo: $('hTitulo'), ultima: $('hUltima'), estado: $('hEstado') });

const estado = {
  camara: null as Camara | null,
  camaraLista: false,
  pausado: false,
  modelo: null as Modelo | null,
  suave: null as Punto | null,
  /** Si en el último cuadro de la cámara había cara, y si los ojos estaban cerrados. */
  cara: false,
  ojosCerrados: false,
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
  seleccionados: 0,
  errores: 0,
};

// ---------- Diagnóstico ----------
function setDiag(id: string, txt: string, malo = false): void {
  const el = $(id);
  el.textContent = txt;
  el.className = malo ? 'bad' : '';
}
function mensajeError(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
function nombreNavegador(): string {
  const ua = navigator.userAgent;
  let m: RegExpMatchArray | null;
  if ((m = ua.match(/Firefox\/(\d+)/))) return 'Firefox ' + m[1];
  if ((m = ua.match(/Edg\/(\d+)/))) return 'Edge ' + m[1];
  if ((m = ua.match(/Chrome\/(\d+)/))) return 'Chrome ' + m[1];
  if ((m = ua.match(/Version\/([\d.]+).*Safari/))) return 'Safari ' + m[1];
  return ua;
}
const mac = navigator.userAgent.match(/Mac OS X ([\d_]+)/);
setDiag('dNav', nombreNavegador() + (mac ? ' · macOS ' + mac[1].replace(/_/g, '.') : ''));
window.addEventListener('error', (e) => setDiag('dEstado', 'error: ' + e.message, true));
window.addEventListener('unhandledrejection', (e) => setDiag('dEstado', 'error: ' + mensajeError(e.reason), true));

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
const voz = new ColaVoz(
  sintetizadorDelNavegador(() => ({ voz: elegirVoz(vocesLocales, ajustes.vozUri), velocidad: ajustes.velocidadVoz })),
  () => performance.now(),
);
/** Solo voces locales en español: una voz en línea mandaría lo que se dice afuera de la Mac. */
function cargarVoces(): void {
  if (!('speechSynthesis' in window)) {
    setDiag('dVoces', 'no disponible', true);
    return;
  }
  const { locales, enLineaOcultas } = ordenarVoces(vocesDelNavegador());
  vocesLocales = locales;
  sVoz.textContent = '';
  for (const v of locales) {
    const o = document.createElement('option');
    o.value = v.voiceURI;
    o.textContent = `${v.name} (${v.lang})`;
    sVoz.appendChild(o);
  }
  const elegida = elegirVoz(locales, ajustes.vozUri);
  if (elegida) sVoz.value = elegida.voiceURI;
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
sVoz.onchange = () => {
  ajustes.vozUri = sVoz.value;
};
$('bVoz').onclick = () => voz.decir('Hola. Esta es la voz que se va a usar.', false);
document.addEventListener('click', desbloquearVoz, { once: true });

// ---------- Tablero y navegación ----------
function dibujar(): void {
  vista = armarVista(nav, contextoNav(ajustes));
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
      estado.errores++;
    }
  }
}

function seleccionar(indice: number, ahora: number): void {
  const objetivo = vista.objetivos[indice];
  if (!objetivo) return;
  estado.seleccionados++;
  estado.elegido = indice;
  tablero.marcarElegido(indice);
  aplicar(elegir(nav, objetivo.id, ahora, contextoNav(ajustes)), ahora);
}

/** Corta la selección en curso (pausa, calibración, cambio de modo). */
function soltarSeleccion(): void {
  selector.reiniciar();
  estado.objetivo = null;
  tablero.pintar(null, 0);
}

// ---------- Controles ----------
rDwell.oninput = () => {
  $('tDwell').textContent = rDwell.value.replace('.', ',') + ' s';
  ajustes.tiempoMiradaMs = Math.round(Number(rDwell.value) * 1000);
  selector.configurar({ tiempoMs: ajustes.tiempoMiradaMs });
};
cMouse.onchange = soltarSeleccion;
const mostrarVideo = () => video.classList.toggle('visible', cVideo.checked && estado.camaraLista);
cVideo.onchange = mostrarVideo;
function alternarPausa(): void {
  estado.pausado = !estado.pausado;
  $('bPausa').textContent = estado.pausado ? 'Reanudar (barra espaciadora)' : 'Pausa (barra espaciadora)';
  if (estado.pausado) soltarSeleccion();
  else selector.exigirSalida(performance.now());
}
$('bPausa').onclick = alternarPausa;
document.addEventListener('keydown', (e) => {
  const enLista = (e.target as HTMLElement).tagName === 'SELECT';
  if (e.code === 'Space' && !enLista) {
    e.preventDefault();
    // En el descanso, Espacio es "Seguir".
    if (nav.vista.tipo === 'descanso' && !estado.pausado && !calibrador.activo) {
      const ahora = performance.now();
      aplicar(elegir(nav, SEGUIR.id, ahora, contextoNav(ajustes)), ahora);
    } else {
      alternarPausa();
    }
  }
  if (e.code === 'Escape' && calibrador.activo) cancelarCalibracion();
  if (e.code === 'KeyH' && !e.metaKey && !e.ctrlKey && !e.altKey && !enLista) alternarControles();
});
document.addEventListener('mousemove', (e) => {
  estado.mouse = { x: e.clientX, y: e.clientY };
});
$('bPantalla').onclick = pantallaCompleta;
/** El tablero va debajo del panel y del diagnóstico (hasta la Fase 3). */
function ajustarTablero(): void {
  $('uso').style.top = $('panel').offsetHeight + $('diag').offsetHeight + 'px';
}
window.addEventListener('resize', ajustarTablero);
alCambiarPantallaCompleta(ajustarTablero);
function alternarControles(): void {
  document.body.classList.toggle('sin-controles');
  ajustarTablero();
  soltarSeleccion();
}
$('bOcultar').onclick = alternarControles;
ajustarTablero();
dibujar();

// ---------- Cámara + MediaPipe ----------
async function encenderCamara(): Promise<void> {
  const boton = $<HTMLButtonElement>('bCamara');
  boton.disabled = true;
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
    $<HTMLButtonElement>('bCalibrar').disabled = false;
  } catch (e) {
    setDiag('dEstado', 'error: ' + mensajeError(e), true);
    boton.disabled = false;
  }
}
$('bCamara').onclick = () => void encenderCamara();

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
  const rasgos = cara ? rasgosMirada(cara) : null;
  estado.cara = rasgos !== null;
  if (!cara || !rasgos) {
    estado.ojosCerrados = false;
    return;
  }
  estado.ultimaCara = ahora;
  estado.filtroReiniciado = false;
  // Con los ojos cerrados el iris no se ve bien: no se tocan la mirada ni las muestras.
  estado.ojosCerrados = parpadeo.actualizar(aperturaOjos(cara));
  if (estado.ojosCerrados) return;
  calibrador.recibir(rasgos);
  if (estado.modelo) estado.suave = filtro.filtrar(predecir(estado.modelo, rasgos), ahora);
}

/** Hay cara si el último cuadro la tenía y la cámara sigue mandando cuadros. */
function hayCara(ahora: number): boolean {
  return estado.cara && ahora - estado.ultimoCuadro <= REINICIO_FILTRO_MS;
}

// ---------- Calibración ----------
function cancelarCalibracion(): void {
  calibrador.cancelar();
  setDiag('dEstado', 'calibración cancelada');
}
async function calibrar(): Promise<void> {
  if (calibrador.activo) return;
  // La precisión se mide sobre celdas de Inicio.
  aplicar({ estado: estadoInicial(), efectos: [{ tipo: 'mostrar' }] }, performance.now());
  soltarSeleccion();
  pantallaCompleta();
  const r = await calibrador.calibrar(
    () => PUNTOS_CALIBRACION.map(([fx, fy]) => ({ x: fx * window.innerWidth, y: fy * window.innerHeight })),
    () => CELDAS_VALIDACION.map((i) => tablero.rects()[i]),
  );
  selector.exigirSalida(performance.now());
  if (r.tipo === 'pocos-datos') {
    setDiag('dEstado', `no se vio bien la cara en ${r.puntosSinCara} puntos: repetí con más luz de frente`, true);
    return;
  }
  if (r.tipo !== 'lista') return;
  estado.modelo = r.modelo;
  estado.suave = null;
  filtro.reiniciar();
  const v = r.validacion;
  // Cancelada durante la medición: el modelo nuevo queda, sin medir.
  if (!v) return;
  if (Number.isNaN(v.errorPx)) {
    setDiag('dPrec', 'no se pudo medir', true);
  } else {
    setDiag('dPrec', `aciertos ${v.aciertos}/${v.total} · error medio ${Math.round(v.errorPx)} px`, v.aciertos < v.total - 1);
  }
  setDiag('dEstado', 'calibrado: mirá una celda y sostené la mirada');
  log('Calibrado ' + new Date().toLocaleTimeString('es-UY'));
}
$('bCalibrar').onclick = () => void calibrar();

// ---------- Cada cuadro ----------
function dibujarPunto(mirada: Punto | null): void {
  if (cPunto.checked && mirada && !calibrador.activo) {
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
    setDiag('dEstado', 'error: ' + mensajeError(e), true);
  }
  if (!estado.filtroReiniciado && ahora - estado.ultimaCara > REINICIO_FILTRO_MS) {
    filtro.reiniciar();
    estado.filtroReiniciado = true;
  }

  const conMouse = cMouse.checked;
  const cara = hayCara(ahora);
  let mirada: Punto | null = null;
  if (conMouse) mirada = estado.mouse;
  else if (estado.modelo && cara) mirada = estado.suave;
  dibujarPunto(mirada);

  // "No veo la cara": aparece al segundo sin cara y se va al medio segundo con cara.
  const sinCara = !conMouse && estado.modelo !== null && !cara && !estado.pausado && !calibrador.activo;
  const avisoCara = demoraCara.actualizar(sinCara, ahora);
  const textoEstado = estado.pausado ? TEXTOS.enPausa : avisoCara ? TEXTOS.noVeoLaCara : '';
  mostrarAviso(calibrador.activo ? '' : textoEstado);
  tablero.encabezado({ estado: textoEstado });

  aplicar(vencer(nav, ahora), ahora);

  if (!estado.pausado && !calibrador.activo) {
    // Sin mirada, o con los ojos cerrados, no carga nada: nunca se elige así.
    let bajo: number | null = null;
    if (mirada && (conMouse || !estado.ojosCerrados)) {
      estado.objetivo = objetivoConHisteresis(mirada, tablero.rects(), estado.objetivo, MARGEN_HISTERESIS);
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
requestAnimationFrame(ciclo);
