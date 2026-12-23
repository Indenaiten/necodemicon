---
name: cli-ux
description: Diseña herramientas de línea de comandos agradables - argumentos, ayuda, salida, errores, códigos de salida y modo no interactivo.
---
# UX de herramientas CLI

1. **Estructura** `herramienta <verbo> [objeto] [opciones]`; verbos consistentes (`list`, `add`, `remove`, `show`).
2. **Ayuda** con `-h/--help` en cada subcomando, con ejemplos reales. Sin argumentos, muestra ayuda breve, no un error.
3. **Salida**: legible para personas por defecto y `--json` estable para máquinas. Colores solo si la salida es una terminal y no hay `NO_COLOR`.
4. **Errores** que digan qué pasó y cómo arreglarlo (`No existe X. Créalo con …`), en stderr y sin traza salvo con `--verbose`.
5. **Códigos de salida**: 0 bien, 1 error, 2 uso incorrecto.
6. **Seguridad**: confirma lo destructivo (`--yes` para saltarlo); ofrece `--dry-run`.
7. **No interactivo**: nunca bloquees esperando entrada si stdin no es una terminal; todo lo que se pregunta se puede pasar por opción o variable.
8. **Rapidez**: arranca rápido; lo lento, con progreso.
