// Ubicación de la cara y luz, para la pantalla de Preparación: le dice al
// cuidador si la compu y la luz están bien puestas antes de calibrar.
// Los umbrales son valores iniciales: se ajustan mirando el diagnóstico.

export interface Ubicacion {
  cara: 'bien' | 'corrida' | 'no-se-ve';
  distancia: 'bien' | 'cerca' | 'lejos' | 'sin-dato';
  giro: 'bien' | 'girada' | 'sin-dato';
  luz: 'bien' | 'poca' | 'contraluz' | 'sin-dato';
}

export interface DatosUbicacion {
  /** Rasgos de rasgosMirada: [iris x, iris y, giro x, giro y, cara x, cara y], o null sin cara. */
  rasgos: number[] | null;
  /** Distancia entre los ojos, en fracción del ancho de la imagen. */
  entreOjos: number | null;
  /** Luma media (0 a 255) de toda la imagen y de la caja de la cara (null sin cara). */
  luz: { media: number; cara: number | null } | null;
}

// Posiciones en el vector de rasgos (ver rasgos.ts).
const GIRO_X = 2;
const CARA_X = 4;
const CARA_Y = 5;

/** Dónde tiene que quedar el punto medio entre los ojos en la imagen, y cuánto se puede correr. */
const CENTRO = { x: 0.5, y: 0.45 };
const CORRIMIENTO_MAXIMO = 0.15;
/** Giro de la cabeza: nariz respecto del medio de los ojos, en distancias entre ojos. */
const GIRO_MAXIMO = 0.25;
/** Distancia entre ojos bien: de ≈ 80 cm (0,07) a ≈ 35 cm (0,16) de la cámara. */
const ENTRE_OJOS_MINIMO = 0.07;
const ENTRE_OJOS_MAXIMO = 0.16;
/** Luz media mínima (de 255). */
const LUZ_MINIMA = 50;
/** Cuánto más oscura que la media puede estar la cara antes de ser contraluz. */
const CONTRALUZ = 35;

const esNumero = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v);

function evaluarCara(rasgos: number[] | null): Ubicacion['cara'] {
  if (!rasgos || !esNumero(rasgos[CARA_X]) || !esNumero(rasgos[CARA_Y])) return 'no-se-ve';
  const centrada =
    Math.abs(rasgos[CARA_X] - CENTRO.x) <= CORRIMIENTO_MAXIMO && Math.abs(rasgos[CARA_Y] - CENTRO.y) <= CORRIMIENTO_MAXIMO;
  return centrada ? 'bien' : 'corrida';
}

function evaluarDistancia(entreOjos: number | null): Ubicacion['distancia'] {
  if (!esNumero(entreOjos)) return 'sin-dato';
  if (entreOjos < ENTRE_OJOS_MINIMO) return 'lejos';
  if (entreOjos > ENTRE_OJOS_MAXIMO) return 'cerca';
  return 'bien';
}

function evaluarGiro(rasgos: number[] | null): Ubicacion['giro'] {
  if (!rasgos || !esNumero(rasgos[GIRO_X])) return 'sin-dato';
  return Math.abs(rasgos[GIRO_X]) <= GIRO_MAXIMO ? 'bien' : 'girada';
}

function evaluarLuz(luz: DatosUbicacion['luz']): Ubicacion['luz'] {
  if (!luz || !esNumero(luz.media)) return 'sin-dato';
  if (luz.media < LUZ_MINIMA) return 'poca';
  if (esNumero(luz.cara) && luz.cara < luz.media - CONTRALUZ) return 'contraluz';
  return 'bien';
}

export function evaluarUbicacion(d: DatosUbicacion): Ubicacion {
  return {
    cara: evaluarCara(d.rasgos),
    distancia: evaluarDistancia(d.entreOjos),
    giro: evaluarGiro(d.rasgos),
    luz: evaluarLuz(d.luz),
  };
}

const TEXTO_CARA: Record<Ubicacion['cara'], string> = {
  bien: 'Cara centrada ✓',
  corrida: 'Corré la compu para que la cara quede en el óvalo',
  'no-se-ve': 'No veo la cara',
};
const TEXTO_DISTANCIA: Record<Exclude<Ubicacion['distancia'], 'sin-dato'>, string> = {
  bien: 'Distancia bien',
  cerca: 'Muy cerca',
  lejos: 'Muy lejos',
};
const TEXTO_GIRO: Record<Exclude<Ubicacion['giro'], 'sin-dato'>, string> = {
  bien: 'Mirando de frente',
  girada: 'Cabeza girada',
};
const TEXTO_LUZ: Record<Exclude<Ubicacion['luz'], 'sin-dato'>, string> = {
  bien: 'Luz bien',
  poca: 'Poca luz',
  contraluz: 'Luz de atrás: mejor luz de frente',
};

/** Frases cortas para el cuidador, en orden: cara, distancia, giro y luz. Lo que no tiene dato no se dice. */
export function textoUbicacion(u: Ubicacion): string[] {
  const textos = [TEXTO_CARA[u.cara]];
  if (u.distancia !== 'sin-dato') textos.push(TEXTO_DISTANCIA[u.distancia]);
  if (u.giro !== 'sin-dato') textos.push(TEXTO_GIRO[u.giro]);
  if (u.luz !== 'sin-dato') textos.push(TEXTO_LUZ[u.luz]);
  return textos;
}
