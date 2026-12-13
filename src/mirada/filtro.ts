// Filtro One Euro (Casiez, Roussel y Vogel, 2012) para el punto de mirada:
// suaviza mucho cuando la mirada está quieta (menos temblor) y poco cuando se
// mueve rápido (menos retraso al cambiar de botón).

import type { Punto } from './calibracion';

function alfa(corte: number, dt: number): number {
  const tau = 1 / (2 * Math.PI * corte);
  return 1 / (1 + tau / dt);
}

/** Filtro One Euro de un solo valor. Tiempos en segundos. */
class FiltroUnEuro1D {
  private valor: number | null = null;
  private derivada = 0;
  private tiempo = 0;

  constructor(private minCorte: number, private beta: number, private corteDerivada: number) {}

  reiniciar(): void {
    this.valor = null;
    this.derivada = 0;
  }

  filtrar(x: number, t: number): number {
    if (this.valor === null) {
      this.valor = x;
      this.tiempo = t;
      return x;
    }
    const dt = t - this.tiempo;
    if (dt <= 0) return this.valor;
    this.tiempo = t;
    const dx = (x - this.valor) / dt;
    this.derivada += alfa(this.corteDerivada, dt) * (dx - this.derivada);
    const corte = this.minCorte + this.beta * Math.abs(this.derivada);
    this.valor += alfa(corte, dt) * (x - this.valor);
    return this.valor;
  }
}

export interface OpcionesUnEuro {
  minCorte?: number;
  beta?: number;
  corteDerivada?: number;
}

/** Filtro One Euro para x e y del punto de mirada. Tiempos en milisegundos. */
export class FiltroUnEuro {
  private fx: FiltroUnEuro1D;
  private fy: FiltroUnEuro1D;

  constructor({ minCorte = 1.0, beta = 0.007, corteDerivada = 1.0 }: OpcionesUnEuro = {}) {
    this.fx = new FiltroUnEuro1D(minCorte, beta, corteDerivada);
    this.fy = new FiltroUnEuro1D(minCorte, beta, corteDerivada);
  }

  reiniciar(): void {
    this.fx.reiniciar();
    this.fy.reiniciar();
  }

  filtrar(p: Punto, ms: number): Punto {
    const t = ms / 1000;
    return { x: this.fx.filtrar(p.x, t), y: this.fy.filtrar(p.y, t) };
  }
}

// ---------- Suavizados (Fase 4) ----------
// El cuidador elige el suavizado: tres ajustes del One Euro o la ventana con
// detección de sacadas (Feit 2017), pensada para una mirada inestable.

export type Suavizado = 'normal' | 'estable' | 'agil' | 'ventana';

/** Opciones del One Euro de cada suavizado: normal 1,0/0,007 · estable 0,6/0,004 · ágil 1,6/0,012. */
export const SUAVIZADOS: Record<'normal' | 'estable' | 'agil', OpcionesUnEuro> = {
  normal: { minCorte: 1.0, beta: 0.007 },
  estable: { minCorte: 0.6, beta: 0.004 },
  agil: { minCorte: 1.6, beta: 0.012 },
};

/** Lo que el bucle necesita de un filtro de la mirada. */
export interface FiltroMirada {
  filtrar(p: Punto, ms: number): Punto;
  reiniciar(): void;
}

export interface OpcionesVentana {
  /** Lo que entra en el promedio (ms); por defecto 600. */
  ventanaMs?: number;
  /** Ancho de los pesos en el tiempo (ms); por defecto 200. */
  sigmaMs?: number;
  /** Un cuadro más lejos que esto de la estimación es un salto (px). */
  umbralSaltoPx: number;
}

const VENTANA_MS = 600;
const SIGMA_VENTANA_MS = 200;
/** U = máx(3 × σ cruda del eje mayor, 0,35 × lado menor de la celda). */
const SALTO_POR_SIGMA = 3;
const SALTO_POR_CELDA = 0.35;

interface MuestraVentana {
  p: Punto;
  ms: number;
}

const distancia = (a: Punto, b: Punto) => Math.hypot(a.x - b.x, a.y - b.y);

/**
 * Promedio de los últimos 600 ms con pesos exp(−Δt²/(2·200²)), que detecta las
 * sacadas (los saltos de la mirada de un lugar a otro):
 * - un cuadro a más de U de la estimación queda como candidato y no entra;
 * - si el siguiente también está a más de U de la estimación y a menos de U del
 *   candidato, la mirada saltó: la ventana se vacía y queda con esos dos;
 * - un salto de un solo cuadro se descarta.
 * U se compara con muestras crudas: por eso sale de la σ cruda (ver umbralSalto).
 */
export class FiltroVentana implements FiltroMirada {
  private ventanaMs: number;
  private sigmaMs: number;
  private umbralSaltoPx: number;
  private muestras: MuestraVentana[] = [];
  private candidato: MuestraVentana | null = null;

  constructor(o: OpcionesVentana) {
    this.ventanaMs = o.ventanaMs ?? VENTANA_MS;
    this.sigmaMs = o.sigmaMs ?? SIGMA_VENTANA_MS;
    this.umbralSaltoPx = o.umbralSaltoPx;
  }

  /** Cambia las opciones sin olvidar la ventana (por ejemplo, al medir otra σ). */
  configurar(o: Partial<OpcionesVentana>): void {
    this.ventanaMs = o.ventanaMs ?? this.ventanaMs;
    this.sigmaMs = o.sigmaMs ?? this.sigmaMs;
    this.umbralSaltoPx = o.umbralSaltoPx ?? this.umbralSaltoPx;
  }

  reiniciar(): void {
    this.muestras = [];
    this.candidato = null;
  }

  filtrar(p: Punto, ms: number): Punto {
    this.muestras = this.muestras.filter((m) => ms - m.ms <= this.ventanaMs);
    if (!this.muestras.length) {
      // Primer punto, o la mirada volvió después de un rato: pasa tal cual.
      this.candidato = null;
      this.muestras.push({ p: { ...p }, ms });
      return { ...p };
    }
    const estimacion = this.estimar(ms);
    if (distancia(p, estimacion) > this.umbralSaltoPx) {
      const candidato = this.candidato;
      if (candidato && distancia(p, candidato.p) < this.umbralSaltoPx) {
        this.muestras = [candidato, { p: { ...p }, ms }];
        this.candidato = null;
        return this.estimar(ms);
      }
      this.candidato = { p: { ...p }, ms };
      return estimacion;
    }
    this.candidato = null;
    this.muestras.push({ p: { ...p }, ms });
    return this.estimar(ms);
  }

  /** Promedio ponderado de la ventana visto desde `ms`. */
  private estimar(ms: number): Punto {
    const doble = 2 * this.sigmaMs * this.sigmaMs;
    let x = 0;
    let y = 0;
    let total = 0;
    for (const m of this.muestras) {
      const dt = ms - m.ms;
      const w = Math.exp(-(dt * dt) / doble);
      x += w * m.p.x;
      y += w * m.p.y;
      total += w;
    }
    // Pesos que no suman (una σ de 0): queda la muestra más nueva.
    if (!(total > 0)) return { ...this.muestras[this.muestras.length - 1].p };
    return { x: x / total, y: y / total };
  }
}

/** U = máx(3 × σ cruda del eje mayor, 0,35 × lado menor de la celda). Sin σ, solo el término de la celda. */
export function umbralSalto(sigmaCruda: Punto | null, celda: { ancho: number; alto: number }): number {
  const porCelda = SALTO_POR_CELDA * Math.min(celda.ancho, celda.alto);
  const mayor = sigmaCruda ? Math.max(sigmaCruda.x, sigmaCruda.y) : NaN;
  return Number.isFinite(mayor) ? Math.max(SALTO_POR_SIGMA * mayor, porCelda) : porCelda;
}

/** El filtro de un suavizado; `umbralSaltoPx` solo lo usa la ventana. */
export function crearFiltro(s: Suavizado, umbralSaltoPx: number): FiltroMirada {
  if (s === 'ventana') return new FiltroVentana({ umbralSaltoPx });
  return new FiltroUnEuro(SUAVIZADOS[s]);
}
