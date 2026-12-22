---
title: Terminal integrada
description: Shells y asistentes dentro de la consola web.
---

# Terminal integrada

La consola web incluye una terminal real: un panel inferior con pestañas donde puedes abrir shells y lanzar los asistentes sin salir del navegador.

## Abrir terminales

- Botón **Terminal** del pie: muestra u oculta el panel.
- **+ Runtime**: shell en el runtime del workspace actual.
- **+ Proyecto**: shell en la raíz del proyecto.

En Windows la shell es PowerShell; en Linux y macOS, la de `$SHELL`.

## Lanzar asistentes

En la sección **Asistentes**, **Lanzar ▸** abre el asistente en una pestaña nueva de la terminal integrada, dentro del runtime. El botón **⌄** permite elegir:

- **Terminal integrada**: dentro de la consola.
- **Terminal externa**: una ventana de terminal del sistema (como `neco run`).

La elección se recuerda para las siguientes veces.

## Comportamiento

- Las sesiones **viven en el servidor**: si recargas la página o la cierras y vuelves a abrirla, las pestañas se reconectan con su historial.
- Al cerrar una pestaña (✕) se termina su proceso. Al parar la consola (`Ctrl+C`) se terminan todas.
- **Doble clic** en una pestaña para renombrarla.
- Arrastra el borde superior del panel para cambiar su altura; **⤢** lo maximiza y **▾** lo oculta sin cerrar las sesiones.
- `neco` está en el `PATH` de estas terminales aunque no hayas hecho `npm link`, así los asistentes lanzados ahí pueden usar `neco tools run …`.
- Máximo 16 terminales abiertas a la vez.

## PTY y modo básico

La terminal usa un pseudo-terminal real (`@lydell/node-pty`), así que las interfaces a pantalla completa de los asistentes funcionan con normalidad. Es una dependencia opcional: si no se pudo instalar, el panel lo indica ("modo básico (sin PTY)") y la terminal funciona con tuberías, válido para comandos sencillos pero no para las TUI de los asistentes. En ese caso, lanza los asistentes en una terminal externa.

## Seguridad

La conexión a la shell (WebSocket `/api/terminal/<id>`) solo se acepta con:

- cabecera `Host` local;
- `Origin` de la propia consola (o el indicado con `--allowed-origin`);
- un token aleatorio que se genera en cada arranque de la consola.

Sin estas comprobaciones, cualquier página abierta en tu navegador podría abrir una shell en tu equipo.

## VS Code en el navegador

`neco code` (o la vista **Código** del dashboard) abre VS Code en el navegador sobre el proyecto: explorador, búsqueda, editor, Git, editor de conflictos y extensiones. Usa `code serve-web`; si el equipo no tiene VS Code, descarga una vez el CLI oficial (~10 MB) en `~/.necodemicon/vscode` y este baja el servidor web la primera vez. En el dashboard se sirve a través del propio servidor (`/code/`), solo en `127.0.0.1` y con token aleatorio.
