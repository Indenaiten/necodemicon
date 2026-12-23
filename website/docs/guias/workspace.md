---
title: Apps, changelogs, README y TODOs
description: Las apps del proyecto en un solo sitio, con su Git, su README, su CHANGELOG, sus TODOs y su documentación, y las convenciones que siguen por defecto.
---

# Workspace

La página **Workspace** del dashboard reúne el proyecto y todas sus apps (un backend, una web, una librería…). Se ven
en tarjetas o en lista, con buscador, filtros por estado y origen, y orden. Cada una tiene su ficha con cinco pestañas:

| Pestaña | Qué tiene |
|---|---|
| **Resumen** | El `README.md` de la app con índice lateral, búsqueda que resalta, secciones que se pliegan y botón de copiar en cada bloque de código. Al lado, la versión, la branch, el último commit y sus scripts para lanzarlos con un clic |
| **Changelog** | El `CHANGELOG.md` en línea de tiempo, con búsqueda, filtro por tipo de cambio y orden |
| **Git** | Cambios con diff y commit, historial, branches, remotos y stash. Para verlas todas a la vez está la página [Git](git.md) |
| **TODOs** | Lo que queda pendiente en el código de esa app |
| **Documentación** | Las documentaciones de la app y la que tenga relacionada |

En la barra lateral, debajo de **Workspace**, salen las apps con el número de cambios sin commit de cada una. La
flecha las pliega.

El menú de cada app (**⋯**) la abre en [VS Code](terminal.md#vs-code) (dentro del dashboard, en otra pestaña o en el de
escritorio), abre una terminal o su carpeta, y lleva a su repositorio en la web si lo tiene.

## Dónde están las apps

| Tipo | Carpeta | Git |
|---|---|---|
| App nueva (vacía o de una plantilla) | `workspace/<nombre>/` | El suyo propio; el del proyecto no la incluye |
| App de otro repositorio | `workspace/<nombre>/` | El del repositorio original |

**Nueva app** (o **Crear → App**) pregunta cómo empieza: de un repositorio, de una plantilla o vacía. Desde la
terminal:

```bash
neco repo new web                          # workspace/web, vacía
neco repo new tienda --template shop       # desde una plantilla
neco repo add github:org/api --name api    # una que ya existe en otro repositorio
```

¿Ya las tienes en una carpeta? `neco adopt` las trae todas de una vez. Las opciones de cada comando están en
[Apps y repositorios](workspaces-repos.md).

## CHANGELOG (Keep a Changelog 1.1.0)

Cada app puede llevar un `CHANGELOG.md` con el formato de [Keep a Changelog 1.1.0](https://keepachangelog.com/es-ES/1.1.0/).
La pestaña **Changelog** lo enseña así:

- Arriba, la última versión, cuántas hay, cuántos cambios esperan en `Unreleased` y si el formato es correcto.
- Cada versión en la línea de tiempo con su fecha y el tipo de salto según [SemVer](https://semver.org/lang/es/)
  (mayor, menor o parche), calculado con la versión anterior. Las retiradas (`[YANKED]`) salen tachadas.
- Los cambios agrupados por tipo: añadido, cambiado, obsoleto, eliminado, corregido y seguridad. Acepta los nombres
  en inglés (los del formato) y en español.
- Búsqueda en el texto y en las versiones, filtro por tipo (con cuántos hay de cada uno) y orden por fecha.
- Si algo no sigue el formato, lo avisa (sin dejar de enseñarlo) y dice qué es.

Si la app no tiene CHANGELOG, **Crear CHANGELOG.md** escribe uno vacío con la cabecera del formato.

## README

La pestaña **Resumen** abre el `README.md` (o `readme.md`, `README.markdown`…) de la app:

- **Índice** a la derecha con los títulos; marca dónde estás al bajar.
- **Buscar** resalta lo que escribes y dice cuántas veces sale. Con *Solo las secciones que lo tienen*, oculta las demás.
- Haz clic en un título para **plegar** su sección; *Plegar todo* deja solo los títulos principales.
- Cada bloque de código tiene un botón **Copiar**.
- Las imágenes relativas se ven (se sirven desde la carpeta de la app) y los enlaces a otros ficheros los abren en el editor.

## TODOs

La página **TODOs** (y la pestaña de cada app) busca en el código los comentarios `TODO`, `FIXME`, `BUG`, `HACK`,
`XXX` y `NOTE`, con autor opcional: `// TODO(ana): validar el código postal`. Solo cuentan dentro de un comentario
(`//`, `#`, `/*`, `*`, `<!--`, `--`, `;`), así que una variable llamada `TODO` no aparece.

- Recuadros por tipo que filtran al pulsarlos, búsqueda en el texto, el fichero o el autor, filtro por app y orden
  por fichero, tipo o autor.
- Clic en un TODO: se abre el fichero **en su línea**, en el VS Code del dashboard o en el de escritorio (lo eliges en
  *Dónde se abren*).
- **Copiar** deja la referencia lista para la IA (`workspace/web/src/app.js:8 FIXME(ana): …`); *Copiar todas* copia las de
  la lista filtrada para pedirle que las resuelva de una vez.

Usa `git grep` en las apps con git (rápido y respeta el `.gitignore`) y, en las demás, recorre la carpeta saltándose
`node_modules`, `dist`, `build` y similares.

## Documentación de una app

La pestaña **Documentación** muestra las documentaciones que hay dentro de la carpeta de la app y deja **relacionar**
una del proyecto con ella. La relación se guarda en el manifiesto (campo `docs` del repositorio) y los asistentes la
tienen en cuenta cuando trabajan en esa app.

```yaml
repos:
  - { name: web, source: workspace/web, mode: local, docs: docs/web }
```

## Convenciones por defecto

Los proyectos nuevos traen cuatro reglas del marketplace `builtin`, que los asistentes leen en sus instrucciones:

| Regla | Qué pide |
|---|---|
| `conventional-commits` | Commits con [Conventional Commits 1.0.0](https://www.conventionalcommits.org/es/v1.0.0/): `feat(TIEN-12): …`, `fix: …` |
| `conventional-branch` | Branches con [Conventional Branch](https://conventionalbranch.org/): `feature/…`, `bugfix/…`, `hotfix/…`, `release/…`, `chore/…` |
| `keep-a-changelog` | Apuntar los cambios en `CHANGELOG.md` con [Keep a Changelog 1.1.0](https://keepachangelog.com/es-ES/1.1.0/) |
| `semver` | Versiones con [SemVer 2.0.0](https://semver.org/lang/es/) y etiquetas `v1.2.0` |

Las branches que crea `neco work` también siguen Conventional Branch: `feature/tien-12-pantalla-de-pago`, y
`bugfix/tien-7-…` si el ticket es un bug. Una branch ya creada para un ticket se reutiliza con su nombre.

Para quitar una convención, quita la regla en **Recursos → Reglas** o con `neco remove rule <nombre>`. Los proyectos que ya
existían no cambian: añádelas con `neco add rule conventional-commits` (y las demás) si las quieres.
