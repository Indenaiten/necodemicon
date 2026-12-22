---
title: Workspaces y repositorios
description: Varios contextos por proyecto y repositorios montados en el runtime.
---

# Workspaces y repositorios

## Workspaces

Un workspace es un contexto de trabajo con su propio runtime. Útil cuando un mismo proyecto tiene partes con necesidades distintas (frontend, backend, datos…).

```bash
neco workspace list
neco workspace create frontend
neco add rule react-conventions -w frontend
neco install -w frontend          # genera runtimes/frontend/
neco run claude -w frontend
```

El manifiesto del workspace (`.necodemicon/workspaces/frontend/manifest.yaml`) empieza así:

```yaml
extends: root
description: Workspace frontend
repos: []
skills: []
rules: []
```

Todo lo del root se hereda; lo que declares aquí se **suma** (combinado por nombre). En la consola web el workspace se elige en la cabecera y la URL cambia a `/workspace/<ws>`.

## Repositorios

Los repositorios se montan en `runtimes/<ws>/repos/<nombre>/`, así el asistente ve el código junto a su configuración.

```bash
neco repo add github:org/spa-checkout@main --depth 1
neco repo add https://git.empresa.com/api.git --ref develop --name api
neco repo add ../servicio-pagos --mode worktree --ref feature/x
neco repo list
neco repo changes spa-checkout
neco repo remove api
```

| Opción | Significado |
|---|---|
| origen | `github:org/repo[@ref]`, URL git (`…/x.git@ref`) o ruta a un repo local |
| `--ref` | Rama, tag o commit |
| `--mode clone` | Clon independiente (por defecto) |
| `--mode worktree` | `git worktree` de un repo local: comparte el historial con tu copia, sin clonar de nuevo |
| `--depth N` | Clon superficial |
| `--name` | Nombre de la carpeta en `repos/` |

`neco install` clona o crea los worktrees que falten (`--skip-repos` para saltar este paso).

## Apps nuevas dentro del proyecto

Si la parte nueva todavía no existe en ningún repositorio, créala en el propio proyecto. En la consola web, **Workspace → Nueva app** (o **Crear → App**) pregunta cómo empieza:

- **De un repositorio**: lo de arriba; se trae a `runtimes/<ws>/repos/`.
- **De una plantilla**: una app ya probada de tus marketplaces (las de `neco create`), con sus variables.
- **Vacía**: una carpeta con un `README.md`.

```bash
neco repo new web                                  # workspace/web, vacía
neco repo new "Panel admin" --folder packages/admin
neco repo new tienda --template web-astro --var puerto=4321
```

La app queda en su carpeta del proyecto (por defecto `workspace/<nombre>/`) con **su propio git** y un primer commit. Se añade al `.gitignore` del proyecto, para que el git del proyecto no la incluya, y se registra en el manifiesto como repositorio `mode: local`:

```yaml
repos:
  - { name: web, source: workspace/web, mode: local }
```

Desde ese momento es un repositorio más: sale en **Workspace** (con su git, README, CHANGELOG y TODOs; ver [Workspace](workspace.md)) y en **Documentación**, y los asistentes la tienen en sus instrucciones. Nunca se descarga de ningún sitio. Cuando le pongas un remoto (`git remote add origin …` dentro de su carpeta), *Mirar si hay novedades* también la consulta.

`neco repo list` y la página **Workspace** de la consola muestran tags (`WORKTREE`/`CLONE`, `FULL`/`DEPTH`), rama, commit, si hay cambios y los commits por delante/detrás del remoto. Desde la consola puedes hacer *fetch* de todos y abrir la vista de cambios con el diff de cada fichero.

:::tip[Guardar la rama de trabajo]
Si cambias de rama dentro de un repo del runtime, `neco sync save-branches` guarda la rama actual en el manifiesto para que el resto del equipo la reciba. Ver [Config sync](config-sync.md).
:::
