// Selección por mirada sostenida (dwell): un objetivo se elige cuando la
// mirada se queda sobre él el tiempo configurado.
// - Tolerancia: si la mirada sale un momento (parpadeo, temblor, cara perdida),
//   la barra queda quieta y sigue al volver.
// - "Salir y volver": lo recién elegido, y lo que esté bajo la mirada al
//   cambiar de pantalla, no se elige hasta que la mirada sale y vuelve.
// - Espera: después de elegir, nada carga por un rato, aunque cambie la pantalla.
// Hay dos formas de cargar, con esas mismas reglas:
// - clásica (SelectorDwell): una salida de más de la tolerancia reinicia la barra;
// - acumula (SelectorAcumulado): cada objetivo junta el tiempo que se lo mira y
//   lo pierde de a poco, así una mirada que se escapa un momento no pierde todo.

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

export type ModoDwell = 'clasico' | 'acumula';

/** Lo que el bucle usa de un selector, sea el clásico o el que acumula. */
export interface Selector<T> {
  configurar(c: Partial<OpcionesDwell<T>>): void;
  reiniciar(): void;
  exigirSalida(ahora: number): void;
  actualizar(bajo: T | null, ahora: number): EstadoDwell<T>;
}

/** Lo máximo que suma una sola actualización (cuadros lentos o la página en segundo plano). */
const PASO_MAXIMO_MS = 200;

/** Tiempo desde la actualización anterior, entre 0 y 200 ms (0 en la primera). */
function pasoDesde(anterior: number | null, ahora: number): number {
  return anterior === null ? 0 : Math.min(Math.max(ahora - anterior, 0), PASO_MAXIMO_MS);
}

function tiempoPara<T>(o: OpcionesDwell<T>, objetivo: T): number {
  return o.tiempoDe?.(objetivo) ?? o.tiempoMs;
}

/**
 * Lo que comparten los dos selectores: la espera después de elegir y los
 * bloqueos de "salir y volver" (lo elegido, y lo que se mira al exigir salida).
 */
class Salidas<T> {
  private esperaHasta = -Infinity;
  /** Objetivos bloqueados → desde cuándo la mirada está fuera de cada uno (null: está en él). */
  private readonly bloqueos = new Map<T, number | null>();
  /** Después de exigirSalida, lo que aparezca bajo la mirada hasta este momento queda bloqueado. */
  private bloquearHasta = -Infinity;

  /** Olvida la espera y los bloqueos. */
  reiniciar(): void {
    this.esperaHasta = -Infinity;
    this.bloqueos.clear();
    this.bloquearHasta = -Infinity;
  }

  /** Olvida los bloqueos pero no la espera; lo que aparezca bajo la mirada hasta `hasta` queda bloqueado. */
  exigirSalida(hasta: number): void {
    this.bloqueos.clear();
    this.bloquearHasta = hasta;
  }

  /** Al empezar cada actualización: bloquea lo que corresponde y libera lo que la mirada dejó. */
  seguir(bajo: T | null, ahora: number, toleranciaMs: number): void {
    if (bajo !== null && ahora <= this.bloquearHasta) this.bloqueos.set(bajo, null);
    // Un bloqueado se libera cuando la mirada pasa más de toleranciaMs seguidos fuera de él.
    for (const [bloqueado, fueraDesde] of this.bloqueos) {
      if (fueraDesde !== null && ahora - fueraDesde > toleranciaMs) this.bloqueos.delete(bloqueado);
      else if (bloqueado === bajo) this.bloqueos.set(bloqueado, null);
      else if (fueraDesde === null) this.bloqueos.set(bloqueado, ahora);
    }
  }

  enEspera(ahora: number): boolean {
    return ahora < this.esperaHasta;
  }

  bloqueado(x: T): boolean {
    return this.bloqueos.has(x);
  }

  /** Arranca la espera y bloquea lo elegido hasta que la mirada salga. */
  elegido(x: T, ahora: number, esperaMs: number): void {
    this.esperaHasta = ahora + esperaMs;
    this.bloqueos.set(x, null);
  }
}

export class SelectorDwell<T> implements Selector<T> {
  private opciones: OpcionesDwell<T>;
  private ultimaActualizacion: number | null = null;
  private objetivo: T | null = null;
  private acumulado = 0;
  /** Desde cuándo la mirada está fuera del objetivo (null: está en él). */
  private fueraDesde: number | null = null;
  /** Lo que se mira mientras corre la tolerancia, y cuánto tiempo lleva. */
  private candidato: T | null = null;
  private acumuladoCandidato = 0;
  private readonly salidas = new Salidas<T>();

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
    this.salidas.reiniciar();
  }

  /**
   * Como reiniciar(), pero conserva la espera después de elegir, y además bloquea
   * todo lo que esté bajo la mirada hasta `ahora + toleranciaMs`. Así lo que se
   * mira al cambiar de pantalla (o lo que aparece enseguida al salir del hueco
   * entre celdas) no se elige sin salir y volver, y una elección que cambia de
   * pantalla igual tiene su espera.
   */
  exigirSalida(ahora: number): void {
    this.ultimaActualizacion = null;
    this.soltarObjetivo();
    this.salidas.exigirSalida(ahora + this.opciones.toleranciaMs);
  }

  actualizar(bajoMirada: T | null, ahora: number): EstadoDwell<T> {
    const paso = pasoDesde(this.ultimaActualizacion, ahora);
    this.ultimaActualizacion = ahora;

    this.salidas.seguir(bajoMirada, ahora, this.opciones.toleranciaMs);
    if (this.salidas.enEspera(ahora)) {
      return { objetivo: null, progreso: 0, elegido: null, bloqueado: bajoMirada !== null };
    }

    this.seguirMirada(bajoMirada, ahora, paso);
    const bloqueado = bajoMirada !== null && this.salidas.bloqueado(bajoMirada);
    if (this.objetivo === null) return { objetivo: null, progreso: 0, elegido: null, bloqueado };
    const meta = this.tiempoPara(this.objetivo);
    if (bajoMirada === this.objetivo && this.acumulado >= meta) return this.elegir(this.objetivo, ahora);
    return { objetivo: this.objetivo, progreso: Math.min(1, this.acumulado / meta), elegido: null, bloqueado };
  }

  private tiempoPara(objetivo: T): number {
    return tiempoPara(this.opciones, objetivo);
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

  /** Devuelve lo elegido, arranca la espera y lo bloquea hasta que la mirada salga. */
  private elegir(elegido: T, ahora: number): EstadoDwell<T> {
    this.soltarObjetivo();
    this.salidas.elegido(elegido, ahora, this.opciones.esperaMs);
    return { objetivo: elegido, progreso: 1, elegido, bloqueado: false };
  }

  private puedeCargar(x: T | null): x is T {
    return x !== null && !this.salidas.bloqueado(x);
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

/** Lo acumulado baja a esta fracción de lo que sube: la mitad. */
const BAJADA = 0.5;
/** Más de esto seguido sin mirarlo, lo acumulado vuelve a 0 (ms). */
const OLVIDO_MS = 3000;
/** La barra se pinta recién cuando lo acumulado llega a esto (ms). */
const BARRA_DESDE_MS = 200;

interface Acumulado {
  /** Tiempo juntado (ms), entre 0 y el tiempo de mirada del objetivo. */
  valor: number;
  /** La última vez que estuvo bajo la mirada y sumó. */
  vistoEn: number;
}

/**
 * Selección que acumula y se desgasta (R10, tipo BayesGaze). Con Δt el tiempo
 * desde la actualización anterior (como mucho 200 ms):
 * - lo que está bajo la mirada sube Δt, hasta su tiempo de mirada, si no está
 *   bloqueado ni corre la espera;
 * - todo lo demás baja Δt/2; con null (sin mirada u ojos cerrados) baja todo;
 * - más de 3 s seguidos sin mirarlo, vuelve a 0;
 * - se elige al llegar al tiempo de mirada: todo vuelve a 0, arranca la espera y
 *   lo elegido queda bloqueado hasta salir (como en la clásica);
 * - la barra es la del objetivo con más acumulado, desde los 200 ms.
 */
export class SelectorAcumulado<T> implements Selector<T> {
  private opciones: OpcionesDwell<T>;
  private ultimaActualizacion: number | null = null;
  private readonly acumulados = new Map<T, Acumulado>();
  private readonly salidas = new Salidas<T>();

  constructor(opciones: OpcionesDwell<T>) {
    this.opciones = { ...opciones };
  }

  /** Cambia los tiempos sin perder lo acumulado, los bloqueos ni la espera. */
  configurar(cambios: Partial<OpcionesDwell<T>>): void {
    this.opciones = { ...this.opciones, ...cambios };
  }

  /** Olvida lo acumulado, los bloqueos y la espera; conserva la configuración. */
  reiniciar(): void {
    this.ultimaActualizacion = null;
    this.acumulados.clear();
    this.salidas.reiniciar();
  }

  /** Borra lo acumulado, conserva la espera y bloquea lo que esté bajo la mirada (como en la clásica). */
  exigirSalida(ahora: number): void {
    this.ultimaActualizacion = null;
    this.acumulados.clear();
    this.salidas.exigirSalida(ahora + this.opciones.toleranciaMs);
  }

  actualizar(bajo: T | null, ahora: number): EstadoDwell<T> {
    const paso = pasoDesde(this.ultimaActualizacion, ahora);
    this.ultimaActualizacion = ahora;

    this.salidas.seguir(bajo, ahora, this.opciones.toleranciaMs);
    const enEspera = this.salidas.enEspera(ahora);
    const sube = bajo !== null && !enEspera && !this.salidas.bloqueado(bajo) ? bajo : null;
    this.bajarLosDemas(sube, ahora, paso);
    if (sube !== null) {
      const meta = tiempoPara(this.opciones, sube);
      const valor = Math.min(meta, (this.acumulados.get(sube)?.valor ?? 0) + paso);
      this.acumulados.set(sube, { valor, vistoEn: ahora });
      if (valor >= meta) return this.elegir(sube, ahora);
    }
    const bloqueado = bajo !== null && (enEspera || this.salidas.bloqueado(bajo));
    return { ...this.barra(bajo), elegido: null, bloqueado };
  }

  /** Todo lo que no sube baja Δt/2; lo que llega a 0, o lleva más de 3 s sin mirarse, se olvida. */
  private bajarLosDemas(sube: T | null, ahora: number, paso: number): void {
    for (const [x, a] of this.acumulados) {
      if (x === sube) continue;
      const valor = a.valor - BAJADA * paso;
      if (valor <= 0 || ahora - a.vistoEn > OLVIDO_MS) this.acumulados.delete(x);
      else this.acumulados.set(x, { valor, vistoEn: a.vistoEn });
    }
  }

  /** El objetivo con más acumulado (a igual valor, el que se mira), si llega a 200 ms. */
  private barra(bajo: T | null): { objetivo: T | null; progreso: number } {
    let objetivo: T | null = null;
    let mayor = -Infinity;
    for (const [x, { valor }] of this.acumulados) {
      if (valor > mayor || (valor === mayor && x === bajo)) {
        objetivo = x;
        mayor = valor;
      }
    }
    if (objetivo === null || mayor < BARRA_DESDE_MS) return { objetivo: null, progreso: 0 };
    return { objetivo, progreso: Math.min(1, mayor / tiempoPara(this.opciones, objetivo)) };
  }

  /** Devuelve lo elegido: todo vuelve a 0, arranca la espera y lo elegido queda bloqueado. */
  private elegir(elegido: T, ahora: number): EstadoDwell<T> {
    this.acumulados.clear();
    this.salidas.elegido(elegido, ahora, this.opciones.esperaMs);
    return { objetivo: elegido, progreso: 1, elegido, bloqueado: false };
  }
}

/** El selector de cada modo, con las mismas opciones. */
export function crearSelector<T>(modo: ModoDwell, o: OpcionesDwell<T>): Selector<T> {
  return modo === 'acumula' ? new SelectorAcumulado<T>(o) : new SelectorDwell<T>(o);
}
