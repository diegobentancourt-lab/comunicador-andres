// Pantalla de Preparación (para el cuidador): cámara, mirada, ajustes y diagnóstico.
// Une los controles con los Ajustes: cada cambio se valida, se guarda y se avisa
// a main.ts. Los botones solo llaman a lo que pasa main.ts: acá no hay cámara,
// mirada ni voz. "Probar con el mouse" no se guarda: es de esta sesión (si
// quedara prendido, la mirada no andaría al día siguiente).

import { guardarAjustes, validarAjustes, type Ajustes } from '../ajustes';
import type { Almacen } from '../almacen';
import { elegirVoz, type VozBasica } from '../voz';
import { $ } from './dom';

const TEXTOS_PREPARACION = {
  guardado: 'Los ajustes se guardan en esta computadora.',
  sinGuardar: 'Este navegador no deja guardar: los ajustes duran hasta cerrar la página.',
  faltaParaEmpezar: 'Primero encendé la cámara y calibrá (o elegí «Probar con el mouse»)',
  sinCalibrar: 'Sin calibrar',
} as const;

export interface EventosPreparacion {
  /** Cambió un ajuste (ya quedó guardado). */
  alCambiarAjustes(ajustes: Ajustes): void;
  alEncenderCamara(): void;
  alCalibrar(): void;
  alRecentrar(): void;
  alMedir(): void;
  alCopiarDiagnostico(): void;
  alCambiarMouse(conMouse: boolean): void;
  alProbarVoz(): void;
  alEmpezar(): void;
}

export interface Preparacion {
  /** Los ajustes actuales, ya validados. */
  readonly ajustes: Ajustes;
  /** "Probar con el mouse (sin cámara)": es de esta sesión. */
  readonly conMouse: boolean;
  /** Llena la lista con las voces locales; queda elegida la guardada (o la primera). */
  mostrarVoces(locales: readonly VozBasica[]): void;
  habilitarCamara(si: boolean): void;
  // Bloque "2. Mirada".
  habilitarCalibrar(si: boolean): void;
  /** Recentrar y medir: con cámara y modelo. */
  habilitarRecentrarYMedir(si: boolean): void;
  estadoCalibracion(texto: string, malo?: boolean): void;
  /** «Las últimas selecciones quedaron corridas…» (vacío: nada). */
  sugerencia(texto: string): void;
  /** El mapa de 3×3 con «bien», «justo» o «mal», sus líneas y la recomendación. */
  mostrarMapa(celdas: readonly (string | null)[], lineas: readonly string[], recomendacion: string): void;
  /** «Copiado ✓», o el texto seleccionado para copiar a mano. */
  estadoCopia(texto: string): void;
  /** Muestra (o borra) el aviso de que para empezar falta la cámara y la calibración. */
  avisarQueFalta(falta: boolean): void;
  /**
   * El video va en la vista previa (Preparación) o afuera, detrás del tablero
   * (uso y calibración). Nunca con display:none: Safari puede dejar de dar cuadros.
   */
  ubicarVideo(enVistaPrevia: boolean): void;
}

/** 1500 → "1,5 s". */
const segundos = (ms: number) => `${decimal(ms / 1000)} s`;
/** 0.95 → "0,95". */
const decimal = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');
const milisegundos = (el: HTMLInputElement) => Math.round(Number(el.value) * 1000);

export function crearPreparacion(almacen: Almacen, inicial: Ajustes, eventos: EventosPreparacion): Preparacion {
  let ajustes = validarAjustes(inicial);
  const rDwell = $<HTMLInputElement>('rDwell');
  const rEspera = $<HTMLInputElement>('rEspera');
  const rVelocidad = $<HTMLInputElement>('rVelocidad');
  const sConfirmacion = $<HTMLSelectElement>('sConfirmacion');
  const sGenero = $<HTMLSelectElement>('sGenero');
  const sVoz = $<HTMLSelectElement>('sVoz');
  const cReforzar = $<HTMLInputElement>('cReforzar');
  const cPunto = $<HTMLInputElement>('cPunto');
  const cVideo = $<HTMLInputElement>('cVideo');
  const cMouse = $<HTMLInputElement>('cMouse');
  const cPasoAPaso = $<HTMLInputElement>('cPasoAPaso');
  const cCorreccion = $<HTMLInputElement>('cCorreccion');
  const sTablero = $<HTMLSelectElement>('sTablero');
  const sSuavizado = $<HTMLSelectElement>('sSuavizado');
  const sDwell = $<HTMLSelectElement>('sDwell');
  const bRecentrar = $<HTMLButtonElement>('bRecentrar');
  const bMedir = $<HTMLButtonElement>('bMedir');
  const bCamara = $<HTMLButtonElement>('bCamara');
  const bCalibrar = $<HTMLButtonElement>('bCalibrar');
  const video = $<HTMLVideoElement>('video');
  const vistaPrevia = $('vistaPrevia');

  /** Escribe los ajustes en los controles (`controles`: solo al abrir) y los valores de los deslizadores. */
  function mostrarAjustes(controles: boolean): void {
    if (controles) {
      rDwell.value = String(ajustes.tiempoMiradaMs / 1000);
      rEspera.value = String(ajustes.esperaMs / 1000);
      rVelocidad.value = String(ajustes.velocidadVoz);
      sConfirmacion.value = ajustes.confirmacion;
      sGenero.value = ajustes.genero;
      cReforzar.checked = ajustes.reforzar;
      cPunto.checked = ajustes.mostrarPunto;
      cVideo.checked = ajustes.mostrarCamara;
      cPasoAPaso.checked = ajustes.pasoAPaso;
      cCorreccion.checked = ajustes.correccionAuto;
      sTablero.value = ajustes.tablero;
      sSuavizado.value = ajustes.suavizado;
      sDwell.value = ajustes.dwell;
    }
    $('tDwell').textContent = segundos(ajustes.tiempoMiradaMs);
    $('tEspera').textContent = segundos(ajustes.esperaMs);
    $('tVelocidad').textContent = decimal(ajustes.velocidadVoz);
    // Se mira en cada cambio: el navegador puede dejar de guardar en el medio (sin espacio).
    $('estadoGuardado').textContent = almacen.persistente ? TEXTOS_PREPARACION.guardado : TEXTOS_PREPARACION.sinGuardar;
  }

  /** Un control cambió: se valida, se guarda y se avisa. */
  function cambiar(campo: keyof Ajustes, valor: unknown): void {
    ajustes = validarAjustes({ ...ajustes, [campo]: valor });
    guardarAjustes(almacen, ajustes);
    mostrarAjustes(false);
    eventos.alCambiarAjustes(ajustes);
  }

  rDwell.oninput = () => cambiar('tiempoMiradaMs', milisegundos(rDwell));
  rEspera.oninput = () => cambiar('esperaMs', milisegundos(rEspera));
  rVelocidad.oninput = () => cambiar('velocidadVoz', Number(rVelocidad.value));
  sConfirmacion.onchange = () => cambiar('confirmacion', sConfirmacion.value);
  sGenero.onchange = () => cambiar('genero', sGenero.value);
  sVoz.onchange = () => cambiar('vozUri', sVoz.value);
  cReforzar.onchange = () => cambiar('reforzar', cReforzar.checked);
  cPunto.onchange = () => cambiar('mostrarPunto', cPunto.checked);
  cVideo.onchange = () => cambiar('mostrarCamara', cVideo.checked);
  cPasoAPaso.onchange = () => cambiar('pasoAPaso', cPasoAPaso.checked);
  cCorreccion.onchange = () => cambiar('correccionAuto', cCorreccion.checked);
  sTablero.onchange = () => cambiar('tablero', sTablero.value);
  sSuavizado.onchange = () => cambiar('suavizado', sSuavizado.value);
  sDwell.onchange = () => cambiar('dwell', sDwell.value);
  cMouse.onchange = () => eventos.alCambiarMouse(cMouse.checked);
  bRecentrar.onclick = () => eventos.alRecentrar();
  bMedir.onclick = () => eventos.alMedir();
  $('bCopiar').onclick = () => eventos.alCopiarDiagnostico();
  bCamara.onclick = () => eventos.alEncenderCamara();
  bCalibrar.onclick = () => eventos.alCalibrar();
  $('bVoz').onclick = () => eventos.alProbarVoz();
  $('bEmpezar').onclick = () => eventos.alEmpezar();

  // Firefox recuerda el estado de los controles al recargar: se escribe todo de nuevo.
  cMouse.checked = false;
  bCamara.disabled = false;
  bCalibrar.disabled = true;
  bRecentrar.disabled = true;
  bMedir.disabled = true;
  mostrarAjustes(true);

  const preparacion: Preparacion = {
    get ajustes() {
      return ajustes;
    },
    get conMouse() {
      return cMouse.checked;
    },

    mostrarVoces(locales) {
      sVoz.textContent = '';
      for (const v of locales) {
        const o = document.createElement('option');
        o.value = v.voiceURI;
        o.textContent = `${v.name} (${v.lang})`;
        sVoz.appendChild(o);
      }
      // La guardada se respeta aunque todavía no esté en la lista (las voces llegan tarde).
      const elegida = elegirVoz(locales, ajustes.vozUri);
      if (elegida) sVoz.value = elegida.voiceURI;
      sVoz.disabled = locales.length === 0;
    },

    habilitarCamara(si) {
      bCamara.disabled = !si;
    },

    habilitarCalibrar(si) {
      bCalibrar.disabled = !si;
    },

    habilitarRecentrarYMedir(si) {
      bRecentrar.disabled = !si;
      bMedir.disabled = !si;
    },

    sugerencia(texto) {
      $('sugerencia').textContent = texto;
    },

    mostrarMapa(celdas, lineas, recomendacion) {
      const tabla = $('mapaPrecision');
      tabla.textContent = '';
      for (let f = 0; f < 3; f++) {
        const fila = document.createElement('tr');
        for (let c = 0; c < 3; c++) {
          const v = celdas[f * 3 + c] ?? null;
          const td = document.createElement('td');
          td.textContent = v ?? '—';
          if (v) td.className = v;
          fila.appendChild(td);
        }
        tabla.appendChild(fila);
      }
      $('textoMapa').textContent = lineas.join(' · ');
      $('recomendacion').textContent = recomendacion;
    },

    estadoCopia(texto) {
      $('estadoCopia').textContent = texto;
    },

    estadoCalibracion(texto, malo = false) {
      const el = $('estadoCalibracion');
      el.textContent = texto;
      el.classList.toggle('malo', malo);
    },

    avisarQueFalta(falta) {
      $('avisoEmpezar').textContent = falta ? TEXTOS_PREPARACION.faltaParaEmpezar : '';
    },

    ubicarVideo(enVistaPrevia) {
      const destino = enVistaPrevia ? vistaPrevia : document.body;
      if (video.parentElement === destino) return;
      if (enVistaPrevia) vistaPrevia.insertBefore(video, vistaPrevia.firstChild);
      else document.body.appendChild(video);
      // Moverlo no lo pausa (vuelve al documento enseguida), pero por las dudas:
      // sin cuadros nuevos la mirada se cortaría.
      if (video.srcObject && video.paused) video.play().catch(() => undefined);
    },
  };
  preparacion.estadoCalibracion(TEXTOS_PREPARACION.sinCalibrar);
  return preparacion;
}
