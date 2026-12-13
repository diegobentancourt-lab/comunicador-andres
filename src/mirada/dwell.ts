// Selección por mirada sostenida (dwell): un botón se elige cuando la mirada
// se queda sobre él el tiempo configurado. Después de elegir hay un descanso
// para que no se repita la selección.

export interface EstadoDwell<T> {
  objetivo: T | null;
  /** 0 a 1: cuánto falta para elegir. */
  progreso: number;
  /** El botón elegido en esta actualización, si hubo. */
  elegido: T | null;
}

export class SelectorDwell<T> {
  private objetivo: T | null = null;
  private desde = 0;
  private descansoHasta = 0;

  constructor(public tiempoMs: number, public descansoMs = 1500) {}

  reiniciar(): void {
    this.objetivo = null;
  }

  actualizar(bajoMirada: T | null, ahora: number): EstadoDwell<T> {
    if (ahora < this.descansoHasta) {
      this.objetivo = null;
      return { objetivo: null, progreso: 0, elegido: null };
    }
    if (bajoMirada !== this.objetivo) {
      this.objetivo = bajoMirada;
      this.desde = ahora;
      return { objetivo: bajoMirada, progreso: 0, elegido: null };
    }
    if (bajoMirada === null) return { objetivo: null, progreso: 0, elegido: null };
    const progreso = Math.min(1, (ahora - this.desde) / this.tiempoMs);
    if (progreso >= 1) {
      this.objetivo = null;
      this.descansoHasta = ahora + this.descansoMs;
      return { objetivo: bajoMirada, progreso: 1, elegido: bajoMirada };
    }
    return { objetivo: bajoMirada, progreso, elegido: null };
  }
}
