---
title: Lo privado
description: Notas, sitios, tickets y servicios que son solo tuyos. No van a git, no los ve el equipo y no los lee la IA.
---

# Lo privado

En un proyecto compartido hay cosas que son solo tuyas: un borrador, una lista de pendientes, un enlace que no viene a
cuento. Márcalas como **privadas** y se quedan en tu ordenador.

| Qué | Cómo se crea |
|---|---|
| Una **nota** | En el [Notebook](notebook.md), **Página privada**, o el `+` del apartado **Privadas** |
| Un **sitio** | En [Pocket](pocket.md), la casilla **Privado** al guardarlo |
| Un **ticket** | En el [Planner](planner.md), la casilla **Privada** al crearlo. Se llama `PRIV-1`, `PRIV-2`… |
| Un **servicio** | En [Servicios](servicios.md), eligiendo **Privado** al añadirlo |

Se reconocen por el candado y se pueden filtrar.

## Qué significa privado

- **No va a ningún repositorio.** Está en `.necodemicon/private/`, que git ignora.
- **No lo ve el equipo**, ni al sincronizar ni al recrear el proyecto.
- **No lo lee la IA.** El [MCP de Necodemicon](mcp-necodemicon.md) no lo enseña, ni en local ni en remoto.

:::caution[No es una caja fuerte]
Son ficheros normales en tu disco. Un asistente con permiso para leer cualquier fichero podría abrirlos si se lo pides.
Para contraseñas usa la [caja cifrada](perfil.md#contraseñas) o los [secretos](secretos.md).
:::

## Compartir algo privado

**Compartir con el equipo**, en su menú, lo pasa a la carpeta del proyecto con sus subpáginas y sus adjuntos. Desde ese
momento lo ven el equipo y la IA, y queda en el historial de git. Las versiones de cuando era privado no se comparten: se
borran.

Al revés no se puede: algo compartido seguiría en el historial aunque lo borraras. Si lo necesitas, crea uno privado y
copia ahí el contenido.

## Historial

Las notas y los sitios privados también tienen **Historial**, en su menú, para ver cómo estaban y volver a una versión.
Está solo en tu ordenador, en `.necodemicon/private/history/`: son copias, no un repositorio, así que no hay forma de
subirlo por error. No lo ve el equipo ni lo lee la IA.

- Las notas guardan una versión unos segundos después de dejar de escribir; los sitios, con cada cambio.
- Se conservan las 60 últimas versiones y, de las anteriores, la última de cada día.
- Al borrar una nota, o un sitio para siempre, se borra también su historial. No queda rastro, así que no se puede
  recuperar.

Los tickets privados llevan su actividad dentro, como los demás.

## Haz copia

Como no va a ningún repositorio, lo privado solo existe en tu ordenador. Incluye `.necodemicon/private/` en tu copia de seguridad.
