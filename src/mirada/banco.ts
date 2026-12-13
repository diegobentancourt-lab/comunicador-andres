// Banco de pruebas de la selección. Una persona simulada sigue un guion
// (elegir, recorrer con la mirada, descansar, cerrar los ojos), lo que ve la
// app sale del simulador y la tubería de la app (filtro → objetivo → dwell)
// decide qué se elige. Cuenta aciertos, selecciones sin querer, perdidas y
// tiempos. Es puro y determinista: con la misma semilla da siempre lo mismo.
// Sirve para probar cada cambio de precisión antes de que llegue a él y para
// elegir valores por defecto con números.

import type { Punto } from './calibracion';
import { rejillaUniforme, type Rect } from './objetivo';
import { SimuladorMirada, crearAzar, normal, type NombrePerfil, type PerfilMirada } from './simulador';

export type Paso =
  | { tipo: 'elegir'; objetivo: number; punto: Punto; quedarseMs?: number }
  | { tipo: 'recorrer'; puntos: Punto[]; msPorPunto: number }
  | { tipo: 'descansar'; punto: Punto; ms: number }
  | { tipo: 'cerrar'; punto: Punto; ms: number }; // ojos cerrados todo el paso

export interface Escenario {
  nombre: string;
  /** Las 9 celdas, en px. */
  rejilla: Rect[];
  /** Los rects de los objetivos. */
  objetivos: Rect[];
  /** Qué objetivo ocupa cada celda de la rejilla (null: libre). */
  ocupadas: (number | null)[];
  guion: Paso[];
}

/** Lo que la app hace con cada cuadro. Hace falta una tubería nueva para cada sesión. */
export interface Tuberia {
  filtro: { filtrar(p: Punto, ms: number): Punto; reiniciar(): void };
  objetivo(p: Punto, actual: number | null): number | null;
  selector: {
    actualizar(bajo: number | null, ahora: number): { elegido: number | null; objetivo: number | null; progreso: number };
    exigirSalida(ahora: number): void;
  };
  /** Corrige la deriva de lo filtrado. */
  corregir?(p: Punto): Punto;
  /** Después de cada selección, con lo filtrado (sin corregir) de los últimos 600 ms: aprender, sugerencia. */
  alElegir?(indice: number, filtrados: readonly Punto[], ahora: number): void;
}

export interface Metricas {
  intentos: number;
  aciertos: number;
  sinQuerer: number;
  perdidas: number;
  repetidas: number;
  /** ms desde máx(llegada, fin de la espera) hasta elegir (solo aciertos). */
  tiempos: number[];
  /** Selecciones con hora dentro de un paso "cerrar". */
  seleccionesEnCierre: number;
  /** Menor tiempo entre dos selecciones; Infinity con menos de dos. */
  menorSeparacionMs: number;
  primeraPerdidaMs: number | null;
}

export const PLAZO_ELEGIR_MS = 8000;
export const PASO_MS = 1000 / 60;

/** Datos fijos de cada corrida del banco; el título de la tabla los muestra. */
export const DATOS_CORRIDA = {
  semillas: [1, 2, 3, 4, 5],
  elecciones: 40,
  miradaMs: 1500,
  esperaMs: 1000,
  toleranciaMs: 300,
} as const;

/** Pantalla de prueba: MacBook Pro de 15", con el encabezado de la app. */
const PANTALLA = { ancho: 1440, alto: 900 };
const ENCABEZADO = 63;
const RELLENO = 20;
const HUECO = 20;
/** Al empezar, la persona mira el medio del encabezado, donde nada se elige. */
const MIRADA_INICIAL: Punto = { x: PANTALLA.ancho / 2, y: ENCABEZADO / 2 };
/** La fijación cae cerca del blanco: N(0, 20 px) por eje, sorteado una vez por paso. */
const DESVIO_FIJACION = 20;
/** Con dismetría, la corrección del primer salto llega 250 ms después. */
const CORRECCION_MS = 250;
/** Un "recorrer" cada 4 "elegir": 4 centros de 700 ms. */
const ELECCIONES_POR_RECORRER = 4;
const RECORRER_MS = 700;
/** alElegir recibe lo filtrado de los últimos 600 ms, como la corrección automática. */
const VENTANA_ELEGIDO_MS = 600;
/** medirSigma mira el punto quieto durante 2 s. */
const MEDIR_MS = 2000;
/** 1,4826 × MAD estima σ en una normal. */
const K_MAD = 1.4826;
/** Escenario de columnas: 10 vueltas con descansos de 5 s. */
const VUELTAS_COLUMNAS = 10;
const DESCANSO_MS = 5000;
/** La persona sortea con otra serie que el simulador. */
const SAL_PERSONA = 0x9e3779b9;

const centro = (r: Rect): Punto => ({ x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2 });

const unir = (a: Rect, b: Rect): Rect => ({
  left: Math.min(a.left, b.left),
  top: Math.min(a.top, b.top),
  right: Math.max(a.right, b.right),
  bottom: Math.max(a.bottom, b.bottom),
});

/** La rejilla 3×3 de la pantalla de prueba, fila por fila: celdas de 453,3 × 252,3 px. */
export function rejillaDePrueba(): Rect[] {
  const caja = { left: RELLENO, top: ENCABEZADO + RELLENO, right: PANTALLA.ancho - RELLENO, bottom: PANTALLA.alto - RELLENO };
  return rejillaUniforme(caja, HUECO);
}

/** `cuantos` números distintos de 0 a n − 1, en orden al azar. */
function distintos(azar: () => number, n: number, cuantos: number): number[] {
  const v = Array.from({ length: n }, (_, i) => i);
  for (let i = 0; i < cuantos; i++) {
    const j = i + Math.floor(azar() * (n - i));
    [v[i], v[j]] = [v[j], v[i]];
  }
  return v.slice(0, cuantos);
}

/** Un índice al azar con probabilidad proporcional a su peso (pesos enteros). */
function sortearPeso(azar: () => number, pesos: readonly number[]): number {
  let r = Math.floor(azar() * pesos.reduce((a, b) => a + b, 0));
  let i = 0;
  while (r >= pesos[i]) r -= pesos[i++];
  return i;
}

/** `total` celdas de 0 a n − 1, cada una ⌊total / n⌋ veces o una más, nunca dos veces seguidas. */
function ordenSinRepetir(azar: () => number, n: number, total: number): number[] {
  const quedan = new Array<number>(n).fill(Math.floor(total / n));
  for (const k of distintos(azar, n, total % n)) quedan[k]++;
  const orden: number[] = [];
  let anterior = -1;
  for (let lugares = total; lugares > 0; lugares--) {
    // Si a una celda le quedan más de la mitad de los lugares, va ahora: si no,
    // al final no habría cómo separarla de sí misma.
    const urgente = quedan.findIndex((q) => 2 * q > lugares);
    const k = urgente >= 0 ? urgente : sortearPeso(azar, quedan.map((q, i) => (i === anterior ? 0 : q)));
    quedan[k]--;
    orden.push(k);
    anterior = k;
  }
  return orden;
}

/**
 * La sesión de prueba: `elecciones` pasos "elegir" sobre las 9 celdas (cada una
 * 4 o 5 veces de 40, nunca dos veces seguidas) y, cada 4, un "recorrer" de 4
 * centros de 700 ms donde el 1.º y el 3.º son la misma celda.
 */
export function guionDePrueba(semilla: number, elecciones: number = DATOS_CORRIDA.elecciones): Paso[] {
  const azar = crearAzar(semilla);
  const centros = rejillaDePrueba().map(centro);
  const guion: Paso[] = [];
  ordenSinRepetir(azar, centros.length, elecciones).forEach((objetivo, i) => {
    guion.push({ tipo: 'elegir', objetivo, punto: { ...centros[objetivo] } });
    if ((i + 1) % ELECCIONES_POR_RECORRER !== 0) return;
    const [a, b, c] = distintos(azar, centros.length, 3);
    guion.push({ tipo: 'recorrer', puntos: [a, b, a, c].map((k) => ({ ...centros[k] })), msPorPunto: RECORRER_MS });
  });
  return guion;
}

/** El tablero de 3×3: un objetivo por celda. */
export function escenarioTresPorTres(guion: Paso[]): Escenario {
  const rejilla = rejillaDePrueba();
  return {
    nombre: '3×3',
    rejilla,
    objetivos: rejilla.map((r) => ({ ...r })),
    ocupadas: rejilla.map((_, i) => i),
    guion,
  };
}

/**
 * Como la confirmación: Sí (0) en la columna de la izquierda, la enfermera (1)
 * arriba al medio y No (2) en la de la derecha; el resto, libre. Diez veces:
 * Sí, descansar en el centro 5 s, No, descansar 5 s.
 */
export function escenarioColumnas(): Escenario {
  const rejilla = rejillaDePrueba();
  const si = unir(rejilla[0], rejilla[6]);
  const no = unir(rejilla[2], rejilla[8]);
  const enMedio = centro(rejilla[4]);
  const guion: Paso[] = [];
  for (let i = 0; i < VUELTAS_COLUMNAS; i++) {
    guion.push(
      { tipo: 'elegir', objetivo: 0, punto: centro(si) },
      { tipo: 'descansar', punto: { ...enMedio }, ms: DESCANSO_MS },
      { tipo: 'elegir', objetivo: 2, punto: centro(no) },
      { tipo: 'descansar', punto: { ...enMedio }, ms: DESCANSO_MS },
    );
  }
  return {
    nombre: 'columnas',
    rejilla,
    objetivos: [si, { ...rejilla[1] }, no],
    ocupadas: [0, 1, 2, 0, null, 2, 0, null, 2],
    guion,
  };
}

/** Un paso del guion mientras la persona lo hace. */
interface EnCurso {
  paso: Paso;
  inicio: number;
  /** Dónde miraba al empezar el paso. */
  desde: Punto;
  /** "elegir": cuándo cae el primer salto (después de la latencia). */
  llegada: number;
  /** "elegir": hasta cuándo corre la espera de la selección anterior. */
  finEspera: number;
  /** "elegir": dónde cae el primer salto, con la dismetría. */
  primerSalto: Punto;
  /** "elegir": dónde se queda mirando. */
  fijacion: Punto;
  /** "elegir": cuándo eligió lo pedido. */
  acierto: number | null;
}

function empezar(paso: Paso, inicio: number, desde: Punto, perfil: PerfilMirada, azar: () => number, finEspera: number): EnCurso {
  const c: EnCurso = { paso, inicio, desde, llegada: inicio, finEspera, primerSalto: desde, fijacion: desde, acierto: null };
  if (paso.tipo !== 'elegir') return c;
  const fijacion = {
    x: paso.punto.x + DESVIO_FIJACION * normal(azar),
    y: paso.punto.y + DESVIO_FIJACION * normal(azar),
  };
  const d = perfil.dismetria;
  return {
    ...c,
    llegada: inicio + perfil.latenciaMs,
    fijacion,
    primerSalto: { x: desde.x + (1 - d) * (fijacion.x - desde.x), y: desde.y + (1 - d) * (fijacion.y - desde.y) },
  };
}

/** Dónde mira la persona en `ms`. */
function mira(c: EnCurso, ms: number): Punto {
  const p = c.paso;
  if (p.tipo === 'elegir') {
    if (ms < c.llegada) return c.desde;
    return ms < c.llegada + CORRECCION_MS ? c.primerSalto : c.fijacion;
  }
  if (p.tipo === 'recorrer') {
    if (!p.puntos.length) return c.desde;
    return p.puntos[Math.min(p.puntos.length - 1, Math.floor((ms - c.inicio) / p.msPorPunto))];
  }
  return p.punto;
}

/** Cuándo termina el paso. Un "elegir" termina al acertar (más `quedarseMs`) o al vencer el plazo. */
function fin(c: EnCurso): number {
  const p = c.paso;
  if (p.tipo === 'elegir') {
    return c.acierto === null ? c.llegada + PLAZO_ELEGIR_MS : c.acierto + (p.quedarseMs ?? 0);
  }
  if (p.tipo === 'recorrer') return c.inicio + p.puntos.length * p.msPorPunto;
  return c.inicio + p.ms;
}

/** Cuenta una selección según lo que la persona estaba haciendo. */
function contar(m: Metricas, c: EnCurso, elegido: number, ahora: number): void {
  const p = c.paso;
  if (p.tipo === 'cerrar') m.seleccionesEnCierre++;
  if (p.tipo === 'elegir' && elegido === p.objetivo && c.acierto === null) {
    c.acierto = ahora;
    m.aciertos++;
    // Si ya venía cargado y eligió antes de llegar, cuenta 0.
    m.tiempos.push(Math.max(0, ahora - Math.max(c.llegada, c.finEspera)));
    return;
  }
  m.sinQuerer++;
  if (p.tipo === 'elegir' && elegido === p.objetivo) m.repetidas++;
}

function metricasVacias(): Metricas {
  return {
    intentos: 0,
    aciertos: 0,
    sinQuerer: 0,
    perdidas: 0,
    repetidas: 0,
    tiempos: [],
    seleccionesEnCierre: 0,
    menorSeparacionMs: Infinity,
    primeraPerdidaMs: null,
  };
}

/**
 * Corre el guion de `e` con una persona de perfil `perfil`, en pasos de 1/60 s.
 * En cada paso hace lo mismo que la app: con un cuadro nuevo, filtra y corrige;
 * con los ojos cerrados nada queda bajo la mirada; si no, busca el objetivo; al
 * final actualiza el selector. No hay cambios de pantalla: lo elegido lo bloquea
 * el selector. `o.esperaMs` tiene que ser la espera del selector de `t`.
 */
export function correrSesion(perfil: PerfilMirada, semilla: number, t: Tuberia, e: Escenario, o: { esperaMs: number }): Metricas {
  const m = metricasVacias();
  const sim = new SimuladorMirada(perfil, semilla);
  const azar = crearAzar(semilla ^ SAL_PERSONA);
  /** Lo filtrado (sin corregir) de los últimos 600 ms. */
  const recientes: { ms: number; p: Punto }[] = [];
  let desde = MIRADA_INICIAL;
  let inicio = 0;
  let mirada: Punto | null = null;
  let actual: number | null = null;
  let ultima = -Infinity;
  let n = 0;
  t.filtro.reiniciar();
  for (const paso of e.guion) {
    const c = empezar(paso, inicio, desde, perfil, azar, ultima + o.esperaMs);
    const cerrados = paso.tipo === 'cerrar';
    if (paso.tipo === 'elegir') m.intentos++;
    for (; n * PASO_MS < fin(c); n++) {
      const ahora = n * PASO_MS;
      const s = sim.muestra(mira(c, ahora), ahora);
      if (s.nuevo && s.punto && !cerrados) {
        const filtrado = t.filtro.filtrar(s.punto, ahora);
        recientes.push({ ms: ahora, p: filtrado });
        mirada = t.corregir ? t.corregir(filtrado) : filtrado;
      }
      while (recientes.length > 0 && recientes[0].ms <= ahora - VENTANA_ELEGIDO_MS) recientes.shift();
      // Con los ojos cerrados nada queda bajo la mirada, y el objetivo actual no cambia.
      let bajo: number | null = null;
      if (!cerrados && !s.ojosCerrados) {
        actual = mirada ? t.objetivo(mirada, actual) : null;
        bajo = actual;
      }
      const r = t.selector.actualizar(bajo, ahora);
      if (r.elegido === null) continue;
      m.menorSeparacionMs = Math.min(m.menorSeparacionMs, ahora - ultima);
      ultima = ahora;
      t.alElegir?.(r.elegido, recientes.map((x) => x.p), ahora);
      contar(m, c, r.elegido, ahora);
    }
    if (paso.tipo === 'elegir' && c.acierto === null) {
      m.perdidas++;
      if (m.primeraPerdidaMs === null) m.primeraPerdidaMs = fin(c);
    }
    inicio = fin(c);
    desde = mira(c, inicio);
  }
  return m;
}

/** Junta las métricas de varias sesiones; la menor separación y la primera perdida son las más chicas. */
export function sumar(ms: readonly Metricas[]): Metricas {
  const total = metricasVacias();
  for (const m of ms) {
    total.intentos += m.intentos;
    total.aciertos += m.aciertos;
    total.sinQuerer += m.sinQuerer;
    total.perdidas += m.perdidas;
    total.repetidas += m.repetidas;
    total.tiempos = total.tiempos.concat(m.tiempos);
    total.seleccionesEnCierre += m.seleccionesEnCierre;
    total.menorSeparacionMs = Math.min(total.menorSeparacionMs, m.menorSeparacionMs);
    if (m.primeraPerdidaMs !== null) {
      total.primeraPerdidaMs = Math.min(total.primeraPerdidaMs ?? Infinity, m.primeraPerdidaMs);
    }
  }
  return total;
}

/** Percentil `p` (de 0 a 1) con interpolación lineal; NaN sin valores. */
function percentil(v: readonly number[], p: number): number {
  if (!v.length) return NaN;
  const o = [...v].sort((a, b) => a - b);
  const pos = (o.length - 1) * p;
  const i = Math.floor(pos);
  const j = Math.min(i + 1, o.length - 1);
  return o[i] + (o[j] - o[i]) * (pos - i);
}

function sigmaRobusta(v: readonly number[]): number {
  const m = percentil(v, 0.5);
  return K_MAD * percentil(v.map((x) => Math.abs(x - m)), 0.5);
}

/**
 * Dispersión de la mirada quieta: mira `punto` durante 2 s y saca 1,4826·MAD por
 * eje, sin los parpadeos, sobre lo crudo y sobre lo filtrado con `filtro`. En 2 s
 * hay 30 cuadros: con σ 50 la estimación varía unos ±10 px de una semilla a otra.
 */
export function medirSigma(
  perfil: PerfilMirada,
  semilla: number,
  filtro: Tuberia['filtro'],
  punto: Punto,
  duracionMs = MEDIR_MS,
): { cruda: Punto; filtrada: Punto } {
  const sim = new SimuladorMirada(perfil, semilla);
  const crudas: Punto[] = [];
  const filtradas: Punto[] = [];
  filtro.reiniciar();
  for (let n = 0; n * PASO_MS < duracionMs; n++) {
    const ahora = n * PASO_MS;
    const s = sim.muestra(punto, ahora);
    if (!s.nuevo || !s.punto) continue;
    crudas.push(s.punto);
    filtradas.push(filtro.filtrar(s.punto, ahora));
  }
  const porEje = (ps: readonly Punto[]): Punto => ({
    x: sigmaRobusta(ps.map((p) => p.x)),
    y: sigmaRobusta(ps.map((p) => p.y)),
  });
  return { cruda: porEje(crudas), filtrada: porEje(filtradas) };
}

const decimal = (x: number): string => String(x).replace('.', ',');
const segundos = (ms: number): string => (Number.isNaN(ms) ? '—' : `${(ms / 1000).toFixed(2).replace('.', ',')} s`);

const COLUMNAS_TABLA = ['configuración', 'perfil', 'aciertos', 'sin querer', 'perdidas', 't. mediano', 't. p90'];

/** La tabla del banco: una fila por configuración y perfil, con las columnas alineadas. */
export function tablaBanco(filas: readonly { configuracion: string; perfil: string; m: Metricas }[]): string {
  const d = DATOS_CORRIDA;
  const titulo =
    `Banco de selección · ${d.semillas.length} semillas × ${d.elecciones} elecciones · ` +
    `${PANTALLA.ancho}×${PANTALLA.alto} · mirada ${decimal(d.miradaMs / 1000)} s · espera ${decimal(d.esperaMs / 1000)} s`;
  const celdas = filas.map(({ configuracion, perfil, m }) => [
    configuracion,
    perfil,
    `${m.aciertos}/${m.intentos}`,
    String(m.sinQuerer),
    String(m.perdidas),
    segundos(percentil(m.tiempos, 0.5)),
    segundos(percentil(m.tiempos, 0.9)),
  ]);
  const anchos = COLUMNAS_TABLA.map((c, i) => Math.max(c.length, ...celdas.map((f) => f[i].length)));
  const linea = (f: readonly string[]) => f.map((v, i) => (i < f.length - 1 ? v.padEnd(anchos[i]) : v)).join(' | ');
  return [titulo, linea(COLUMNAS_TABLA), ...celdas.map(linea)].join('\n');
}

/** Tiempo mediano de los aciertos (ms); NaN sin aciertos. */
function tiempoMediano(m: Metricas): number {
  if (!m.tiempos.length) return NaN;
  const o = [...m.tiempos].sort((a, b) => a - b);
  const k = Math.floor(o.length / 2);
  return o.length % 2 ? o[k] : (o[k - 1] + o[k]) / 2;
}

/** Una opción nueva solo es valor por defecto si baja las perdidas un 20 % y al menos 4. */
const BAJA_PERDIDAS = 0.8;
const BAJA_MINIMA = 4;
/** Lo más que puede subir el tiempo mediano en «bueno» (ms). */
const SUBA_TIEMPO_MS = 250;

/**
 * Regla de decisión del banco: la opción nueva pasa a ser el valor por defecto
 * solo si (a) baja las perdidas de «inestable» + «nistagmo» a ≤ 0,8 × base y en
 * al menos 4 (con 0 en la base, no cambia); (b) no sube las perdidas de ninguno de
 * los dos; (c) no sube lo elegido sin querer en «bueno» ni en «webcam»; (d) no
 * tarda más de 250 ms de más en «bueno».
 */
export function decidir(
  base: Record<NombrePerfil, Metricas>,
  nueva: Record<NombrePerfil, Metricas>,
): { cambia: boolean; lineas: string[] } {
  const pBase = base.inestable.perdidas + base.nistagmo.perdidas;
  const pNueva = nueva.inestable.perdidas + nueva.nistagmo.perdidas;
  const a = pBase > 0 && pNueva <= BAJA_PERDIDAS * pBase && pBase - pNueva >= BAJA_MINIMA;
  const b = nueva.inestable.perdidas <= base.inestable.perdidas && nueva.nistagmo.perdidas <= base.nistagmo.perdidas;
  const c = nueva.bueno.sinQuerer <= base.bueno.sinQuerer && nueva.webcam.sinQuerer <= base.webcam.sinQuerer;
  const tBase = tiempoMediano(base.bueno);
  const tNueva = tiempoMediano(nueva.bueno);
  const d = !(tNueva > tBase + SUBA_TIEMPO_MS);
  return {
    cambia: a && b && c && d,
    lineas: [
      `  perdidas inestable ${base.inestable.perdidas} → ${nueva.inestable.perdidas} · nistagmo ${base.nistagmo.perdidas}` +
        ` → ${nueva.nistagmo.perdidas} · total ${pBase} → ${pNueva} (pide ≤ 0,8 × base y al menos 4 menos)`,
      `  sin querer bueno ${base.bueno.sinQuerer} → ${nueva.bueno.sinQuerer} · webcam ${base.webcam.sinQuerer}` +
        ` → ${nueva.webcam.sinQuerer} (pide no subir) · t. mediano bueno ${segundos(tBase)} → ${segundos(tNueva)}` +
        ' (pide ≤ +0,25 s)',
    ],
  };
}
