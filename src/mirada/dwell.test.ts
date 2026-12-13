import { describe, expect, it } from 'vitest';
import { SelectorDwell } from './dwell';

describe('SelectorDwell', () => {
  it('elige después de sostener la mirada el tiempo configurado', () => {
    const s = new SelectorDwell<string>(1000);
    expect(s.actualizar('si', 0).progreso).toBe(0);
    expect(s.actualizar('si', 500).progreso).toBeCloseTo(0.5);
    const r = s.actualizar('si', 1000);
    expect(r.elegido).toBe('si');
  });

  it('reinicia el conteo si la mirada cambia de botón', () => {
    const s = new SelectorDwell<string>(1000);
    s.actualizar('si', 0);
    s.actualizar('si', 900);
    expect(s.actualizar('no', 950).progreso).toBe(0);
    expect(s.actualizar('no', 1500).elegido).toBeNull();
    expect(s.actualizar('no', 1950).elegido).toBe('no');
  });

  it('no repite la selección durante el descanso', () => {
    const s = new SelectorDwell<string>(500, 1500);
    s.actualizar('si', 0);
    expect(s.actualizar('si', 500).elegido).toBe('si');
    expect(s.actualizar('si', 1200).elegido).toBeNull();
    expect(s.actualizar('si', 1900).objetivo).toBeNull();
    s.actualizar('si', 2000);
    expect(s.actualizar('si', 2500).elegido).toBe('si');
  });

  it('sin botón bajo la mirada no avanza', () => {
    const s = new SelectorDwell<string>(500);
    s.actualizar(null, 0);
    expect(s.actualizar(null, 5000)).toEqual({ objetivo: null, progreso: 0, elegido: null });
  });
});
