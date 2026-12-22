---
title: Git
description: Todas las branches de todos los repositorios del proyecto en una página, y commit, merge, rebase y stash sin salir del dashboard.
---

# Git

Un proyecto tiene varios repositorios: cada app, la raíz, el manifiesto, el planner, el notebook, Pocket, el catálogo y la
memoria. La página **Git** los reúne.

![Las branches de todos los repositorios](/img/guias/git.webp)

## Branches

Todas las branches de todos los repositorios en una lista, con su último commit, quién lo hizo y en qué estado están. Se
buscan por branch, repositorio, commit o persona, se filtran y se ordenan.

| Etiqueta | Significa |
|---|---|
| **actual** | En la que está ahora ese repositorio |
| **sin push** | Tiene commits que no están en el remoto |
| **merge hecho** | Sus commits ya están en la actual: se puede borrar |
| **en conflicto** | Un merge o un rebase a medias |

En el menú de cada una: checkout, nueva branch desde aquí, merge, rebase, cambiarle el nombre, verla en el remoto,
abrir una pull request y borrarla.

Arriba, lo que se hace en varios a la vez:

- **Fetch**, **Pull** y **Push** en todos los que lo necesitan. El push enseña antes qué se va a subir.
- **Crear una branch en varios**: la misma en la web y en la API.
- **Limpiar**: borra de este ordenador las que ya tienen el merge hecho. No se pierde ningún commit.

## Repositorios

La otra pestaña enseña cada repositorio con sus cambios y si está por delante o por detrás. Ábrelo para trabajar en él:

- **Cambios**: el diff de cada fichero, stage y unstage, el commit (`Ctrl+Intro`) y añadir al último.
- **Historial**: los commits con su grafo. En el menú de cada uno: cherry-pick, revert, cambiar el mensaje, squash y
  reset.
- **Branches** y **Remotos**, con fork de GitHub incluido.
- **Stash**: guarda los cambios a medias y recupéralos después.

Son las mismas pestañas de la ficha de cada app en [Workspace](workspace.md).

### Conflictos

Cuando un merge o un rebase choca, la página enseña los ficheros en conflicto. En cada uno puedes quedarte con tu versión,
con la otra, o abrirlo en el editor y marcarlo como arreglado. **Cancelar** lo deja todo como estaba.

:::note[Lo que no se deshace, avisa]
Descartar cambios, un reset que tira commits o un force push piden confirmación y dicen qué se pierde. El force push es
siempre `--force-with-lease`: si alguien ha subido algo que no tienes, git lo impide.
:::

## Desde la terminal

```bash
neco git                    # cómo está cada repositorio
neco git fetch              # en todos los que tienen remoto
neco git pull web api       # solo en esos
neco git push
```

```
  project          main          al día  .
  web              feature/pago  2 sin push · 1 para pull  workspace/main/web
  api              develop       3 sin commit  workspace/main/api
  planner          main          sin remoto  planner
```

Para conectar el planner, las notas o el catálogo a un repositorio, mira
[Compartir el proyecto](config-sync.md#lo-demás-planner-notas-sitios-catálogo-y-memoria).

## Que no se cuele un secreto

Los proyectos nuevos revisan cada commit y lo frenan si lleva una clave. Ver
[Secretos](secretos.md#que-no-lleguen-a-git).
