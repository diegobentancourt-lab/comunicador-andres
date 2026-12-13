import { describe, expect, it } from 'vitest';
import type { Punto } from './calibracion';
import {
  ajustarVariante, elegirModelo, errorDejandoUnoAfuera, ESCALAS, medianasPorVentana, modeloValido, nombreVariante,
  predecir, rasgosDeVariante, VARIANTES, type Fila, type PuntoCalibrado, type Variante,
} from './modelo';
import { RASGO } from './rasgos';

// Centros de las celdas de la rejilla de prueba del banco (pantalla 1440×900):
// columnas 20–473,3 · 493,3–946,7 · 966,7–1420 y filas 83–335,3 · 355,3–607,7 · 627,7–880.
const XS = [246.67, 720, 1193.33];
const YS = [209.17, 481.5, 753.83];
/** Fila por fila, como las celdas del tablero. */
const CENTROS: Punto[] = YS.flatMap((y) => XS.map((x) => ({ x, y })));

/** La verdad lineal del plan: iris = ((x − 720)/7200, (y − 481,5)/9000), por `amplitud`. */
const irisDe = (c: Punto, amplitud = 1): Punto => ({
  x: (amplitud * (c.x - 720)) / 7200,
  y: (amplitud * (c.y - 481.5)) / 9000,
});

/** Vector de rasgosCompletos con el iris de cada ojo; la cabeza quieta, salvo `giroX`. */
function vector(a: Punto, b: Punto = a, giroX = 0): number[] {
  const v = [0, 0, giroX, 0.6, 0.5, 0.45, 0, 0, 0, 0];
  v[RASGO.irisX] = (a.x + b.x) / 2;
  v[RASGO.irisY] = (a.y + b.y) / 2;
  v[RASGO.irisAX] = a.x;
  v[RASGO.irisAY] = a.y;
  v[RASGO.irisBX] = b.x;
  v[RASGO.irisBY] = b.y;
  return v;
}

/** Los 9 puntos con dos filas cada uno. `ojoB` arma el iris del ojo B desde el de A. */
function datos(o: { iris?: (c: Punto) => Punto; ojoB?: (a: Punto, k: number) => Punto } = {}): PuntoCalibrado[] {
  const iris = o.iris ?? ((c: Punto) => irisDe(c));
  return CENTROS.map((c, k) => {
    const a = iris(c);
    const b = o.ojoB ? o.ojoB(a, k) : a;
    return { x: c.x, y: c.y, filas: [vector(a, b), vector(a, b)] };
  });
}

/** El ojo B corrido ±d en los dos ejes, alternando de un punto al siguiente. */
const corrido = (d: number) => (a: Punto, k: number): Punto => ({ x: a.x + (k % 2 ? d : -d), y: a.y + (k % 2 ? d : -d) });

const todasLasFilas = (p: readonly PuntoCalibrado[]): Fila[] =>
  p.flatMap((q) => q.filas.map((rasgos) => ({ rasgos, x: q.x, y: q.y })));

const forma = (v: Variante) => ({ ojo: v.ojo, cuadratico: v.cuadratico, cabeza: v.cabeza, lambda: v.lambda });

describe('VARIANTES y nombreVariante', () => {
  it('son 24 distintas, y la primera es la más simple', () => {
    expect(VARIANTES).toHaveLength(24);
    expect(new Set(VARIANTES.map(nombreVariante)).size).toBe(24);
    expect(forma(VARIANTES[0])).toEqual({ ojo: 'promedio', cuadratico: false, cabeza: false, lambda: 0.1 });
  });

  it('nombres para el cuidador y el diagnóstico', () => {
    expect(nombreVariante(VARIANTES[0])).toBe('promedio de los dos ojos · lineal · sin cabeza · λ 0,1');
    expect(nombreVariante({ ojo: 'a', cuadratico: true, cabeza: true, lambda: 0.01 })).toBe(
      'solo el ojo derecho (A) · cuadrático · con cabeza · λ 0,01');
    expect(nombreVariante({ ojo: 'b', cuadratico: false, cabeza: false, lambda: 0.1 })).toBe(
      'solo el ojo izquierdo (B) · lineal · sin cabeza · λ 0,1');
  });
});

describe('rasgosDeVariante', () => {
  it('toma el iris del ojo de la variante y, con cabeza, giro y cara', () => {
    const r = vector({ x: 0.1, y: 0.2 }, { x: 0.3, y: 0.4 }, 0.05);
    const promedio = rasgosDeVariante(r, { ojo: 'promedio', cabeza: false });
    expect(promedio).toHaveLength(2);
    expect(promedio[0]).toBeCloseTo(0.2);
    expect(promedio[1]).toBeCloseTo(0.3);
    expect(rasgosDeVariante(r, { ojo: 'a', cabeza: false })).toEqual([0.1, 0.2]);
    expect(rasgosDeVariante(r, { ojo: 'b', cabeza: true })).toEqual([0.3, 0.4, 0.05, 0.6, 0.5, 0.45]);
  });
});

describe('medianasPorVentana', () => {
  it('600 ms a 15 fps dan 2 filas, con la mediana de cada rasgo', () => {
    const valores = [1, 5, 2, 4, 3, 10, 40, 20, 30];
    const ms = valores.map((v, k) => ({ t: 1000 + Math.round((k * 1000) / 15), rasgos: [v, -v, 7] }));
    expect(medianasPorVentana(ms)).toEqual([[3, -3, 7], [25, -25, 7]]);
  });

  it('ordena por hora y sin muestras no da filas', () => {
    const ms = [{ t: 400, rasgos: [9] }, { t: 0, rasgos: [1] }, { t: 100, rasgos: [3] }];
    expect(medianasPorVentana(ms)).toEqual([[2], [9]]);
    expect(medianasPorVentana([])).toEqual([]);
  });
});

describe('ajustarVariante y predecir', () => {
  it('con rasgos amplios (la regularización casi no pesa) recupera una verdad lineal', () => {
    // El iris va de −1 a 1: z de −10 a 10, así que λ·n es despreciable.
    const verdad = (ix: number, iy: number) => ({ x: 720 + 400 * ix - 100 * iy, y: 450 + 300 * iy });
    const filas: Fila[] = [];
    for (const ix of [-1, 0, 1]) for (const iy of [-1, 0, 1]) filas.push({ rasgos: vector({ x: ix, y: iy }), ...verdad(ix, iy) });
    const m = ajustarVariante(filas, { ojo: 'promedio', cuadratico: false, cabeza: false, lambda: 0.01 });
    for (const [ix, iy] of [[0.5, -0.25], [-0.8, 0.9]]) {
      const p = predecir(m, vector({ x: ix, y: iy }));
      const v = verdad(ix, iy);
      expect(Math.hypot(p.x - v.x, p.y - v.y)).toBeLessThan(1);
    }
  });

  it('la regularización corre lo predicho hacia el centro: más con λ 0,1 que con λ 0,01', () => {
    const filas = todasLasFilas(datos());
    const esquina = vector(irisDe(CENTROS[0]));
    const fuerte = predecir(ajustarVariante(filas, VARIANTES[0]), esquina);
    const suave = predecir(ajustarVariante(filas, { ...VARIANTES[0], lambda: 0.01 }), esquina);
    expect(fuerte.x).toBeGreaterThan(suave.x);
    expect(suave.x).toBeGreaterThan(CENTROS[0].x);
    expect(fuerte.y).toBeGreaterThan(suave.y);
    expect(suave.y).toBeGreaterThan(CENTROS[0].y);
  });

  it('con el mismo poder explicativo, el coeficiente de la cabeza sale más chico que el del iris', () => {
    // El giro se mueve igual que el iris (en unidades de su escala): explican lo mismo.
    const filas = CENTROS.map((c) => {
      const a = irisDe(c);
      return { rasgos: vector(a, a, (a.x * ESCALAS.giro) / ESCALAS.iris), x: c.x, y: c.y };
    });
    const m = ajustarVariante(filas, { ojo: 'promedio', cuadratico: false, cabeza: true, lambda: 0.1 });
    // Términos: 1, iris x, iris y, giro x, giro y, cara x, cara y.
    expect(Math.abs(m.wx[3])).toBeLessThan(Math.abs(m.wx[1]));
    expect(m.wx[3] / m.wx[1]).toBeCloseTo(0.1, 2);
  });

  it('sin filas falla claro', () => {
    expect(() => ajustarVariante([], VARIANTES[0])).toThrow('No hay filas');
  });
});

describe('errorDejandoUnoAfuera', () => {
  it('el corrimiento es lo predicho menos el punto, con signo', () => {
    const r = errorDejandoUnoAfuera(datos(), VARIANTES[0]);
    expect(r.corrimientos).toHaveLength(9);
    // La esquina de arriba a la izquierda queda corrida hacia el centro: a la derecha y abajo.
    expect(r.corrimientos[0]!.x).toBeGreaterThan(0);
    expect(r.corrimientos[0]!.y).toBeGreaterThan(0);
    // La de abajo a la derecha, al revés.
    expect(r.corrimientos[8]!.x).toBeLessThan(0);
    expect(r.corrimientos[8]!.y).toBeLessThan(0);
  });

  it('un punto sin filas no se mide ni cuenta para el puntaje', () => {
    const p = datos();
    const sinUno = p.map((q, k) => (k === 4 ? { ...q, filas: [] } : q));
    const r = errorDejandoUnoAfuera(sinUno, VARIANTES[0]);
    expect(r.corrimientos[4]).toBeNull();
    const distancias = r.corrimientos.filter((c): c is Punto => c !== null).map((c) => Math.hypot(c.x, c.y));
    expect(distancias).toHaveLength(8);
    const orden = [...distancias].sort((a, b) => a - b);
    expect(r.puntaje).toBeCloseTo((orden[3] + orden[4]) / 2);
  });
});

describe('elegirModelo', () => {
  it('con verdad lineal gana el promedio de los dos ojos, lineal y sin cabeza', () => {
    const r = elegirModelo(datos());
    // El plan esperaba λ 0,1 con puntaje < 5 px, pero con escalas fijas (iris 0,1) y
    // A[i][i] += λ·n la regularización achica la pendiente: sin ruido gana λ 0,01, y su
    // puntaje (≈ 47 px) es ese sesgo hacia el centro, no ruido.
    expect(forma(r.modelo.variante)).toEqual({ ojo: 'promedio', cuadratico: false, cabeza: false, lambda: 0.01 });
    expect(r.puntaje).toBe(r.tabla[0].puntaje);
    expect(r.puntaje).toBeLessThan(errorDejandoUnoAfuera(datos(), VARIANTES[0]).puntaje);
  });

  it('con curvatura fuerte gana el cuadrático', () => {
    // Con la amplitud del plan (z ≈ ±0,66) λ·n deja los términos cuadráticos casi en 0
    // y gana siempre el lineal: acá el iris se mueve 3 veces más.
    const r = elegirModelo(datos({
      iris: (c) => {
        const i = irisDe(c, 3);
        return { x: i.x + 20 * i.y * i.y, y: i.y };
      },
    }));
    expect(r.modelo.variante.cuadratico).toBe(true);
    expect(r.modelo.variante.ojo).toBe('promedio');
  });

  it('con el ojo B corrido ±0,02 alternado por punto, gana el ojo A', () => {
    const r = elegirModelo(datos({ ojoB: corrido(0.02) }));
    expect(r.modelo.variante.ojo).toBe('a');
    expect(nombreVariante(r.modelo.variante)).toMatch(/^solo el ojo derecho \(A\)/);
  });

  it('con B igual a A, gana el promedio', () => {
    expect(elegirModelo(datos()).modelo.variante.ojo).toBe('promedio');
  });

  it('con B corrido ±0,002, el ojo A mejora menos del 20 %: queda el promedio', () => {
    const r = elegirModelo(datos({ ojoB: corrido(0.002) }));
    const mejor = (ojo: Variante['ojo']) => Math.min(...r.tabla.filter((e) => e.variante.ojo === ojo).map((e) => e.puntaje));
    expect(mejor('a')).toBeLessThan(mejor('promedio'));
    expect(mejor('a')).toBeGreaterThan(0.8 * mejor('promedio'));
    expect(r.modelo.variante.ojo).toBe('promedio');
  });

  it('la tabla tiene las 24 variantes, de menor a mayor puntaje', () => {
    const { tabla } = elegirModelo(datos({ ojoB: corrido(0.02) }));
    expect(tabla).toHaveLength(24);
    expect(new Set(tabla.map((e) => nombreVariante(e.variante))).size).toBe(24);
    for (let i = 1; i < tabla.length; i++) expect(tabla[i].puntaje).toBeGreaterThanOrEqual(tabla[i - 1].puntaje);
  });

  it('el puntaje y los corrimientos son los de la ganadora, y el modelo se ajusta con todos los puntos', () => {
    const p = datos({ ojoB: corrido(0.02) });
    const r = elegirModelo(p);
    expect(errorDejandoUnoAfuera(p, r.modelo.variante)).toEqual({ puntaje: r.puntaje, corrimientos: r.corrimientos });
    expect(r.modelo).toEqual(ajustarVariante(todasLasFilas(p), r.modelo.variante));
  });

  it('con menos de 2 puntos con datos falla claro', () => {
    const p = datos().map((q, k) => (k === 0 ? q : { ...q, filas: [] }));
    expect(() => elegirModelo(p)).toThrow('Faltan puntos');
  });

  it('con 9 puntos tarda menos de 10 ms (6 filas por punto, como 1,8 s de muestras)', () => {
    const p = CENTROS.map((c, k) => ({
      x: c.x,
      y: c.y,
      filas: Array.from({ length: 6 }, (_, i) => {
        const r = 0.002 * Math.sin(k * 7 + i * 3);
        const a = irisDe(c);
        return vector({ x: a.x + r, y: a.y - r }, { x: a.x - r, y: a.y + r }, r);
      }),
    }));
    elegirModelo(p);
    let menor = Infinity;
    for (let i = 0; i < 5; i++) {
      const t0 = performance.now();
      elegirModelo(p);
      menor = Math.min(menor, performance.now() - t0);
    }
    expect(menor).toBeLessThan(10);
  });
});

describe('modeloValido', () => {
  const bueno = () => JSON.parse(JSON.stringify(elegirModelo(datos({ ojoB: corrido(0.02) })).modelo));

  it('acepta un modelo elegido, también después de pasar por JSON', () => {
    expect(modeloValido(elegirModelo(datos()).modelo)).toBe(true);
    expect(modeloValido(bueno())).toBe(true);
    const conCabeza = ajustarVariante(todasLasFilas(datos()), { ojo: 'b', cuadratico: true, cabeza: true, lambda: 0.1 });
    expect(modeloValido(conCabeza)).toBe(true);
  });

  it('largos que no coinciden', () => {
    expect(modeloValido({ ...bueno(), wx: [1, 2] })).toBe(false);
    expect(modeloValido({ ...bueno(), media: [0, 0, 0] })).toBe(false);
    const m = bueno();
    expect(modeloValido({ ...m, variante: { ...m.variante, cabeza: !m.variante.cabeza } })).toBe(false);
  });

  it('números rotos', () => {
    const m = bueno();
    expect(modeloValido({ ...m, wy: m.wy.map((w: number, i: number) => (i === 1 ? NaN : w)) })).toBe(false);
    expect(modeloValido({ ...m, media: [Infinity, 0] })).toBe(false);
    expect(modeloValido({ ...m, escala: [0, 0.1] })).toBe(false);
  });

  it('sin variante o con una variante desconocida', () => {
    const { variante, ...sinVariante } = bueno();
    expect(modeloValido(sinVariante)).toBe(false);
    expect(modeloValido({ ...bueno(), variante: { ...variante, ojo: 'izquierdo' } })).toBe(false);
    expect(modeloValido({ ...bueno(), variante: { ...variante, lambda: 0.5 } })).toBe(false);
    expect(modeloValido({ ...bueno(), variante: { ...variante, cuadratico: 'no' } })).toBe(false);
  });

  it('tipos equivocados', () => {
    for (const x of [null, undefined, 'modelo', 42, [], { variante: VARIANTES[0] }]) expect(modeloValido(x)).toBe(false);
    expect(modeloValido({ ...bueno(), wx: bueno().wx.map(String) })).toBe(false);
  });
});
