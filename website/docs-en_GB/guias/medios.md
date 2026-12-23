---
title: Media, images and diagrams
description: The whole project's images, videos, documents and diagrams in one place, with screen captures, an image editor (vector and pixels) and draw.io.
---

# Media

The **Media** page (Knowledge group) isn't a folder: it **brings together** the images, videos, audio, documents and diagrams from anywhere in the project. It shows those of its apps, those of the documentation, the notes' attachments…

![The media gallery](/img/guias/en/medios.webp)

| Tab | What there is |
|---|---|
| **Gallery** | Images, videos and audio as a mosaic. It loads more as you scroll down |
| **Documents** | PDF, Word, Excel, presentations, CSV, Markdown… |
| **Diagrams** | The draw.io ones |

All three can be searched, filtered (by type and by where they're from) and sorted. When you open an image, the arrows take you to the next one.

## Where new things are kept

When you upload, capture or create something you're asked for the folder, and the last one is remembered. If you don't choose another, they go with the project's configuration: `manifest/media` and `manifest/diagrams`. An image used by an app is better in that app's folder.

You upload with **Upload**, by dropping the files on the page or by pasting an image with `Ctrl+V` (up to 200 MB each).

## Capturing the screen

**Capture** asks the browser for a screen, a window or a tab, straight away or **in 3 or 5 seconds**. The capture opens in a quick editor:

| Tool | Key | What for |
|---|---|---|
| Rectangle | `R` | Marking an area |
| Arrow | `A` | Pointing at something |
| Pencil | `P` | Freehand |
| Text | `T` | Press where it goes, type and Enter |
| Blur | `B` | Pixelating what shouldn't be seen (emails, keys…) |
| Crop | `C` | Keeping one part |

`Ctrl+Z` undoes, `Ctrl+C` copies the image and `Ctrl+S` saves it. The same editor opens with **⋯ → Annotate** on any image; it saves a copy and doesn't touch the original.

To capture with a keyboard shortcut from any program, install Flameshot or ShareX from [Services](servicios.md#programs).

## Image editor

**Create image**, or **Open in the editor** on one you already have, opens a full-screen editor with layers. It works in two ways, which can be mixed:

- **Vector** (SVG): icons, logos, illustrations. It looks good at any size.
- **Bitmap** (PNG, WebP, JPG): painting with a brush, putting together and retouching photos.

| Tools | Keys |
|---|---|
| Select, nodes, move the canvas | `V` `N` `H` |
| Rectangle, ellipse, polygon and star, line, arrow | `R` `O` `Y` `L` `A` |
| Pen (curves), pencil, text | `P` `S` `T` |
| Brush, eraser, fill, eyedropper | `B` `E` `G` `I` |
| Crop | `C` |

On the right are the **properties** of what's selected (fill, stroke, opacity, corners, text), the **layers** and the image **adjustments**: brightness, contrast, saturation, hue, black and white, sepia, invert and blur. The adjustments don't damage the original until you turn them into pixels.

**Save as…** and **Export and download…** let you choose format, size and quality. In SVG the layers are kept and it can be edited again.

Need something more? The [Services](servicios.md) catalogue has GIMP, Krita and Inkscape, which open in the browser, and Penpot for interface design.

## Converting and compressing

**⋯ → Convert and compress** changes the format, the width or the quality, and shows what it weighs before and after. It saves a copy next to it, without metadata (such as a photo's location).

The rest of the menu: copy the path, **copy as Markdown** (`![home](manifest/media/home.png)`), download, open its folder, rename, move and delete.

## Diagrams

**New diagram** creates it and opens it in [draw.io](https://www.drawio.com/). It's saved as `.drawio.svg`: an image that carries the diagram inside, so it can be seen in a README and edited again here.

It opens inside Necodemicon or **in a new tab**. If you move it from one place to the other halfway through, whatever you haven't saved goes with you.

The drawing doesn't leave your computer, but the program is loaded from `embed.diagrams.net` and needs the internet. So as not to depend on it, install **draw.io** from [Services](servicios.md) and, in the **Diagrams** tab, choose **diagrams.net → On this computer…**. Only `embed.diagrams.net` or a local address is allowed.

For the AI to draw them, add the **drawio** MCP from the Marketplace.

## From the terminal

```bash
neco media                        # everything; add some text to search
neco media logo --kind image      # image, video, audio, diagram or doc
neco diagram new "Architecture" --in docs/diagrams
```
