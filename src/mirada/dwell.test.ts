import { describe, expect, it } from 'vitest';
import { crearSelector, SelectorAcumulado, SelectorDwell, type OpcionesDwell, type Selector } from './dwell';

const OPCIONES: OpcionesDwell<string> = { tiempoMs: 1000, toleranciaMs: 300, esperaMs: 1000 };
const PASO = 50;

/** Un tramo de mirada: qué hay bajo la mirada hasta el momento `hasta` (inclusive). */
type Tramo = [bajo: string | null, hasta: number];

/** Actualiza cada 50 ms siguiendo los tramos y anota cada selección como "objetivo@ms". */
function recorrer(s: Selector<string>, tramos: Tramo[], desde = 0): string[] {
  const elegidos: string[] = [];
  let t = desde;
  for (const [bajo, hasta] of tramos) {
    for (; t <= hasta; t += PASO) {
      const r = s.actualizar(bajo, t);
      if (r.elegido !== null) elegidos.push(`${r.elegido}@${t}`);
    }
  }
  return elegidos;
}

const nuevo = (cambios: Partial<OpcionesDwell<string>> = {}) => new SelectorDwell<string>({ ...OPCIONES, ...cambios });

describe('SelectorDwell', () => {
  it('S1: elige a los 1000 ms y la barra avanza mientras tanto', () => {
    const s = nuevo();
    expect(s.actualizar('A', 0)).toEqual({ objetivo: 'A', progreso: 0, elegido: null, bloqueado: false });
    recorrer(s, [['A', 450]], 50);
    expect(s.actualizar('A', 500).progreso).toBeCloseTo(0.5);
    expect(recorrer(s, [['A', 2000]], 550)).toEqual(['A@1000']);
  });

  it('S1: una actualización suma como mucho 200 ms', () => {
    const s = nuevo();
    s.actualizar('A', 0);
    const r = s.actualizar('A', 5000);
    expect(r.elegido).toBeNull();
    expect(r.progreso).toBeCloseTo(0.2);
  });

  it('S2: una salida a null de 200 ms en el medio no reinicia: elige a los 1200', () => {
    expect(recorrer(nuevo(), [['A', 450], [null, 650], ['A', 2000]])).toEqual(['A@1200']);
  });

  it('S2: durante la salida corta el objetivo se mantiene y la barra queda quieta', () => {
    const s = nuevo();
    recorrer(s, [['A', 500]]);
    const quieta = { objetivo: 'A', progreso: 0.5, elegido: null, bloqueado: false };
    expect(s.actualizar(null, 550)).toEqual(quieta);
    expect(s.actualizar('B', 700)).toEqual(quieta);
  });

  it('S3: una salida de 400 ms reinicia', () => {
    const s = nuevo();
    recorrer(s, [['A', 450], [null, 800]]);
    expect(s.actualizar(null, 850).objetivo).toBeNull();
    expect(recorrer(s, [['A', 2500]], 900)).toEqual(['A@1900']);
  });

  it('S3: de A directo a B, B se elige 1000 ms después de entrar en B', () => {
    expect(recorrer(nuevo(), [['A', 450], ['B', 2000]])).toEqual(['B@1500']);
  });

  it('S3: con actualizaciones espaciadas, una salida larga también reinicia', () => {
    const s = nuevo();
    recorrer(s, [['A', 450], [null, 500]]);
    expect(s.actualizar('A', 900).progreso).toBe(0);
  });

  it('S3: una salida larga hacia algo bloqueado deja sin objetivo', () => {
    const s = nuevo();
    s.exigirSalida(0);
    // B queda bloqueado; A carga desde los 350 ms; la mirada vuelve a B a los 650 ms.
    recorrer(s, [['B', 300], ['A', 600], ['B', 900]]);
    expect(s.actualizar('B', 950).objetivo).toBe('A');
    expect(s.actualizar('B', 1000)).toEqual({ objetivo: null, progreso: 0, elegido: null, bloqueado: true });
  });

  it('S4 y S5: después de elegir A, mirar A 5 s no vuelve a elegir; salir 400 ms y volver elige 1000 ms después', () => {
    expect(recorrer(nuevo(), [['A', 5950], [null, 6350], ['A', 8000]])).toEqual(['A@1000', 'A@7400']);
  });

  it('S4: al elegir devuelve el elegido con la barra llena', () => {
    const s = nuevo();
    recorrer(s, [['A', 950]]);
    expect(s.actualizar('A', 1000)).toEqual({ objetivo: 'A', progreso: 1, elegido: 'A', bloqueado: false });
    expect(s.actualizar('A', 1050)).toEqual({ objetivo: null, progreso: 0, elegido: null, bloqueado: true });
  });

  it('S4: durante la espera B no carga; después carga normal', () => {
    const s = nuevo();
    expect(recorrer(s, [['A', 1000], ['B', 1900]])).toEqual(['A@1000']);
    expect(s.actualizar('B', 1950)).toEqual({ objetivo: null, progreso: 0, elegido: null, bloqueado: true });
    expect(recorrer(s, [['B', 3500]], 2000)).toEqual(['B@3000']);
  });

  it('S5: salir justo toleranciaMs no alcanza para liberar lo elegido', () => {
    expect(recorrer(nuevo(), [['A', 5950], [null, 6250], ['A', 9000]])).toEqual(['A@1000']);
  });

  it('S6: exigirSalida con la mirada en B bloquea B, y C carga normal', () => {
    const s = nuevo();
    s.exigirSalida(0);
    expect(recorrer(s, [['B', 5000]])).toEqual([]);
    expect(s.actualizar('B', 5050).bloqueado).toBe(true);
    const otro = nuevo();
    otro.exigirSalida(0);
    expect(recorrer(otro, [['B', 450], ['C', 2000]])).toEqual(['C@1500']);
  });

  it('S6: exigirSalida con la mirada en el hueco 200 ms y después en B: B bloqueado', () => {
    const s = nuevo();
    s.exigirSalida(0);
    expect(recorrer(s, [[null, 150], ['B', 5000]])).toEqual([]);
  });

  it('S6: exigirSalida con la mirada en el hueco 400 ms y después en B: B carga', () => {
    const s = nuevo();
    s.exigirSalida(0);
    expect(recorrer(s, [[null, 350], ['B', 2000]])).toEqual(['B@1400']);
  });

  it('S6: exigirSalida mantiene la espera después de elegir', () => {
    const s = nuevo();
    expect(recorrer(s, [['A', 1000]])).toEqual(['A@1000']);
    // La elección cambia de pantalla: la espera de 1 s sigue corriendo.
    s.exigirSalida(1000);
    // B no estaba bajo la mirada al cambiar, pero durante la espera no carga.
    expect(recorrer(s, [[null, 1350], ['B', 1950]], 1050)).toEqual([]);
    expect(s.actualizar('B', 1990)).toEqual({ objetivo: null, progreso: 0, elegido: null, bloqueado: true });
    // Pasada la espera, B carga normal y se elige 1000 ms después.
    expect(recorrer(s, [['B', 3500]], 2000)).toEqual(['B@3000']);
  });

  it('S6: exigirSalida olvida lo bloqueado de la pantalla anterior, pero no la espera', () => {
    const s = nuevo();
    expect(recorrer(s, [['A', 1000]])).toEqual(['A@1000']);
    s.exigirSalida(1000);
    // A no estaba bajo la mirada al cambiar: no hace falta salir de A, solo esperar.
    expect(recorrer(s, [[null, 1350], ['A', 3500]], 1050)).toEqual(['A@3000']);
  });

  it('S1: tiempoDe da 3000 para el objetivo de mirada larga', () => {
    const s = nuevo({ tiempoDe: (o) => (o === 'seguir' ? 3000 : 1000) });
    expect(recorrer(s, [['seguir', 4000]])).toEqual(['seguir@3000']);
    expect(recorrer(s, [[null, 4400], ['A', 6000]], 4050)).toEqual(['A@5450']);
  });

  it('S8: configurar en medio de una carga funciona', () => {
    const s = nuevo();
    recorrer(s, [['A', 500]]);
    s.configurar({ tiempoMs: 2000 });
    expect(s.actualizar('A', 550).progreso).toBeCloseTo(0.275);
    expect(recorrer(s, [['A', 2500]], 600)).toEqual(['A@2000']);
  });

  it('S8: configurar no pierde los bloqueos ni la espera', () => {
    const s = nuevo();
    expect(recorrer(s, [['A', 1000]])).toEqual(['A@1000']);
    s.configurar({ tiempoMs: 500, esperaMs: 0 });
    expect(recorrer(s, [['B', 1950]], 1050)).toEqual([]);
    expect(recorrer(s, [['B', 2600]], 2000)).toEqual(['B@2500']);
    const otro = nuevo();
    recorrer(otro, [['A', 1000]]);
    otro.configurar({ tiempoMs: 500 });
    expect(recorrer(otro, [['A', 5000]], 1050)).toEqual([]);
  });

  it('reiniciar libera los bloqueos y la espera', () => {
    const s = nuevo();
    expect(recorrer(s, [['A', 1000]])).toEqual(['A@1000']);
    s.reiniciar();
    expect(recorrer(s, [['A', 2500]], 1050)).toEqual(['A@2050']);
  });

  it('S7: null sostenido 5 s nunca elige ni carga', () => {
    const s = nuevo();
    for (let t = 0; t <= 5000; t += PASO) {
      expect(s.actualizar(null, t)).toEqual({ objetivo: null, progreso: 0, elegido: null, bloqueado: false });
    }
  });
});

const acumula = (cambios: Partial<OpcionesDwell<string>> = {}) => new SelectorAcumulado<string>({ ...OPCIONES, ...cambios });
const QUIETO = { objetivo: null, progreso: 0, elegido: null, bloqueado: false };

// En la que acumula, el primer cuadro sobre un objetivo ya suma el paso desde el
// cuadro anterior: por eso algunas elecciones caen un paso (50 ms) antes que en la clásica.
describe('SelectorAcumulado', () => {
  it('A1: mirando A elige a los 1000', () => {
    expect(recorrer(acumula(), [['A', 2000]])).toEqual(['A@1000']);
  });

  it('A2: A, un rato B y de vuelta A no pierde lo de A: elige a los 1600 (la clásica, a los 1900)', () => {
    const tramos: Tramo[] = [['A', 450], ['B', 850], ['A', 3000]];
    expect(recorrer(acumula(), tramos)).toEqual(['A@1600']);
    expect(recorrer(nuevo(), tramos)).toEqual(['A@1900']);
  });

  it('A2: con tiempo 1500, recorrer A, B, A, B, A de a 700 ms no elige: A llega a 1400', () => {
    const s = acumula({ tiempoMs: 1500 });
    expect(recorrer(s, [['A', 700], ['B', 1400], ['A', 2100], ['B', 2800], ['A', 3450]])).toEqual([]);
    const r = s.actualizar('A', 3500);
    expect(r).toMatchObject({ objetivo: 'A', elegido: null, bloqueado: false });
    expect(r.progreso).toBeCloseTo(1400 / 1500);
  });

  it('A2: sin mirada baja todo y nada sube; null 5 s nunca elige', () => {
    const s = acumula();
    for (let t = 0; t <= 5000; t += PASO) expect(s.actualizar(null, t)).toEqual(QUIETO);
    const otro = acumula();
    recorrer(otro, [['A', 800], [null, 1000]]);
    expect(otro.actualizar(null, 1050)).toEqual({ objetivo: 'A', progreso: 0.675, elegido: null, bloqueado: false });
  });

  it('A3: más de 3 s sin mirarlo vuelve a 0: con tiempoDe 3000, al volver necesita 3000 enteros', () => {
    const s = acumula({ tiempoDe: () => 3000 });
    expect(recorrer(s, [['A', 2500], [null, 5600], ['A', 9000]])).toEqual(['A@8600']);
    // Con 2,5 s sin mirarlo todavía conserva lo que no se desgastó (2500 − 1250).
    expect(recorrer(acumula({ tiempoDe: () => 3000 }), [['A', 2500], [null, 5000], ['A', 9000]])).toEqual(['A@6750']);
  });

  it('A7: la barra aparece recién a los 200 ms', () => {
    const s = acumula();
    recorrer(s, [['A', 100]]);
    expect(s.actualizar('A', 150)).toEqual(QUIETO);
    expect(s.actualizar('A', 200)).toEqual({ objetivo: 'A', progreso: 0.2, elegido: null, bloqueado: false });
    expect(s.actualizar('A', 250)).toEqual({ objetivo: 'A', progreso: 0.25, elegido: null, bloqueado: false });
  });

  it('A7: se pinta el de más acumulado; a igual valor, el que se mira', () => {
    const s = acumula();
    recorrer(s, [['A', 300]]);
    recorrer(s, [['B', 400]], 350);
    expect(s.actualizar('B', 450)).toMatchObject({ objetivo: 'A', progreso: 0.225 });
    // A bajó a 200 y B subió a 200: gana B, que es el que se mira.
    expect(s.actualizar('B', 500)).toMatchObject({ objetivo: 'B', progreso: 0.2 });
  });

  it('A4 como S4: al elegir, barra llena; después, bloqueado y con espera', () => {
    const s = acumula();
    recorrer(s, [['A', 950]]);
    expect(s.actualizar('A', 1000)).toEqual({ objetivo: 'A', progreso: 1, elegido: 'A', bloqueado: false });
    expect(s.actualizar('A', 1050)).toEqual({ objetivo: null, progreso: 0, elegido: null, bloqueado: true });
    expect(recorrer(s, [['B', 1900]], 1100)).toEqual([]);
    expect(s.actualizar('B', 1950)).toEqual({ objetivo: null, progreso: 0, elegido: null, bloqueado: true });
    expect(recorrer(s, [['B', 3500]], 2000)).toEqual(['B@2950']);
  });

  it('A4 como S4 y S5: mirar A 5 s no vuelve a elegir; salir 400 ms y volver sí; salir 300 ms no alcanza', () => {
    expect(recorrer(acumula(), [['A', 5950], [null, 6350], ['A', 8000]])).toEqual(['A@1000', 'A@7350']);
    expect(recorrer(acumula(), [['A', 5950], [null, 6250], ['A', 9000]])).toEqual(['A@1000']);
  });

  it('A6: lo bloqueado no acumula', () => {
    const s = acumula();
    expect(recorrer(s, [['A', 3000]])).toEqual(['A@1000']);
    expect(s.actualizar('A', 3050)).toEqual({ objetivo: null, progreso: 0, elegido: null, bloqueado: true });
    // Una salida corta no lo libera: al volver sigue sin cargar.
    expect(recorrer(s, [['B', 3250], ['A', 6000]], 3100)).toEqual([]);
    expect(s.actualizar('A', 6050)).toEqual({ objetivo: null, progreso: 0, elegido: null, bloqueado: true });
  });

  it('A5 como S6: exigirSalida bloquea lo que se mira y deja cargar lo demás', () => {
    const s = acumula();
    s.exigirSalida(0);
    expect(recorrer(s, [['B', 5000]])).toEqual([]);
    expect(s.actualizar('B', 5050)).toEqual({ objetivo: null, progreso: 0, elegido: null, bloqueado: true });
    const otro = acumula();
    otro.exigirSalida(0);
    expect(recorrer(otro, [['B', 450], ['C', 2000]])).toEqual(['C@1450']);
  });

  it('A5 como S6: con la mirada en el hueco 200 ms, B queda bloqueado; con 400 ms, B carga', () => {
    const s = acumula();
    s.exigirSalida(0);
    expect(recorrer(s, [[null, 150], ['B', 5000]])).toEqual([]);
    const otro = acumula();
    otro.exigirSalida(0);
    expect(recorrer(otro, [[null, 350], ['B', 2000]])).toEqual(['B@1350']);
  });

  it('A5: exigirSalida borra lo acumulado', () => {
    const s = acumula();
    recorrer(s, [['A', 500]]);
    s.exigirSalida(500);
    // A tenía 500, pero vuelve a empezar de 0.
    expect(recorrer(s, [[null, 850], ['A', 3000]], 550)).toEqual(['A@1850']);
  });

  it('A5 como S6: exigirSalida conserva la espera después de elegir y olvida los bloqueos de antes', () => {
    const s = acumula();
    expect(recorrer(s, [['A', 1000]])).toEqual(['A@1000']);
    s.exigirSalida(1000);
    expect(recorrer(s, [[null, 1350], ['B', 1950]], 1050)).toEqual([]);
    expect(s.actualizar('B', 1990)).toEqual({ objetivo: null, progreso: 0, elegido: null, bloqueado: true });
    expect(recorrer(s, [['B', 3500]], 2000)).toEqual(['B@3000']);
    const otro = acumula();
    expect(recorrer(otro, [['A', 1000]])).toEqual(['A@1000']);
    otro.exigirSalida(1000);
    expect(recorrer(otro, [[null, 1350], ['A', 3500]], 1050)).toEqual(['A@2950']);
  });

  it('A8: configurar conserva lo acumulado, los bloqueos y la espera', () => {
    const s = acumula();
    recorrer(s, [['A', 500]]);
    s.configurar({ tiempoMs: 2000 });
    expect(s.actualizar('A', 550).progreso).toBeCloseTo(0.275);
    expect(recorrer(s, [['A', 2500]], 600)).toEqual(['A@2000']);
    const otro = acumula();
    expect(recorrer(otro, [['A', 1000]])).toEqual(['A@1000']);
    otro.configurar({ tiempoMs: 500, esperaMs: 0 });
    expect(recorrer(otro, [['B', 1950]], 1050)).toEqual([]);
    expect(recorrer(otro, [['B', 2600]], 2000)).toEqual(['B@2450']);
  });

  it('A8: reiniciar borra lo acumulado, los bloqueos y la espera', () => {
    const s = acumula();
    expect(recorrer(s, [['A', 1000]])).toEqual(['A@1000']);
    s.reiniciar();
    expect(recorrer(s, [['A', 2500]], 1050)).toEqual(['A@2050']);
    const otro = acumula();
    recorrer(otro, [['A', 500]]);
    otro.reiniciar();
    expect(otro.actualizar(null, 550)).toEqual(QUIETO);
  });

  it('tiempoDe da la mirada larga, también al acumular', () => {
    const s = acumula({ tiempoDe: (o) => (o === 'seguir' ? 3000 : 1000) });
    expect(recorrer(s, [['seguir', 4000]])).toEqual(['seguir@3000']);
  });
});

describe('crearSelector', () => {
  it('devuelve cada clase, con sus opciones', () => {
    const rapido = { ...OPCIONES, tiempoMs: 500 };
    const clasico = crearSelector<string>('clasico', rapido);
    const acumulado = crearSelector<string>('acumula', rapido);
    expect(clasico).toBeInstanceOf(SelectorDwell);
    expect(acumulado).toBeInstanceOf(SelectorAcumulado);
    // Con 500 ms: la clásica reinicia A al volver; la que acumula sigue desde lo que le quedó.
    expect(recorrer(clasico, [['A', 450], ['B', 850], ['A', 3000]])).toEqual(['A@1400']);
    expect(recorrer(acumulado, [['A', 450], ['B', 850], ['A', 3000]])).toEqual(['A@1100']);
  });
});
