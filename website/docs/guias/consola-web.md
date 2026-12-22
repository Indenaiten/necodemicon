---
title: Dashboard
description: El proyecto entero desde el navegador.
---

# Dashboard

```bash
neco dashboard               # todos los proyectos de este equipo (alias: console, web, ui)
neco start                   # solo el proyecto de la carpeta en la que estás
neco start D:/develop/tienda # solo ese proyecto
neco                         # dentro de un proyecto, neco start; fuera, neco dashboard
```

Abre en el navegador un dashboard local con todo lo que hace la CLI.

- `neco dashboard` es el de todo el equipo: la lista de proyectos, crear y abrir proyectos, instalar asistentes… Va en el puerto 4666 y hay uno solo: si ya está abierto, se usa ese.
- `neco start [carpeta]` abre otro proceso solo para un proyecto, en el puerto 4667 o el siguiente libre. Los demás proyectos ni se ven ni se pueden abrir desde él. Si ese proyecto ya tiene su `neco start` abierto, se usa ese.

| Opción | Uso |
|---|---|
| `--port 8765` | Puerto (por defecto, 4666 para `dashboard` y 4667 o el siguiente libre para `start`) |
| `--host 127.0.0.1` | Interfaz de escucha |
| `--no-open` | No abrir el navegador |
| `-w frontend` | Workspace inicial |
| `--allowed-origin URL` | Permite incrustar la consola desde ese origen |

Para cerrarla, `Ctrl+C` en la terminal donde se lanzó.

## Portada

Tarjetas con el estado del proyecto y acciones directas:

| Tarjeta | Qué muestra | Acciones |
|---|---|---|
| Planner | Tickets por estado y los últimos tickets | Abrir el planner (en una pestaña nueva) |
| Sesiones de IA | Última sesión | Trabajar en ticket, Historial ([sesiones](sesiones-ia.md)) |
| Agentes · Prompts | Cuántos hay | Ver e [invocar](agentes-prompts.md) |
| Componentes | Cuántos tienen test | Ver ([catálogo](catalogo.md)) |
| Memoria | Decisiones vigentes | Ver ([decisiones](decisiones.md)) |
| Workspace | Apps del proyecto y sus cambios | Ver ([Workspace](workspace.md)) |
| Documentación | Si existe el sitio | Crear, Arrancar ([docs](documentacion.md)) |
| Salud | Avisos de `neco doctor` | Detalle |

## Partes de la interfaz

**Cabecera**
- Selector de **workspace** (y creación de uno nuevo).
- Nombre y ruta del proyecto, versión.
- Botón **Config sync** con el estado de la sincronización. Ver [Config sync](config-sync.md).
- Tema claro / oscuro.

**Secciones** (menú lateral)
- **Herramientas** (en la pantalla de proyectos): Git, Docker, Node.js, Java, Python… instaladas y actualizadas desde aquí. Ver [Herramientas del equipo](equipo.md).
- **Asistentes**: activar/desactivar cada asistente, ver si está disponible en el `PATH` y lanzarlo. Ver [Terminal integrada](terminal.md).
- **Perfil del proyecto** (en el menú del proyecto, arriba a la izquierda, o pulsando su imagen en el Inicio): imagen, nombre, lema, descripción, web, repositorio, licencia, tecnologías, enlaces y equipo. Ver [Perfil del proyecto](#perfil-del-proyecto).
- **Workspace**: el proyecto y sus apps, cada una con su README, CHANGELOG, git (cambios, historial, ramas), TODOs y documentación. Las apps salen también en la barra lateral. Ver [Workspace](workspace.md).
- **TODOs**: los `TODO`, `FIXME`, `BUG`, `HACK`… de todas las apps, para abrirlos en su línea o pasárselos a la IA.
- **Medios**: capturas de pantalla con anotaciones, la galería de `media/`, convertir y comprimir imágenes, y diagramas de draw.io en `diagrams/`. Ver [Medios](medios.md).
- **Catálogo**: elementos de interfaz con vista previa, snippets, apps base y plantillas de documentos, con versiones y los sitios donde se usa cada uno. Ver [Catálogo](catalogo.md).
- **Servicios**: bases de datos, correo de pruebas, Penpot, AFFiNE, Tolgee, Graylog… con Docker y un clic; servicios propios en `service/`, los compose de las apps y un panel de Docker. Ver [Servicios](servicios.md).
- **Scripts**: los comandos de cada app (`package.json`, `Makefile`, `justfile`, `Taskfile`…) y los del proyecto, en una terminal integrada y con los secretos si hacen falta. Ver [Scripts](scripts.md).
- **Secretos**: contraseñas y claves para los MCP, los servicios y los scripts, en tu equipo, cifradas en git con SOPS, en pass, en Infisical o en OpenBao. Ver [Secretos](secretos.md).
- **API**: las especificaciones OpenAPI y Swagger del proyecto como documentación navegable, con «Probar» para cada operación y un editor con avisos. Ver [API](api.md).
- **Notebook**: las notas del proyecto, con un editor de bloques al estilo de Notion, bases de datos con tabla y tablero, enlaces `[[…]]`, grafo e historial, en `notebook/` con su git. Ver [Notebook](notebook.md).
- **Pocket**: los sitios web del proyecto (documentación, referencias, inspiración…), con carpetas, etiquetas, estado, valoración y notas, en `pocket/` con su git. Ver [Pocket](pocket.md).
- **Memoria**: tarjetas por memoria, explorador de páginas y fuentes con editor, añadir fuentes, lint y búsqueda.
- **Recursos**: plantillas activas y una tabla por tipo (agentes, skills, reglas, hooks, prompts, MCPs, herramientas). Los recursos de plantilla llevan la etiqueta `TEMPLATE`. Desde cada tabla se puede añadir, quitar, crear un recurso local y, en MCPs, verificar la conexión.

**Pie**
- **Terminal**: abre el panel de [terminal integrada](terminal.md).
- **Diagnóstico**: avisos de la resolución (recursos no encontrados, marketplaces inaccesibles…).
- **Marketplace**: búsqueda, filtro por tipo y categoría, cada producto con su logo, los componentes con su vista previa en vivo, añadir con un clic y gestión de marketplaces. Los logos son de [Simple Icons](https://simpleicons.org) (CC0) y van incluidos: la página no pide nada a internet. Las marcas son de sus dueños.
- **Ver config**: editor YAML del manifiesto y vista del manifiesto resuelto.
- **Ficheros generados**: lo que hay en el runtime, con su contenido.
- Estado del runtime e **Instalar configuración**, con el log de la instalación en vivo.

## Perfil del proyecto

Lo que presenta el proyecto a las personas y a la IA. Se edita en **Perfil del proyecto** y se guarda en
`.necodemicon/profile.yaml`, así que viaja con el proyecto por git como el resto de la configuración:

```yaml
tagline: La tienda online del taller
website: https://taller3.example
repository: https://github.com/org/taller3   # si no lo pones, se usa el remoto origin de git
license: MIT
stack: [JavaScript, React, Vite, PostgreSQL]
links:
  - { label: Diseño en Penpot, url: https://design.penpot.app/... }
team:
  - { name: Ana Ruiz, role: Frontend, github: anaruiz }
  - { name: Luis Pérez, role: Backend, email: luis@taller3.example }
```

El nombre y la descripción son los del manifiesto (`name` y `description`). La imagen (PNG, JPG, WebP, GIF o SVG de
hasta 2 MB) se elige con el botón de la imagen o soltándola encima, y se guarda en `.necodemicon/profile/avatar.<ext>`;
sale en la lista de proyectos, en el selector y en el Inicio. Las IA la leen con la herramienta `project_overview`
del [MCP de Necodemicon](mcp-necodemicon.md) (el correo del equipo no se le pasa).

## Temas

En **Ajustes → Aspecto** (los del equipo, en la pantalla de proyectos) se elige el modo (oscuro, claro o el del
sistema) y el tema de colores. Vienen seis: **Arcano** (la piel del cultista, la de siempre), **Bosque**, **Océano**,
**Ámbar**, **Sakura** y **Grafito**. Cada miniatura enseña el tema en claro y en oscuro.

- **Crear tema** abre un editor con los colores principales (y todos con «Todos los colores»). Los cambios se ven en
  toda la página mientras editas, en el modo que elijas arriba; al cancelar, vuelve el tema que tenías.
- **Duplicar y cambiar**, en el menú de un tema incluido, parte de sus colores.
- **Subir tema** admite un `.json` con este formato; **Descargar** da el de cualquier tema:

```json
{
  "name": "Noche azul",
  "description": "Para programar de noche",
  "author": "Ana",
  "light": { "accent": "#0b7285", "bg": "#f3f8f9" },
  "dark":  { "accent": "#3bc9db", "bg": "#0b1416", "surface": "#111d20", "text": "#e3f1f3" }
}
```

Lo que un tema no dice sale de la piel arcana, y los tonos suaves del acento, el brillo, el foco y la portada del
Inicio se calculan a partir de `accent`. Las variables que se pueden cambiar son `accent`, `accent-text`,
`on-accent`, `bg`, `field`, `surface`, `surface-2`, `surface-3`, `sidebar`, `border`, `border-strong`, `text`,
`text-2`, `text-3`, `ok`, `warn`, `danger`, `brand`, `logo-bg`, `logo-fg`, `accent-soft`, `accent-strong`, `hover`,
`active`, `glow`, `lane-0` a `lane-5` (los colores de las gráficas) y `radius`, `radius-sm` y `radius-lg`. Solo se
admiten colores (`#7c3aed`, `rgb(…)`, `hsl(…)`, `color-mix(…)`) y medidas: nada de `url()` ni CSS suelto, así que un
tema que te pasen no puede cambiar otra cosa que los colores.

Los temas propios se guardan en `~/.necodemicon/themes/<id>.json` y el elegido en `~/.necodemicon/settings.json`
(`skin`). Son de este equipo, no del proyecto. El planner tiene su propio aspecto, en su menú de apariencia.

## Seguridad

El dashboard puede modificar ficheros y ejecutar comandos, así que está protegida para que ninguna web externa pueda usarla:

- Escucha solo en `127.0.0.1` por defecto.
- Rechaza peticiones con una cabecera `Host` no local (protección frente a *DNS rebinding*).
- Las peticiones que modifican algo exigen la cabecera `X-Neco` (protección CSRF).
- La terminal exige además `Origin` propio y un token aleatorio por arranque.

:::danger
No expongas el dashboard en una interfaz de red pública (`--host 0.0.0.0`). Da acceso a una shell en tu máquina.
:::
