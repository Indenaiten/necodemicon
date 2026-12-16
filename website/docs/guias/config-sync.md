---
title: Config sync
description: Compartir la configuración de neco con el equipo mediante una rama del repositorio de la aplicación.
---

# Config sync

Config sync guarda la configuración del equipo (`.necodemicon/`: manifiestos, recursos locales y memoria) en una **rama dedicada del repositorio de la aplicación**, por defecto `neco`. Cada persona la publica y la recibe con un par de comandos, sin mezclarla con el código.

## Cómo funciona

- `.necodemicon/` pasa a ser un **repositorio git propio** cuyo remoto es el repo de la aplicación, en la rama `neco`.
- `.necodemicon/cache/` queda ignorado. Si la raíz del proyecto también es un repo git, se añade `.necodemicon/` a su `.gitignore`.
- La rama y el modo se guardan en el manifiesto y en `.necodemicon/.git/config`, así los comandos funcionan aunque el manifiesto tenga marcas de conflicto.

## Configurar (primera vez)

```bash
neco sync setup https://github.com/org/app.git
neco sync setup git@github.com:org/app.git --branch ia-config --mode pull-request
```

- Si la rama **no existe** en el remoto: se hace **PUBLISH** de tu configuración local.
- Si **ya existe**: se hace **PULL** y la configuración del equipo sustituye a la local. Antes se guarda una copia en `.necodemicon/cache/pre-sync-<fecha>/`. Si el equipo usa otro modo, prevalece el del equipo.

## Modos

| Modo | Publicar hace… |
|---|---|
| `push` (por defecto) | commit y push directo a la rama. Se rechaza si el remoto va por delante: primero hay que integrar. |
| `pull-request` | push a una rama `necodemicon-update/<fecha>` y abre un PR con `gh pr create` si está disponible; si no, muestra el enlace para crearlo en GitHub. |

## Uso diario

```bash
neco sync                   # estado (hace fetch; --no-fetch para no usar la red)
neco sync pull              # trae los cambios del equipo (fast-forward)
neco sync diff              # tus cambios sin publicar
neco sync publish -m "Añade regla de logging"
```

## Estados

| Estado | Significado | Qué hacer |
|---|---|---|
| `IN SYNC` | Igual que el remoto | Nada |
| `AHEAD` | Tienes commits sin publicar | `neco sync publish` |
| `BEHIND` | El equipo publicó cambios | `neco sync pull` |
| `CAMBIOS LOCALES` | Ficheros modificados sin commit | `neco sync publish` |
| `DIVERGED` | Hay cambios en los dos lados | `neco sync resolve` |
| `CONFLICTO` | Un merge a medias con conflictos | Editar y `neco sync resolve --continue` |
| `SIN PUBLICAR` | Configurado, pero la rama aún no está en el remoto | `neco sync publish` |
| `SIN CONFIGURAR` | No hay sync | `neco sync setup <remoto>` |

## Resolver divergencias y conflictos

```bash
neco sync resolve                     # merge del remoto
neco sync resolve --strategy ours     # en conflicto, gana lo local
neco sync resolve --strategy theirs   # en conflicto, gana el remoto
```

Si el merge deja conflictos, edita los ficheros marcados (`<<<<<<<`, `=======`, `>>>>>>>`) y después:

```bash
neco sync resolve --continue          # comprueba que no quedan marcas y cierra el merge
neco sync resolve --abort             # o descarta el merge
neco sync publish
```

:::tip
Con el manifiesto en conflicto el resto de comandos de neco no pueden leerlo; los de `neco sync` sí funcionan.
:::

## Ramas guardadas de los repositorios

Cada repositorio del manifiesto puede tener una rama guardada (`ref`). `neco sync` compara esa rama con la que tiene el repo en tu runtime (*repository branch backup*). Si has cambiado de rama y quieres que el equipo la reciba:

```bash
neco sync save-branches
neco sync publish
```

Los repos heredados del root se actualizan en el manifiesto root.

## En la consola web

El botón **Config sync** de la cabecera muestra el estado (CHECKING → IN SYNC, DIVERGED…). Abre un panel con:

- formulario de configuración inicial;
- datos del remoto, rama, modo y commits por delante/detrás;
- cambios locales con su diff;
- editor de conflictos con **Continuar merge** y **Abortar**;
- tabla de ramas guardadas y **Update saved branches**;
- acciones **Fetch and fast-forward**, **Resolve conflicts** (con estrategia) y **Publish** / **Publish (PR)**.
