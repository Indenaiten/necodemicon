---
title: Compartir el proyecto
description: Publicar el manifiesto en su propio repositorio para que todo el equipo tenga los mismos agentes, reglas y servicios, y pueda recrear el proyecto.
---

# Compartir el proyecto

Un proyecto no es un repositorio: son varios. El código de cada app tiene el suyo, y también el planner, las notas o la
memoria. El **manifiesto** es el que los une: dice de dónde sale cada uno, y con él se
[monta todo](invocar.md#traer-un-proyecto-que-ya-existe) en otro ordenador.

Todo esto está en **Ajustes → Compartir**.

## Publicar el manifiesto

`manifest/` es un repositorio git aparte del código. Así, un proyecto que clona dentro otros repositorios no los mezcla
con su configuración.

```bash
neco sync setup git@github.com:org/tienda-manifest.git
neco sync setup org/tienda-manifest --mode pull-request
```

- Si ese repositorio está **vacío**, se publica el tuyo.
- Si **ya tiene** un manifiesto, se descarga y sustituye al tuyo. Antes se guarda una copia de lo que tenías.

Desde el dashboard, el botón **Publicar** puede además crear el repositorio, privado, con tu cuenta de GitHub CLI.

| Modo | Al publicar |
|---|---|
| `push` (por defecto) | Commit y push directo a la branch. Si el remoto va por delante, primero hay que integrar |
| `pull-request` | Push a una branch aparte y abre una pull request, para que alguien la revise |

## El día a día

```bash
neco sync                              # cómo está
neco sync pull                         # recibe lo del equipo
neco sync diff                         # lo tuyo sin publicar
neco sync publish -m "Regla de logging"
```

| Estado | Qué significa | Qué hacer |
|---|---|---|
| `IN SYNC` | Igual que el remoto | Nada |
| `AHEAD` · `CAMBIOS LOCALES` | Tienes cosas sin publicar | `neco sync publish` |
| `BEHIND` | El equipo ha publicado cambios | `neco sync pull` |
| `DIVERGED` | Hay cambios en los dos lados | `neco sync resolve` |
| `CONFLICTO` | Un merge a medias | Arreglar los ficheros y `neco sync resolve --continue` |
| `SIN CONFIGURAR` | Aún no tiene repositorio | `neco sync setup <remoto>` |

### Si los dos lados han cambiado

```bash
neco sync resolve                     # merge de lo del equipo
neco sync resolve --strategy ours     # en conflicto, gana lo tuyo
neco sync resolve --strategy theirs   # en conflicto, gana lo del equipo
neco sync resolve --continue          # cuando hayas quitado las marcas de conflicto
neco sync resolve --abort             # o descarta el merge
```

El dashboard ofrece lo mismo con tres botones (**La mía**, **La del equipo** y **Juntar las dos**) y un editor para los
conflictos.

## Lo demás: planner, notas, sitios, catálogo y memoria

Cada una de estas carpetas tiene su git y se conecta a su repositorio cuando te haga falta:

```bash
neco remote                                         # cómo está cada una
neco remote connect planner org/tienda-planner
neco remote connect notebook --create org/tienda-notas   # crea antes el repositorio, privado
neco remote sync                                    # commit, pull y push de todas
neco remote disconnect pocket                       # deja de sincronizar; no borra nada
```

Desde entonces se sincronizan solas al abrir su página y un rato después de cambiar algo. Si dos personas han tocado lo
mismo, **no se pierde nada**: se queda la versión del repositorio, y la otra se guarda al lado con «(conflicto …)» en el
nombre.

La dirección queda apuntada en el manifiesto. Al resto del equipo le aparece en **Traer lo que falta**.

## El código

La raíz del proyecto y las apps son repositorios normales: usa la página [Git](git.md) o tu forma de trabajar de siempre.
Al publicar el manifiesto se apunta la dirección de cada uno.

Una app sin remoto se queda en tu ordenador. `neco blueprint` avisa.

### La branch de cada app

Si el equipo tiene que trabajar en otra branch, guárdala en el manifiesto:

```bash
neco sync save-branches
neco sync publish
```

Quien recree el proyecto empezará en ella.

## Qué no se comparte nunca

- Los [secretos](secretos.md), salvo que elijáis un almacén compartido.
- Tu [perfil](perfil.md), tu memoria personal y tus contraseñas.
- Lo [privado](privado.md): notas, sitios, tickets y servicios que hayas marcado así.
- Las sesiones con la IA y sus registros, que se quedan en `.necodemicon/`.

## Proyectos anteriores a la 2.5

Antes la configuración se publicaba en una branch `necodemicon` del repositorio de la aplicación. Sigue funcionando. Para
pasar a la estructura nueva: `neco migrate`, y después publica el manifiesto en su propio repositorio.
