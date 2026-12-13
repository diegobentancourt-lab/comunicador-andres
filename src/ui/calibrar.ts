// Calibración de la mirada en pantalla, con una diana quieta en el centro de
// cada celda del tablero:
// 1. la diana aparece y espera a que la mirada se quede quieta (o, en paso a
//    paso, a que el cuidador apriete Espacio);
// 2. junta 1,8 s de cuadros;
// 3. saca los parpadeos y se queda con la sub-ventana más quieta.
// Al terminar rehace como mucho 3 puntos. También sirve para recentrar (un
// punto, capa transparente) y para medir la precisión (9 celdas, transparente).

import type { Punto } from '../mirada/calibracion';
import { EsperaQuieta, mejorSubventana, puntosARehacer, sinParpadeos } from '../mirada/estabilidad';

/** Espera para que la pantalla completa se acomode antes de ubicar los puntos. */
const ACOMODAR_MS = 400;
/** Tiempo juntando cuadros en cada punto (ms). */
const JUNTAR_MS = 1800;
/** Cada cuánto se mira si la mirada ya se quedó quieta (ms). */
const REVISAR_MS = 50;
/** Puntos de calibración que tienen que tener datos para elegir el modelo. */
const MINIMO_PUNTOS = 7;

const TEXTOS_CALIBRAR = {
  calibrar: 'Mirá el centro del círculo, sin mover la cabeza (Esc para cancelar)',
  pasoAPaso: 'Mirá el centro del círculo. Cuidador: apretá Espacio cuando lo veas mirando',
  rehacer: (n: number) => `Repetimos ${n} ${n === 1 ? 'punto' : 'puntos'}`,
  medir: 'Ahora mirá el círculo sobre cada botón, para medir la precisión',
} as const;

/** Un cuadro de la cámara: rasgos (rasgosCompletos), apertura y, con modelo, lo predicho crudo y el punto filtrado y corregido. */
export interface MuestraCalib {
  t: number;
  rasgos: number[];
  apertura: number;
  crudo?: Punto;
  punto?: Punto;
}

export interface PuntoMedido {
  x: number;
  y: number;
  /** La sub-ventana más quieta, sin parpadeos (vacía si no hubo datos). */
  muestras: MuestraCalib[];
  /** Todos los cuadros juntados, sin parpadeos: de acá sale la σ cuadro a cuadro. */
  cuadros: MuestraCalib[];
  dispersion: number;
  /** La mirada no se quedó quieta antes del máximo: conviene rehacerlo. */
  marcado: boolean;
  /** Cuadros descartados por parpadeo, de `total`. */
  descartados: number;
  total: number;
}

export type ResultadoCalibracion =
  | { tipo: 'cancelada' }
  | { tipo: 'pocos-datos'; puntosSinCara: number }
  | { tipo: 'lista'; puntos: PuntoMedido[]; rehechos: number };

export interface Calibrador {
  readonly activo: boolean;
  /** En paso a paso, esperando el Espacio del cuidador. */
  readonly esperandoEspacio: boolean;
  /** Todos los cuadros con cara (también con los ojos cerrados). */
  recibir(m: MuestraCalib): void;
  /** Capa opaca: los 9 centros, con rehechos. */
  calibrar(centros: () => Punto[], o: { pasoAPaso: boolean }): Promise<ResultadoCalibracion>;
  /** Capa transparente: un punto (recentrar). null si no hubo datos. */
  fijar(blanco: () => Punto, texto: string, o: { pasoAPaso: boolean }): Promise<PuntoMedido | null | 'cancelada'>;
  /** Capa transparente: un punto por centro (medir la precisión). */
  medir(centros: () => Punto[]): Promise<PuntoMedido[] | 'cancelada'>;
  confirmarEspacio(): void;
  cancelar(): void;
}

class Cancelado extends Error {}

function mediana(v: readonly number[]): number {
  const o = [...v].sort((a, b) => a - b);
  const m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

export function crearCalibrador(el: { capa: HTMLElement; blanco: HTMLElement; texto: HTMLElement }): Calibrador {
  let activo = false;
  let esperandoEspacio = false;
  let espacio = false;
  /** Cuadros del punto actual (null: no se junta). */
  let actual: MuestraCalib[] | null = null;
  let temporizador: number | undefined;
  let alCancelar: (() => void) | null = null;

  /** Espera `ms`; si se cancela mientras tanto, termina con Cancelado. */
  const esperar = (ms: number) =>
    new Promise<void>((ok, mal) => {
      alCancelar = () => mal(new Cancelado());
      temporizador = window.setTimeout(() => {
        alCancelar = null;
        ok();
      }, ms);
    });

  function mostrar(transparente: boolean, texto: string): void {
    el.capa.style.display = 'block';
    el.capa.classList.toggle('transparente', transparente);
    el.texto.textContent = texto;
  }

  /** Mide un punto: diana quieta, espera, junta 1,8 s y se queda con lo más quieto. */
  async function medirPunto(p: Punto, pasoAPaso: boolean, referencia: number | null): Promise<PuntoMedido> {
    el.blanco.style.left = p.x + 'px';
    el.blanco.style.top = p.y + 'px';
    el.blanco.style.display = 'block';
    actual = [];
    const inicio = performance.now();
    let marcado = false;
    if (pasoAPaso) {
      espacio = false;
      esperandoEspacio = true;
      while (!espacio) await esperar(REVISAR_MS);
      esperandoEspacio = false;
    } else {
      const espera = new EsperaQuieta(inicio, referencia);
      let vistos = 0;
      for (;;) {
        for (; vistos < actual.length; vistos++) espera.agregar(actual[vistos]);
        const e = espera.estado(performance.now());
        if (e === 'quieta') break;
        if (e === 'vencida') {
          marcado = true;
          break;
        }
        await esperar(REVISAR_MS);
      }
    }
    actual = [];
    await esperar(JUNTAR_MS);
    const juntadas = actual;
    actual = null;
    const { quedan, descartados } = sinParpadeos(juntadas);
    const mejor = mejorSubventana(quedan);
    return {
      x: p.x,
      y: p.y,
      muestras: mejor ? mejor.muestras : [],
      cuadros: quedan,
      dispersion: mejor ? mejor.dispersion : Infinity,
      marcado,
      descartados,
      total: juntadas.length,
    };
  }

  /** La mediana de las dispersiones de los puntos ya medidos (null con menos de 2). */
  function referenciaDe(medidos: readonly PuntoMedido[]): number | null {
    const d = medidos.map((m) => m.dispersion).filter((x) => Number.isFinite(x));
    return d.length >= 2 ? mediana(d) : null;
  }

  function terminar(): void {
    window.clearTimeout(temporizador);
    alCancelar = null;
    activo = false;
    esperandoEspacio = false;
    actual = null;
    el.capa.style.display = 'none';
    el.capa.classList.remove('transparente');
  }

  /** Corre `f` con el calibrador activo; si se cancela, 'cancelada'. */
  async function correr<T>(f: () => Promise<T>): Promise<T | 'cancelada'> {
    activo = true;
    try {
      return await f();
    } catch (e) {
      if (!(e instanceof Cancelado)) throw e;
      return 'cancelada';
    } finally {
      terminar();
    }
  }

  return {
    get activo() {
      return activo;
    },
    get esperandoEspacio() {
      return esperandoEspacio;
    },

    recibir(m) {
      if (activo && actual) actual.push(m);
    },

    async calibrar(centros, { pasoAPaso }) {
      const r = await correr(async (): Promise<ResultadoCalibracion> => {
        mostrar(false, pasoAPaso ? TEXTOS_CALIBRAR.pasoAPaso : TEXTOS_CALIBRAR.calibrar);
        el.blanco.style.display = 'none';
        await esperar(ACOMODAR_MS);
        const lista = centros();
        const puntos: PuntoMedido[] = [];
        for (const c of lista) puntos.push(await medirPunto(c, pasoAPaso, referenciaDe(puntos)));
        const rehacer = puntosARehacer(puntos);
        if (rehacer.length) {
          mostrar(false, TEXTOS_CALIBRAR.rehacer(rehacer.length));
          for (const i of rehacer) {
            const nuevo = await medirPunto(lista[i], pasoAPaso, referenciaDe(puntos));
            if (nuevo.dispersion < puntos[i].dispersion) puntos[i] = nuevo;
          }
        }
        const conDatos = puntos.filter((p) => p.muestras.length > 0).length;
        if (conDatos < MINIMO_PUNTOS) return { tipo: 'pocos-datos', puntosSinCara: puntos.length - conDatos };
        return { tipo: 'lista', puntos, rehechos: rehacer.length };
      });
      return r === 'cancelada' ? { tipo: 'cancelada' } : r;
    },

    fijar(blanco, texto, { pasoAPaso }) {
      return correr(async () => {
        mostrar(true, pasoAPaso ? TEXTOS_CALIBRAR.pasoAPaso : texto);
        const p = await medirPunto(blanco(), pasoAPaso, null);
        return p.muestras.length ? p : null;
      });
    },

    medir(centros) {
      return correr(async () => {
        mostrar(true, TEXTOS_CALIBRAR.medir);
        const puntos: PuntoMedido[] = [];
        for (const c of centros()) puntos.push(await medirPunto(c, false, referenciaDe(puntos)));
        return puntos;
      });
    },

    confirmarEspacio() {
      espacio = true;
    },

    cancelar() {
      const cancelar = alCancelar;
      terminar();
      cancelar?.();
    },
  };
}
