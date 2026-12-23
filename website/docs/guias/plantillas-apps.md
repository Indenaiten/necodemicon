---
title: Plantillas de apps
description: Crea una app nueva en segundos a partir de otra ya probada, con neco create.
---

# Plantillas de apps

Una **plantilla de app** es una aplicación ya probada, convertida en molde: `neco create` copia sus archivos a una carpeta nueva y rellena los datos (nombre, dominio, fechas…) que le pases. Funciona **fuera de un proyecto** de Necodemicon y también dentro: desde el dashboard, con **Crear → App → De una plantilla**, o con `neco summon app <plantilla>`, y queda como una app más del [workspace](workspace.md).

```bash
neco marketplace add D:/develop/neco-componentes --global   # una vez: dónde están las plantillas
neco create                                                 # lista las plantillas
neco create show web-viaje                                  # qué hace y qué variables pide
neco create web-viaje mi-viaje nombre="Escapada a Asturias" destino=Llanes
cd mi-viaje && npm install && npm run dev
```

Si falta una variable obligatoria y estás en una terminal, `neco create` la pregunta (con su valor por defecto entre corchetes). Con `--yes` no pregunta nada y usa los valores por defecto.

| Opción | Qué hace |
|---|---|
| `nombre=valor` o `--var nombre=valor` | Da valor a una variable (se puede repetir) |
| `--from <marketplace>` | Busca la plantilla en ese marketplace (ruta, `github:org/repo` o URL git) |
| `--yes` | No pregunta: usa los valores por defecto |
| `--dry-run` | Enseña los archivos que crearía, sin escribir nada |
| `--force` | Escribe aunque la carpeta tenga contenido (pisa los archivos con el mismo nombre) |
| `--git` | `git init` y un primer commit |
| `--neco` | Crea también el proyecto de Necodemicon en la app nueva |
| `--install` | Ejecuta los comandos de `after` (p. ej. `npm install`) |
| `--json` | Resultado en JSON (para scripts) |

## Dónde se buscan

En este orden (si dos tienen el mismo nombre, gana la primera):

1. el marketplace de `--from`;
2. los marketplaces del proyecto en el que estés (los de `neco marketplace add`);
3. los **globales**, en `~/.necodemicon/marketplaces.yaml` (`neco marketplace add <ref> --global`, `neco marketplace remove <ref> --global`; la carpeta se cambia con la variable `NECO_HOME`);
4. el marketplace integrado, que trae `api-node`, `web-estatica` y `cli-node`, sin dependencias.

Fuera de un proyecto, los marketplaces git se clonan en `~/.necodemicon`, no en la carpeta actual.

## Hacer una plantilla

Dentro de cualquier marketplace:

```
apps/<nombre>/
  app.yaml
  template/        ← los archivos de la app, con {{neco.variable}} donde vaya cada dato
```

```yaml
description: "Web de un viaje en grupo: itinerario, tiempo, información y gastos."
stack: [react, typescript, vite]
tags: [viaje, eventos]
origin: viaje-landing            # de qué app sale
components: [saldar-deudas]      # componentes de la biblioteca que ya incluye
variables:
  - name: nombre
    description: Nombre del viaje
    required: true
  - name: marca
    default: "{{neco.nombre}}"   # los valores por defecto pueden usar variables anteriores
  - name: puerto
    default: "5173"
after: [npm install, npm run dev]   # lo que se sugiere (o se ejecuta con --install) después
notes: |
  Los datos del viaje están en src/data/viaje.ts.
```

### Variables y filtros

En el contenido **y en los nombres** de archivos y carpetas:

| Marca | Resultado con `nombre = Mi Café & Co` |
|---|---|
| `{{neco.nombre}}` | `Mi Café & Co` |
| `{{neco.nombre\|slug}}` | `mi-cafe-co` |
| `{{neco.nombre\|upper}}`, `\|lower`, `\|title` | mayúsculas, minúsculas, Cada Palabra |
| `{{neco.nombre\|json}}` | texto válido dentro de una cadena JSON o JS (sin las comillas) |
| `{{neco.nombre\|html}}` | escapado para HTML: `Mi Café &amp; Co` |
| `{{neco.nombre\|lower\|slug}}` | los filtros se encadenan |

En **nombres de archivo** usa `~` en lugar de `|` (Windows no admite `|` en rutas): `src/{{neco.nombre~slug}}/index.js`.

Siempre existen `{{neco.carpeta}}` (nombre de la carpeta de destino), `{{neco.anio}}` y `{{neco.fecha}}` (AAAA-MM-DD).

Una marca con una variable que no está en `app.yaml`, o con un filtro que no existe, es un **error**: así no quedan `{{neco…}}` sueltos en la app generada. Las llaves que no empiezan por `neco.` (Handlebars, Vue, Jinja…) se dejan tal cual.

### Archivos

- `_gitignore`, `_npmrc`, `_dockerignore` y `_env.example` se renombran a `.gitignore`, `.npmrc`, `.dockerignore` y `.env.example` (npm y otras herramientas descartan los archivos con punto al publicar).
- Los binarios (imágenes, fuentes…) se copian sin tocar.
- Todo se rellena **antes** de escribir nada: si algo falla, no queda una app a medias.
- Ninguna variable puede sacar archivos de la carpeta de destino (`..`, rutas absolutas o con `:` son un error).

### Consejos

- Parte de una app que funcione y **quita los datos reales** (nombres, dominios, claves, fotos): la plantilla se comparte.
- Deja el contenido de ejemplo **en un solo sitio** (un `data.ts`, un `seed/`), para que quien la use sepa qué cambiar.
- Escribe en `notes` cómo arrancarla y qué tocar primero; `neco create` lo enseña al terminar.
- Pruébala de principio a fin: `neco create <plantilla> /tmp/prueba … --yes`, instala, compila y ábrela.

## Plantillas de neco-componentes

La biblioteca `neco-componentes` trae dos, sacadas de apps reales y sin sus datos:

| Plantilla | Qué es | Variables |
|---|---|---|
| `web-viaje` | Web estática (Vite + React + TS) para un viaje en grupo: itinerario por días con filtro por grupo y exportar al calendario, tiempo de Open-Meteo, información práctica y gastos compartidos con «cómo quedar en paz». | nombre, destino, fecha_inicio, grupos, lat, lon |
| `web-cv` | Web personal (portada + CV con buscador, modo oscuro y PDF) servida por un Worker de Cloudflare, con un backoffice (Node + SQLite) para editar contenido, fotos y mensajes y publicar con un botón. | nombre, nombre_pila, profesion, ciudad, dominio, marca |
