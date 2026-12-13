// Detector de un sonido corto (un "sí", un "mm") para confirmar, a partir del
// nivel del micrófono. Solo mide el volumen: no graba ni manda nada.
//
// - Piso de ruido con dos velocidades: sube despacio (τ 4 s) y baja rápido
//   (τ 0,5 s), entre −90 y −30 dBFS. No se mueve mientras suena ni mientras se
//   ignora (cuando habla la app). Arranca arriba de todo, así al empezar no se
//   dispara con nada, y baja enseguida hasta el ruido real.
// - Umbral = máx(piso + margen de la sensibilidad, −50 dBFS).
// - Un sonido empieza al pasar el umbral y se banca huecos de hasta 150 ms.
// - Se decide al terminar, con 200 ms seguidos por debajo del umbral: si duró
//   entre el mínimo de la sensibilidad y 2 s, se detecta una sola vez. Si
//   vuelve a sonar después de un hueco de más de 150 ms pero antes de los
//   200 ms, lo de antes se descarta sin decidir y empieza otro sonido.
// - Después de detectar, 1 s sin detectar otra vez.
// - Mientras se ignora no hay sonido en curso: lo que venía sonando se descarta.

export type Sensibilidad = 'baja' | 'media' | 'alta';

/** Margen sobre el piso de ruido (dB) y duración mínima (ms) de cada sensibilidad. */
export const SENSIBILIDADES: Readonly<Record<Sensibilidad, { margenDb: number; minimoMs: number }>> = {
  baja: { margenDb: 18, minimoMs: 400 },
  media: { margenDb: 12, minimoMs: 300 },
  alta: { margenDb: 8, minimoMs: 250 },
};

export interface EstadoSonido {
  /** Nivel de este cuadro (dBFS). */
  nivel: number;
  /** Piso de ruido (dBFS). */
  piso: number;
  /** Nivel que hay que pasar para que algo cuente como sonido (dBFS). */
  umbral: number;
  /** Hay un sonido en curso (con sus huecos cortos y el silencio que falta para decidir). */
  sonando: boolean;
  /** Se detectó un sonido en esta actualización. */
  detectado: boolean;
}

const NIVEL_MINIMO_DB = -100;
const PISO_MINIMO_DB = -90;
const PISO_MAXIMO_DB = -30;
const UMBRAL_MINIMO_DB = -50;
const SUBIDA_PISO_MS = 4000;
const BAJADA_PISO_MS = 500;
const HUECO_MAXIMO_MS = 150;
const SILENCIO_FINAL_MS = 200;
const DURACION_MAXIMA_MS = 2000;
const PAUSA_MS = 1000;

function decibeles(rms: number): number {
  return rms > 0 ? Math.max(NIVEL_MINIMO_DB, 20 * Math.log10(rms)) : NIVEL_MINIMO_DB;
}

/** Nivel RMS en dBFS de muestras entre −1 y 1 (getFloatTimeDomainData). Nunca baja de −100. */
export function nivelDb(m: Float32Array): number {
  if (!m.length) return NIVEL_MINIMO_DB;
  let suma = 0;
  for (let i = 0; i < m.length; i++) suma += m[i] * m[i];
  return decibeles(Math.sqrt(suma / m.length));
}

/** Lo mismo con los bytes de getByteTimeDomainData, donde 128 es silencio. */
export function nivelDbBytes(m: Uint8Array): number {
  if (!m.length) return NIVEL_MINIMO_DB;
  let suma = 0;
  for (let i = 0; i < m.length; i++) {
    const v = (m[i] - 128) / 128;
    suma += v * v;
  }
  return decibeles(Math.sqrt(suma / m.length));
}

export class DetectorSonido {
  private valores: { margenDb: number; minimoMs: number };
  private piso = PISO_MAXIMO_DB;
  private ultimaVez: number | null = null;
  /** Cuándo empezó el sonido en curso; null si no hay. */
  private inicio: number | null = null;
  /** Desde cuándo el sonido en curso está por debajo del umbral; null mientras está arriba. */
  private debajoDesde: number | null = null;
  /** Hasta cuándo no se detecta otra vez. */
  private pausaHasta = -Infinity;

  constructor(sensibilidad: Sensibilidad) {
    this.valores = SENSIBILIDADES[sensibilidad];
  }

  /** Cambia la sensibilidad sin perder el piso, el sonido en curso ni la pausa. */
  configurar(sensibilidad: Sensibilidad): void {
    this.valores = SENSIBILIDADES[sensibilidad];
  }

  /**
   * Un cuadro del micrófono. `ignorar` va en true mientras habla la app (y un
   * rato después): ahí no hay sonido en curso y el piso no se mueve.
   */
  actualizar(nivelDb: number, ahora: number, ignorar: boolean): EstadoSonido {
    const nivel = Number.isFinite(nivelDb) ? nivelDb : NIVEL_MINIMO_DB;
    const dt = this.ultimaVez === null ? 0 : ahora - this.ultimaVez;
    this.ultimaVez = ahora;
    let detectado = false;
    if (ignorar) {
      this.olvidarSonido();
    } else {
      detectado = this.seguirSonido(nivel > this.umbral(), ahora);
      if (this.inicio === null) this.adaptarPiso(nivel, dt);
    }
    return { nivel, piso: this.piso, umbral: this.umbral(), sonando: this.inicio !== null, detectado };
  }

  /** Vuelve a como estaba al crearlo; conserva la sensibilidad. */
  reiniciar(): void {
    this.piso = PISO_MAXIMO_DB;
    this.ultimaVez = null;
    this.pausaHasta = -Infinity;
    this.olvidarSonido();
  }

  private umbral(): number {
    return Math.max(this.piso + this.valores.margenDb, UMBRAL_MINIMO_DB);
  }

  /** Deja de seguir el sonido en curso, sin decidirlo. */
  private olvidarSonido(): void {
    this.inicio = null;
    this.debajoDesde = null;
  }

  /** Avanza el sonido en curso con este cuadro. Devuelve true si se detectó uno. */
  private seguirSonido(arriba: boolean, ahora: number): boolean {
    let detectado = false;
    if (this.inicio !== null && this.debajoDesde !== null) {
      const silencio = ahora - this.debajoDesde;
      if (silencio >= SILENCIO_FINAL_MS) {
        detectado = this.duracionValida(this.debajoDesde - this.inicio) && ahora >= this.pausaHasta;
        if (detectado) this.pausaHasta = ahora + PAUSA_MS;
        this.olvidarSonido();
      } else if (arriba && silencio > HUECO_MAXIMO_MS) {
        // Hueco demasiado largo para unirlo, pero sin los 200 ms de silencio que
        // hacen falta para decidir: lo de antes no cuenta.
        this.olvidarSonido();
      }
    }
    if (arriba) {
      if (this.inicio === null) this.inicio = ahora;
      this.debajoDesde = null;
    } else if (this.inicio !== null && this.debajoDesde === null) {
      this.debajoDesde = ahora;
    }
    return detectado;
  }

  private duracionValida(ms: number): boolean {
    return ms >= this.valores.minimoMs && ms <= DURACION_MAXIMA_MS;
  }

  /** Acerca el piso al nivel: despacio si sube, rápido si baja. */
  private adaptarPiso(nivel: number, dt: number): void {
    if (dt <= 0) return;
    const tau = nivel > this.piso ? SUBIDA_PISO_MS : BAJADA_PISO_MS;
    const piso = this.piso + (nivel - this.piso) * (1 - Math.exp(-dt / tau));
    this.piso = Math.min(PISO_MAXIMO_DB, Math.max(PISO_MINIMO_DB, piso));
  }
}
