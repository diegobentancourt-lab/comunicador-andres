import { describe, expect, it } from 'vitest';
import { crearAlmacen } from '../almacen';
import { AJUSTES_V3_INICIALES, cargarAjustesV3, guardarAjustesV3, validarAjustesV3 } from './ajustes';

describe('ajustes de la versión 3', () => {
  it('sin nada guardado: 2 segundos y la primera voz', () => {
    expect(cargarAjustesV3(crearAlmacen(null))).toEqual({ tiempoMs: 2000, vozUri: '' });
  });

  it('guarda y vuelve a cargar', () => {
    const a = crearAlmacen(null);
    guardarAjustesV3(a, { tiempoMs: 1500, vozUri: 'voz-1' });
    expect(cargarAjustesV3(a)).toEqual({ tiempoMs: 1500, vozUri: 'voz-1' });
  });

  it('un tiempo que no se ofrece vuelve al inicial', () => {
    expect(validarAjustesV3({ tiempoMs: 50, vozUri: 3 })).toEqual(AJUSTES_V3_INICIALES);
    expect(validarAjustesV3(null)).toEqual(AJUSTES_V3_INICIALES);
  });
});
