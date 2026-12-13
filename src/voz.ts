// Voz en español con las voces instaladas en la computadora.
// Solo voces locales: una voz "en línea" mandaría el texto de lo que se dice
// afuera de la Mac. La cola no corta una frase con la siguiente, salvo lo urgente.
// La parte pura (orden de voces, duración, cola) se prueba; la del navegador
// solo toca `speechSynthesis` cuando se la llama, nunca al importar.

export type VozBasica = Pick<SpeechSynthesisVoice, 'name' | 'lang' | 'localService' | 'voiceURI'>;

const PREFERENCIA = ['es-ar', 'es-uy', 'es-419', 'es-mx', 'es-us', 'es-es'];

/** 'es_AR' → 'es-ar'. */
const idioma = (v: VozBasica) => v.lang.replace(/_/g, '-').toLowerCase();
const esEspanol = (v: VozBasica) => /^es(-|$)/.test(idioma(v));
function rango(v: VozBasica): number {
  const i = PREFERENCIA.indexOf(idioma(v));
  return i < 0 ? PREFERENCIA.length : i;
}

/** Voces locales en español, de la preferida a la menos; cuenta las en línea que se ocultan. */
export function ordenarVoces<V extends VozBasica>(voces: readonly V[]): { locales: V[]; enLineaOcultas: number } {
  const espanol = voces.filter(esEspanol);
  const locales = espanol
    .filter((v) => v.localService)
    .sort((a, b) => rango(a) - rango(b) || a.name.localeCompare(b.name));
  return { locales, enLineaOcultas: espanol.length - locales.length };
}

/** La voz guardada (por `voiceURI`); si ya no está, la primera; sin voces, null. */
export function elegirVoz<V extends VozBasica>(locales: readonly V[], uri: string): V | null {
  return locales.find((v) => v.voiceURI === uri) ?? locales[0] ?? null;
}

/** Cuánto tarda más o menos en decirse un texto (ms). */
export function duracionEstimadaMs(texto: string, velocidad: number): number {
  return Math.round((400 + 75 * texto.length) / velocidad);
}

export interface Sintetizador {
  /** Dice el texto y llama a `alTerminar` una vez cuando termina (o falla). */
  hablar(texto: string, alTerminar: () => void): void;
  callar(): void;
}

/**
 * Cola de una sola frase: si no está hablando, habla ya; si está hablando, la
 * frase nueva espera (la más nueva reemplaza a la que esperaba). Lo urgente
 * calla lo que suena, borra lo que espera y se dice ya.
 */
export class ColaVoz {
  private pendiente: string | null = null;
  private hablandoAhora = false;
  private termino = -Infinity;
  /** Cada frase dicha tiene su número: el aviso de fin de una frase cortada se ignora. */
  private generacion = 0;

  constructor(
    private readonly sintetizador: Sintetizador,
    private readonly reloj: () => number,
  ) {}

  get hablando(): boolean {
    return this.hablandoAhora;
  }

  /** Cuándo terminó la última frase (−Infinity si todavía no habló). */
  get terminoEn(): number {
    return this.termino;
  }

  decir(texto: string, urgente: boolean): void {
    if (urgente) {
      this.callar();
      this.hablarYa(texto);
    } else if (this.hablandoAhora) {
      this.pendiente = texto;
    } else {
      this.hablarYa(texto);
    }
  }

  callar(): void {
    this.pendiente = null;
    this.generacion++;
    if (this.hablandoAhora) {
      this.hablandoAhora = false;
      this.termino = this.reloj();
    }
    this.sintetizador.callar();
  }

  private hablarYa(texto: string): void {
    const generacion = ++this.generacion;
    this.hablandoAhora = true;
    this.sintetizador.hablar(texto, () => {
      if (generacion !== this.generacion) return;
      this.hablandoAhora = false;
      this.termino = this.reloj();
      const siguiente = this.pendiente;
      this.pendiente = null;
      if (siguiente !== null) this.hablarYa(siguiente);
    });
  }
}

// ---------- Navegador ----------

const hayVoz = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

export function vocesDelNavegador(): SpeechSynthesisVoice[] {
  return hayVoz() ? speechSynthesis.getVoices() : [];
}

/**
 * Sintetizador con `speechSynthesis`. Guarda la frase que suena hasta que
 * termina (si no, Safari puede perder el aviso de fin) y tiene un tope de
 * tiempo por si ese aviso nunca llega. Sin voz local no dice nada.
 */
export function sintetizadorDelNavegador(config: () => { voz: SpeechSynthesisVoice | null; velocidad: number }): Sintetizador {
  const enCurso = new Set<SpeechSynthesisUtterance>();
  return {
    hablar(texto, alTerminar) {
      const { voz, velocidad } = config();
      if (!hayVoz() || !voz) {
        alTerminar();
        return;
      }
      const u = new SpeechSynthesisUtterance(texto);
      let avisado = false;
      const fin = () => {
        if (avisado) return;
        avisado = true;
        window.clearTimeout(tope);
        enCurso.delete(u);
        alTerminar();
      };
      const tope = window.setTimeout(fin, 1.5 * duracionEstimadaMs(texto, velocidad) + 1000);
      u.voice = voz;
      u.lang = voz.lang;
      u.rate = velocidad;
      u.onend = fin;
      u.onerror = fin;
      enCurso.add(u);
      speechSynthesis.speak(u);
    },
    callar() {
      if (hayVoz()) speechSynthesis.cancel();
    },
  };
}

/** Safari puede pedir un gesto antes de hablar: en el primer clic se dice " " sin volumen. */
export function desbloquearVoz(): void {
  if (!hayVoz()) return;
  const u = new SpeechSynthesisUtterance(' ');
  u.volume = 0;
  speechSynthesis.speak(u);
}
