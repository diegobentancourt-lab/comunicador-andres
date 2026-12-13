import { describe, expect, it } from 'vitest';
import { resolver } from './calibracion';

describe('resolver', () => {
  it('resuelve un sistema 3x3', () => {
    const x = resolver([[2, 1, 0], [1, 3, 1], [0, 1, 4]], [3, 5, 5]);
    expect(x.map((v) => Number(v.toFixed(6)))).toEqual([1, 1, 1]);
  });
});
