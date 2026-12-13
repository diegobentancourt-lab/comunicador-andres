// Ajustes de la versión 3 (los elige el cuidador): tiempo de mirada y voz.
// Se guardan en esta computadora, aparte de los de la versión 2.

import { escribirJson, leerJson, type Almacen } from '../almacen';

export const CLAVE_AJUSTES = 'comunicador.v3.ajustes';
/** Tiempos de mirada para elegir que se ofrecen (ms). */
export const TIEMPOS_MS = [1000, 1500, 2000, 3000] as const;

export interface AjustesV3 {
  tiempoMs: number;
  /** `voiceURI` de la voz elegida ('' = la primera voz local). */
  vozUri: string;
}

export const AJUSTES_V3_INICIALES: AjustesV3 = Object.freeze({ tiempoMs: 2000, vozUri: '' });

/** Lo guardado, con cada valor que falte o no sirva reemplazado por el inicial. */
export function validarAjustesV3(x: unknown): AjustesV3 {
  const r = typeof x === 'object' && x !== null ? (x as Record<string, unknown>) : {};
  const tiempo = r.tiempoMs;
  return {
    tiempoMs: TIEMPOS_MS.some((t) => t === tiempo) ? (tiempo as number) : AJUSTES_V3_INICIALES.tiempoMs,
    vozUri: typeof r.vozUri === 'string' ? r.vozUri : AJUSTES_V3_INICIALES.vozUri,
  };
}

export function cargarAjustesV3(a: Almacen): AjustesV3 {
  return validarAjustesV3(leerJson(a, CLAVE_AJUSTES));
}

export function guardarAjustesV3(a: Almacen, ajustes: AjustesV3): void {
  escribirJson(a, CLAVE_AJUSTES, ajustes);
}
