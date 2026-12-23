---
title: Pocket, los sitios web del proyecto
description: Guarda la documentación, las referencias, la inspiración y las herramientas web del proyecto, con carpetas, etiquetas, estado, valoración y notas, en pocket/ con su propio git.
---

# Pocket

**Pocket** es la biblioteca de sitios web del proyecto: la documentación que se consulta, las referencias de diseño,
las herramientas online, lo que queda por leer… Cada sitio tiene sus notas, carpeta, etiquetas, un estado y una
valoración. La IA también puede buscar en Pocket y guardar lo que encuentre, con el MCP de Necodemicon.

Se abre dentro del dashboard y, con **En una pestaña nueva**, en la suya, como una aplicación aparte.

![Los sitios guardados en Pocket](/img/guias/pocket.webp)

## Dónde se guarda

En `pocket/`, en la raíz del proyecto, con **su propio git**: cada cambio es un commit y nada se pierde. El git del
proyecto no incluye esta carpeta (se añade `/pocket/` al `.gitignore`). Cada sitio es un Markdown, con la ficha en el
frontmatter y tus notas en el cuerpo, y las carpetas son carpetas de verdad:

```markdown title="pocket/Diseño/Iconos/lucide-icons.md"
---
url: https://lucide.dev/
title: Lucide Icons
status: reference
tags: [iconos, svg]
rating: 4.5
favorite: true
added: 2026-12-22T10:00:00.000Z
---
Los iconos del dashboard. Licencia ISC.
```

| Campo | Qué es |
|---|---|
| `status` | `pending` (por ver), `exploring` (explorando), `seen` (visto) o `reference` (de referencia) |
| `rating` | De 0 a 5, en medias estrellas |
| `visited`, `visits` | La última vez que se abrió desde el dashboard y cuántas veces |
| `trashed` | Desde cuándo está en la papelera |
| `image`, `icon` | La vista previa y el icono de la web |

Un sitio puede ser **privado**: se guarda en `.necodemicon/private/`, no va a git y no lo ven ni el equipo ni la IA. Ver
[Lo que es solo tuyo](privado.md).

Las vistas previas y los iconos se descargan la primera vez que se ven y se guardan en `.necodemicon/cache/pocket/`:
no ocupan sitio en `pocket/` ni se descargan una y otra vez.

## La página Pocket

- **Añadir sitio**: escribe la dirección y, al salir del campo, se rellenan el título y la descripción con los de la
  web (o pulsa **Leer de la web**). `Ctrl+Intro` guarda.
- **Biblioteca**: todos, favoritos, sin carpeta, papelera y estadísticas. Debajo, las **carpetas** (hasta tres
  niveles, con `Diseño/Iconos`) y la nube de **etiquetas** (pulsa una para filtrar; su menú las renombra o las quita de
  todos los sitios).
- **Buscar** (`/`) en el título, la dirección, las notas, las etiquetas y la carpeta. **Filtros** por estado y
  valoración mínima, y orden por fecha, nombre, valoración o última visita.
- Cuatro **vistas**: tarjetas (con o sin vista previa), lista, kanban por estado (arrastra un sitio a otra columna) y
  compacta. La vista, el orden y los sitios por página se recuerdan.
- Cada sitio se abre en una pestaña nueva (y pasa de «Por ver» a «Explorando»). Su menú lo edita, lo mueve, cambia el
  estado, copia el enlace o el Markdown (`[título](url) — nota`) para la documentación o la IA, y lo manda a la
  papelera. Desde la papelera se recupera o se borra para siempre (aunque sigue en el historial de git de `pocket/`).
- **Historial**, en el menú de cada sitio: qué cambió en cada versión (estado, etiquetas, notas…) y **Volver a esta**.
  El de los sitios [privados](privado.md#historial) está solo en tu ordenador.
- **Estadísticas**: sitios, favoritos, valoración media, visitas, reparto por estado, carpeta y etiqueta, lo guardado
  cada mes y los más visitados y mejor valorados.

## Importar y exportar

**Importar o exportar → Importar marcadores** lee el fichero HTML que exporta cualquier navegador (Chrome, Edge,
Firefox, Safari…), con sus carpetas, o un JSON (`[{ "url", "title", "tags", "folder" … }]`). Lo que ya está en Pocket,
con la misma dirección, no se duplica. **Exportar como marcadores** genera ese mismo HTML, para llevarte Pocket a un
navegador, y **Exportar en JSON**, todo con sus campos.

## Desde la terminal

```bash
neco pocket                         # todos los sitios
neco pocket iconos --tag svg        # busca
neco pocket add https://lucide.dev --folder Diseño/Iconos --tags iconos,svg --notes "Los iconos del dashboard"
neco pocket import marcadores.html --folder Navegador
neco pocket export > marcadores.html
```

## Para la IA

El MCP de Necodemicon tiene dos herramientas:

- `pocket_search`: busca por texto, etiqueta, carpeta o estado.
- `pocket_save`: guarda un sitio (si no le da título, lo lee de la web). Así la IA apunta la documentación que
  consulta y la próxima vez la encuentra en Pocket.

## Tenerlo en varios ordenadores

Pocket tiene su propio git en `pocket/`. El botón de la nube lo conecta con un repositorio: uno que ya tengas o uno nuevo en
GitHub, privado. En el segundo ordenador, conéctalo al mismo y se descarga.

Desde entonces se sincroniza solo al abrir la página y un rato después de cambiar algo, o cuando pulses **Sincronizar
ahora**. Si dos ordenadores han cambiado lo mismo, no se pierde nada: se queda la versión del repositorio y la otra se guarda al
lado, con «(conflicto …)» en el nombre.

```bash
neco remote connect pocket tu-usuario/sitios
neco remote sync                # todas las que estén conectadas
```

En **Ajustes → Compartir** están juntos Notebook, Pocket, Catálogo y Memoria, con su estado.
