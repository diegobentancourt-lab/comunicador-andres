// Ayudas chicas de DOM: buscar elementos, pantalla completa, foco y guardado local.
// Safari 15 puede tener la API de pantalla completa solo con prefijo `webkit`:
// se usan las dos variantes, también para el evento y el elemento actual.

import type { Almacenamiento } from '../almacen';

export const $ = <T extends HTMLElement = HTMLElement>(id: string): T => document.getElementById(id) as T;

/** El localStorage del navegador, o null si no deja ni mirarlo (algunos navegadores tiran un error). */
export function almacenamientoLocal(): Almacenamiento | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** true si el elemento es un control (botón, casilla, lista, campo): ahí las teclas son del control. */
export function esControl(el: EventTarget | null): boolean {
  return el instanceof HTMLElement && (/^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(el.tagName) || el.isContentEditable);
}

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
