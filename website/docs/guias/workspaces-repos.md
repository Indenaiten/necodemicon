---
title: Workspaces y repositorios
description: Separar partes de un proyecto con su propia configuración, y añadir apps que ya existen o crear otras nuevas.
---

# Workspaces y repositorios

## Workspaces

Un workspace es un espacio dentro del proyecto con sus asistentes, sus recursos y sus apps. Siempre hay uno, **`main`**, y
para la mayoría de proyectos basta.

Crea otro cuando una parte necesite algo distinto. Por ejemplo, un `frontend` con las skills de React, para que quien
trabaje en el backend no las cargue en cada sesión.

```bash
neco workspace create frontend
neco add skill react-patterns -w frontend
neco install -w frontend
neco run claude -w frontend
```

En el dashboard se crean y se cambian desde arriba a la izquierda. Cada uno tiene su icono, y puedes ponerle otro o una
imagen en su menú, o en **Ajustes → Workspaces**.

### Qué hereda

Todo lo de `main`. Lo que declares en un workspace **se suma**, combinado por nombre:

```yaml title="manifest/workspaces/frontend/manifest.yaml"
extends: root          # el nombre interno de main
description: La web
repos:
  - { name: web, source: github:org/web }
skills: [react-patterns]
```

Cada uno genera su carpeta: `workspace/main/`, `workspace/frontend/`…

## Apps que ya existen

```bash
neco repo add github:org/web@develop
neco repo add https://git.empresa.com/api.git --name api --depth 1
neco repo add ../servicio-pagos --mode worktree --ref feature/x
```

La app se clona en `workspace/main/<nombre>/`. El asistente ve el código junto a su configuración.

| Opción | Significado |
|---|---|
| origen | `github:org/repo[@branch]`, una dirección de git o la carpeta de un repositorio |
| `--ref` | Branch, tag o commit |
| `--mode clone` | Un clon independiente (por defecto) |
| `--mode worktree` | Un `git worktree` de un repositorio local: comparte el historial, sin volver a clonar |
| `--depth N` | Solo los últimos N commits |
| `--name` | El nombre de su carpeta |

`neco install` clona las que falten. Con `--skip-repos` se salta ese paso.

## Apps nuevas

En el dashboard, **Workspace → Nueva app** pregunta cómo empieza: de un repositorio, de una plantilla o vacía. Desde la
terminal:

```bash
neco repo new web                               # vacía, con un README
neco repo new api --template api-node           # de una plantilla
neco repo new "Panel admin" --folder packages/admin
```

La app nace con **su propio git** y un primer commit, y queda registrada en el manifiesto:

```yaml
repos:
  - { name: web, source: workspace/main/web, mode: local }
```

Cuando le pongas un remoto, su dirección se apunta en el manifiesto y el resto del equipo podrá traerla.

## El día a día

```bash
neco repo list            # branch, commit, cambios y si están al día
neco repo changes web     # qué ficheros han cambiado
neco repo remove api      # deja de ser del proyecto; la carpeta no se borra
```

En el dashboard, cada app tiene su ficha en [Workspace](workspace.md), y todas sus branches juntas están en
[Git](git.md).
