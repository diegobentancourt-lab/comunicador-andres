import { describe, expect, it } from 'vitest';
import {
  aperturaOjos, aperturaPorOjo, aperturasPorFila, cajaCara, CERRADO_SIEMPRE, DetectorParpadeo, distanciaEntreOjos,
  parpadeando, RASGO, rasgosCompletos, rasgosMirada, umbralDeFila, type AperturaPorFila, type PuntoCara,
} from './rasgos';

interface Pose {
  /** Desplazamiento de la cara en la imagen. */
  dx?: number;
  dy?: number;
  /** Tamaño de la cara (más cerca de la cámara = más grande). */
  escala?: number;
  /** Iris respecto del centro del ojo, en anchos de ojo. */
  irisX?: number;
  irisY?: number;
  /** Iris del ojo B, si es distinto del de A. */
  irisB?: { x: number; y: number };
  /** Apertura de los párpados, en anchos de ojo. */
  apertura?: number;
  /** Apertura del ojo B, si es distinta de la de A. */
  aperturaB?: number;
}

/**
 * Cara sintética con los puntos que usa rasgos.ts. Los demás puntos quedan en
 * el centro de la cara, salvo el contorno: frente (10), mentón (152) y
 * mejillas (234 y 454).
 */
function cara({
  dx = 0, dy = 0, escala = 1, irisX = 0, irisY = 0, irisB, apertura = 0.3, aperturaB = apertura,
}: Pose = {}): PuntoCara[] {
  const p: PuntoCara[] = Array.from({ length: 478 }, () => ({ x: 0.5 + dx, y: 0.5 + dy }));
  const pon = (i: number, x: number, y: number) => { p[i] = { x: 0.5 + dx + escala * x, y: 0.5 + dy + escala * y }; };
  const ancho = 0.06;
  const ojo = (
    cx: number, e1: number, e2: number, arriba: number, abajo: number, iris: number,
    i: { x: number; y: number }, ap: number,
  ) => {
    pon(e1, cx - ancho / 2, 0);
    pon(e2, cx + ancho / 2, 0);
    pon(arriba, cx, -(ap * ancho) / 2);
    pon(abajo, cx, (ap * ancho) / 2);
    pon(iris, cx + i.x * ancho, i.y * ancho);
  };
  ojo(-0.05, 33, 133, 159, 145, 468, { x: irisX, y: irisY }, apertura);
  ojo(0.05, 362, 263, 386, 374, 473, irisB ?? { x: irisX, y: irisY }, aperturaB);
  pon(1, 0, 0.06); // nariz
  pon(10, 0, -0.1); // frente
  pon(152, 0, 0.12); // mentón
  pon(234, -0.08, 0); // mejillas
  pon(454, 0.08, 0);
  return p;
}

const redondear = (v: number[] | null) => v?.map((x) => Number(x.toFixed(6)));

describe('rasgosMirada', () => {
  it('sin los puntos del iris devuelve null', () => {
    expect(rasgosMirada(cara().slice(0, 468))).toBeNull();
  });

  it('mide el iris respecto del centro del ojo, en anchos de ojo', () => {
    const r = rasgosMirada(cara({ irisX: 0.1, irisY: -0.05 }))!;
    expect(r[0]).toBeCloseTo(0.1);
    expect(r[1]).toBeCloseTo(-0.05);
  });

  it('el iris y el giro no cambian si la cara se mueve o se acerca', () => {
    const base = rasgosMirada(cara({ irisX: 0.08 }))!;
    const movida = rasgosMirada(cara({ irisX: 0.08, dx: 0.1, dy: -0.05, escala: 1.4 }))!;
    expect(redondear(movida.slice(0, 4))).toEqual(redondear(base.slice(0, 4)));
    // La posición de la cara sí cambia.
    expect(movida[4]).toBeCloseTo(base[4] + 0.1);
    expect(movida[5]).toBeCloseTo(base[5] - 0.05);
  });

  it('el iris no depende de la apertura de los párpados', () => {
    const abierto = rasgosMirada(cara({ irisY: 0.04, apertura: 0.35 }))!;
    const entornado = rasgosMirada(cara({ irisY: 0.04, apertura: 0.18 }))!;
    expect(redondear(entornado)).toEqual(redondear(abierto));
  });

  it('el giro mide la nariz en distancias entre ojos', () => {
    const r = rasgosMirada(cara())!;
    expect(r[2]).toBeCloseTo(0);
    expect(r[3]).toBeCloseTo(0.6);
  });
});

describe('parpadeo', () => {
  it('mide la apertura en anchos de ojo', () => {
    expect(aperturaOjos(cara({ apertura: 0.3 }))).toBeCloseTo(0.3);
  });

  it('detecta ojos casi cerrados', () => {
    expect(parpadeando(cara({ apertura: 0.3 }))).toBe(false);
    expect(parpadeando(cara({ apertura: 0.05 }))).toBe(true);
    expect(parpadeando(cara({ apertura: 0.2 }), 0.25)).toBe(true);
  });
});

describe('DetectorParpadeo', () => {
  /** Detector que ya vio `n` cuadros con esta apertura. */
  const conAperturas = (apertura: number, n = 150) => {
    const d = new DetectorParpadeo();
    for (let i = 0; i < n; i++) d.actualizar(apertura);
    return d;
  };

  it('con ojos normales (0,3) el umbral es 0,12 y 0,05 es parpadeo', () => {
    const d = conAperturas(0.3);
    expect(d.mediana).toBeCloseTo(0.3);
    expect(d.umbral).toBeCloseTo(0.12);
    expect(d.actualizar(0.05)).toBe(true);
    expect(d.actualizar(0.3)).toBe(false);
  });

  it('con ojos entrecerrados (mediana 0,16) el umbral baja a ≈ 0,088', () => {
    const d = conAperturas(0.16);
    expect(d.umbral).toBeCloseTo(0.088);
    expect(d.actualizar(0.14)).toBe(false);
    expect(d.actualizar(0.04)).toBe(true);
  });

  it('con los ojos cerrados 150 cuadros el umbral no baja de 0,08 y siguen contando como cerrados', () => {
    const d = conAperturas(0.3);
    let cerrados = 0;
    for (let i = 0; i < 150; i++) if (d.actualizar(0.03)) cerrados++;
    expect(cerrados).toBe(150);
    expect(d.mediana).toBeCloseTo(0.03);
    expect(d.umbral).toBeCloseTo(0.08);
  });

  it('con menos de 15 muestras el umbral es 0,12', () => {
    const d = new DetectorParpadeo();
    expect(d.umbral).toBeCloseTo(0.12);
    expect(d.mediana).toBeNull();
    for (let i = 0; i < 14; i++) d.actualizar(0.16);
    expect(d.umbral).toBeCloseTo(0.12);
    expect(d.actualizar(0.1)).toBe(false);
    expect(d.umbral).toBeCloseTo(0.088);
  });

  it('solo mira las últimas aperturas', () => {
    const d = conAperturas(0.3);
    for (let i = 0; i < 150; i++) d.actualizar(0.16);
    expect(d.mediana).toBeCloseTo(0.16);
  });
});

describe('rasgosCompletos', () => {
  it('los 6 primeros son los de rasgosMirada', () => {
    for (const pose of [{}, { irisX: 0.08, irisY: -0.03, dx: 0.1, escala: 1.3 }, { irisB: { x: -0.05, y: 0.02 } }]) {
      const c = cara(pose);
      expect(rasgosCompletos(c)!.slice(0, 6)).toEqual(rasgosMirada(c));
    }
  });

  it('suma el iris de cada ojo por separado', () => {
    const r = rasgosCompletos(cara({ irisX: 0.1, irisY: 0, irisB: { x: -0.05, y: 0.02 } }))!;
    expect(r).toHaveLength(10);
    expect(r[RASGO.irisAX]).toBeCloseTo(0.1);
    expect(r[RASGO.irisAY]).toBeCloseTo(0);
    expect(r[RASGO.irisBX]).toBeCloseTo(-0.05);
    expect(r[RASGO.irisBY]).toBeCloseTo(0.02);
    // El de siempre es el promedio de los dos.
    expect(r[RASGO.irisX]).toBeCloseTo(0.025);
    expect(r[RASGO.irisY]).toBeCloseTo(0.01);
  });

  it('sin los puntos del iris devuelve null', () => {
    expect(rasgosCompletos(cara().slice(0, 468))).toBeNull();
  });
});

describe('aperturaPorOjo', () => {
  it('mide cada ojo por separado y el promedio sigue igual', () => {
    const c = cara({ apertura: 0.3, aperturaB: 0.2 });
    const { a, b } = aperturaPorOjo(c);
    expect(a).toBeCloseTo(0.3);
    expect(b).toBeCloseTo(0.2);
    expect(aperturaOjos(c)).toBeCloseTo(0.25);
  });
});

describe('distanciaEntreOjos', () => {
  it('ojos a 0,1 en x con relación 4/3 dan 0,1333 del alto', () => {
    expect(distanciaEntreOjos(cara(), 4 / 3)).toBeCloseTo(0.1333, 4);
  });

  it('con 16/9 y la cara más cerca crece', () => {
    expect(distanciaEntreOjos(cara({ escala: 1.5 }), 16 / 9)).toBeCloseTo(0.15 * (16 / 9));
  });
});

describe('cajaCara', () => {
  it('va de mejilla a mejilla y de la frente al mentón', () => {
    const c = cajaCara(cara());
    expect(c.izq).toBeCloseTo(0.42);
    expect(c.der).toBeCloseTo(0.58);
    expect(c.arriba).toBeCloseTo(0.4);
    expect(c.abajo).toBeCloseTo(0.62);
  });

  it('se mueve y crece con la cara', () => {
    const c = cajaCara(cara({ dx: 0.1, escala: 1.4 }));
    expect(c.izq).toBeCloseTo(0.488);
    expect(c.der).toBeCloseTo(0.712);
    expect(c.arriba).toBeCloseTo(0.36);
    expect(c.abajo).toBeCloseTo(0.668);
  });

  it('queda entre 0 y 1 aunque la cara se salga de la imagen', () => {
    const c = cajaCara(cara({ dx: 0.45, dy: 0.45 }));
    expect(c.der).toBe(1);
    expect(c.abajo).toBe(1);
    expect(c.izq).toBeCloseTo(0.87);
  });
});

describe('parpadeo por fila', () => {
  const CENTROS = [209.17, 481.5, 753.83];
  const POR_FILA: AperturaPorFila = { centrosY: CENTROS, aperturas: [0.3, 0.25, 0.14] };

  it('aperturasPorFila: mediana de cada fila, con cada muestra en la fila más cercana', () => {
    const m = [
      ...[0.3, 0.31, 0.29].map((apertura) => ({ y: 209.17, apertura })),
      { y: 300, apertura: 0.3 }, // más cerca de la fila de arriba
      ...[0.25, 0.24, 0.26].map((apertura) => ({ y: 481.5, apertura })),
      ...[0.14, 0.02, 0.15, 0.13, 0.14].map((apertura) => ({ y: 753.83, apertura })),
    ];
    const r = aperturasPorFila(m, CENTROS);
    expect(r.centrosY).toEqual(CENTROS);
    expect(r.aperturas[0]).toBeCloseTo(0.3);
    expect(r.aperturas[1]).toBeCloseTo(0.25);
    expect(r.aperturas[2]).toBeCloseTo(0.14);
  });

  it('aperturasPorFila: una fila sin muestras no aparece y lo roto no cuenta', () => {
    const r = aperturasPorFila(
      [{ y: 209.17, apertura: 0.3 }, { y: 753.83, apertura: 0.14 }, { y: NaN, apertura: 0.2 }, { y: 481.5, apertura: NaN }],
      CENTROS,
    );
    expect(r).toEqual({ centrosY: [209.17, 753.83], aperturas: [0.3, 0.14] });
    expect(aperturasPorFila([], CENTROS)).toEqual({ centrosY: [], aperturas: [] });
  });

  it('la fila de abajo tiene umbral 0,07: 0,10 queda abierto (con 0,12 fijo daba cerrado)', () => {
    const umbral = umbralDeFila(753.83, POR_FILA)!;
    expect(umbral).toBeCloseTo(0.07);
    expect(new DetectorParpadeo().actualizar(0.1)).toBe(true);
    expect(new DetectorParpadeo().actualizar(0.1, umbral)).toBe(false);
    expect(new DetectorParpadeo().actualizar(0.06, umbral)).toBe(true);
    expect(new DetectorParpadeo().actualizar(0.04, umbral)).toBe(true);
  });

  it('arriba manda el menor entre 0,12 y el umbral propio', () => {
    expect(umbralDeFila(209.17, POR_FILA)).toBeCloseTo(0.12);
    const d = new DetectorParpadeo();
    for (let i = 0; i < 150; i++) d.actualizar(0.16);
    expect(d.umbral).toBeCloseTo(0.088);
    expect(d.actualizar(0.1, umbralDeFila(209.17, POR_FILA))).toBe(false);
    expect(d.ultimoUmbral).toBeCloseTo(0.088);
  });

  it('entre filas interpola: en y = 617,67 es 0,0975', () => {
    expect(umbralDeFila(617.67, POR_FILA)).toBeCloseTo(0.0975, 4);
  });

  it('afuera de las filas medidas usa la de la punta', () => {
    expect(umbralDeFila(0, POR_FILA)).toBeCloseTo(0.12);
    expect(umbralDeFila(900, POR_FILA)).toBeCloseTo(0.07);
  });

  it('nunca baja de 0,05', () => {
    expect(umbralDeFila(753.83, { centrosY: CENTROS, aperturas: [0.3, 0.25, 0.04] })).toBeCloseTo(CERRADO_SIEMPRE);
  });

  it('sin datos o sin mirada no hay umbral de fila', () => {
    expect(umbralDeFila(null, POR_FILA)).toBeNull();
    expect(umbralDeFila(NaN, POR_FILA)).toBeNull();
    expect(umbralDeFila(500, null)).toBeNull();
    expect(umbralDeFila(500, { centrosY: [], aperturas: [] })).toBeNull();
  });

  it('con 0,03 está cerrado en cualquier fila', () => {
    for (const y of [0, 209.17, 481.5, 617.67, 753.83, 900]) {
      expect(new DetectorParpadeo().actualizar(0.03, umbralDeFila(y, POR_FILA))).toBe(true);
    }
    // Aunque un umbral de fila roto quisiera bajarlo de 0,05.
    const d = new DetectorParpadeo();
    expect(d.actualizar(0.04, 0.01)).toBe(true);
    expect(d.ultimoUmbral).toBeCloseTo(CERRADO_SIEMPRE);
  });

  it('sin umbral de fila, ultimoUmbral es el umbral propio', () => {
    const d = new DetectorParpadeo();
    expect(d.ultimoUmbral).toBeCloseTo(0.12);
    for (let i = 0; i < 150; i++) d.actualizar(0.16);
    expect(d.ultimoUmbral).toBeCloseTo(d.umbral);
    d.actualizar(0.16, NaN);
    expect(d.ultimoUmbral).toBeCloseTo(0.088);
  });
});
