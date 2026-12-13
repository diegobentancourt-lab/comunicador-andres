# Plan: comunicador por mirada

Estado al 2026-12-13. Copia de trabajo para los agentes también en `.agentic/plans/` (no se versiona).

## Objetivo

Una herramienta para comunicarse con la mirada. Nace para Andrés, que después de varios ACV pequeños tiene afasia y perdió buena parte del movimiento: entiende todo, pero no puede hablar ni escribir, y lo que mejor mueve son los ojos. Sirve para cualquier persona con dificultades parecidas.

La persona dice lo que necesita mirando la pantalla de una MacBook: elige con la mirada sostenida y la app lo dice en voz alta en español.

## Restricciones

- Corre en una MacBook Pro 2016 (Intel) con macOS 12 Monterey (a confirmar), en Safari o Firefox. Se desarrolla en una MacBook Air nueva.
- Webcam común: precisión baja, por eso pocos botones grandes.
- El usuario se cansa rápido y lo abruma el exceso de estímulos: interfaz calma, sin animaciones.
- Todo local: la imagen de la cámara y lo que la persona dice no salen de la Mac.

## Stack

Vite + TypeScript sin framework, MediaPipe Face Landmarker 0.10.21 (iris) con calibración propia de 9 puntos, selección por dwell, Web Speech API con voces de macOS, Vitest, ESLint. El build sale en un solo archivo `dist/index.html`. Detalle: `overlays/web-ts/AGENTS.stack.md`.

## Fases

| Fase | Qué incluye | Terminada cuando |
|------|-------------|------------------|
| 0. Prueba en las dos Macs | Página con cámara, calibración, 9 botones (3x3), dwell, voz y barra de diagnóstico | En la Mac vieja: ≥ 15 cuadros por segundo, voces en español disponibles, precisión que permita elegir entre 9 botones (aciertos 5/5 en la validación) |
| 1. Sí, no y urgencias | Pantalla principal con sí, no y frases urgentes siempre visibles; pausa y ajuste de dwell elegibles con la mirada; guardar calibración y ajustes | Responde sí/no y pide ayuda sin asistencia |
| 2. Categorías | Cuerpo, personas, necesidades, sentimientos, con vocabulario clínico; navegación de dos niveles como máximo | Llega a una frase común en 3 selecciones o menos |
| 3. Frases sugeridas | Elige 2 o 3 palabras clave y la app propone frases completas para confirmar; primero con plantillas locales | Arma frases nuevas que él confirma |

## Estado

| Fase | Estado | Notas |
|------|--------|-------|
| 0 | En curso | Primer prototipo con 6 botones funcionó. Ahora 9 botones y más precisión (rasgos más estables, filtro One Euro, calibración cuadrática, histéresis, se saltean parpadeos); falta probar en la Mac vieja |
| 1 | Pendiente | |
| 2 | Pendiente | |
| 3 | Pendiente | Decidir si se usa un modelo de lenguaje en línea (privacidad) |

## Ideas para fases siguientes (pedidas por Diego, sin implementar)

- Confirmar después de una frase: botones Sí / No, o un sí dicho por la persona o algún sonido (puede decir alguna palabra).
- Segundas opciones: "Tengo dolor" → dónde; "Llamen a la enfermera" → para qué; "Gracias" → "Te quiero mucho", "Gracias por ayudarme", etc.
- Intensificar mirando de nuevo: "Gracias" y otra vez "Gracias" → "Muchísimas gracias".

## Riesgos

- Safari 15 sin SIMD: MediaPipe usa la versión lenta. Si no llega a 15 cuadros por segundo, probar Firefox; si tampoco, bajar resolución de cámara o cambiar de enfoque.
- Luz de la habitación: la calibración necesita luz de frente.
- Cansancio en la calibración de 9 puntos: si es mucho, reducir a 5.

## Cómo probar la fase 0

- En la Air: `npm ci && npm run dev`, abrir la dirección local en Safari y en Firefox.
- En la Mac vieja: `npm run build`, copiar `dist/index.html` y abrirlo con doble clic en Firefox o Safari (necesita internet la primera vez para bajar MediaPipe).
- Anotar lo que muestra la barra de diagnóstico: navegador, SIMD, cuadros por segundo, ms por cuadro, precisión y voces.
