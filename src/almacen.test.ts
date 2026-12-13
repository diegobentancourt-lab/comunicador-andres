import { describe, expect, it } from 'vitest';
import { CLAVES, crearAlmacen, escribirJson, leerJson, type Almacenamiento } from './almacen';

/** Un localStorage de mentira; cada método puede tirar error. */
function storageFalso(falla: { getItem?: boolean; setItem?: boolean; removeItem?: boolean } = {}) {
  const datos = new Map<string, string>();
  const storage: Almacenamiento = {
    getItem: (k) => {
      if (falla.getItem) throw new Error('SecurityError');
      return datos.get(k) ?? null;
    },
    setItem: (k, v) => {
      if (falla.setItem) throw new Error('QuotaExceededError');
      datos.set(k, v);
    },
    removeItem: (k) => {
      if (falla.removeItem) throw new Error('SecurityError');
      datos.delete(k);
    },
  };
  return { storage, datos };
}

describe('crearAlmacen', () => {
  it('sin storage guarda en memoria y avisa que no es persistente', () => {
    const a = crearAlmacen(null);
    expect(a.persistente).toBe(false);
    expect(a.leer('x')).toBeNull();
    a.escribir('x', 'uno');
    expect(a.leer('x')).toBe('uno');
  });

  it('con un storage que anda, guarda ahí y lo deja tal cual para la próxima vez', () => {
    const { storage, datos } = storageFalso();
    const a = crearAlmacen(storage);
    expect(a.persistente).toBe(true);
    a.escribir('x', 'uno');
    expect(datos.get('x')).toBe('uno');
    expect(crearAlmacen(storage).leer('x')).toBe('uno');
    // La prueba inicial no deja nada guardado.
    expect([...datos.keys()]).toEqual(['x']);
  });

  it('un storage que tira error en setItem → memoria, sin excepción', () => {
    const { storage } = storageFalso({ setItem: true });
    const a = crearAlmacen(storage);
    expect(a.persistente).toBe(false);
    expect(() => a.escribir('x', 'uno')).not.toThrow();
    expect(a.leer('x')).toBe('uno');
  });

  it('un storage que falla en la prueba inicial → memoria, sin excepción', () => {
    for (const falla of [{ getItem: true }, { removeItem: true }]) {
      const a = crearAlmacen(storageFalso(falla).storage);
      expect(a.persistente).toBe(false);
      a.escribir('x', 'uno');
      expect(a.leer('x')).toBe('uno');
    }
  });

  it('si una escritura falla después (sin espacio), sigue en memoria y deja de ser persistente', () => {
    const falla = { setItem: false };
    const a = crearAlmacen(storageFalso(falla).storage);
    expect(a.persistente).toBe(true);
    falla.setItem = true;
    expect(() => a.escribir('x', 'dos')).not.toThrow();
    expect(a.leer('x')).toBe('dos');
    expect(a.persistente).toBe(false);
  });
});

describe('leerJson y escribirJson', () => {
  it('ida y vuelta con JSON', () => {
    const a = crearAlmacen(storageFalso().storage);
    const valor = { tiempo: 1500, texto: 'hola', lista: [1, 2], nada: null };
    escribirJson(a, CLAVES.ajustes, valor);
    expect(leerJson(a, CLAVES.ajustes)).toEqual(valor);
  });

  it('JSON roto o clave que falta → null', () => {
    const { storage } = storageFalso();
    storage.setItem(CLAVES.ajustes, '{roto');
    const a = crearAlmacen(storage);
    expect(leerJson(a, CLAVES.ajustes)).toBeNull();
    expect(leerJson(a, CLAVES.calibracion)).toBeNull();
  });

  it('las claves llevan el prefijo de la versión 2', () => {
    expect(CLAVES).toEqual({
      ajustes: 'comunicador.v2.ajustes', calibracion: 'comunicador.v2.calibracion', botones: 'comunicador.v2.botones',
    });
  });
});
