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
momento lo ven el equipo y la IA, y queda en el historial de git.

Al revés no se puede: algo compartido seguiría en el historial aunque lo borraras. Si lo necesitas, crea uno privado y
copia ahí el contenido.

## Haz copia

Como no va a ningún repositorio, lo privado solo existe en tu ordenador. Si borras una nota o un sitio privado, no se
puede recuperar. Incluye `.necodemicon/private/` en tu copia de seguridad.
