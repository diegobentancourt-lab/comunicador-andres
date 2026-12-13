// Copiar texto al portapapeles con lo que haya: navigator.clipboard (con
// https o localhost), después execCommand('copy') (dist/index.html abierto con
// doble clic). Si nada anda, el texto queda seleccionado en `respaldo` para
// copiarlo a mano con Cmd+C.

/** true si quedó copiado; false si quedó seleccionado en `respaldo`. */
export async function copiarTexto(texto: string, respaldo: HTMLTextAreaElement): Promise<boolean> {
  respaldo.value = texto;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(texto);
      return true;
    }
  } catch {
    // Sigue con execCommand.
  }
  respaldo.hidden = false;
  respaldo.focus();
  respaldo.select();
  try {
    if (document.execCommand('copy')) {
      respaldo.hidden = true;
      return true;
    }
  } catch {
    // Queda seleccionado.
  }
  return false;
}
