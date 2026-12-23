---
title: El dashboard
description: Todo Necodemicon desde el navegador, en tu ordenador. Qué hay en cada página, en el móvil, los atajos, el idioma y los temas.
---

# El dashboard

```bash
neco                         # dentro de un proyecto, ese proyecto; fuera, todos
neco dashboard               # todos los proyectos de este ordenador
neco start D:/develop/tienda # solo ese proyecto
```

- `neco dashboard` es el de todo el ordenador. Va en el puerto **4666** y hay uno solo: si ya está abierto, se usa ese.
- `neco start` abre otro proceso para un único proyecto, en el **4667** o el siguiente libre. Desde él no se ven los
  demás.

| Opción | Uso |
|---|---|
| `--port 8765` | Otro puerto |
| `--no-open` | No abrir el navegador |

Para cerrarlo, `Ctrl+C` en su terminal o **Ajustes → Cerrar Necodemicon**.

## La pantalla de proyectos

![Los proyectos de este ordenador](/img/guias/proyectos.webp)

Es lo primero que se ve: tus proyectos, con su branch, sus cambios sin commit y sus tickets pendientes, para buscarlos,
filtrarlos y ordenarlos. **Nuevo proyecto** los crea, **Abrir** añade una carpeta que ya lo es e **Invocar** monta el de tu
equipo [desde su repositorio](invocar.md).

En su menú está lo que vale para todo el ordenador:

| Página | Para qué |
|---|---|
| **Asistentes** | Instalar y actualizar OpenCode, Claude Code, Codex, Gemini… |
| **Memoria** | Lo que la IA sabe [de ti](memoria.md#tu-memoria-personal), en todos tus proyectos |
| **Servicios** | [Programas y servicios](servicios.md) globales: Docker, GitHub CLI, un PostgreSQL para todos tus proyectos |
| **Tecnologías** | [Node, Java, Python…](tecnologias.md) con varias versiones |
| **Marketplaces** | Las [colecciones de recursos](plantillas-marketplace.md) que se ofrecen en todos tus proyectos, con un buscador de lo que trae cada una |
| **Mi perfil** | Quién eres y tus contraseñas. Ver [Tu perfil](perfil.md) |
| **Salud** | [En qué estado está Necodemicon](salud.md) |
| **Ajustes** | Aspecto, idioma, dónde se abren los asistentes y otras preferencias |
| **Novedades** | Qué trae cada versión, y actualizar |

## Dentro de un proyecto

![El inicio de un proyecto: tickets, sesiones, asistentes y salud](/img/guias/inicio.webp)

**Inicio** resume cómo va: tickets por estado, las últimas sesiones con IA, la salud, los asistentes y lo que sabe el
proyecto. Mientras falte algo por preparar, enseña los primeros pasos.

| Grupo | Páginas |
|---|---|
| | [Planner](planner.md), [Notebook](notebook.md) y [Pocket](pocket.md). Se abren aquí mismo; el icono **↗** los lleva a una pestaña del navegador, como aplicaciones aparte |
| **IA** | [Asistentes](asistentes.md), [Oficina](actividad.md), [Recursos](recursos.md), [Marketplace](plantillas-marketplace.md), [Memoria](memoria.md) y [MCP](mcp-necodemicon.md) |
| **Código** | [Workspace](workspace.md), [Git](git.md), [Catálogo](catalogo.md), [TODOs](workspace.md#todos), [Editor](terminal.md#vs-code) y [API](api.md) |
| **Conocimiento** | [Documentación](documentacion.md) y [Medios](medios.md) |
| **Operación** | [Servicios](servicios.md), [Tecnologías](tecnologias.md), [Scripts](scripts.md), [Secretos](secretos.md), [Actividad](actividad.md), [Salud](salud.md) y Ajustes |

Arriba a la izquierda está el proyecto, y desde ahí se cambia a otro. Casi todas las listas se buscan, se filtran y se ordenan, y
se ven en tarjetas o en lista; lo que elijas se recuerda.

## La barra de arriba

- **Buscar o ir a…** (`Ctrl+K`) lleva a cualquier página, abre un asistente, crea cosas o lanza acciones. Es lo más
  rápido para moverse.
- **Al día** / **Aplicar cambios** dice si los asistentes tienen la última configuración.
- **En marcha** reúne las instalaciones, las terminales, los servicios y las webs de documentación. Puedes cerrar
  cualquier panel de instalación y volver a él desde aquí.
- **Terminal** (`Ctrl+J`) abre la [terminal integrada](terminal.md).
- **Crear** hace algo nuevo: un ticket, una nota, una app, un servicio, una API, un diagrama…
- **Invocar** trae algo que [ya está hecho](invocar.md#invocar-piezas): una app base, PostgreSQL, un componente, un acta.
- El botón del asistente lo abre en la carpeta del proyecto. Su flecha ofrece los demás.
- Tu foto abre tu perfil, tus contraseñas y los ajustes.

| Atajo | Hace |
|---|---|
| `Ctrl+K` | Buscar o ir a… |
| `Ctrl+J` | Mostrar u ocultar la terminal |
| `Esc` | Cerrar el panel o la ventana |

## En pantallas pequeñas

En un móvil o en una ventana estrecha, lo que más se usa está en una barra abajo, al alcance del pulgar:

| | Dentro de un proyecto | En la pantalla de proyectos |
|---|---|---|
| **Menú** | Todas las páginas, y cambiar de proyecto | Las páginas de este ordenador |
| **Buscar** | Ir a cualquier sitio | Ir a cualquier sitio |
| En el centro | **IA**: abrir un asistente | **Nuevo** proyecto |
| | **Crear** un ticket, una nota, una app… | **Abrir** una carpeta o invocar un proyecto |
| **Terminal** | La [terminal](otro-dispositivo.md#la-terminal-desde-el-móvil), con las teclas que le faltan al móvil | La misma |

Los paneles y las ventanas suben desde abajo, y las listas con ficha enseñan primero la lista.

### Como una aplicación

El dashboard se puede instalar: se abre en su ventana, con su icono y sin la barra del navegador.

- **En el ordenador** (Chrome o Edge), con el icono de instalar que sale al final de la barra de direcciones.
- **En Android**, con **Instalar aplicación** en el menú de Chrome.
- **En iPhone y iPad**, con **Compartir → Añadir a pantalla de inicio** en Safari.

Desde otro dispositivo hace falta entrar por `https`: mira [Desde otro dispositivo](otro-dispositivo.md). Necodemicon tiene
que seguir en marcha en tu ordenador.

## La ayuda

El **?** junto al título de cada página abre su guía en un lateral, sin salir de donde estás. La documentación entera
(esta) está en **Ayuda**, en su pestaña, con buscador. Viene con Necodemicon: funciona sin internet y siempre corresponde a
la versión que tienes.

## Idioma

Necodemicon está en **español** y en **inglés** (británico). Se elige en **Ajustes → Aspecto → Idioma**, y vale para el
dashboard, el planner, el notebook, Pocket, esta ayuda y la terminal.

- El dashboard cambia al momento. Los comandos y los avisos del sistema, la próxima vez que abras Necodemicon.
- Lo que escribís tú, tu equipo y la IA se queda como está, y también los ficheros que se generan en el proyecto, porque los
  compartís todos.
- Para un solo comando, o en un servidor, la variable `NECO_LANG` manda sobre el ajuste: `en_GB` o `es_ES`.

## Temas

En **Ajustes → Aspecto** se elige el modo (oscuro, claro o el del sistema) y el tema. Vienen seis: **Arcano**,
**Bosque**, **Océano**, **Ámbar**, **Sakura** y **Grafito**.

- **Crear tema** abre un editor de colores. Los cambios se ven en toda la página mientras editas.
- **Duplicar y cambiar** parte de uno que ya existe.
- **Subir tema** y **Descargar** usan un JSON como este:

```json
{
  "name": "Noche azul",
  "description": "Para programar de noche",
  "author": "Ana",
  "light": { "accent": "#0b7285", "bg": "#f3f8f9" },
  "dark":  { "accent": "#3bc9db", "bg": "#0b1416", "surface": "#111d20", "text": "#e3f1f3" }
}
```

Lo que un tema no dice sale del Arcano. Se pueden cambiar `accent`, `accent-text`, `on-accent`, `bg`, `field`,
`surface`, `surface-2`, `surface-3`, `sidebar`, `border`, `border-strong`, `text`, `text-2`, `text-3`, `ok`, `warn`,
`danger`, `brand`, `logo-bg`, `logo-fg`, `accent-soft`, `accent-strong`, `hover`, `active`, `glow`, `lane-0` a `lane-5`
(los colores de las gráficas), `radius`, `radius-sm` y `radius-lg`. Solo se admiten colores y medidas, así que un tema que
te pasen no puede cambiar otra cosa.

Los tuyos se guardan en `~/.necodemicon/themes/`: son de este ordenador, no del proyecto.

## Seguridad

El dashboard puede cambiar ficheros y ejecutar comandos, así que ninguna web ajena puede usarlo:

- Escucha solo en `127.0.0.1`: nadie de tu red llega a él.
- Rechaza las peticiones con una cabecera `Host` que no sea local (contra el *DNS rebinding*).
- Las que cambian algo exigen la cabecera `X-Neco`, que otra web no puede mandar.
- La terminal exige además su propio origen y un testigo que cambia en cada arranque.

:::danger[No lo abras a internet]
Quien llega al dashboard tiene una terminal en tu ordenador. No uses `--host 0.0.0.0`. Para entrar desde el móvil o desde
otro ordenador, mira [Desde otro dispositivo](otro-dispositivo.md).
:::
