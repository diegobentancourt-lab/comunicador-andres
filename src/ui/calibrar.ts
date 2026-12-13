// Calibración de la mirada en pantalla: un punto azul recorre 9 lugares
// mientras se juntan los rasgos del ojo, y después se mide la precisión sobre
// 5 celdas del tablero real (la capa queda transparente).

import { ajustar, depurar, errorMedio, predecir, type Modelo, type Muestra, type Punto } from '../mirada/calibracion';
import { dentro, type Rect } from '../mirada/objetivo';

/** Tiempo para que los ojos lleguen al punto y tiempo juntando muestras (ms). */
const LLEGAR_MS = 800;
const JUNTAR_MS = 1500;
/** Espera para que la pantalla completa se acomode antes de ubicar los puntos. */
const ACOMODAR_MS = 400;
/** Puntos de calibración que tienen que tener datos para ajustar el modelo. */
const MINIMO_PUNTOS = 7;

export interface Validacion {
  aciertos: number;
  total: number;
  /** Error medio en px (NaN si no se pudo medir). */
  errorPx: number;
}

export type ResultadoCalibracion =
  | { tipo: 'cancelada' }
  | { tipo: 'pocos-datos'; puntosSinCara: number }
  /** `validacion` es null si se canceló durante la medición: el modelo nuevo queda igual. */
  | { tipo: 'lista'; modelo: Modelo; validacion: Validacion | null };

export interface Calibrador {
  readonly activo: boolean;
  /** Rasgos del cuadro actual (sin parpadeo); se guardan solo mientras se mira un punto. */
  recibir(rasgos: number[]): void;
  /**
   * Recorre `puntos()` (px) para ajustar el modelo y después el centro de cada
   * rect de `celdasValidacion()` para medir la precisión. Las dos listas se
   * piden cuando la pantalla ya se acomodó.
   */
  calibrar(puntos: () => Punto[], celdasValidacion: () => Rect[]): Promise<ResultadoCalibracion>;
  cancelar(): void;
}

class Cancelado extends Error {}

export function crearCalibrador(el: { capa: HTMLElement; blanco: HTMLElement; texto: HTMLElement }): Calibrador {
  let activo = false;
  let muestras: number[][] | null = null;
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

  /** Muestra el punto azul en cada posición (px) y junta los rasgos mientras se lo mira. */
  async function recorrer(lista: Punto[], texto: string): Promise<Muestra[][]> {
    el.capa.style.display = 'block';
    el.texto.textContent = texto;
    const resultados: Muestra[][] = [];
    for (const { x, y } of lista) {
      el.blanco.style.left = x + 'px';
      el.blanco.style.top = y + 'px';
      muestras = null;
      await esperar(LLEGAR_MS);
      muestras = [];
      await esperar(JUNTAR_MS);
      resultados.push(muestras.map((rasgos) => ({ rasgos, x, y })));
      muestras = null;
    }
    return resultados;
  }

  /** Cuenta en cuántas celdas cae el promedio de lo predicho, y el error medio en px. */
  function validar(modelo: Modelo, validacion: Muestra[][], rects: Rect[]): Validacion {
    let aciertos = 0;
    validacion.forEach((lista, k) => {
      if (!lista.length) return;
      let x = 0;
      let y = 0;
      for (const m of lista) {
        const p = predecir(modelo, m.rasgos);
        x += p.x;
        y += p.y;
      }
      if (dentro({ x: x / lista.length, y: y / lista.length }, rects[k])) aciertos++;
    });
    return { aciertos, total: rects.length, errorPx: errorMedio(modelo, validacion.flat()) };
  }

  function terminar(): void {
    window.clearTimeout(temporizador);
    alCancelar = null;
    activo = false;
    muestras = null;
    el.capa.style.display = 'none';
    el.capa.classList.remove('transparente');
  }

  return {
    get activo() {
      return activo;
    },

    recibir(rasgos: number[]): void {
      if (activo && muestras) muestras.push(rasgos);
    },

    async calibrar(puntos, celdasValidacion): Promise<ResultadoCalibracion> {
      activo = true;
      let modelo: Modelo | null = null;
      try {
        await esperar(ACOMODAR_MS);
        const recorridos = await recorrer(puntos(), 'Mirá el punto azul sin mover la cabeza (Esc para cancelar)');
        const depurados = recorridos.map((p) => depurar(p));
        const conDatos = depurados.filter((p) => p.length > 3).length;
        if (conDatos < MINIMO_PUNTOS) return { tipo: 'pocos-datos', puntosSinCara: depurados.length - conDatos };
        modelo = ajustar(depurados.flat(), { cuadratico: true });
        // Validación sobre el tablero real: el punto aparece en el centro de cada celda.
        el.capa.classList.add('transparente');
        const rects = celdasValidacion();
        const centros = rects.map((r) => ({ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 }));
        const validacion = await recorrer(centros, 'Ahora mirá el punto sobre cada botón para medir la precisión');
        return { tipo: 'lista', modelo, validacion: validar(modelo, validacion, rects) };
      } catch (e) {
        if (!(e instanceof Cancelado)) throw e;
        return modelo ? { tipo: 'lista', modelo, validacion: null } : { tipo: 'cancelada' };
      } finally {
        terminar();
      }
    },

    cancelar(): void {
      const cancelar = alCancelar;
      terminar();
      cancelar?.();
    },
  };
}
