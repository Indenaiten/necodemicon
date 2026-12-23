---
title: Terminal y VS Code
description: Terminales de verdad y VS Code dentro del dashboard, donde mejor te venga (abajo, arriba, a un lado, a pantalla completa o en su pestaña).
---

# Terminal y VS Code

El dashboard lleva una terminal real y el editor VS Code, para no andar cambiando de ventana. Los dos siguen en marcha aunque recargues la página o la cierres.

## Terminal

Se abre con el botón **Terminal** o con `Ctrl+J`. En Windows es PowerShell; en macOS y Linux, tu shell de siempre.

**Nueva terminal** (`+`) pregunta dónde:

| Opción | Carpeta |
|---|---|
| **En el proyecto** | La raíz, con el código |
| **En la carpeta de los asistentes** | `workspace`, donde se abren OpenCode, Claude… |
| **En tu carpeta** | La de tu usuario |
| **Dentro de un servicio…** | Un contenedor de [Servicios](servicios.md#entrar-en-su-terminal) |

Desde la ficha de una app, **Terminal aquí** la abre en su carpeta. También se abren solas al lanzar un [asistente](asistentes.md), un [script](scripts.md) o un ticket.

### Dónde se ve

Con el botón de disposición eliges:

- **Abajo** o **arriba**, como panel. Arrastra su borde para cambiar el alto.
- **En una columna** a la derecha, con su ancho.
- **A pantalla completa**.
- **En una pestaña nueva** del navegador, para llevarla a otro monitor.

En una pantalla estrecha, estos botones pasan a un menú. El botón **T** (o ese mismo menú) cambia el tamaño de la letra y
copia lo que se ve.

Se recuerda para la próxima vez. Ocultarla no cierra nada: las terminales siguen, y se ven en **En marcha**, en la cabecera.

### Detalles útiles

- **Doble clic** en una pestaña para cambiarle el nombre. Cerrarla termina lo que esté ejecutando (y pregunta antes).
- `Ctrl+C` copia si hay algo seleccionado; si no, interrumpe el programa. `Ctrl+V` pega.
- `neco` funciona dentro aunque no lo tengas en el `PATH`, y las versiones de [Tecnologías](tecnologias.md) también.
- Hasta 32 abiertas a la vez. Al parar Necodemicon se cierran todas.
- La misma terminal puede estar abierta en varias pantallas. Se ajusta a la última que uses; en las demás aparece **Ajustar aquí**.
- En el móvil tiene teclas propias (Esc, Tab, Ctrl, flechas…) y se maneja con el dedo. Ver [La terminal, desde el móvil](otro-dispositivo.md#la-terminal-desde-el-móvil).

:::note[Modo básico]
La terminal usa un pseudo-terminal (`@lydell/node-pty`), que hace falta para las interfaces a pantalla completa de los asistentes. Si no se pudo instalar, el panel dice «modo básico (sin PTY)»: vale para comandos sencillos, y los asistentes conviene abrirlos en una terminal del sistema.
:::

### Seguridad

Una terminal abierta en el navegador es una puerta a tu ordenador, así que la conexión exige tres cosas: que la petición llegue como local, que venga del propio dashboard y un código aleatorio que cambia en cada arranque. Otra página abierta en tu navegador no puede usarla.

## VS Code

**Editor** (grupo Código), o `neco code`, abre VS Code dentro del dashboard con el proyecto, completo: explorador, búsqueda, Git, extensiones y editor de conflictos.

- La primera vez pide permiso para descargar el servidor oficial de VS Code (unos 10 MB) en `~/.necodemicon/vscode`, salvo que ya tengas VS Code instalado.
- Solo escucha en tu ordenador y se entra a través de Necodemicon.
- Cada **app** tiene en su menú **Abrir en VS Code aquí**, **en otra pestaña** o **de escritorio**.

### Varias carpetas a la vez

Arriba hay una pestaña por carpeta abierta. **Abrir otra carpeta** (`+`) ofrece el proyecto, sus apps o cualquier carpeta de tu ordenador. Cada una es un VS Code distinto, y puedes sacarla a su propia pestaña del navegador: en su lugar queda **Traerlo aquí**.

Al cerrar una se descarga del navegador. VS Code sigue arrancado hasta que cierras la última; entonces se queda cerrado hasta que vuelvas a entrar en **Editor**.
