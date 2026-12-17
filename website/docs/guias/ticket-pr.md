---
title: Del ticket al PR
description: Rama por ticket, worktree opcional, PR con gh y ticket que avanza solo.
---

# Del ticket al PR

`neco work` no solo abre el asistente: deja el trabajo de cada ticket en **su propia rama** y lo lleva hasta el PR.

```bash
neco work TIEN-1                 # rama tien-1-<título> en los repos del ticket
neco work TIEN-1 --worktree      # la rama en una carpeta aparte: no toca tu copia de trabajo
neco work TIEN-1 --pr            # abre el PR al cerrar la sesión
neco work TIEN-1 --no-branch     # trabaja en la rama actual, como antes
```

## Qué repos

Los del campo **Repos** del ticket en el planner, buscados entre los repositorios del workspace (por nombre o URL). Si el ticket no tiene ninguno, se usa la raíz del proyecto si es un repo git.

## Rama o worktree

- **Rama** (por defecto): `git switch -c tien-1-<título>` en cada repo, o `git switch` si ya existe. Si tienes cambios sin guardar que lo impiden, Necodemicon te lo dice: guárdalos o usa `--worktree`.
- **Worktree** (`--worktree`): `git worktree add runtimes/<ws>/worktrees/TIEN-1/<repo>`. El asistente trabaja ahí, así que puedes tener varios tickets a la vez sin cambiar de rama. En el dashboard, la casilla «Worktree» recuerda tu elección.

La rama, la base y los repos se guardan en `.necodemicon/work/TIEN-1.json`; la siguiente sesión del mismo ticket reutiliza la rama.

## Abrir el PR

```bash
neco pr TIEN-1            # push + gh pr create
neco pr TIEN-1 --draft
```

Sube la rama de cada repo y abre el PR con el título del ticket y su descripción. Sin [GitHub CLI](https://cli.github.com) (o sin `gh auth login`), te da el **enlace para abrirlo** en el navegador. El enlace del PR se comenta en el ticket, y el ticket pasa a **En revisión**.

## Cuando se fusiona

```bash
neco pr status            # todos los tickets con rama
neco pr status TIEN-1
```

Consulta el estado de cada PR con `gh pr view`. Si todos los PRs del ticket están fusionados, el ticket pasa a **Hecho** y se quitan sus worktrees. El dashboard hace lo mismo con «Actualizar» en la tarjeta **Ramas y PRs** (sin sondeos en segundo plano).

`neco doctor` avisa de worktrees de tickets ya fusionados que siguen en disco.
