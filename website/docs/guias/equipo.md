---
title: Herramientas del equipo
description: Git, Docker, Node.js, Java, Python y lo demás que necesitan los proyectos, instalado y actualizado desde el dashboard.
---

# Herramientas del equipo

En el dashboard, **Herramientas** (en la barra lateral de la pantalla de proyectos) reúne lo que necesitan tus proyectos y no trae Necodemicon. Cada tarjeta dice si está instalada y con qué versión, y la instala, actualiza o quita con el gestor de paquetes de tu sistema: **winget** en Windows, **Homebrew** en macOS y **apt**, **dnf**, **pacman** o **zypper** en Linux. La salida se ve en directo.

No confundir con las [herramientas del proyecto](herramientas.md), que son scripts con goals que se declaran en cada proyecto.

| Herramienta | Windows | macOS | Linux |
|---|---|---|---|
| Git | winget `Git.Git` | `git` | paquete `git` |
| GitHub CLI | winget `GitHub.cli` | `gh` | `gh` (`github-cli` en Arch) |
| Docker | Docker Desktop (winget) | Docker Desktop (cask `docker-desktop`) | Docker Engine con el script oficial `get.docker.com` |
| Node.js LTS | winget `OpenJS.NodeJS.LTS` | `node` | con nvm, en tu carpeta personal |
| nvm | nvm para Windows (winget) | instalador oficial de nvm | instalador oficial de nvm |
| pnpm | winget `pnpm.pnpm` | `pnpm` | instalador oficial |
| Python | winget (3.14) | `python@3.14` | paquetes del sistema (`python3`, pip y venv) |
| uv | winget `astral-sh.uv` | `uv` | instalador oficial |
| Java (Eclipse Temurin 25, 21 o 17) | winget, con `JAVA_HOME` | cask `temurin@<versión>` | OpenJDK de la distribución |
| Maven | descarga de Maven Central, con su SHA-512 comprobado, en `~/.necodemicon/tools/maven` | `maven` | paquete `maven` |
| Go | winget `GoLang.Go` | `go` | paquete del sistema |
| Homebrew | — | instalador oficial | — |

Java pregunta qué versión instalar: las tres que se ofrecen son las de soporte largo (LTS). Maven necesita Java: si falta, la tarjeta ofrece instalar Java primero. GitHub CLI tiene además **Conectar cuenta**, que abre `gh auth login` en la terminal integrada.

## Permisos de administrador

- **Windows**: los instaladores que necesitan permisos de administrador (Docker Desktop, Node.js, Java…) los piden con la ventana de Windows de siempre. Acéptala y la instalación sigue.
- **macOS y Linux**: lo que lleva `sudo` (los paquetes de Linux, los cask de Homebrew y el propio Homebrew) no puede ejecutarse sin una terminal. Necodemicon te enseña el comando y lo abre en la [terminal integrada](terminal.md), donde escribes tu contraseña. Necodemicon nunca la ve. Cuando termina, la tarjeta se actualiza sola.

**Ver los comandos**, en el menú de cada tarjeta, enseña exactamente qué se ejecuta en tu sistema para instalar, actualizar y desinstalar, por si prefieres hacerlo a mano.

## Lo que no se toca

- **Node.js** no se desinstala desde aquí: Necodemicon funciona sobre él. Sí se actualiza.
- Si tu Java es de otra distribución (Oracle, por ejemplo) o tu Maven lo descomprimiste a mano, no se ofrece actualizarlos ni quitarlos: se haría con otro paquete. Puedes instalar Temurin al lado.
- **Python**: cada versión es un paquete distinto. Se instala la 3.14 y se actualiza la que tengas (la 3.12 sigue en la 3.12).
- **Docker Desktop** puede pedir reiniciar el equipo y aceptar sus condiciones la primera vez que lo abres. En Linux, para usar Docker sin `sudo`, cierra la sesión y vuelve a entrar después de instalarlo.

Lo que se acaba de instalar se ve en Necodemicon sin reiniciarlo: al terminar recarga el `PATH` del sistema. Si aun así no aparece, ciérralo y vuelve a abrirlo.
