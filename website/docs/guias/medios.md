---
title: Medios, capturas y diagramas
description: Capturas de pantalla con anotaciones, la galería de imágenes y vídeos del proyecto, conversión de imágenes y diagramas de draw.io.
---

# Medios

La página **Medios** del dashboard reúne las imágenes, los vídeos, el audio y los diagramas del proyecto. Todo se
guarda en dos carpetas de la raíz, con el git del proyecto, para usarlo en la documentación, en las apps o para
pasárselo a la IA:

| Carpeta | Qué hay |
|---|---|
| `media/` | Imágenes, vídeos y audio. Las capturas del dashboard van a `media/capturas/` |
| `diagrams/` | Diagramas de draw.io, guardados como `.drawio.svg` |

## Capturar la pantalla

**Capturar** (arriba a la derecha) pide al navegador una pantalla, una ventana o una pestaña. Con **En 3 segundos** o
**En 5 segundos** tienes tiempo de ir a lo que quieres enseñar. La captura se abre en el editor:

| Herramienta | Tecla | Para qué |
|---|---|---|
| Rectángulo | `R` | Marcar una zona |
| Flecha | `A` | Señalar algo |
| Lápiz | `P` | A mano alzada |
| Texto | `T` | Pulsa donde va, escribe y pulsa Intro |
| Difuminar | `B` | Pixelar datos que no deben verse (correos, claves…) |
| Recortar | `C` | Quedarte con una parte |

`Ctrl+Z` deshace, `Ctrl+Y` rehace, `Ctrl+C` copia la imagen al portapapeles y `Ctrl+S` la guarda en el proyecto.
También se puede **Descargar**. Para editar una imagen que ya tienes, pégala con `Ctrl+V` en la página o usa
**Editar y anotar** en su menú.

Para capturar desde cualquier sitio con un atajo de teclado, sin abrir el dashboard, instala
[Flameshot](https://flameshot.org/) o [ShareX](https://getsharex.com/) (solo Windows) desde **Herramientas** (grupo
«Capturas e imágenes»).

## Galería

Las imágenes, vídeos y audio de `media/`, del más nuevo al más viejo, con búsqueda, filtro por tipo y por carpeta y
orden por nombre o tamaño. Se suben con **Subir** o soltándolos encima (hasta 200 MB cada uno, así que caben vídeos).
El menú de cada uno tiene:

- **Editar y anotar**: abre el editor de capturas; la copia se guarda al lado, con `-editada`.
- **Convertir y comprimir**: a WebP, JPG o PNG, con otro ancho y otra calidad. Enseña lo que pesa antes y después, y
  guarda una copia sin metadatos (como la ubicación de una foto). El original no se toca.
- **Copiar la ruta** (`media/capturas/inicio.png`) y **Copiar en Markdown** (`![inicio](media/capturas/inicio.png)`),
  para pegarlas en la documentación o en el chat de la IA.
- **Renombrar**, **Descargar** y **Borrar**.

Para ampliar imágenes con IA en tu equipo está [Upscayl](https://upscayl.org/), también en **Herramientas**.

## Diagramas

**Diagramas → Nuevo diagrama** crea `diagrams/<nombre>.drawio` y lo abre en [draw.io](https://www.drawio.com/) a
pantalla completa. Al guardar (`Ctrl+S` o **Guardar** en draw.io) se convierte en `diagrams/<nombre>.drawio.svg`: una
imagen SVG que lleva el diagrama dentro. Se ve como imagen en un README o en la documentación
(`![Arquitectura](diagrams/Arquitectura.drawio.svg)`) y se vuelve a abrir aquí para cambiarla.

draw.io pinta y edita en el navegador: los diagramas no salen de tu equipo. Por defecto se carga de
`embed.diagrams.net`, así que hace falta internet. Para no depender de él, arráncalo con Docker y elige **En este
equipo…** en el menú de la tarjeta de diagramas:

```bash
docker run -d --name drawio -p 8080:8080 jgraph/drawio
```

La dirección (`http://localhost:8080`) se guarda en `~/.necodemicon/settings.json` (`drawioUrl`). Solo se admiten
`https://embed.diagrams.net` o una dirección de este equipo (`localhost` o `127.0.0.1`).

Para que la IA dibuje diagramas, añade el MCP **drawio** desde el Marketplace.
