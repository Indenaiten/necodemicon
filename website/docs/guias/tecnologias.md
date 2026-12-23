---
title: Tecnologías
description: Node, Java, Python, Go y veinte más, con varias versiones a la vez y la que pide cada proyecto, para que todo el equipo y la IA usen la misma.
---

# Tecnologías

Un proyecto necesita Node 18, otro Node 22 y otro Java 21. La página **Tecnologías** las instala todas y usa en cada
carpeta la que toca, sin cambiar nada a mano.

![Tecnologías, con lo que pide cada app](/img/guias/tecnologias.webp)

Detrás está [mise](https://mise.jdx.dev), un gestor de versiones de código abierto. La página ofrece instalarlo la primera
vez.

| Grupo | Tecnologías |
|---|---|
| Lenguajes | Node.js, Java, Python, Go, Rust, .NET, PHP, Ruby, Kotlin, Scala, Dart, Flutter, Zig |
| JavaScript | Bun, Deno, pnpm, Yarn |
| Compilar y paquetes | Maven, Gradle, uv, Poetry |
| Infraestructura | Terraform, OpenTofu, kubectl, Helm |

## Instalar una versión

Cada tarjeta lleva un selector con sus ramas más nuevas: elige una y pulsa **Instalar**. Las que tienen **soporte largo**
(LTS) van marcadas, porque son las recomendadas para trabajar. La primera que instales de una tecnología queda por defecto
en este ordenador.

Para una versión exacta, **Otra versión…**: busca entre todas las publicadas, o escribe la que necesites (`20.11.1`) aunque
no salga. Ahí se elige también dónde se va a usar: en el proyecto, en una app, en todo el ordenador o, de momento, en
ninguno. En Java eliges además la distribución; si tu empresa no pide una, deja la primera.

## Fijar la del proyecto

Es lo que evita el «en mi ordenador funciona». La versión queda en el manifiesto, así que el resto del equipo la recibe y
la IA trabaja con ella:

```yaml title="manifest/manifest.yaml"
runtimes:
  node: "22"
  java: temurin-21
```

Si a alguien le falta, la página [Salud](salud.md) lo dice y ofrece instalarla. También al
[recrear el proyecto](invocar.md).

Una app puede pedir la suya. Si ya tiene un `.nvmrc`, un `.java-version`, un `.python-version` o un `.tool-versions`, se
respeta tal cual.

### Cuál se usa

De más a menos cercana:

1. La de la app: su `mise.toml` o los ficheros de arriba.
2. La del proyecto, en el manifiesto.
3. La que hayas puesto por defecto en este ordenador.
4. La que ya tuviera el sistema.

## Lo que ya tienes no se toca

Tu nvm, el Java de Oracle o el Python que instalaste a mano siguen donde estaban y salen como **del sistema**. Las
versiones de aquí se aplican a **lo que abre Necodemicon**: la terminal integrada, los asistentes, los scripts y VS Code.

Para tenerlas también en tus otras terminales, activa mise en ellas; su
[guía](https://mise.jdx.dev/getting-started.html) dice cómo en cada una.

## Desde la terminal

```bash
neco runtimes                          # lo instalado y lo que pide cada carpeta
neco runtimes setup                    # instala mise
neco runtimes versions java            # qué versiones hay
neco runtimes install node@22
neco runtimes use java@temurin-21      # la fija para el proyecto
neco runtimes use node@20 --app web    # solo para una app
neco runtimes use python@3.13 --global # para este ordenador
neco runtimes unuse java               # deja de fijarla
neco runtimes uninstall node@18.20.4
```

La IA lo consulta con `runtimes_list`, del [MCP de Necodemicon](mcp-necodemicon.md).

## Si algo no va

- **«No version is set»** al lanzar un comando: la tecnología está instalada, pero ninguna carpeta la pide y el sistema no
  tiene otra. Ponla por defecto en este ordenador.
- **Un asistente deja de abrirse** al cambiar de Node: los que se instalan con npm van con la versión que había. Reinstálalo
  desde **Asistentes**.
- **Rust en Windows** necesita además las Build Tools de Visual Studio.
