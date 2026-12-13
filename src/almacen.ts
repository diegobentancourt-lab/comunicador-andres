// Guardado local (ajustes y calibración) con respaldo en memoria.
// Si el navegador no deja guardar (Safari privado, archivo local sin permiso,
// sin espacio), todo sigue andando: los datos duran hasta cerrar la página.
// Nada sale de esta computadora.

export interface Almacen {
  /** true si lo guardado sobrevive a cerrar la página. */
  readonly persistente: boolean;
  leer(clave: string): string | null;
  escribir(clave: string, valor: string): void;
}

/** Lo que se usa del localStorage del navegador (se inyecta, así se prueba sin navegador). */
export type Almacenamiento = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** Safari comparte un solo espacio para todos los archivos locales: por eso el prefijo. */
export const CLAVES = {
  ajustes: 'comunicador.v2.ajustes',
  calibracion: 'comunicador.v2.calibracion',
  botones: 'comunicador.v2.botones',
} as const;

const CLAVE_PRUEBA = 'comunicador.v2.prueba';

export function crearAlmacen(storage: Almacenamiento | null): Almacen {
  return storage && sePuedeUsar(storage) ? new AlmacenLocal(storage) : new AlmacenEnMemoria();
}

/** El contenido de `clave` como JSON, o null si falta o no se puede leer. */
export function leerJson(a: Almacen, clave: string): unknown {
  const texto = a.leer(clave);
  if (texto === null) return null;
  try {
    return JSON.parse(texto);
  } catch {
    return null;
  }
}

export function escribirJson(a: Almacen, clave: string, valor: unknown): void {
  a.escribir(clave, JSON.stringify(valor));
}

/** Prueba inicial: escribir, leer y borrar una clave. Cualquier error → no se usa. */
function sePuedeUsar(storage: Almacenamiento): boolean {
  try {
    storage.setItem(CLAVE_PRUEBA, '1');
    const leido = storage.getItem(CLAVE_PRUEBA);
    storage.removeItem(CLAVE_PRUEBA);
    return leido === '1';
  } catch {
    return false;
  }
}

class AlmacenEnMemoria implements Almacen {
  readonly persistente = false;
  private readonly datos = new Map<string, string>();

  leer(clave: string): string | null {
    return this.datos.get(clave) ?? null;
  }

  escribir(clave: string, valor: string): void {
    this.datos.set(clave, valor);
  }
}

/** Usa el almacenamiento del navegador; si una escritura falla, sigue en memoria sin cortar nada. */
class AlmacenLocal implements Almacen {
  private readonly respaldo = new AlmacenEnMemoria();
  private fallo = false;

  constructor(private readonly storage: Almacenamiento) {}

  get persistente(): boolean {
    return !this.fallo;
  }

  leer(clave: string): string | null {
    const enMemoria = this.respaldo.leer(clave);
    if (enMemoria !== null) return enMemoria;
    try {
      return this.storage.getItem(clave);
    } catch {
      return null;
    }
  }

  escribir(clave: string, valor: string): void {
    this.respaldo.escribir(clave, valor);
    try {
      this.storage.setItem(clave, valor);
    } catch {
      this.fallo = true;
    }
  }
}
