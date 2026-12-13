# Comunicador por mirada

Herramienta para comunicarse con la mirada, pensada para personas que entienden todo pero no pueden hablar ni escribir. Empezó para Andrés, que después de varios ACV pequeños tiene afasia y perdió buena parte del movimiento; lo que mejor mueve son los ojos.

La webcam sigue los ojos, la persona elige un botón sosteniendo la mirada y la computadora dice la frase en voz alta, en español. Todo corre en la Mac, sin enviar imágenes ni datos a internet.

Tiene que funcionar en una MacBook Pro 2016 con macOS 12 Monterey (Safari o Firefox). Se desarrolla en una MacBook Air nueva.

## Probar la fase 0

```bash
npm ci
npm run dev     # abre una dirección local; probala en Safari y Firefox
npm run build   # genera dist/index.html, un solo archivo para llevar a la Mac vieja
```

1. "Encender cámara" y aceptar el permiso.
2. "Calibrar mirada": mirar cada punto azul sin mover la cabeza.
3. Mirar el punto sobre cada botón: la barra de diagnóstico muestra cuántos de los 5 se acertaron.
4. Mirar uno de los 9 botones y sostener la mirada hasta que se llene la barra.
5. Anotar lo que muestra la barra de diagnóstico (cuadros por segundo, precisión, voces).

"Usar mouse en vez de mirada" sirve para probar sin cámara. La barra espaciadora pausa. La tecla H oculta los controles para que los botones ocupen toda la pantalla.

## Para desarrollar

- Plan y fases: [`docs/plan-comunicador.md`](docs/plan-comunicador.md)
- Reglas para los agentes (Claude Code, Cursor, Codex): [`AGENTS.md`](AGENTS.md), instaladas desde [agentic_base](https://github.com/diegobentancourt-lab/agentic_base)
- Comandos: `npm test`, `npm run lint`, `npm run typecheck`, `npm run build`
