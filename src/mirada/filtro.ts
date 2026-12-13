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
