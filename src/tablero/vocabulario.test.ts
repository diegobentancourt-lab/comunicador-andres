import { describe, expect, it } from 'vitest';
import {
  buscarOpcion, CELDA_VOLVER, CELDA_VOLVER_INICIO, conGenero, ENFERMERA, etiquetaDe, fraseDe, NO, PANTALLAS, SEGUIR, SI, URGENTE, VOLVER,
  type Genero, type IdPantalla, type Opcion, type Pantalla,
} from './vocabulario';

/** Las pantallas de 3×3 (sin otra disposición): para ellas valen I1–I13. «Solo Sí / No» tiene I14. */
const PANTALLAS_LISTA: Pantalla[] = Object.values(PANTALLAS).filter((p) => p.disposicion === undefined);
const SUBPANTALLAS = PANTALLAS_LISTA.filter((p) => p.id !== 'inicio');
const GENEROS: Genero[] = ['masculino', 'femenino'];
const FILA_FIJA = [0, 1, 2];

/** Cada opción una sola vez, con su pantalla y su celda (más Seguir, que no está en ninguna). */
function todasLasUbicaciones(): { pantalla: Pantalla; celda: number; opcion: Opcion }[] {
  return PANTALLAS_LISTA.flatMap((pantalla) => pantalla.celdas.map((opcion, celda) => ({ pantalla, celda, opcion })));
}
function todasLasOpciones(): Opcion[] {
  return [...new Set([...todasLasUbicaciones().map((u) => u.opcion), SEGUIR])];
}
/** Minúsculas, sin ¡!¿?.,… y con espacios simples. */
function normalizar(texto: string): string {
  return texto.toLowerCase().replace(/[¡!¿?.,…]/g, '').replace(/\s+/g, ' ').trim();
}

describe('vocabulario: invariantes', () => {
  it('I1: hay 8 pantallas de 3×3, cada una con 9 celdas no nulas', () => {
    expect(PANTALLAS_LISTA).toHaveLength(8);
    for (const [id, p] of Object.entries(PANTALLAS)) expect(p.id).toBe(id);
    for (const p of PANTALLAS_LISTA) {
      expect(p.celdas).toHaveLength(9);
      for (const o of p.celdas) expect(o).toBeTruthy();
    }
  });

  it('I2: las celdas 0, 1 y 2 son Sí, la enfermera y No (en "enfermera", la 1 es "¡Es urgente!")', () => {
    for (const p of PANTALLAS_LISTA) {
      expect(p.celdas[0]).toBe(SI);
      expect(p.celdas[1]).toBe(p.id === 'enfermera' ? URGENTE : ENFERMERA);
      expect(p.celdas[2]).toBe(NO);
    }
  });

  it('I3: Volver está en la celda 6 de todas las subpantallas y en la 8 de Inicio, en ninguna otra; Seguir en ninguna', () => {
    for (const { pantalla, celda, opcion } of todasLasUbicaciones()) {
      if (opcion === VOLVER) expect(celda).toBe(pantalla.id === 'inicio' ? CELDA_VOLVER_INICIO : CELDA_VOLVER);
      expect(opcion).not.toBe(SEGUIR);
    }
    for (const p of SUBPANTALLAS) expect(p.celdas[CELDA_VOLVER]).toBe(VOLVER);
    expect(PANTALLAS.inicio.celdas[CELDA_VOLVER_INICIO]).toBe(VOLVER);
  });

  it('I4: los ids son únicos y la fila fija comparte el mismo objeto', () => {
    const porId = new Map<string, Opcion>();
    for (const o of [...todasLasUbicaciones().map((u) => u.opcion), SEGUIR]) {
      const previa = porId.get(o.id);
      if (previa) expect(o).toBe(previa);
      porId.set(o.id, o);
    }
    for (const p of PANTALLAS_LISTA) {
      for (const celda of FILA_FIJA) {
        if (p.id === 'enfermera' && celda === 1) continue;
        expect(p.celdas[celda]).toBe(PANTALLAS.inicio.celdas[celda]);
      }
    }
  });

  it('I5: "abre" solo en Inicio y en la fila fija, hacia una subpantalla; un nivel, salvo «Responder…» en Necesito', () => {
    const esResponder = (p: Pantalla, o: Opcion) => p.id === 'necesito' && o.tipo === 'categoria' && o.abre === 'responder';
    for (const { pantalla, celda, opcion } of todasLasUbicaciones()) {
      if (!opcion.abre) continue;
      expect(pantalla.id === 'inicio' || FILA_FIJA.includes(celda) || esResponder(pantalla, opcion)).toBe(true);
      expect(opcion.abre).not.toBe('inicio');
      expect(PANTALLAS[opcion.abre]).toBeDefined();
    }
    // Desde una subpantalla solo se llega a otra por la fila fija (la enfermera) o, en Necesito, a Responder.
    for (const p of SUBPANTALLAS) {
      for (const o of p.celdas.slice(3)) if (!esResponder(p, o)) expect(o.abre).toBeUndefined();
    }
    expect(PANTALLAS.necesito.celdas[8]).toMatchObject({ id: 'responder', tipo: 'categoria', abre: 'responder' });
    expect(PANTALLAS.responder.celdas[5]).toMatchObject({ id: 'ruido', fuerte: 'Hay demasiado ruido' });
    // Solo Responder tiene padre (profundidad 2); ninguna pantalla se abre desde Inicio y desde otra a la vez.
    expect(Object.values(PANTALLAS).filter((p) => p.padre !== undefined).map((p) => [p.id, p.padre])).toEqual([['responder', 'necesito']]);
    expect(PANTALLAS.inicio.celdas.some((o) => o.abre === 'responder')).toBe(false);
  });

  it('I6: toda frase que abre una pantalla tiene su versión fuerte en la misma celda de esa pantalla, y al revés', () => {
    const conAbre = todasLasUbicaciones().filter((u) => u.opcion.tipo === 'frase' && u.opcion.abre);
    expect(conAbre.length).toBeGreaterThan(0);
    for (const { celda, opcion } of conAbre) {
      const destino = PANTALLAS[opcion.abre as IdPantalla];
      expect(destino.celdas[celda].refuerzaA).toBe(opcion.id);
    }
    const reforzadas = todasLasUbicaciones().filter((u) => u.opcion.refuerzaA);
    expect(reforzadas.length).toBeGreaterThan(0);
    for (const { pantalla, celda, opcion } of reforzadas) {
      const original = buscarOpcion(opcion.refuerzaA as string);
      expect(original?.tipo).toBe('frase');
      expect(original?.abre).toBe(pantalla.id);
      expect(PANTALLAS_LISTA.some((p) => p !== pantalla && p.celdas[celda] === original)).toBe(true);
    }
  });

  it('I7: lo dicho contiene lo que se ve, en los dos géneros; categorías y Volver no tienen frase ni fuerte', () => {
    for (const o of todasLasOpciones()) {
      for (const g of GENEROS) expect(normalizar(fraseDe(o, g))).toContain(normalizar(etiquetaDe(o, g)));
      if (o.tipo === 'categoria' || o.tipo === 'volver') {
        expect(o.frase).toBeUndefined();
        expect(o.fuerte).toBeUndefined();
      }
    }
  });

  it('I8: "confirmar" solo en Inicio y en la fila fija, y siempre con "abre"', () => {
    const confirmadas = todasLasUbicaciones().filter((u) => u.opcion.confirmar);
    expect(confirmadas.length).toBeGreaterThan(0);
    for (const { pantalla, celda, opcion } of confirmadas) {
      expect(pantalla.id === 'inicio' || FILA_FIJA.includes(celda)).toBe(true);
      expect(opcion.abre).toBeDefined();
    }
  });

  it('I9: lo urgente de las subpantallas está en la celda 7 u 8; la celda 4 nunca es urgente', () => {
    for (const p of SUBPANTALLAS) {
      p.celdas.forEach((o, celda) => {
        if (o.urgente && !FILA_FIJA.includes(celda)) expect([7, 8]).toContain(celda);
      });
    }
    for (const p of PANTALLAS_LISTA) expect(p.celdas[4].urgente).toBeFalsy();
  });

  it('I10: etiquetas y versiones fuertes resueltas de hasta 26 caracteres, sin llaves sueltas', () => {
    for (const o of todasLasOpciones()) {
      for (const texto of [o.etiqueta, o.frase, o.fuerte]) {
        if (texto === undefined) continue;
        expect(texto.replace(/\{[^{}|]*\|[^{}|]*\}/g, '')).not.toMatch(/[{}|]/);
        for (const g of GENEROS) expect(conGenero(texto, g)).not.toMatch(/[{}|]/);
      }
      for (const texto of [o.etiqueta, o.fuerte]) {
        if (texto === undefined) continue;
        for (const g of GENEROS) expect(conGenero(texto, g).length).toBeLessThanOrEqual(26);
      }
    }
  });

  it('I11: las categorías terminan en "…" y las frases no', () => {
    for (const o of todasLasOpciones()) {
      if (o.tipo === 'categoria') expect(o.etiqueta.endsWith('…')).toBe(true);
      if (o.tipo === 'frase') expect(o.etiqueta.endsWith('…')).toBe(false);
    }
  });

  it('I12: cada opción (también Seguir y "¡Es urgente!") tiene exactamente un pictograma: icono o cuerpo', () => {
    const opciones = todasLasOpciones();
    expect(opciones).toContain(SEGUIR);
    expect(opciones).toContain(URGENTE);
    for (const o of opciones) {
      const conIcono = typeof o.icono === 'string' && o.icono.trim() !== '';
      const conCuerpo = o.cuerpo !== undefined;
      expect(conIcono !== conCuerpo, `${o.id}: icono ${String(o.icono)} · cuerpo ${String(o.cuerpo)}`).toBe(true);
      if (o.icono !== undefined) expect(conIcono, `${o.id}: icono vacío`).toBe(true);
    }
  });

  it('I13: dentro de cada pantalla los pictogramas no se repiten', () => {
    for (const p of PANTALLAS_LISTA) {
      const pictos = p.celdas.map((o) => o.icono ?? `cuerpo:${String(o.cuerpo)}`);
      expect(new Set(pictos).size, `${p.id}: ${pictos.join(' ')}`).toBe(pictos.length);
    }
  });

  it('I14: «Solo Sí / No» tiene exactamente Sí, la enfermera y No, en ese orden, y ninguna opción la abre', () => {
    const sino = PANTALLAS.sino;
    expect(sino.titulo).toBe('Sí o No');
    expect(sino.disposicion).toBe('columnas');
    expect(sino.celdas).toHaveLength(3);
    expect(sino.celdas[0]).toBe(SI);
    expect(sino.celdas[1]).toBe(ENFERMERA);
    expect(sino.celdas[2]).toBe(NO);
    for (const o of [...Object.values(PANTALLAS).flatMap((p) => p.celdas), SEGUIR]) expect(o.abre).not.toBe('sino');
    // Es la única pantalla con otra disposición.
    expect(Object.values(PANTALLAS).filter((p) => p.disposicion !== undefined)).toEqual([sino]);
  });

  it('los pictogramas nunca forman parte de lo que se ve escrito ni de lo que se dice', () => {
    for (const o of todasLasOpciones()) {
      if (o.icono === undefined) continue;
      for (const texto of [o.etiqueta, o.frase, o.fuerte]) {
        if (texto !== undefined) expect(texto).not.toContain(o.icono);
      }
    }
  });
});

describe('vocabulario: funciones', () => {
  it('conGenero resuelve las plantillas y deja igual el resto', () => {
    expect(conGenero('Estoy cansad{o|a}', 'masculino')).toBe('Estoy cansado');
    expect(conGenero('Estoy cansad{o|a}', 'femenino')).toBe('Estoy cansada');
    expect(conGenero('Tengo sed', 'femenino')).toBe('Tengo sed');
  });

  it('etiquetaDe y fraseDe: la frase dicha, o la etiqueta si no hay frase', () => {
    expect(etiquetaDe(ENFERMERA, 'masculino')).toBe('Llamen a la enfermera');
    expect(fraseDe(ENFERMERA, 'masculino')).toBe('Llamen a la enfermera, por favor');
    const cansado = buscarOpcion('cansado') as Opcion;
    expect(etiquetaDe(cansado, 'femenino')).toBe('Estoy cansada');
    expect(fraseDe(cansado, 'femenino')).toBe('Estoy cansada');
  });

  it('buscarOpcion encuentra cualquier opción, también Seguir', () => {
    expect(buscarOpcion('si')).toBe(SI);
    expect(buscarOpcion('volver')).toBe(VOLVER);
    expect(buscarOpcion('seguir')).toBe(SEGUIR);
    expect(buscarOpcion('gracias-muchas')?.etiqueta).toBe('Muchísimas gracias');
    expect(buscarOpcion('no-existe')).toBeNull();
  });
});
