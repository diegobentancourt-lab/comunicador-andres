// Cámara y MediaPipe Face Landmarker. La imagen de la cámara se procesa en esta
// computadora y no se envía a ningún lado: de internet solo se bajan la
// librería y el modelo de la cara.

import type { PuntoCara } from '../mirada/rasgos';

// Versión 0.10.21: la última que trae la variante sin SIMD, necesaria en Safari 15.
const MP_BASE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21';
const MODELO_CARA =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

// Tipos mínimos de lo que usamos de MediaPipe (se carga desde el CDN).
interface FaceLandmarker {
  detectForVideo(video: HTMLVideoElement, ms: number): { faceLandmarks?: PuntoCara[][] };
  close?(): void;
}
interface MediaPipeVision {
  FilesetResolver: {
    isSimdSupported(): Promise<boolean>;
    forVisionTasks(base: string): Promise<unknown>;
  };
  FaceLandmarker: { createFromOptions(f: unknown, o: Record<string, unknown>): Promise<FaceLandmarker> };
}

export type Procesador = 'CPU' | 'GPU';

export interface OpcionesCamara {
  /** Ancho pedido a la cámara: 640×480 o 320×240. */
  resolucion: 640 | 320;
  procesador: Procesador;
}

/** Por dónde va el arranque, para mostrarlo mientras tanto. */
export type FaseCamara = 'pidiendo-permiso' | 'cargando-mediapipe';

export interface Cuadro {
  /** Puntos de la primera cara, o null si no hay cara. */
  cara: PuntoCara[] | null;
  /** Lo que tardó MediaPipe en este cuadro. */
  ms: number;
}

export interface Camara {
  /** Procesa el cuadro nuevo del video; null si todavía no llegó otro. */
  procesar(ahora: number): Cuadro | null;
  readonly delegado: Procesador;
  readonly simd: boolean;
  /** Cuadros procesados por segundo (se actualiza cada segundo; null al principio). */
  readonly fps: number | null;
  tamanoVideo(): { ancho: number; alto: number };
  detener(): void;
}

export async function iniciarCamara(
  video: HTMLVideoElement,
  lienzo: HTMLCanvasElement,
  opciones: OpcionesCamara,
  alFase: (fase: FaseCamara) => void,
): Promise<Camara> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('este navegador no da acceso a la cámara aquí (probá abrirla desde localhost)');
  }
  alFase('pidiendo-permiso');
  const ancho = opciones.resolucion;
  const flujo = await navigator.mediaDevices.getUserMedia({
    video: { width: { ideal: ancho }, height: { ideal: (ancho * 3) / 4 }, facingMode: 'user' },
    audio: false,
  });
  video.srcObject = flujo;
  await video.play();

  alFase('cargando-mediapipe');
  const mp = (await import(/* @vite-ignore */ `${MP_BASE}/vision_bundle.mjs`)) as MediaPipeVision;
  const simd = await mp.FilesetResolver.isSimdSupported();
  const archivos = await mp.FilesetResolver.forVisionTasks(`${MP_BASE}/wasm`);
  const crear = (delegado: Procesador) => {
    const o: Record<string, unknown> = {
      baseOptions: { modelAssetPath: MODELO_CARA, delegate: delegado },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFaceBlendshapes: false,
      outputFacialTransformationMatrixes: false,
    };
    // Safari 15 no tiene OffscreenCanvas: MediaPipe necesita un canvas común.
    if (typeof OffscreenCanvas === 'undefined') o.canvas = lienzo;
    return mp.FaceLandmarker.createFromOptions(archivos, o);
  };
  let delegado = opciones.procesador;
  let landmarker: FaceLandmarker;
  try {
    landmarker = await crear(delegado);
  } catch (e) {
    if (delegado === 'CPU') throw e;
    // La GPU puede no estar disponible: se sigue con la CPU.
    delegado = 'CPU';
    landmarker = await crear(delegado);
  }

  let ultimoTiempoVideo = -1;
  let cuadros = 0;
  let desde = performance.now();
  let fps: number | null = null;

  return {
    procesar(ahora: number): Cuadro | null {
      if (video.readyState < 2 || video.currentTime === ultimoTiempoVideo) return null;
      ultimoTiempoVideo = video.currentTime;
      const t0 = performance.now();
      const res = landmarker.detectForVideo(video, t0);
      const ms = performance.now() - t0;
      cuadros++;
      if (ahora - desde >= 1000) {
        fps = (cuadros * 1000) / (ahora - desde);
        cuadros = 0;
        desde = ahora;
      }
      return { cara: res.faceLandmarks?.[0] ?? null, ms };
    },
    get delegado() {
      return delegado;
    },
    simd,
    get fps() {
      return fps;
    },
    tamanoVideo: () => ({ ancho: video.videoWidth, alto: video.videoHeight }),
    detener(): void {
      for (const pista of flujo.getTracks()) pista.stop();
      video.srcObject = null;
      landmarker.close?.();
    },
  };
}
