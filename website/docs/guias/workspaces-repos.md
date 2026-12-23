---
title: Apps y repositorios
description: Convertir el código que ya tienes en un proyecto, y añadir apps que están en otro repositorio o crear otras nuevas.
---

# Apps y repositorios

Un proyecto tiene **un workspace**, la carpeta `workspace/`, y en él todas sus apps: la web, la API, una librería… Cada una
está en su carpeta, con **su propio git**, y los asistentes las ven todas a la vez.

```text
tienda/
└─ workspace/
   ├─ web/       un repositorio
   ├─ api/       otro
   └─ AGENTS.md, .claude/, opencode.json…    lo que leen los asistentes
```

## Con el código que ya tienes

`neco adopt` crea un proyecto de Necodemicon con lo que haya en una carpeta. Entra en ella y ejecútalo:

```bash
cd D:/develop/tienda
neco adopt
```

```
He encontrado 2 proyectos en D:\develop\tienda: serán las apps de uno de Necodemicon
  api                  api → workspace/api  git github.com/org/api · Java, Spring Boot
  web                  web → workspace/web  git github.com/org/web · TypeScript, React
  Lo demás que haya en la carpeta no se toca. Con --keep, las apps tampoco se mueven
```

Antes de hacer nada, enseña lo que ha encontrado y pregunta. Qué hace depende de la carpeta:

| Si la carpeta… | Qué hace |
|---|---|
| Tiene **varios proyectos** dentro | Cada uno pasa a ser una app |
| **Es un proyecto** | Ese es la app: su código pasa a `workspace/<nombre>` y la carpeta queda como la del proyecto de Necodemicon |
| **Ya es de Necodemicon** | Añade los proyectos que haya en ella y todavía no estén |

Las carpetas se mueven con su git, su historial y sus cambios sin commit. Si algo falla a medias, vuelve todo a su sitio.
Un monorepo es una sola app.

| Opción | Para |
|---|---|
| `[carpeta]` | Otra carpeta, sin entrar en ella |
| `--only web,api` | Solo esos |
| `--keep` | No mover nada: las apps se usan desde donde están |
| `--name "Tienda"` | El nombre del proyecto (por defecto, el de la carpeta) |
| `--assistants opencode,codex` | Qué [asistentes](asistentes.md) usa |
| `--dry-run` | Ver lo que haría, sin hacerlo |
| `--yes` | Sin preguntar |

En el dashboard es **Nuevo proyecto → Con código que ya tengo**: al elegir la carpeta, enseña los proyectos que tiene.

:::tip[Antes de moverlas]
Cierra los editores y las terminales que tengan abiertas esas carpetas: Windows no deja mover una carpeta en uso.
:::

## Apps de otro repositorio

```bash
neco repo add github:org/web@develop
neco repo add https://git.empresa.com/api.git --name api --depth 1
neco repo add ../servicio-pagos --mode worktree --ref feature/x
```

Se clona en `workspace/<nombre>/` y queda apuntada en el manifiesto, así que el resto del equipo también la tendrá.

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

La app nace con su git y un primer commit, y queda registrada en el manifiesto:

```yaml
repos:
  - { name: web, source: workspace/web, mode: local }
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

## Si tu proyecto tenía varios workspaces

Las versiones anteriores permitían tener varios en un proyecto, y las apps estaban en `workspace/main/`. Ahora hay uno solo.
Al abrir un proyecto así, **Salud** ofrece actualizarlo; desde la terminal, `neco migrate` (`--dry-run` enseña antes lo que
hará). Todas las apps acaban en `workspace/`, con su git, y lo que tuviera cada workspace se junta en el manifiesto.
