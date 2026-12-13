// Demora para avisos ("No veo la cara"): el aviso se prende solo si la causa
// dura `prenderMs` seguidos y se apaga solo si deja de estar `apagarMs` seguidos.
// Así un cambio corto no lo hace parpadear, que también es un estímulo.

export class Demora {
  private salida = false;
  /** Desde cuándo la entrada es distinta de la salida (null: son iguales). */
  private distintaDesde: number | null = null;

  constructor(
    private readonly prenderMs: number,
    private readonly apagarMs: number,
  ) {}

  /** Recibe si la causa está presente ahora y devuelve si el aviso se muestra. */
  actualizar(activo: boolean, ahora: number): boolean {
    if (activo === this.salida) {
      this.distintaDesde = null;
      return this.salida;
    }
    if (this.distintaDesde === null) this.distintaDesde = ahora;
    if (ahora - this.distintaDesde >= (activo ? this.prenderMs : this.apagarMs)) {
      this.salida = activo;
      this.distintaDesde = null;
    }
    return this.salida;
  }
}
