---
title: Documentación del proyecto
description: Todas las documentaciones del proyecto y de sus apps en un sitio, para leerlas, editarlas y arrancar sus webs (Docusaurus, VitePress, Starlight, MkDocs, Storybook…).
---

# Documentación del proyecto

La página **Documentación** (grupo Conocimiento) reúne toda la que hay en el proyecto: la suya, la de cada app y los Markdown sueltos de la raíz. Es Markdown normal, versionado con el código, así que también la leen y la escriben los asistentes.

## Documentaciones

Cada una es una tarjeta (o una fila, si prefieres la vista de lista) con cuántas páginas tiene, cuándo se tocó por última vez y con qué herramienta está hecha. Se pueden buscar por nombre, carpeta o página, filtrar por de quién son y por herramienta, y ordenar.

Salen solas; no hay que configurar nada:

| Qué | Dónde se busca |
|---|---|
| **La del proyecto** | `docs/`, en la raíz |
| **Los Markdown de la raíz** | README, guías de uso, de contribución… |
| **La de cada app** | Su README y sus carpetas `docs/`, `doc/`, `documentation/`, `wiki/`, `guias/`… hasta dos niveles de profundidad |

Un `.md` suelto entre el código no cuenta como documentación, ni lo que haya en `node_modules`, `dist`, `build` o carpetas ocultas.

**Todas las páginas** es la otra vista: cada página de cada documentación en una lista única, para encontrar una sin saber dónde está.

## Leer y editar

Al entrar en una se ve su árbol de páginas y la página abierta, con su índice. **Editar** la abre en el editor, con vista previa; `Ctrl+S` guarda. **Nueva página** la crea en la carpeta que elijas, vacía o desde una plantilla (propuesta, acta, incidente…). Lo eliminado va a la papelera del proyecto (`.necodemicon/cache/papelera`).

## Arrancar su web

Si la documentación tiene un generador, su tarjeta lleva **Arrancar la web**: la pone en marcha en tu ordenador y la abre en otra pestaña. Reconoce **Docusaurus, VitePress, Starlight, Nextra, MkDocs, mdBook** y **Storybook**.

- Si faltan las dependencias, las instala antes. MkDocs y mdBook necesitan su programa: si no está, dice cómo instalarlo.
- Las que están en marcha se ven también en **En marcha**, en la cabecera, y se paran desde ahí o desde su tarjeta.
- **⋯ → Generar la web** la deja lista para publicar, y **Abrir la web generada** la enseña.
- Si algo falla, **Qué ha fallado** enseña el registro.

Las webs solo se abren en el ordenador donde está Necodemicon. Si entras [desde otro dispositivo](otro-dispositivo.md), las páginas se leen igual, sin arrancar nada.

## Una web para la del proyecto

```bash
neco docs init     # crea docs/ con una portada, y Docusaurus en manifest/docs
neco docs start    # la arranca (la primera vez instala lo que necesita)
neco docs build    # la genera en manifest/docs/build
```

El contenido sigue en `docs/`, en la raíz. Docusaurus solo lo convierte en una web, y su configuración va con el manifiesto. Los proyectos antiguos, con el contenido junto a la configuración, tienen un botón para **moverlo a docs/** (o `neco docs move`).

## La documentación de una app

En la ficha de una app, dentro de [Workspace](workspace.md), la pestaña **Documentación** enseña la suya y deja **relacionarla** con una del proyecto. Los asistentes la tienen a mano cuando trabajan en esa app.

## Desde la terminal

```bash
neco docs list                              # todas las documentaciones
neco docs start workspace/main/web/docs     # arranca la de una app
neco doc list                               # las páginas de docs/
neco doc search despliegue                  # busca en títulos y contenido
neco doc show arquitectura
neco doc new "Pagos con Bizum" --template rfc --in propuestas
```

La IA las consulta con `docs_list` y `docs_read`, del [MCP de Necodemicon](mcp-necodemicon.md).

:::tip[¿Y la documentación de Necodemicon?]
Es esta. Se abre con el botón **?** de la cabecera o en `/docs`. Va dentro de la instalación: no necesita internet y siempre es la de tu versión.
:::
