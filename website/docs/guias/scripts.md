---
title: Scripts
description: Los comandos de cada app del proyecto (package.json, Makefile, justfile, Taskfile…) y los tuyos, para lanzarlos con un clic en una terminal integrada, con los secretos si hacen falta.
---

# Scripts

La página **Scripts** (grupo Operación) reúne los comandos que ya tiene tu proyecto, sin configurar nada, y los lanza en
una **terminal integrada**: ves lo que hacen y los paras con `Ctrl+C`, como cualquier otro.

## De dónde salen

De la raíz del proyecto y de cada app del [workspace](workspace.md):

| Fichero | Se lanza con |
| --- | --- |
| `package.json` (`scripts`) | El gestor del proyecto: el de `packageManager` o el de su fichero de bloqueo (pnpm, Yarn, Bun o npm) |
| `Makefile` | `make`; la descripción es el comentario `## …` del objetivo |
| `justfile` | `just`; la descripción es el comentario de encima |
| `Taskfile.yml` | `task`, sin las tareas internas |
| `composer.json`, `deno.json` | `composer run-script` y `deno task` |
| Carpeta `scripts/` | `.sh`, `.ps1`, `.js`, `.mjs`, `.ts` y `.py`; la descripción es su primer comentario |
| `Cargo.toml`, `go.mod`, `pom.xml`, `build.gradle` | Los comandos de siempre, solo si la app no trae ninguno de los de arriba |

Los ganchos de npm (`postinstall`, `prebuild`…) no salen: no se lanzan a mano.

## Lanzarlos

- **Lanzar** abre una terminal en la carpeta de la app con el comando escrito y en marcha.
- **⋯ → Lanzar con secretos** le pasa los [secretos](secretos.md) del proyecto como variables de entorno, sin escribirlos
  en la terminal ni en un `.env`.
- **⋯ → Fijar arriba** lo deja en *Fijados* (en este navegador).
- Los que parecen publicar algo (`deploy`, `release`, `publish`) piden confirmación.
- La etiqueta **sin parar** avisa de los que no terminan solos (`dev`, `watch`…).

## Los del proyecto

**Nuevo script** guarda un comando con su nombre, su carpeta y, si quieres, siempre con secretos. Van en el manifiesto del
proyecto, así que los ve todo el equipo:

```yaml title="manifest/manifest.yaml"
scripts:
  - name: Arrancar todo
    command: docker compose up -d && pnpm dev
    dir: workspace/main/web
    description: Base de datos y web
    secrets: true
```

## Desde la terminal

```bash
neco scripts                              # todos, por app
neco scripts run dev --app web            # en esta terminal, en la carpeta de la app
neco scripts run "Arrancar todo" --secrets
```

`neco scripts run` devuelve el código de salida del comando, así que sirve también en CI.
