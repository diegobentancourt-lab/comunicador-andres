// «Editar botones» (en Preparación, solo para el cuidador; nunca con la mirada).
// Se elige pantalla y botón, se cambia el texto, lo que dice, la versión fuerte
// y el dibujo. La lógica está en tablero/personalizacion.ts; acá solo los
// controles. Todo texto del cuidador se escribe con textContent o value.

import { CLAVES, escribirJson, leerJson, type Almacen } from '../almacen';
import {
  aplicarPersonalizacion, celdasEditables, conCambio, esFija, leerPersonalizacion, PANTALLAS_EDITABLES, seDice,
  validarCambio, type PantallaEditable, type Personalizacion,
} from '../tablero/personalizacion';
import { PANTALLAS, type Opcion, type Vocabulario } from '../tablero/vocabulario';
import { $ } from './dom';

const TEXTOS_EDITOR_UI = {
  descanso: 'Descanso',
  cambiado: ' (cambiado)',
  figura: 'figura del cuerpo',
  fija: 'Este botón es fijo: el cambio vale en todas las pantallas.',
  noSeDice: 'Este botón no se dice: solo cambia el texto y el dibujo.',
  guardado: 'Guardado.',
  sinGuardar: 'Guardado hasta cerrar la página (este navegador no deja guardar).',
  deshecho: 'Este botón volvió a ser el original.',
  originales: 'Todos los botones volvieron a ser los originales.',
} as const;

export interface EditorBotones {
  /** El vocabulario con los cambios guardados. */
  readonly vocabulario: Vocabulario;
}

export function cargarPersonalizacion(a: Almacen): Personalizacion {
  return leerPersonalizacion(leerJson(a, CLAVES.botones));
}

export function crearEditorBotones(almacen: Almacen, alCambiar: (v: Vocabulario) => void): EditorBotones {
  let personalizacion = cargarPersonalizacion(almacen);
  let vocabulario = aplicarPersonalizacion(personalizacion);
  const sPantalla = $<HTMLSelectElement>('sEdPantalla');
  const sBoton = $<HTMLSelectElement>('sEdBoton');
  const iEtiqueta = $<HTMLInputElement>('iEdEtiqueta');
  const iFrase = $<HTMLInputElement>('iEdFrase');
  const iFuerte = $<HTMLInputElement>('iEdFuerte');
  const iIcono = $<HTMLInputElement>('iEdIcono');
  const nota = $('notaEditor');
  const estado = $('estadoEditor');

  const pantalla = () => sPantalla.value as PantallaEditable;
  /** La celda elegida: el botón original y el actual (con cambios). */
  function elegida(): { clave: string; original: Opcion; actual: Opcion } {
    const n = Number(sBoton.value) || 0;
    const { clave, opcion: original } = celdasEditables(pantalla())[n];
    return { clave, original, actual: celdasEditables(pantalla(), vocabulario)[n].opcion };
  }

  function llenarBotones(): void {
    const n = sBoton.value;
    sBoton.textContent = '';
    celdasEditables(pantalla(), vocabulario).forEach(({ clave, opcion }, i) => {
      const o = document.createElement('option');
      o.value = String(i);
      o.textContent = `${i + 1}. ${opcion.etiqueta}${clave in personalizacion ? TEXTOS_EDITOR_UI.cambiado : ''}`;
      sBoton.appendChild(o);
    });
    if (n && Number(n) < sBoton.options.length) sBoton.value = n;
  }

  function mostrarBoton(): void {
    const { actual } = elegida();
    const dice = seDice(actual);
    iEtiqueta.value = actual.etiqueta;
    iFrase.value = dice ? actual.frase ?? '' : '';
    iFuerte.value = dice ? actual.fuerte ?? '' : '';
    iFrase.disabled = !dice;
    iFuerte.disabled = !dice;
    iIcono.value = actual.icono ?? '';
    iIcono.placeholder = actual.cuerpo !== undefined ? TEXTOS_EDITOR_UI.figura : '';
    nota.textContent = [esFija(actual.id) ? TEXTOS_EDITOR_UI.fija : '', dice ? '' : TEXTOS_EDITOR_UI.noSeDice].filter(Boolean).join(' ');
  }

  function avisar(texto: string, malo = false): void {
    estado.textContent = texto;
    estado.classList.toggle('malo', malo);
  }

  function guardar(p: Personalizacion): void {
    personalizacion = p;
    escribirJson(almacen, CLAVES.botones, personalizacion);
    vocabulario = aplicarPersonalizacion(personalizacion);
    llenarBotones();
    mostrarBoton();
    alCambiar(vocabulario);
  }

  const guardadoTexto = () => (almacen.persistente ? TEXTOS_EDITOR_UI.guardado : TEXTOS_EDITOR_UI.sinGuardar);

  for (const id of PANTALLAS_EDITABLES) {
    const o = document.createElement('option');
    o.value = id;
    o.textContent = id === 'descanso' ? TEXTOS_EDITOR_UI.descanso : PANTALLAS[id].titulo;
    sPantalla.appendChild(o);
  }
  sPantalla.onchange = () => {
    sBoton.value = '0';
    llenarBotones();
    sBoton.value = '0';
    mostrarBoton();
    avisar('');
  };
  sBoton.onchange = () => {
    mostrarBoton();
    avisar('');
  };
  $('bEdGuardar').onclick = () => {
    const { clave, original } = elegida();
    const v = validarCambio(original, {
      etiqueta: iEtiqueta.value, frase: iFrase.value, fuerte: iFuerte.value, icono: iIcono.value,
    });
    if (v.errores.length) {
      avisar(v.errores.join(' · '), true);
      return;
    }
    guardar(conCambio(personalizacion, clave, v.cambio));
    avisar([guardadoTexto(), ...v.avisos].join(' · '), v.avisos.length > 0);
  };
  $('bEdDeshacer').onclick = () => {
    guardar(conCambio(personalizacion, elegida().clave, null));
    avisar(TEXTOS_EDITOR_UI.deshecho);
  };
  $('bEdOriginales').onclick = () => {
    guardar({});
    avisar(TEXTOS_EDITOR_UI.originales);
  };

  sPantalla.value = PANTALLAS_EDITABLES[0];
  llenarBotones();
  sBoton.value = '0';
  mostrarBoton();

  return {
    get vocabulario() {
      return vocabulario;
    },
  };
}
