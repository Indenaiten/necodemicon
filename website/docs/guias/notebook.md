---
title: Notebook, las notas del proyecto
description: Páginas anidadas con un editor de bloques al estilo de Notion, bases de datos con tabla y tablero, enlaces entre páginas, grafo e historial, todo en Markdown en notebook/ con su propio git.
---

# Notebook

El **Notebook** es donde van las notas del proyecto: decisiones, guías, actas de reuniones, ideas, listas de tareas…
Se abre dentro del dashboard y, con **En una pestaña nueva**, en la suya, como una aplicación aparte.

Funciona como Notion (páginas dentro de páginas, bloques, bases de datos), pero todo se guarda en **Markdown normal**, así
que se lee igual en Obsidian, en VS Code o en GitHub, y la IA lo puede leer y escribir.

![Las páginas del notebook](/img/guias/notebook.webp)

## Dónde se guarda

En `notebook/`, en la raíz del proyecto, con **su propio git**. El git del proyecto no incluye esta carpeta (se añade
`/notebook/` al `.gitignore`).

```text
notebook/
├── Arquitectura.md               una página: el nombre del fichero es su título
├── Arquitectura/
│   └── Base de datos.md          sus subpáginas, en la carpeta del mismo nombre
├── Tareas.md                     una base de datos (sus columnas y vistas, en el frontmatter)
├── Tareas/
│   └── Preparar la demo.md       cada fila es una página, con sus valores en el frontmatter
└── adjuntos/                     las imágenes y ficheros pegados en las páginas
```

### Notas privadas

**Nueva página privada** la crea en `.necodemicon/private/`: no va a git, no la ve el resto del equipo y tampoco la IA. En el índice
salen aparte, con un candado. Ver [Lo que es solo tuyo](privado.md).

Lo que escribes se guarda solo, menos de un segundo después de parar (o con `Ctrl+S`), y se junta en un commit unos
segundos después, para que el historial no tenga un cambio por tecla.

## El editor

Cada línea es un **bloque**. Pasa el ratón por la izquierda de uno para ver `+` (añadir debajo) y `⋮⋮` (arrastrar para
moverlo, o pulsar para convertirlo, duplicarlo o borrarlo).

| Escribe | Para |
|---|---|
| `/` | El menú de bloques: títulos, listas, tareas, cita, aviso, código, separador, tabla, imagen, subpágina, enlace a una página, base de datos |
| `#`, `##`, `###` y espacio | Título 1, 2 o 3 |
| `-` y espacio | Lista (`Tab` y `Mayús+Tab` sangran) |
| `1.` y espacio | Lista numerada |
| `[]` y espacio | Tarea con casilla |
| `>` y espacio | Cita |
| ` ``` ` y espacio | Bloque de código, con su lenguaje |
| `---` | Separador |
| `[[` | Enlazar otra página (o crearla) |

Al seleccionar texto aparece una barra con **negrita** (`Ctrl+B`), *cursiva* (`Ctrl+I`), tachado, `código` (`Ctrl+E`) y
enlace (`Ctrl+K`). `Ctrl+Z` y `Ctrl+Y` deshacen y rehacen; `Alt+↑` y `Alt+↓` mueven el bloque.

Las **imágenes** se pegan (`Ctrl+V`), se arrastran encima de la página o se suben con `/imagen`: van a
`notebook/adjuntos/`. Pegar varias líneas de Markdown las convierte en bloques. Las tablas y el HTML se ven tal cual y se
editan como Markdown al pulsarlos.

Los **avisos** se guardan como los de GitHub y Obsidian (`> [!NOTE]`, `[!TIP]`, `[!IMPORTANT]`, `[!WARNING]`,
`[!CAUTION]`); pulsa su icono para cambiar el tipo.

Una página vacía ofrece plantillas: notas de reunión, decisión (ADR), guía paso a paso y lista de tareas.

## Enlaces, grafo y búsqueda

Los enlaces entre páginas son `[[Título]]`, como en Obsidian. Pulsarlos abre la página (o la crea si no existe). Al
**renombrar** una página se cambian en todas las demás. Al final de cada página se ve quién la enlaza.

El **grafo** enseña todas las páginas con sus enlaces y subpáginas (y, con puntos huecos, las enlazadas que aún no
existen). **Buscar en el contenido** busca en títulos y texto de todas las páginas, también en las filas de las bases de
datos.

## Bases de datos

Una base de datos es una página cuyas subpáginas son **filas**, con **columnas** de tipo texto, número, selección,
selección múltiple, fecha, casilla o enlace. Se crea con `/base de datos`, con la plantilla «Tareas» o con **⋯ →
Convertir en base de datos** (sus subpáginas pasan a ser filas).

- **Tabla**: edita cada celda en su sitio; la cabecera de una columna la renombra, le cambia el tipo, ordena por ella, la
  oculta en esa vista o la borra. `+` añade columnas.
- **Tablero**: agrupa las filas por una columna de selección (por ejemplo, Estado). Arrastra una tarjeta a otra columna
  para cambiar su valor.
- Cada base de datos puede tener varias **vistas** (`+` junto a las pestañas), cada una con su orden y sus columnas
  ocultas.
- Abrir una fila enseña sus valores arriba y deja escribir debajo, como cualquier página.

Los valores se guardan en el frontmatter de cada fila (`Estado: Hecho`), que es lo que usan Obsidian y su plugin
Dataview.

## Historial

**Historial** (el reloj de arriba) lista las versiones de la página y enseña cómo era cada una. **Volver a esta
versión** la recupera como un cambio nuevo: lo de después no se pierde. Lo borrado también queda en el git de
`notebook/`.

Las páginas [privadas](privado.md#historial) tienen el suyo, solo en tu ordenador.

Si la página cambia fuera del dashboard mientras la tienes abierta (la IA, Obsidian, otra pestaña), no se pisa:
aparece «Ha cambiado fuera de aquí» con **Cargar la de fuera** o **Guardar la mía**.

## Desde la terminal y para la IA

```bash
neco notebook                          # las páginas, anidadas
neco notebook search despliegue        # busca en títulos y contenido
neco notebook new "Reunión del lunes" --parent Reuniones
neco notebook new "Bugs" --db          # una base de datos
```

El MCP de Necodemicon tiene `notebook_search`, `notebook_read` y `notebook_write`, para que la IA consulte las notas y
apunte lo que haga falta (decisiones, resúmenes, tareas…).

:::tip Obsidian
Abre `notebook/` como bóveda de Obsidian y verás las mismas páginas, enlaces y grafo. Lo que cambies allí aparece aquí.
:::

## Tenerlo en varios ordenadores

El notebook tiene su propio git en `notebook/`. El botón de la nube lo conecta con un repositorio: uno que ya tengas o uno nuevo en
GitHub, privado. En el segundo ordenador, conéctalo al mismo y se descarga.

Desde entonces se sincroniza solo al abrir la página y un rato después de cambiar algo, o cuando pulses **Sincronizar
ahora**. Si dos ordenadores han cambiado lo mismo, no se pierde nada: se queda la versión del repositorio y la otra se guarda al
lado, con «(conflicto …)» en el nombre.

```bash
neco remote connect notebook tu-usuario/notas
neco remote sync                # todas las que estén conectadas
```

En **Ajustes → Compartir** están juntos Notebook, Pocket, Catálogo y Memoria, con su estado.
