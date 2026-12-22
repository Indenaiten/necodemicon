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
| Componentes | Cuántos tienen test | Ver ([componentes](componentes.md)) |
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
- **Memoria**: tarjetas por memoria, explorador de páginas y fuentes con editor, añadir fuentes, lint y búsqueda.
- **Recursos**: plantillas activas y una tabla por tipo (agentes, skills, reglas, hooks, prompts, MCPs, herramientas, componentes). Los recursos de plantilla llevan la etiqueta `TEMPLATE`. Desde cada tabla se puede añadir, quitar, crear un recurso local y, en MCPs, verificar la conexión.

**Pie**
- **Terminal**: abre el panel de [terminal integrada](terminal.md).
- **Diagnóstico**: avisos de la resolución (recursos no encontrados, marketplaces inaccesibles…).
- **Marketplace**: búsqueda, filtro por tipo, vista previa, añadir, y gestión de marketplaces.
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

## Seguridad

El dashboard puede modificar ficheros y ejecutar comandos, así que está protegida para que ninguna web externa pueda usarla:

- Escucha solo en `127.0.0.1` por defecto.
- Rechaza peticiones con una cabecera `Host` no local (protección frente a *DNS rebinding*).
- Las peticiones que modifican algo exigen la cabecera `X-Neco` (protección CSRF).
- La terminal exige además `Origin` propio y un token aleatorio por arranque.

:::danger
No expongas el dashboard en una interfaz de red pública (`--host 0.0.0.0`). Da acceso a una shell en tu máquina.
:::
