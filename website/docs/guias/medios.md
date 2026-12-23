---
title: Medios, imágenes y diagramas
description: Las imágenes, vídeos, documentos y diagramas de todo el proyecto en un sitio, con capturas de pantalla, un editor de imágenes (vectorial y de píxeles) y draw.io.
---

# Medios

La página **Medios** (grupo Conocimiento) no es una carpeta: **reúne** las imágenes, los vídeos, el audio, los documentos y los diagramas que haya en cualquier sitio del proyecto. Salen los de sus apps, los de la documentación, los adjuntos de las notas…

![La galería de medios](/img/guias/medios.webp)

| Pestaña | Qué hay |
|---|---|
| **Galería** | Imágenes, vídeos y audio en mosaico. Va cargando más al bajar |
| **Documentos** | PDF, Word, Excel, presentaciones, CSV, Markdown… |
| **Diagramas** | Los de draw.io |

Las tres se buscan, se filtran (por tipo y por de dónde son) y se ordenan. Al abrir una imagen se pasa a la siguiente con las flechas.

## Dónde se guarda lo nuevo

Al subir, capturar o crear algo se pregunta la carpeta, y se recuerda la última. Si no eliges otra, van con la configuración del proyecto: `manifest/media` y `manifest/diagrams`. Una imagen que use una app va mejor en la carpeta de esa app.

Se sube con **Subir**, soltando los ficheros en la página o pegando una imagen con `Ctrl+V` (hasta 200 MB cada uno).

## Capturar la pantalla

**Capturar** pide al navegador una pantalla, una ventana o una pestaña, al momento o **en 3 o 5 segundos**. La captura se abre en un editor rápido:

| Herramienta | Tecla | Para qué |
|---|---|---|
| Rectángulo | `R` | Marcar una zona |
| Flecha | `A` | Señalar algo |
| Lápiz | `P` | A mano alzada |
| Texto | `T` | Pulsa donde va, escribe e Intro |
| Difuminar | `B` | Pixelar lo que no debe verse (correos, claves…) |
| Recortar | `C` | Quedarte con una parte |

`Ctrl+Z` deshace, `Ctrl+C` copia la imagen y `Ctrl+S` la guarda. El mismo editor se abre con **⋯ → Anotar** en cualquier imagen; guarda una copia y no toca la original.

Para capturar con un atajo de teclado desde cualquier programa, instala Flameshot o ShareX desde [Servicios](servicios.md#programas).

## Editor de imágenes

**Crear imagen**, o **Abrir en el editor** en una que ya tengas, abre un editor a pantalla completa con capas. Trabaja de dos formas, que se pueden mezclar:

- **Vectorial** (SVG): iconos, logos, ilustraciones. Se ve bien a cualquier tamaño.
- **Mapa de bits** (PNG, WebP, JPG): pintar con pincel, montar y retocar fotos.

| Herramientas | Teclas |
|---|---|
| Seleccionar, nodos, mover el lienzo | `V` `N` `H` |
| Rectángulo, elipse, polígono y estrella, línea, flecha | `R` `O` `Y` `L` `A` |
| Pluma (curvas), lápiz, texto | `P` `S` `T` |
| Pincel, goma, rellenar, cuentagotas | `B` `E` `G` `I` |
| Recortar | `C` |

A la derecha están las **propiedades** de lo elegido (relleno, borde, opacidad, esquinas, texto), las **capas** y los **ajustes** de imagen: brillo, contraste, saturación, tono, blanco y negro, sepia, invertir y desenfocar. Los ajustes no estropean el original hasta que los conviertes en píxeles.

**Guardar como…** y **Exportar y descargar…** dejan elegir formato, tamaño y calidad. En SVG se conservan las capas y se puede volver a editar.

¿Necesitas algo más? En el catálogo de [Servicios](servicios.md) están GIMP, Krita e Inkscape, que se abren en el navegador, y Penpot para diseño de interfaces.

## Convertir y comprimir

**⋯ → Convertir y comprimir** cambia el formato, el ancho o la calidad, y enseña lo que pesa antes y después. Guarda una copia al lado, sin metadatos (como la ubicación de una foto).

El resto del menú: copiar la ruta, **copiar en Markdown** (`![inicio](manifest/media/inicio.png)`), descargar, abrir su carpeta, cambiar el nombre, mover y borrar.

## Diagramas

**Nuevo diagrama** lo crea y lo abre en [draw.io](https://www.drawio.com/). Se guarda como `.drawio.svg`: una imagen que lleva el diagrama dentro, así que se ve en un README y se vuelve a editar aquí.

Se abre dentro de Necodemicon o **en una pestaña nueva**. Si lo pasas de un sitio a otro a medias, lo que no hayas guardado se va contigo.

El dibujo no sale de tu ordenador, pero el programa se carga de `embed.diagrams.net` y hace falta internet. Para no depender de él, instala **draw.io** desde [Servicios](servicios.md) y, en la pestaña **Diagramas**, elige **diagrams.net → En este ordenador…**. Solo se admite `embed.diagrams.net` o una dirección local.

Para que los dibuje la IA, añade el MCP **drawio** desde el Marketplace.

## Desde la terminal

```bash
neco media                        # todo; añade un texto para buscar
neco media logo --kind image      # image, video, audio, diagram o doc
neco diagram new "Arquitectura" --in docs/diagramas
```
