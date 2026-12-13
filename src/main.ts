// Prueba de fase 0 del comunicador: cámara, mirada, selección por dwell y voz.
// Todo corre en esta computadora: la imagen de la cámara no se envía a ningún lado.
// Solo se descargan de internet la librería MediaPipe y el modelo de la cara.

import './estilos.css';
import {
  ajustar, errorMedio, predecir, suavizar,
  PUNTOS_CALIBRACION, PUNTOS_VALIDACION,
  type Modelo, type Muestra, type Punto,
} from './mirada/calibracion';
import { SelectorDwell } from './mirada/dwell';
import { rasgosMirada, type PuntoCara } from './mirada/rasgos';
import { decir, vocesEnEspanol } from './voz';

// Versión 0.10.21: la última que trae la variante sin SIMD, necesaria en Safari 15.
const MP_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
const MODELO_CARA =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

// Tipos mínimos de lo que usamos de MediaPipe (se carga desde el CDN).
interface FaceLandmarker {
  detectForVideo(video: HTMLVideoElement, ms: number): { faceLandmarks?: PuntoCara[][] };
}
interface MediaPipeVision {
  FilesetResolver: {
    isSimdSupported(): Promise<boolean>;
    forVisionTasks(base: string): Promise<unknown>;
  };
  FaceLandmarker: { createFromOptions(f: unknown, o: Record<string, unknown>): Promise<FaceLandmarker> };
}

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const video = $<HTMLVideoElement>('video');
const punto = $('punto');
const aviso = $('aviso');
const ops = Array.from(document.querySelectorAll<HTMLElement>('.op'));
const rDwell = $<HTMLInputElement>('rDwell');
const sVoz = $<HTMLSelectElement>('sVoz');
const cPunto = $<HTMLInputElement>('cPunto');
const cVideo = $<HTMLInputElement>('cVideo');
const cMouse = $<HTMLInputElement>('cMouse');

const selector = new SelectorDwell<HTMLElement>(Number(rDwell.value) * 1000);

const estado = {
  landmarker: null as FaceLandmarker | null,
  camaraLista: false,
  pausado: false,
  calibrando: false,
  modelo: null as Modelo | null,
  rasgos: null as number[] | null,
  suave: null as Punto | null,
  mouse: null as Punto | null,
  ultimoTiempoVideo: -1,
  muestras: null as number[][] | null,
  fpsCuadros: 0,
  fpsDesde: 0,
  msProm: 0,
  seleccionados: 0,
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

function mostrarAviso(txt: string): void {
  aviso.textContent = txt;
  aviso.style.display = txt ? 'block' : 'none';
}
function log(txt: string): void {
  $('log').textContent = txt;
}

// ---------- Voz ----------
let voces: SpeechSynthesisVoice[] = [];
function cargarVoces(): void {
  if (!('speechSynthesis' in window)) {
    setDiag('dVoces', 'no disponible', true);
    return;
  }
  const previo = sVoz.value;
  voces = vocesEnEspanol();
  sVoz.innerHTML = '';
  voces.forEach((v, i) => {
    const o = document.createElement('option');
    o.value = String(i);
    o.textContent = `${v.name} (${v.lang})${v.localService ? '' : ' · en línea'}`;
    sVoz.appendChild(o);
  });
  if (previo && Number(previo) < voces.length) sVoz.value = previo;
  setDiag('dVoces', voces.length ? String(voces.length) : 'ninguna', !voces.length);
}
cargarVoces();
if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = cargarVoces;
const hablar = (frase: string) => decir(frase, voces[Number(sVoz.value)]);
$('bVoz').onclick = () => hablar('Hola. Esta es la voz que se va a usar.');

// ---------- Controles ----------
function pantallaCompleta(): void {
  const d = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
  if (d.requestFullscreen) d.requestFullscreen().catch(() => undefined);
  else d.webkitRequestFullscreen?.();
}
function limpiarBotones(): void {
  for (const op of ops) {
    op.classList.remove('mirando');
    (op.querySelector('.bar') as HTMLElement).style.width = '0';
  }
}
function reiniciarObjetivo(): void {
  selector.reiniciar();
  limpiarBotones();
}
rDwell.oninput = () => {
  $('tDwell').textContent = rDwell.value.replace('.', ',') + ' s';
  selector.tiempoMs = Number(rDwell.value) * 1000;
};
cMouse.onchange = reiniciarObjetivo;
cVideo.onchange = () => {
  video.style.display = cVideo.checked && estado.camaraLista ? 'block' : 'none';
};
function alternarPausa(): void {
  estado.pausado = !estado.pausado;
  $('bPausa').textContent = estado.pausado ? 'Reanudar (barra espaciadora)' : 'Pausa (barra espaciadora)';
  reiniciarObjetivo();
  mostrarAviso(estado.pausado ? 'En pausa' : '');
}
$('bPausa').onclick = alternarPausa;
document.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && (e.target as HTMLElement).tagName !== 'SELECT') {
    e.preventDefault();
    alternarPausa();
  }
  if (e.code === 'Escape' && estado.calibrando) cancelarCalibracion();
});
document.addEventListener('mousemove', (e) => {
  estado.mouse = { x: e.clientX, y: e.clientY };
});
$('bPantalla').onclick = pantallaCompleta;
function ajustarTablero(): void {
  $('board').style.top = $('panel').offsetHeight + $('diag').offsetHeight + 'px';
}
window.addEventListener('resize', ajustarTablero);
ajustarTablero();

// ---------- Cámara + MediaPipe ----------
async function encenderCamara(): Promise<void> {
  const boton = $<HTMLButtonElement>('bCamara');
  boton.disabled = true;
  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('este navegador no da acceso a la cámara aquí (probá abrirla desde localhost)');
    }
    setDiag('dEstado', 'pidiendo permiso de cámara…');
    video.srcObject = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
      audio: false,
    });
    await video.play();
    estado.camaraLista = true;
    if (cVideo.checked) video.style.display = 'block';

    setDiag('dEstado', 'cargando MediaPipe (la primera vez tarda)…');
    const mp = (await import(/* @vite-ignore */ `${MP_BASE}/vision_bundle.mjs`)) as MediaPipeVision;
    const simd = await mp.FilesetResolver.isSimdSupported();
    setDiag('dSimd', simd ? 'sí' : 'no (usa la versión lenta)', !simd);
    const archivos = await mp.FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`);
    const opciones: Record<string, unknown> = {
      baseOptions: { modelAssetPath: MODELO_CARA, delegate: 'CPU' },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFaceBlendshapes: false,
      outputFacialTransformationMatrixes: false,
    };
    // Safari 15 no tiene OffscreenCanvas: MediaPipe necesita un canvas común.
    if (typeof OffscreenCanvas === 'undefined') opciones.canvas = $('lienzo');
    estado.landmarker = await mp.FaceLandmarker.createFromOptions(archivos, opciones);
    estado.fpsDesde = performance.now();
    setDiag('dEstado', 'listo: mirá a la cámara y calibrá');
    $<HTMLButtonElement>('bCalibrar').disabled = false;
  } catch (e) {
    setDiag('dEstado', 'error: ' + mensajeError(e), true);
    boton.disabled = false;
  }
}
$('bCamara').onclick = () => void encenderCamara();

function procesarCuadro(ahora: number): void {
  const lm = estado.landmarker;
  if (!lm || video.readyState < 2 || video.currentTime === estado.ultimoTiempoVideo) return;
  estado.ultimoTiempoVideo = video.currentTime;
  const t0 = performance.now();
  const res = lm.detectForVideo(video, t0);
  const ms = performance.now() - t0;
  estado.msProm = estado.msProm ? estado.msProm * 0.9 + ms * 0.1 : ms;
  estado.fpsCuadros++;
  if (ahora - estado.fpsDesde >= 1000) {
    const fps = (estado.fpsCuadros * 1000) / (ahora - estado.fpsDesde);
    setDiag('dFps', fps.toFixed(1), fps < 15);
    setDiag('dMs', estado.msProm.toFixed(0));
    estado.fpsCuadros = 0;
    estado.fpsDesde = ahora;
  }
  const cara = res.faceLandmarks?.[0];
  estado.rasgos = cara ? rasgosMirada(cara) : null;
  if (!estado.rasgos) return;
  if (estado.calibrando && estado.muestras) estado.muestras.push(estado.rasgos);
  if (estado.modelo) estado.suave = suavizar(estado.suave, predecir(estado.modelo, estado.rasgos));
}

// ---------- Calibración ----------
let temporizador: number | undefined;
const esperar = (ms: number) =>
  new Promise<void>((ok) => {
    temporizador = window.setTimeout(ok, ms);
  });

class Cancelado extends Error {}

async function recorrer(lista: ReadonlyArray<readonly [number, number]>, texto: string): Promise<Muestra[][]> {
  const blanco = $('blanco');
  $('calib').style.display = 'block';
  $('calibTexto').textContent = texto;
  const resultados: Muestra[][] = [];
  for (const [fx, fy] of lista) {
    const x = fx * window.innerWidth;
    const y = fy * window.innerHeight;
    blanco.style.left = x + 'px';
    blanco.style.top = y + 'px';
    estado.muestras = null;
    await esperar(800); // tiempo para que los ojos lleguen al punto
    if (!estado.calibrando) throw new Cancelado();
    estado.muestras = [];
    await esperar(1200);
    if (!estado.calibrando) throw new Cancelado();
    resultados.push(estado.muestras.map((rasgos) => ({ rasgos, x, y })));
    estado.muestras = null;
  }
  return resultados;
}
function cancelarCalibracion(): void {
  window.clearTimeout(temporizador);
  estado.calibrando = false;
  estado.muestras = null;
  $('calib').style.display = 'none';
  setDiag('dEstado', 'calibración cancelada');
}
async function calibrar(): Promise<void> {
  estado.calibrando = true;
  reiniciarObjetivo();
  pantallaCompleta();
  await esperar(400);
  try {
    const puntos = await recorrer(PUNTOS_CALIBRACION, 'Mirá el punto azul sin mover la cabeza (Esc para cancelar)');
    const conDatos = puntos.filter((p) => p.length > 3).length;
    if (conDatos < 7) {
      setDiag('dEstado', `no se vio bien la cara en ${9 - conDatos} puntos: repetí con más luz de frente`, true);
      return;
    }
    estado.modelo = ajustar(puntos.flat());
    estado.suave = null;
    const validacion = await recorrer(PUNTOS_VALIDACION, 'Ahora unos puntos más para medir la precisión');
    const error = errorMedio(estado.modelo, validacion.flat());
    if (Number.isNaN(error)) {
      setDiag('dPrec', 'no se pudo medir', true);
    } else {
      const pct = (100 * error) / window.innerWidth;
      setDiag('dPrec', `error medio ${Math.round(error)} px (${pct.toFixed(0)}% del ancho)`, pct > 15);
    }
    setDiag('dEstado', 'calibrado: mirá un botón y sostené la mirada');
    log('Calibrado ' + new Date().toLocaleTimeString('es-UY'));
  } catch (e) {
    if (!(e instanceof Cancelado)) throw e;
  } finally {
    estado.calibrando = false;
    $('calib').style.display = 'none';
  }
}
$('bCalibrar').onclick = () => void calibrar();

// ---------- Selección ----------
function botonEn(p: Punto): HTMLElement | null {
  for (const op of ops) {
    const r = op.getBoundingClientRect();
    if (p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom) return op;
  }
  return null;
}
function seleccionar(op: HTMLElement): void {
  for (const o of ops) o.classList.remove('elegido');
  op.classList.add('elegido');
  const frase = op.dataset.frase ?? op.textContent ?? '';
  hablar(frase);
  estado.seleccionados++;
  log(`Elegido: ${frase} · total ${estado.seleccionados}`);
}

function ciclo(ahora: number): void {
  try {
    procesarCuadro(ahora);
  } catch (e) {
    setDiag('dEstado', 'error: ' + mensajeError(e), true);
  }

  const caraVisible = estado.rasgos !== null;
  let mirada: Punto | null = null;
  if (cMouse.checked) mirada = estado.mouse;
  else if (estado.modelo && caraVisible) mirada = estado.suave;

  if (cPunto.checked && mirada && !estado.calibrando) {
    punto.style.display = 'block';
    punto.style.left = mirada.x + 'px';
    punto.style.top = mirada.y + 'px';
  } else {
    punto.style.display = 'none';
  }

  if (!estado.calibrando && !estado.pausado) {
    mostrarAviso(!cMouse.checked && estado.modelo && !caraVisible ? 'No veo la cara' : '');
  }

  if (!estado.pausado && !estado.calibrando) {
    const r = selector.actualizar(mirada ? botonEn(mirada) : null, ahora);
    limpiarBotones();
    if (r.objetivo && !r.elegido) {
      r.objetivo.classList.add('mirando');
      (r.objetivo.querySelector('.bar') as HTMLElement).style.width = (r.progreso * 100).toFixed(1) + '%';
    }
    if (r.elegido) seleccionar(r.elegido);
  }

  requestAnimationFrame(ciclo);
}
requestAnimationFrame(ciclo);
