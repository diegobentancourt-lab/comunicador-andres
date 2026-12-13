---
name: revision-paciente
description: >-
  Checklist for any change to what the user sees or hears (screens, buttons,
  phrases, voice, dwell, calibration). Use when reviewing or verifying a UI
  change, when the reviewer or verifier role looks at a diff that touches
  index.html, src/estilos.css, src/main.ts or user-facing text, and before
  calling a phase done.
---

# Revisión para el paciente

The user (first, Andrés: aphasia and little movement after small strokes) understands everything, moves the eyes best, tires quickly and gets overwhelmed by stimulus. Review every user-facing change against this list. Report each item as OK, PROBLEM (with file:line and a concrete fix) or NOT CHECKED (with why).

## Stimulus

- [ ] No CSS animation, transition, blinking, auto-scroll or surprise sound was added.
- [ ] Colours stay soft; text contrast stays high. Only one highlighted target at a time.

## Targets

- [ ] At most 6 selectable targets on the screen.
- [ ] Each target is large (about a sixth of the screen or more) with clear space between targets.
- [ ] "Sí", "No" and the urgent phrases are reachable in one selection from this screen.

## Selection

- [ ] Selection only by dwell; the dwell time setting is respected.
- [ ] A cool-down follows each selection, so nothing fires twice.
- [ ] If the face is lost, selection stops and the screen says "No veo la cara".
- [ ] Pause still works and is easy to resume.

## Language and voice

- [ ] Text in rioplatense Spanish, short, with everyday words (plain clinical vocabulary is fine).
- [ ] Every selectable phrase is spoken; the spoken text matches what is shown.

## Fatigue

- [ ] The change does not add steps to reach a common phrase. Count selections before and after.
- [ ] Nothing asks for long, precise gazes (e.g. small targets near the screen edges).

## Old Mac

- [ ] Nothing newer than Safari 15 without a fallback (see the Stack brief).
- [ ] If tracking or rendering changed: fps measured on the 2016 Mac, ≥ 15. If not measured yet, say NOT CHECKED, never OK.

## Privacy

- [ ] No new network request apart from the MediaPipe library and model. No data leaves the device.
