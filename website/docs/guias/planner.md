---
title: Planner
description: Tablero, sprints y tickets del proyecto en Markdown.
---

# Planner

Cada proyecto tiene su planner: tickets, épicas, sprints, comentarios e historial, guardados como **Markdown** en `planner/`, en la raíz, con **su propio git**.

![El tablero del sprint](/img/guias/tablero.webp)

`neco init` lo crea salvo con `--no-planner`. Si el proyecto no lo tiene, `neco planner status` lo crea.

## Abrirlo

```bash
neco planner              # tablero web (http://127.0.0.1:4647, o un puerto libre)
neco planner --no-open    # sin abrir el navegador
```

Desde el [dashboard](consola-web.md), **Planner** en el menú lateral lo abre dentro, con el mismo tema, y cualquier enlace a un ticket te lleva a él. Para tenerlo aparte, **En una pestaña nueva**, arriba, lo lleva a su propia pestaña por donde ibas. Los tickets se crean también desde cualquier página, con **Crear → Ticket**.

Las **personas** son las del [equipo del proyecto](equipo.md): no hay que darlas de alta otra vez.

Abierto por Necodemicon, cada ticket tiene un botón **Trabajar con IA**: ver [sesiones de IA](sesiones-ia.md).

## Enlazar un ticket con el proyecto

Un ticket casi nunca va solo: hay una propuesta en la documentación, unas notas, la app que toca, la API, el diseño… El
botón **Proyecto** del ticket abre un buscador con todo eso: páginas de documentación, notas del
[Notebook](notebook.md), apps, especificaciones de la [API](api.md), [servicios](servicios.md), piezas del
[catálogo](catalogo.md), skills, agentes, sitios de [Pocket](pocket.md) y medios. También puedes pegar una dirección, como
un diseño de Penpot o de Figma.

Lo enlazado sale en **Del proyecto**, y sirve para tres cosas:

- Con un clic se abre en el dashboard.
- Al pulsar **Trabajar con IA**, el asistente sabe qué tiene que leer antes de empezar.
- Cada página, nota, app, API o pieza tiene un botón **Tickets** con los que la tratan, y desde ahí se crea uno nuevo ya
  enlazado.

En el Markdown del ticket es una lista `refs` de textos `tipo:id`, así que se lee y se cambia también a mano o desde la
terminal:

```yaml
refs:
  - doc:docs/rfc/pagos.md
  - app:web
  - url:https://design.penpot.app/#/workspace/…
```

```bash
neco planner link 12 doc:docs/rfc/pagos.md
neco planner unlink 12 app:web
```

| Tipo | Ejemplo |
|---|---|
| `doc`, `note` | `doc:docs/guia.md`, `note:Arquitectura/Base de datos` |
| `app`, `api`, `service` | `app:web`, `api:workspace/api/openapi.yaml`, `service:postgres` |
| `piece`, `skill`, `agent` | `piece:component:data-table`, `skill:write-tests`, `agent:architect` |
| `site`, `media`, `url` | `site:guia-de-pagos`, `media:manifest/media/pantalla.png`, `url:https://…` |

## Desde la terminal

`neco planner <comando>` delega en la CLI del planner (`neco planner help` los lista todos):

```bash
neco planner new "Pantalla de pago"       # crea un ticket
neco planner ls                           # tickets abiertos
neco planner show TIEN-1                  # detalle con comentarios
neco planner move TIEN-1 "en curso"
neco planner comment TIEN-1 "Hecho el formulario"
neco planner check TIEN-1                 # checklist
neco planner done TIEN-1
```

Cada cambio crea un commit `tipo(ID): …` en el git de `planner/`.

## Tickets privados

Un ticket puede ser **solo tuyo**: se guarda en `.necodemicon/private/` con la clave `PRIV-1`, `PRIV-2`…, no va a ningún repositorio y no lo ven ni el equipo ni la IA. Sale en tu tablero con un candado. Ver [Lo que es solo tuyo](privado.md).

## Compartirlo con el equipo

Conecta `planner/` a un repositorio en **Ajustes → Compartir** (o con `neco remote connect planner org/mi-planner`) y se sincroniza solo. Quien [recree el proyecto](invocar.md) lo recibe también. Ver [Compartir el proyecto](config-sync.md).

## Para los asistentes (MCP)

El [MCP de Necodemicon](mcp-necodemicon.md), que los asistentes traen puesto, incluye las herramientas del planner: buscar, leer, crear y mover tickets, comentar, marcar la lista de tareas… El `AGENTS.md` generado incluye una sección **Tickets** que explica a la IA cómo usarlo. Los cambios que hace la IA quedan firmados con su nombre (Claude Code, Codex…) en nombre de la persona.

## Traer un tablero de Necodemicon 1.x

```bash
neco planner import ../mi-tablero-antiguo
```
