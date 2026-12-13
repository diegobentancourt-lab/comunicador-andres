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
  /** Distancia estimada de la cara a la cámara (estimarDistanciaCm), o null sin cara. */
  distanciaCm: number | null;
  /** Luma media (0 a 255) de toda la imagen y de la caja de la cara (null sin cara). */
  luz: { media: number; cara: number | null } | null;
}

/**
 * Todo lo que hay que reajustar si la realidad no coincide (por ejemplo, si la
 * distancia medida con un centímetro difiere de la estimada, se cambia
 * `tanMedioCampoVertical`).
 */
export const CALIBRE_UBICACION = {
  /** Distancia típica entre los centros de los ojos de un adulto (cm). */
  entreOjosCm: 6.3,
  /** Tangente de la mitad del campo vertical de la cámara de la Mac. */
  tanMedioCampoVertical: 0.42,
  /** Distancia bien: más cerca el iris tiene más píxeles; más lejos, menos. */
  distanciaBienCm: { minimo: 50, maximo: 65 },
  /** Dónde tiene que quedar el punto medio entre los ojos en la imagen, y cuánto se puede correr. */
  centro: { x: 0.5, y: 0.45 },
  corrimientoMaximo: 0.15,
  /** Giro de la cabeza: nariz respecto del medio de los ojos, en distancias entre ojos. */
  giroMaximo: 0.25,
  /** Luz media mínima (de 255). */
  luzMinima: 50,
  /** Cuánto más oscura que la media puede estar la cara antes de ser contraluz. */
  contraluz: 35,
} as const;

/** Para el cuidador, debajo de los textos de ubicación. */
export const GUIA_UBICACION: readonly string[] = Object.freeze([
  'Cámara a la altura de los ojos: el borde de arriba de la pantalla, a la altura de las cejas.',
  'Luz de frente y pareja, sin una ventana detrás de la persona.',
  'A unos 55 cm, más o menos un brazo.',
  'Con anteojos: los de media distancia, sin reflejos.',
]);

// Posiciones en el vector de rasgos (ver rasgos.ts).
const GIRO_X = 2;
const CARA_X = 4;
const CARA_Y = 5;

const esNumero = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Distancia de la cara a la cámara (cm) a partir de la distancia entre los
 * ojos en fracciones del alto de la imagen (distanciaEntreOjos):
 * 6,3 cm / (2 × 0,42 × entre ojos) = 7,5 / entre ojos. null si no es un dato válido.
 */
export function estimarDistanciaCm(entreOjosAlto: number): number | null {
  if (!esNumero(entreOjosAlto) || entreOjosAlto <= 0) return null;
  const { entreOjosCm, tanMedioCampoVertical } = CALIBRE_UBICACION;
  return entreOjosCm / (2 * tanMedioCampoVertical * entreOjosAlto);
}

function evaluarCara(rasgos: number[] | null): Ubicacion['cara'] {
  if (!rasgos || !esNumero(rasgos[CARA_X]) || !esNumero(rasgos[CARA_Y])) return 'no-se-ve';
  const { centro, corrimientoMaximo } = CALIBRE_UBICACION;
  const centrada =
    Math.abs(rasgos[CARA_X] - centro.x) <= corrimientoMaximo && Math.abs(rasgos[CARA_Y] - centro.y) <= corrimientoMaximo;
  return centrada ? 'bien' : 'corrida';
}

function evaluarDistancia(distanciaCm: number | null): Ubicacion['distancia'] {
  if (!esNumero(distanciaCm)) return 'sin-dato';
  const { minimo, maximo } = CALIBRE_UBICACION.distanciaBienCm;
  if (distanciaCm < minimo) return 'cerca';
  if (distanciaCm > maximo) return 'lejos';
  return 'bien';
}

function evaluarGiro(rasgos: number[] | null): Ubicacion['giro'] {
  if (!rasgos || !esNumero(rasgos[GIRO_X])) return 'sin-dato';
  return Math.abs(rasgos[GIRO_X]) <= CALIBRE_UBICACION.giroMaximo ? 'bien' : 'girada';
}

function evaluarLuz(luz: DatosUbicacion['luz']): Ubicacion['luz'] {
  if (!luz || !esNumero(luz.media)) return 'sin-dato';
  if (luz.media < CALIBRE_UBICACION.luzMinima) return 'poca';
  if (esNumero(luz.cara) && luz.cara < luz.media - CALIBRE_UBICACION.contraluz) return 'contraluz';
  return 'bien';
}

export function evaluarUbicacion(d: DatosUbicacion): Ubicacion {
  return {
    cara: evaluarCara(d.rasgos),
    distancia: evaluarDistancia(d.distanciaCm),
    giro: evaluarGiro(d.rasgos),
    luz: evaluarLuz(d.luz),
  };
}

const TEXTO_CARA: Record<Ubicacion['cara'], string> = {
  bien: 'Cara centrada ✓',
  corrida: 'Corré la compu para que la cara quede en el óvalo',
  'no-se-ve': 'No veo la cara',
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

/** «Distancia bien (≈ 57 cm)», «Muy cerca (≈ 44 cm): alejá la compu hasta unos 55 cm»… */
function textoDistancia(d: Exclude<Ubicacion['distancia'], 'sin-dato'>, distanciaCm?: number | null): string {
  const cm = esNumero(distanciaCm) ? ` (≈ ${Math.round(distanciaCm)} cm)` : '';
  if (d === 'cerca') return `Muy cerca${cm}: alejá la compu hasta unos 55 cm`;
  if (d === 'lejos') return `Muy lejos${cm}: acercá la compu hasta unos 55 cm`;
  return `Distancia bien${cm}`;
}

/**
 * Frases cortas para el cuidador, en orden: cara, distancia, giro y luz. Lo
 * que no tiene dato no se dice. Con `distanciaCm`, la distancia dice los cm.
 */
export function textoUbicacion(u: Ubicacion, distanciaCm?: number | null): string[] {
  const textos = [TEXTO_CARA[u.cara]];
  if (u.distancia !== 'sin-dato') textos.push(textoDistancia(u.distancia, distanciaCm));
  if (u.giro !== 'sin-dato') textos.push(TEXTO_GIRO[u.giro]);
  if (u.luz !== 'sin-dato') textos.push(TEXTO_LUZ[u.luz]);
  return textos;
}
