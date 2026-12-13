// Versión 3: preguntas de sí o no. Mirar (o girar la cabeza) a la izquierda es
// Sí, a la derecha No, arriba la enfermera y abajo Volver; la pregunta del
// medio no se elige. Esta página conecta la cámara, la calibración de 5
// puntos, el selector por mirada sostenida y la voz; la lógica está en
// preguntas.ts y lado.ts. Con el mouse, lo que está bajo el puntero cuenta
// como mirado (para probar sin cámara).
// Nada sale de esta computadora: la imagen se procesa acá y la voz es local.

import './estilos.css';
import { TOLERANCIA_MS } from '../ajustes';
import { crearAlmacen } from '../almacen';
import { Demora } from '../demora';
import { SelectorDwell } from '../mirada/dwell';
import { aperturaOjos, DetectorParpadeo, rasgosMirada } from '../mirada/rasgos';
import { iniciarCamara, type Camara } from '../ui/camara';
import { $, almacenamientoLocal, pantallaCompleta } from '../ui/dom';
import { crearPictograma } from '../ui/pictogramas';
import { ColaVoz, desbloquearVoz, elegirVoz, ordenarVoces, sintetizadorDelNavegador, vocesDelNavegador } from '../voz';
import { cargarAjustesV3, guardarAjustesV3 } from './ajustes';
import {
  calibrar, cargarCalibracion, DetectorLado, guardarCalibracion, N_RASGOS, PUNTOS,
  type CalibracionLado, type PuntoCalibracion, type Zona,
} from './lado';
import { aplicar, estadoInicial, pantallaActual } from './preguntas';

type Modo = 'preparando' | 'calibrando' | 'usando';
type Entrada = 'camara' | 'mouse';

const ESPERA_MS = 1000;
const VELOCIDAD_VOZ = 0.9;
/** Sin cuadro con cara por más que esto, no hay cara. */
const SIN_CARA_MS = 300;
/** Al calibrar: espera para que la mirada llegue al punto, y tiempo juntando cuadros. */
const ASENTAR_MS = 1000;
const JUNTAR_MS = 2000;
/** Dónde va cada punto de calibración (fracción de la pantalla): en el centro de su zona. */
const LUGAR: Record<PuntoCalibracion, { x: number; y: number }> = {
  centro: { x: 0.5, y: 0.5 },
  izquierda: { x: 1 / 6, y: 0.5 },
  derecha: { x: 5 / 6, y: 0.5 },
  arriba: { x: 0.5, y: 0.14 },
  abajo: { x: 0.5, y: 0.86 },
};
const ZONAS: readonly Zona[] = ['si', 'no', 'enfermera', 'volver'];

const almacen = crearAlmacen(almacenamientoLocal());
let ajustes = cargarAjustesV3(almacen);
let calibracion: CalibracionLado | null = cargarCalibracion(almacen);
let detector = calibracion ? new DetectorLado(calibracion) : null;

let modo: Modo = 'preparando';
let entrada: Entrada | null = null;
let camara: Camara | null = null;
let nav = estadoInicial();
let mouse: { x: number; y: number } | null = null;
let ultimaCara = -Infinity;
/** Los rasgos del último cuadro con cara y ojos abiertos (null si no). */
let rasgos: number[] | null = null;
let zonaCamara: Zona | null = null;
let avisoMostrado = false;

const selector = new SelectorDwell<Zona>({ tiempoMs: ajustes.tiempoMs, esperaMs: ESPERA_MS, toleranciaMs: TOLERANCIA_MS });
const demoraCara = new Demora(500, 300);
const parpadeo = new DetectorParpadeo();

// ---------- Voz ----------
let vocesLocales: SpeechSynthesisVoice[] = [];
const voz = new ColaVoz(
  sintetizadorDelNavegador(() => ({ voz: elegirVoz(vocesLocales, ajustes.vozUri), velocidad: VELOCIDAD_VOZ })),
  () => performance.now(),
);

/** Solo voces locales en español: una voz en línea mandaría lo que se dice afuera de la Mac. */
function cargarVoces(): void {
  vocesLocales = ordenarVoces(vocesDelNavegador()).locales;
  const s = $<HTMLSelectElement>('sVoz');
  s.replaceChildren(
    ...vocesLocales.map((v) => {
      const o = document.createElement('option');
      o.value = v.voiceURI;
      o.textContent = `${v.name} (${v.lang})`;
      return o;
    }),
  );
  if (!vocesLocales.length) {
    const o = document.createElement('option');
    o.value = '';
    o.textContent = 'No hay voces en español en esta computadora';
    s.appendChild(o);
  }
  s.value = elegirVoz(vocesLocales, ajustes.vozUri)?.voiceURI ?? '';
}
cargarVoces();
if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = cargarVoces;
for (const ms of [250, 1000, 3000]) {
  window.setTimeout(() => {
    if (!vocesLocales.length) cargarVoces();
  }, ms);
}
document.addEventListener('click', desbloquearVoz, { once: true });

// ---------- Preparación ----------
function guardar(): void {
  guardarAjustesV3(almacen, ajustes);
  selector.configurar({ tiempoMs: ajustes.tiempoMs });
}

function estado(texto: string, malo = false): void {
  const e = $('estado');
  e.textContent = texto;
  e.classList.toggle('malo', malo);
}

function actualizarBotones(): void {
  $('bCamara').classList.toggle('elegido', entrada === 'camara');
  $('bMouse').classList.toggle('elegido', entrada === 'mouse');
  $<HTMLButtonElement>('bCalibrar').disabled = camara === null;
  $<HTMLButtonElement>('bEmpezar').disabled = entrada === null || (entrada === 'camara' && (!camara || !detector));
}

function ponerModo(m: Modo): void {
  modo = m;
  document.body.className = m + (entrada === 'mouse' ? ' con-mouse' : '');
  selector.reiniciar();
  detector?.reiniciar();
  zonaCamara = null;
  pintar(null, 0);
  mostrarAviso(false);
}

async function usarCamara(): Promise<void> {
  entrada = 'camara';
  actualizarBotones();
  if (camara) return;
  $<HTMLButtonElement>('bCamara').disabled = true;
  try {
    camara = await iniciarCamara($<HTMLVideoElement>('video'), $<HTMLCanvasElement>('lienzo'), { resolucion: 640, procesador: 'CPU' }, (fase) =>
      estado(fase === 'pidiendo-permiso' ? 'Pidiendo permiso para la cámara…' : 'Cargando el detector de la cara (la primera vez tarda)…'),
    );
    $('video').classList.add('activo');
    estado(detector ? 'Cámara lista. Hay una calibración guardada: podés empezar o calibrar de nuevo.' : 'Cámara lista. Ahora calibrá.');
  } catch (e) {
    estado(`No se pudo usar la cámara: ${e instanceof Error ? e.message : String(e)}`, true);
  }
  $<HTMLButtonElement>('bCamara').disabled = false;
  actualizarBotones();
}

function usarMouse(): void {
  entrada = 'mouse';
  estado('Con el mouse: lo que está bajo el puntero cuenta como mirado.');
  actualizarBotones();
}

function empezar(): void {
  if (entrada === null) return;
  ponerModo('usando');
  pantallaCompleta();
  nav = estadoInicial();
  mostrarPregunta();
  voz.decir(pantallaActual(nav).texto, false);
  selector.exigirSalida(performance.now());
}

function aPreparacion(): void {
  voz.callar();
  calib = null;
  ponerModo('preparando');
}

const sTiempo = $<HTMLSelectElement>('sTiempo');
sTiempo.value = String(ajustes.tiempoMs);
sTiempo.addEventListener('change', () => {
  ajustes = { ...ajustes, tiempoMs: Number(sTiempo.value) };
  guardar();
});
$<HTMLSelectElement>('sVoz').addEventListener('change', (ev) => {
  ajustes = { ...ajustes, vozUri: (ev.target as HTMLSelectElement).value };
  guardar();
});
$('bProbarVoz').addEventListener('click', () => voz.decir('Hola. Esta es la voz que se va a usar.', false));
$('bCamara').addEventListener('click', () => void usarCamara());
$('bMouse').addEventListener('click', usarMouse);
$('bCalibrar').addEventListener('click', empezarCalibracion);
$('bEmpezar').addEventListener('click', empezar);

document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && modo !== 'preparando') {
    ev.preventDefault();
    aPreparacion();
  } else if (ev.key === ' ' && calib && calib.fase === 'asentar') {
    ev.preventDefault();
    calib.desde = -Infinity;
  }
});
document.addEventListener('mousemove', (ev) => {
  mouse = { x: ev.clientX, y: ev.clientY };
});
document.documentElement.addEventListener('mouseleave', () => {
  mouse = null;
});

// ---------- Calibración ----------
interface Calib {
  indice: number;
  fase: 'asentar' | 'juntar';
  desde: number;
  muestras: Record<PuntoCalibracion, number[][]>;
}
let calib: Calib | null = null;

function empezarCalibracion(): void {
  if (!camara) return;
  entrada = 'camara';
  ponerModo('calibrando');
  pantallaCompleta();
  calib = { indice: 0, fase: 'asentar', desde: performance.now(), muestras: { centro: [], izquierda: [], derecha: [], arriba: [], abajo: [] } };
  mostrarPuntoCalib();
}

function mostrarPuntoCalib(): void {
  if (!calib) return;
  const lugar = LUGAR[PUNTOS[calib.indice]];
  const p = $('puntoCalib');
  p.style.left = `${lugar.x * 100}%`;
  p.style.top = `${lugar.y * 100}%`;
  $('calibTexto').textContent = 'Mirá el punto';
  voz.decir('Mirá el punto', false);
}

function seguirCalibracion(ahora: number, cuadroNuevo: boolean): void {
  if (!calib) return;
  if (calib.fase === 'asentar') {
    if (ahora - calib.desde >= ASENTAR_MS) {
      calib.fase = 'juntar';
      calib.desde = ahora;
    }
    return;
  }
  if (cuadroNuevo && rasgos) calib.muestras[PUNTOS[calib.indice]].push(rasgos);
  if (ahora - calib.desde < JUNTAR_MS) return;
  calib.indice++;
  if (calib.indice < PUNTOS.length) {
    calib.fase = 'asentar';
    calib.desde = ahora;
    mostrarPuntoCalib();
    return;
  }
  const r = calibrar(calib.muestras);
  calib = null;
  if (r.ok) {
    calibracion = r.calibracion;
    detector = new DetectorLado(calibracion);
    guardarCalibracion(almacen, calibracion);
    voz.decir('Listo', false);
    estado('Calibración lista. Ya podés empezar.');
  } else {
    estado(r.error, true);
  }
  ponerModo('preparando');
  actualizarBotones();
}

// ---------- Uso ----------
function mostrarPregunta(): void {
  const p = pantallaActual(nav);
  const picto = crearPictograma(p);
  $('preguntaPicto').replaceChildren(...(picto ? [picto] : []));
  $('preguntaTexto').textContent = p.texto;
  $('preguntaDetalle').textContent = p.detalle ? `Dijo: «${p.detalle}»` : '';
}

const elementos = new Map<Zona, HTMLElement>();
for (const z of ZONAS) elementos.set(z, document.querySelector<HTMLElement>(`[data-zona="${z}"]`) as HTMLElement);
const ICONOS: Record<Zona, { id: string; icono: string }> = {
  si: { id: 'zSi', icono: '👍' },
  no: { id: 'zNo', icono: '👎' },
  enfermera: { id: 'zEnfermera', icono: '👩‍⚕️' },
  volver: { id: 'zVolver', icono: '←' },
};
for (const z of ZONAS) {
  const picto = crearPictograma({ icono: ICONOS[z].icono });
  if (picto) $(ICONOS[z].id).prepend(picto);
}

let pintado: { zona: Zona | null; ancho: string } = { zona: null, ancho: '0%' };
function pintar(zona: Zona | null, progreso: number): void {
  const ancho = `${Math.round(progreso * 100)}%`;
  if (zona === pintado.zona && ancho === pintado.ancho) return;
  for (const [z, el] of elementos) {
    el.classList.toggle('mirando', z === zona);
    (el.querySelector('.bar') as HTMLElement).style.width = z === zona ? ancho : '0';
  }
  pintado = { zona, ancho };
}

function mostrarAviso(ver: boolean): void {
  avisoMostrado = ver;
  const a = $('aviso');
  a.textContent = ver ? 'No veo la cara' : '';
  a.style.display = ver ? 'block' : 'none';
}

function zonaBajoMouse(): Zona | null {
  if (!mouse) return null;
  const el = document.elementFromPoint(mouse.x, mouse.y)?.closest<HTMLElement>('[data-zona]');
  return (el?.dataset.zona as Zona | undefined) ?? null;
}

function elegir(zona: Zona, ahora: number): void {
  const r = aplicar(nav, zona);
  nav = r.estado;
  for (const d of r.decir) voz.decir(d.texto, d.urgente);
  mostrarPregunta();
  selector.exigirSalida(ahora);
}

function seguirUso(ahora: number): void {
  let bajo: Zona | null = null;
  let sinCara = false;
  if (entrada === 'mouse') {
    bajo = zonaBajoMouse();
  } else {
    sinCara = ahora - ultimaCara > SIN_CARA_MS;
    if (!sinCara) bajo = zonaCamara;
  }
  const aviso = demoraCara.actualizar(sinCara, ahora);
  if (aviso !== avisoMostrado) {
    mostrarAviso(aviso);
    if (aviso) selector.reiniciar();
  }
  // Sin cara nunca se elige.
  const r = selector.actualizar(sinCara ? null : bajo, ahora);
  pintar(r.elegido === null ? r.objetivo : null, r.progreso);
  if (r.elegido !== null) elegir(r.elegido, ahora);
}

// ---------- Bucle ----------
/** Procesa el cuadro nuevo de la cámara, si hay; true si llegó uno. */
function procesarCamara(ahora: number): boolean {
  const cuadro = camara?.procesar(ahora);
  if (!cuadro) return false;
  const f = cuadro.cara ? rasgosMirada(cuadro.cara) : null;
  if (!cuadro.cara || !f) {
    rasgos = null;
    zonaCamara = detector?.actualizar(null).zona ?? null;
    return true;
  }
  ultimaCara = ahora;
  // Con los ojos cerrados el iris no se ve bien: ese cuadro no cuenta.
  const cerrados = parpadeo.actualizar(aperturaOjos(cuadro.cara));
  rasgos = cerrados ? null : f.slice(0, N_RASGOS);
  if (modo === 'usando' && detector) zonaCamara = rasgos ? detector.actualizar(rasgos).zona : null;
  return true;
}

function ciclo(ahora: number): void {
  let cuadroNuevo = false;
  try {
    cuadroNuevo = procesarCamara(ahora);
  } catch (e) {
    estado(`Error de la cámara: ${e instanceof Error ? e.message : String(e)}`, true);
  }
  if (modo === 'calibrando') seguirCalibracion(ahora, cuadroNuevo);
  else if (modo === 'usando') seguirUso(ahora);
  requestAnimationFrame(ciclo);
}

ponerModo('preparando');
actualizarBotones();
requestAnimationFrame(ciclo);
