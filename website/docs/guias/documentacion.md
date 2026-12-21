---
title: Documentación con Docusaurus
description: Un sitio de documentación del proyecto en .necodemicon/docs.
---

# Documentación con Docusaurus

```bash
neco docs init     # crea docs/ con una portada y Docusaurus 3 en .necodemicon/docs
neco docs start    # servidor de desarrollo (instala dependencias la primera vez)
neco docs build    # sitio estático en .necodemicon/docs/build
```

El contenido está en `docs/`, en la raíz del proyecto: es Markdown normal, se versiona con el código y los asistentes lo leen y lo escriben. Docusaurus solo lo convierte en una web.

## Toda la documentación del proyecto

La página **Documentación** del dashboard no se queda en `docs/`: enseña, en pestañas, toda la que hay en el proyecto.

| Pestaña | Qué tiene |
|---|---|
| **Proyecto** | `docs/`, con su web (Ver como web, Generar) |
| **Raíz** | Los Markdown de la raíz: README, guías de uso, de contribución… |
| Una por repositorio, app o subcarpeta | Su README y sus carpetas de documentación (`docs/`, `doc/`, `documentation/`, `wiki/`, `guias/`…), hasta dos niveles de profundidad |

Todas se leen y se editan igual, y se pueden crear páginas nuevas en cualquiera. Un `.md` suelto entre el código no cuenta como documentación, ni lo que hay en `node_modules`, `dist`, `build` o carpetas ocultas.
