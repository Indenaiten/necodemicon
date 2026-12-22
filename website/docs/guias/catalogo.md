---
title: Catálogo
description: Las piezas probadas del proyecto (interfaz, snippets, apps base y plantillas de documentos), con versiones, para que tú y la IA las reutilicéis en vez de volver a escribirlas.
---

# Catálogo

La página **Catálogo** (grupo Código) reúne lo que ya está hecho y probado:

| | Qué es | Al usarla |
| --- | --- | --- |
| **Interfaz** | Elementos como una tabla, un diálogo o un campo con sugerencias, con vista previa | Se copia su código a la carpeta que digas |
| **Snippets** | Funciones pequeñas con su test | Igual |
| **Apps base** | Proyectos de partida que arrancan y pasan sus tests | Se crea una [app nueva](plantillas-apps.md) con su propio git |
| **Documentos** | Plantillas de propuesta, acta, incidente, plan de pruebas… | Se crea un `.md` en la documentación o una página del notebook |

Se copia código, no se instala una dependencia: es tuyo y puedes cambiarlo. Aun así, cada copia queda apuntada, y cuando
la pieza mejora se puede actualizar sin perder lo que le hayas cambiado.

Verás las del **proyecto** (en `catalog/`), las que trae **Necodemicon** y las que añadas desde el
[Marketplace](plantillas-marketplace.md). Se buscan, se filtran por tipo, tecnología y origen, y se ordenan.

## La ficha de una pieza

- **Vista previa**, como en Storybook: sus variantes, los atributos que puedes tocar en **Pruébalo**, tres anchos
  (escritorio, tableta y móvil) y fondo claro u oscuro. Se ejecuta en un marco aislado, sin acceso al dashboard.
- **Cómo se usa** y **Código**, que en las del proyecto se edita ahí mismo.
- **En uso**: en qué carpetas está, en qué versión y si la has cambiado.
- **Cambios**: su CHANGELOG, en una línea de tiempo de lo más nuevo a lo más antiguo.
- **Probar** ejecuta su test.

## Crear una pieza

- **Guardar código** convierte algo que ya funciona en una pieza: elige sus ficheros (con el test, si lo tiene), ponle
  nombre y una frase que diga qué hace. El original queda enlazado a ella.
- **Nueva pieza** crea una desde cero con un ejemplo que funciona.
- **⋯ → Hacer una copia propia** trae al proyecto una de Necodemicon o de un marketplace para cambiarla.

La frase importa: la IA la lee para decidir si le sirve.

## Versiones

Cuando cambies una pieza, **Publicar versión** pide qué clase de cambio es y qué ha cambiado, y se encarga del número, del
CHANGELOG y de la etiqueta en git:

| Clase | De 1.2.3 a | Cuándo |
| --- | --- | --- |
| Un arreglo | 1.2.4 | Se usa igual |
| Algo nuevo | 1.3.0 | Lo de antes sigue funcionando |
| Rompe algo | 2.0.0 | Hay que cambiar el código que la usa |

En **En uso**, las copias antiguas tienen un botón **Actualizar** que enseña el diff antes de tocar nada. Si habías cambiado
la tuya, puedes **conservar tus cambios** (se fusionan con los nuevos, como en git) o **descartarlos**. Si los dos tocan las
mismas líneas, se dejan marcadas en el fichero para que elijas.

## Cómo la usa la IA

Los asistentes ven la lista en su `AGENTS.md` y tienen cuatro herramientas en el [MCP de Necodemicon](mcp-necodemicon.md):
`catalog_search`, `catalog_read`, `catalog_use` y `catalog_save`. Con eso buscan antes de escribir, copian la pieza y
guardan lo nuevo que merezca reutilizarse.

## Compartirlo entre proyectos

`catalog/` tiene su propio git y la misma forma que un marketplace. Conéctalo a un repositorio con el botón de la nube (o
`neco remote connect catalog tu-org/tu-catalogo`) y, en otro proyecto:

```bash
neco marketplace add github:tu-org/tu-catalogo
```

## Los ficheros

```
catalog/
  components/tabla-precios/
    component.yaml      la ficha
    tabla-precios.js    el código
    tabla-precios.test.mjs
    CHANGELOG.md
  apps/api-interna/     app.yaml y template/
  documents/informe-mensual.md
manifest/uses/          qué se copió, dónde y en qué versión
```

```yaml title="component.yaml"
description: Tabla de precios con oferta y periodo.   # qué hace y cuándo usarla
version: 1.2.0
type: component                 # component | snippet
stack: [web-component, html]
tags: [ui, precios]
files: [tabla-precios.js]       # lo que se copia al usarla
test: node --test
usage: |
  import './tabla-precios.js'
stories:                        # variantes de la vista previa
  - name: Con oferta
    description: Tacha el precio anterior.
    html: <tabla-precios precio="20" antes="30"></tabla-precios>
controls:                       # atributos para probar
  - { name: precio, label: Precio, type: number, default: 20 }
  - { name: color, label: Color, type: select, options: [azul, verde], default: azul }
design: https://www.figma.com/design/…   # opcional: se ve en la pestaña Diseño
```

Las variantes cargan los `.js` y `.css` de `files`, así que valen para web components y JavaScript sin compilar. Si la
pieza necesita otra cosa, añade un `preview.html` y ponlo en `preview:`.

Una plantilla de documento es un Markdown con su ficha arriba:

```markdown title="catalog/documents/informe-mensual.md"
---
title: Informe mensual
description: Resumen del mes para dirección.
version: 1.0.0
dest: docs/informes/{{neco.fecha}}-{{neco.titulo~slug}}.md
variables:
  - { name: autor, description: Quién lo escribe, default: "" }
---

# {{neco.titulo}}

{{neco.fecha}} · {{neco.autor}}
```

`titulo`, `fecha` y `anio` están siempre. Los filtros son los de las [plantillas de app](plantillas-apps.md).

## Desde la terminal

```bash
neco catalog                                   # todo; añade un texto para buscar
neco catalog show data-table
neco catalog use data-table src/ui             # copiar
neco catalog save tarjeta --files src/ui/tarjeta.js,src/ui/tarjeta.test.js --description "…"
neco catalog release tarjeta --minor --notes "Admite un icono"
neco catalog uses                              # dónde se usa cada una
neco catalog update                            # actualiza las copias, fusionando tus cambios
neco catalog doc rfc "Pagos con Bizum"         # documento desde una plantilla
```

`neco doctor` avisa de las piezas sin test; `neco doctor --deep` los ejecuta.

## Lo que trae Necodemicon

- **Interfaz**: `data-table`, `combobox`, `file-drop`, `modal`, `dropdown`, `tabs`, `toast` y `copy-to-clipboard`.
- **Snippets**: `debounce`, `fetch-json`, `retry`, `storage`, `format-date` y `form-validation`.
- **Apps base**: `api-node`, `web-estatica` y `cli-node`, sin dependencias.
- **Documentos**: propuesta (RFC), requisitos, acta, incidente, guía de operación, plan de pruebas y notas de versión.

Los de interfaz y los snippets se añaden desde el Marketplace; las apps base y los documentos están siempre.
