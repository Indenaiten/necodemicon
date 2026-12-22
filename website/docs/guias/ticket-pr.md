---
title: Del ticket a la pull request
description: Una branch por ticket, en su carpeta aparte si quieres, la pull request abierta sola y el ticket que avanza con ella.
---

# Del ticket a la pull request

`neco work`, o **Trabajar con IA** en un ticket, no solo abre el asistente: deja el trabajo en **su propia branch** y lo lleva hasta la pull request.

```bash
neco work TIEN-1                 # branch feature/tien-1-<título> en los repos del ticket
neco work TIEN-1 --worktree      # en una carpeta aparte: no toca lo que tengas a medias
neco work TIEN-1 --pr            # abre la pull request al cerrar la sesión
neco work TIEN-1 --no-branch     # trabaja en la branch actual
```

## En qué repositorios

Los del campo **Repos** del ticket, buscados entre las apps del workspace. Si no tiene ninguno, la raíz del proyecto, si tiene git.

## Branch o worktree

- **Branch** (por defecto): la crea en cada repo o cambia a ella si ya existe. Sigue [Conventional Branch](https://conventionalbranch.org/): `feature/tien-1-…`, o `bugfix/tien-7-…` si el ticket es un bug. Si tienes cambios que lo impiden, te lo dice: haz commit o stash, o usa un worktree.
- **Worktree**: la branch se abre en `workspace/main/worktrees/TIEN-1/<repo>` y el asistente trabaja ahí. Así puedes tener varios tickets a la vez, cada uno con su IA.

La siguiente sesión del mismo ticket sigue en la misma branch.

## Abrir la pull request

```bash
neco pr TIEN-1            # push y abre la pull request
neco pr TIEN-1 --draft
```

Hace push de la branch de cada repo y abre la pull request con el título y la descripción del ticket. Usa [GitHub CLI](https://cli.github.com); sin él, te da el **enlace para abrirla** en el navegador. El enlace se comenta en el ticket, que pasa a **En revisión**.

Para una branch que no es de un ticket, la página [Git](git.md) tiene **Abrir una pull request** en el menú de cada una.

## Cuando se hace el merge

```bash
neco pr status            # todos los tickets con branch
neco pr status TIEN-1
```

Si todas las pull requests del ticket tienen el merge hecho, el ticket pasa a **Hecho** y se quitan sus worktrees. En el dashboard es **Actividad → Pull requests → Consultar en GitHub**; no se pregunta a GitHub en segundo plano.

`neco doctor` avisa de los worktrees que se quedaron en el disco.

## Antes de pedir el merge

Una [revisión con IA](revision.md) de la branch, con el resultado comentado en la propia pull request:

```bash
neco review TIEN-1 --comment-pr
```
