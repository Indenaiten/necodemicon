---
title: Planner
description: Tablero, sprints y tickets del proyecto en Markdown.
---

# Planner

Cada proyecto tiene su planner en `.necodemicon/planner/`: tickets, épicas, sprints, comentarios e historial guardados como **Markdown versionado**. Es el antiguo Necodemicon 1.x convertido en módulo.

`neco init` lo crea salvo con `--no-planner`. Si el proyecto no lo tiene, `neco planner status` lo crea.

## Abrirlo

```bash
neco planner              # tablero web (http://127.0.0.1:4647, o un puerto libre)
neco planner --no-open    # sin abrir el navegador
```

Desde el [dashboard](consola-web.md), **Planner** en el menú lateral lo abre **en una pestaña nueva**, con el mismo tema que el dashboard y un enlace arriba a la izquierda (**‹ Necodemicon**) para volver. Cualquier enlace del dashboard a un ticket abre también esa pestaña, directamente en el ticket.

La página **Planner** del dashboard (si llegas a ella con su dirección) resume el tablero: tickets por estado, los últimos tickets y el botón **Abrir el planner**. Si prefieres el tablero dentro del dashboard, **Ábrelo aquí** lo incrusta.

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
| `app`, `api`, `service` | `app:web`, `api:apps/api/openapi.yaml`, `service:postgres` |
| `piece`, `skill`, `agent` | `piece:component:data-table`, `skill:write-tests`, `agent:architect` |
| `site`, `media`, `url` | `site:guia-de-pagos`, `media:media/pantalla.png`, `url:https://…` |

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

Cada cambio crea un commit `tipo(ID): …` en el repositorio del proyecto, así el historial del planner viaja con el código.

## Para los asistentes (MCP)

El MCP `planner` (en el marketplace integrado) da a los asistentes herramientas para leer y actualizar tickets:

```bash
neco add mcp planner
neco install
```

El `AGENTS.md` generado incluye una sección **Tickets** que explica a la IA cómo usarlo. Los cambios que hace la IA quedan firmados con su nombre (Claude Code, Codex…) en nombre de la persona.

## Traer un tablero de Necodemicon 1.x

```bash
neco planner import ../mi-tablero-antiguo
```
