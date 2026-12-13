// Ayudas chicas de DOM: buscar elementos y pantalla completa.
// Safari 15 puede tener la API de pantalla completa solo con prefijo `webkit`:
// se usan las dos variantes, también para el evento y el elemento actual.

export const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

interface DocumentoConPrefijo {
  webkitFullscreenElement?: Element | null;
}
interface ElementoConPrefijo {
  webkitRequestFullscreen?: () => void;
}

export function pantallaCompleta(): void {
  const raiz = document.documentElement as HTMLElement & ElementoConPrefijo;
  if (raiz.requestFullscreen) raiz.requestFullscreen().catch(() => undefined);
  else raiz.webkitRequestFullscreen?.();
}

export function enPantallaCompleta(): boolean {
  const d = document as Document & DocumentoConPrefijo;
  return Boolean(d.fullscreenElement ?? d.webkitFullscreenElement);
}

export function alCambiarPantallaCompleta(cb: () => void): void {
  document.addEventListener('fullscreenchange', cb);
  document.addEventListener('webkitfullscreenchange', cb);
}
