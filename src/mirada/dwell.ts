// Selección por mirada sostenida (dwell): un objetivo se elige cuando la
// mirada se queda sobre él el tiempo configurado.
// - Tolerancia: si la mirada sale un momento (parpadeo, temblor, cara perdida),
//   la barra queda quieta y sigue al volver.
// - "Salir y volver": lo recién elegido, y lo que esté bajo la mirada al
//   cambiar de pantalla, no se elige hasta que la mirada sale y vuelve.
// - Espera: después de elegir, nada carga por un rato, aunque cambie la pantalla.

export interface OpcionesDwell<T> {
  /** Tiempo de mirada normal para elegir (ms). */
  tiempoMs: number;
  /** Espera después de elegir (ms): mientras corre, nada carga. */
  esperaMs: number;
  /** Salida o pérdida corta de la mirada que no reinicia la carga (ms). */
  toleranciaMs: number;
  /** Tiempo propio de un objetivo (por ejemplo, la mirada larga del descanso). */
  tiempoDe?: (objetivo: T) => number;
}

export interface EstadoDwell<T> {
  objetivo: T | null;
  /** 0 a 1: cuánto falta para elegir. */
  progreso: number;
  /** El objetivo elegido en esta actualización, si hubo. */
  elegido: T | null;
  /** La mirada está sobre algo que ahora no puede cargar: está bloqueado o corre la espera. */
  bloqueado: boolean;
}

/** Lo máximo que suma una sola actualización (cuadros lentos o la página en segundo plano). */
const PASO_MAXIMO_MS = 200;

export class SelectorDwell<T> {
  private opciones: OpcionesDwell<T>;
  private ultimaActualizacion: number | null = null;
  private objetivo: T | null = null;
  private acumulado = 0;
  /** Desde cuándo la mirada está fuera del objetivo (null: está en él). */
  private fueraDesde: number | null = null;
  /** Lo que se mira mientras corre la tolerancia, y cuánto tiempo lleva. */
  private candidato: T | null = null;
  private acumuladoCandidato = 0;
  private esperaHasta = -Infinity;
  /** Objetivos bloqueados → desde cuándo la mirada está fuera de cada uno (null: está en él). */
  private readonly bloqueos = new Map<T, number | null>();
  /** Después de exigirSalida, lo que aparezca bajo la mirada hasta este momento queda bloqueado. */
  private bloquearHasta = -Infinity;

  constructor(opciones: OpcionesDwell<T>) {
    this.opciones = { ...opciones };
  }

  /** Cambia los tiempos sin perder los bloqueos ni la espera. */
  configurar(cambios: Partial<OpcionesDwell<T>>): void {
    this.opciones = { ...this.opciones, ...cambios };
  }

  /**
   * Olvida objetivo, progreso, candidato, bloqueos y espera; conserva la configuración.
   * Es para la pausa o la cara perdida: lo único que borra la espera después de elegir.
   */
  reiniciar(): void {
    this.ultimaActualizacion = null;
    this.soltarObjetivo();
    this.esperaHasta = -Infinity;
    this.bloqueos.clear();
    this.bloquearHasta = -Infinity;
  }

  /**
   * Como reiniciar(), pero conserva la espera después de elegir, y además bloquea
   * todo lo que esté bajo la mirada hasta `ahora + toleranciaMs`. Así lo que se
   * mira al cambiar de pantalla (o lo que aparece enseguida al salir del hueco
   * entre celdas) no se elige sin salir y volver, y una elección que cambia de
   * pantalla igual tiene su espera.
   */
  exigirSalida(ahora: number): void {
    const espera = this.esperaHasta;
    this.reiniciar();
    this.esperaHasta = espera;
    this.bloquearHasta = ahora + this.opciones.toleranciaMs;
  }

  actualizar(bajoMirada: T | null, ahora: number): EstadoDwell<T> {
    const anterior = this.ultimaActualizacion;
    const paso = anterior === null ? 0 : Math.min(Math.max(ahora - anterior, 0), PASO_MAXIMO_MS);
    this.ultimaActualizacion = ahora;

    if (bajoMirada !== null && ahora <= this.bloquearHasta) this.bloqueos.set(bajoMirada, null);
    this.actualizarBloqueos(bajoMirada, ahora);
    if (ahora < this.esperaHasta) {
      return { objetivo: null, progreso: 0, elegido: null, bloqueado: bajoMirada !== null };
    }

    this.seguirMirada(bajoMirada, ahora, paso);
    const bloqueado = bajoMirada !== null && this.bloqueos.has(bajoMirada);
    if (this.objetivo === null) return { objetivo: null, progreso: 0, elegido: null, bloqueado };
    const meta = this.tiempoPara(this.objetivo);
    if (bajoMirada === this.objetivo && this.acumulado >= meta) return this.elegir(this.objetivo, ahora);
    return { objetivo: this.objetivo, progreso: Math.min(1, this.acumulado / meta), elegido: null, bloqueado };
  }

  private tiempoPara(objetivo: T): number {
    return this.opciones.tiempoDe?.(objetivo) ?? this.opciones.tiempoMs;
  }

  /** Sigue la mirada: carga el objetivo, aguanta salidas cortas y cambia tras una larga. */
  private seguirMirada(bajo: T | null, ahora: number, paso: number): void {
    if (this.objetivo === null) {
      if (this.puedeCargar(bajo)) this.empezar(bajo, 0);
      return;
    }
    if (bajo === this.objetivo) {
      // Sigue o volvió a tiempo: suma. Si estuvo afuera demasiado, empieza de cero.
      this.acumulado = this.salidaLarga(ahora) ? 0 : this.acumulado + paso;
      this.fueraDesde = null;
      this.olvidarCandidato();
      return;
    }
    // Afuera del objetivo: la barra queda quieta mientras dure la tolerancia.
    if (this.fueraDesde === null) this.fueraDesde = ahora;
    this.seguirCandidato(bajo, paso);
    if (!this.salidaLarga(ahora)) return;
    // Salida larga: pasa a lo que se mira, que cuenta desde que la mirada entró ahí.
    if (this.candidato === null) this.soltarObjetivo();
    else this.empezar(this.candidato, this.acumuladoCandidato);
  }

  private seguirCandidato(bajo: T | null, paso: number): void {
    if (!this.puedeCargar(bajo)) {
      this.olvidarCandidato();
    } else if (bajo === this.candidato) {
      this.acumuladoCandidato += paso;
    } else {
      this.candidato = bajo;
      this.acumuladoCandidato = 0;
    }
  }

  /** Un bloqueado se libera cuando la mirada pasa más de toleranciaMs seguidos fuera de él. */
  private actualizarBloqueos(bajo: T | null, ahora: number): void {
    for (const [bloqueado, fueraDesde] of this.bloqueos) {
      if (fueraDesde !== null && ahora - fueraDesde > this.opciones.toleranciaMs) this.bloqueos.delete(bloqueado);
      else if (bloqueado === bajo) this.bloqueos.set(bloqueado, null);
      else if (fueraDesde === null) this.bloqueos.set(bloqueado, ahora);
    }
  }

  /** Devuelve lo elegido, arranca la espera y lo bloquea hasta que la mirada salga. */
  private elegir(elegido: T, ahora: number): EstadoDwell<T> {
    this.soltarObjetivo();
    this.esperaHasta = ahora + this.opciones.esperaMs;
    this.bloqueos.set(elegido, null);
    return { objetivo: elegido, progreso: 1, elegido, bloqueado: false };
  }

  private puedeCargar(x: T | null): x is T {
    return x !== null && !this.bloqueos.has(x);
  }

  private salidaLarga(ahora: number): boolean {
    return this.fueraDesde !== null && ahora - this.fueraDesde > this.opciones.toleranciaMs;
  }

  private empezar(objetivo: T, acumulado: number): void {
    this.objetivo = objetivo;
    this.acumulado = acumulado;
    this.fueraDesde = null;
    this.olvidarCandidato();
  }

  private soltarObjetivo(): void {
    this.objetivo = null;
    this.acumulado = 0;
    this.fueraDesde = null;
    this.olvidarCandidato();
  }

  private olvidarCandidato(): void {
    this.candidato = null;
    this.acumuladoCandidato = 0;
  }
}
