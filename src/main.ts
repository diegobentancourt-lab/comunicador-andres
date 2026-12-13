// Prueba de fase 0 del comunicador: cámara, mirada, selección por dwell y voz.
// Todo corre en esta computadora: la imagen de la cámara no se envía a ningún lado.
// Solo se descargan de internet la librería MediaPipe y el modelo de la cara.

import './estilos.css';
import { TOLERANCIA_MS } from './ajustes';
import { FiltroUnEuro } from './mirada/filtro';
import { predecir, PUNTOS_CALIBRACION, type Modelo, type Punto } from './mirada/calibracion';
import { SelectorDwell } from './mirada/dwell';
import { objetivoConHisteresis } from './mirada/objetivo';
import { parpadeando, rasgosMirada } from './mirada/rasgos';
import { crearCalibrador } from './ui/calibrar';
import { iniciarCamara, type Camara } from './ui/camara';
import { $, pantallaCompleta } from './ui/dom';
import { decir, vocesEnEspanol } from './voz';

const video = $<HTMLVideoElement>('video');
const punto = $('punto');
const aviso = $('aviso');
const ops = Array.from(document.querySelectorAll<HTMLElement>('.op'));
const rDwell = $<HTMLInputElement>('rDwell');
const sVoz = $<HTMLSelectElement>('sVoz');
const cPunto = $<HTMLInputElement>('cPunto');
const cVideo = $<HTMLInputElement>('cVideo');
const cMouse = $<HTMLInputElement>('cMouse');

const selector = new SelectorDwell<HTMLElement>({
  tiempoMs: Number(rDwell.value) * 1000,
  esperaMs: 1000,
  toleranciaMs: TOLERANCIA_MS,
});
const filtro = new FiltroUnEuro();
const calibrador = crearCalibrador({ capa: $('calib'), blanco: $('blanco'), texto: $('calibTexto') });

// Margen (px) para no soltar el botón que se está mirando por temblor en el borde.
const MARGEN_HISTERESIS = 40;
// Botones para medir la precisión: esquinas y centro de la grilla 3x3.
const BOTONES_VALIDACION = [0, 2, 4, 6, 8];

const estado = {
  camara: null as Camara | null,
  camaraLista: false,
  pausado: false,
  modelo: null as Modelo | null,
  rasgos: null as number[] | null,
  suave: null as Punto | null,
  /** Índice del botón que se está mirando (para la histéresis). */
  objetivo: null as number | null,
  mouse: null as Punto | null,
  msProm: 0,
  fpsMostrado: null as number | null,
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
function limpiarBotones(): void {
  for (const op of ops) {
    op.classList.remove('mirando');
    (op.querySelector('.bar') as HTMLElement).style.width = '0';
  }
}
function reiniciarObjetivo(): void {
  selector.reiniciar();
  estado.objetivo = null;
  limpiarBotones();
}
rDwell.oninput = () => {
  $('tDwell').textContent = rDwell.value.replace('.', ',') + ' s';
  selector.configurar({ tiempoMs: Number(rDwell.value) * 1000 });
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
  if (e.code === 'Escape' && calibrador.activo) cancelarCalibracion();
  if (e.code === 'KeyH' && !e.metaKey && !e.ctrlKey && !e.altKey && (e.target as HTMLElement).tagName !== 'SELECT') {
    alternarControles();
  }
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
function alternarControles(): void {
  document.body.classList.toggle('sin-controles');
  ajustarTablero();
  reiniciarObjetivo();
}
$('bOcultar').onclick = alternarControles;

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
      if (cVideo.checked) video.style.display = 'block';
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
  estado.msProm = estado.msProm ? estado.msProm * 0.9 + cuadro.ms * 0.1 : cuadro.ms;
  if (camara.fps !== null && camara.fps !== estado.fpsMostrado) {
    estado.fpsMostrado = camara.fps;
    setDiag('dFps', camara.fps.toFixed(1), camara.fps < 15);
    setDiag('dMs', estado.msProm.toFixed(0));
  }
  const cara = cuadro.cara;
  // En un parpadeo el iris no se ve bien: se saltea el cuadro sin tocar la
  // mirada ni las muestras (no cuenta como cara perdida).
  if (cara && parpadeando(cara)) return;
  estado.rasgos = cara ? rasgosMirada(cara) : null;
  if (!estado.rasgos) return;
  calibrador.recibir(estado.rasgos);
  if (estado.modelo) estado.suave = filtro.filtrar(predecir(estado.modelo, estado.rasgos), ahora);
}

// ---------- Calibración ----------
function cancelarCalibracion(): void {
  calibrador.cancelar();
  setDiag('dEstado', 'calibración cancelada');
}
async function calibrar(): Promise<void> {
  if (calibrador.activo) return;
  reiniciarObjetivo();
  pantallaCompleta();
  const r = await calibrador.calibrar(
    () => PUNTOS_CALIBRACION.map(([fx, fy]) => ({ x: fx * window.innerWidth, y: fy * window.innerHeight })),
    () => BOTONES_VALIDACION.map((i) => ops[i].getBoundingClientRect()),
  );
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
  setDiag('dEstado', 'calibrado: mirá un botón y sostené la mirada');
  log('Calibrado ' + new Date().toLocaleTimeString('es-UY'));
}
$('bCalibrar').onclick = () => void calibrar();

// ---------- Selección ----------
function botonEn(p: Punto | null): HTMLElement | null {
  const rects = ops.map((op) => op.getBoundingClientRect());
  estado.objetivo = objetivoConHisteresis(p, rects, estado.objetivo, MARGEN_HISTERESIS);
  return estado.objetivo === null ? null : ops[estado.objetivo];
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

  if (cPunto.checked && mirada && !calibrador.activo) {
    punto.style.display = 'block';
    punto.style.left = mirada.x + 'px';
    punto.style.top = mirada.y + 'px';
  } else {
    punto.style.display = 'none';
  }

  if (!calibrador.activo && !estado.pausado) {
    mostrarAviso(!cMouse.checked && estado.modelo && !caraVisible ? 'No veo la cara' : '');
  }

  if (!estado.pausado && !calibrador.activo) {
    const r = selector.actualizar(botonEn(mirada), ahora);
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
