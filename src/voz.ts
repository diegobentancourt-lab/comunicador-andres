// Voz en español con las voces instaladas en macOS (funcionan sin internet).

const PREFERENCIA = ['es-AR', 'es-UY', 'es-419', 'es-MX', 'es-US', 'es-ES'];

export function vocesEnEspanol(): SpeechSynthesisVoice[] {
  if (!('speechSynthesis' in window)) return [];
  const rango = (v: SpeechSynthesisVoice) => {
    const i = PREFERENCIA.indexOf(v.lang);
    return i < 0 ? 99 : i;
  };
  return speechSynthesis
    .getVoices()
    .filter((v) => /^es/i.test(v.lang))
    .sort((a, b) => rango(a) - rango(b));
}

export function decir(frase: string, voz?: SpeechSynthesisVoice): void {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(frase);
  if (voz) {
    u.voice = voz;
    u.lang = voz.lang;
  } else {
    u.lang = 'es-AR';
  }
  u.rate = 0.9;
  speechSynthesis.speak(u);
}
