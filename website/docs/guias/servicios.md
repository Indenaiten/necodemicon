---
title: Servicios y programas
description: Bases de datos, Penpot, correo de pruebas y lo que haga falta con Docker, y los programas de tu ordenador (Git, GitHub CLI, Docker…), instalados y gestionados desde el mismo sitio.
---

# Servicios y programas

La página **Servicios** (grupo Operación) reúne lo que tu proyecto necesita y no es código tuyo:

![El catálogo de servicios](/img/guias/servicios.webp)

- **Servicios**: van en **Docker**. Bases de datos, colas, un correo de pruebas, Penpot, Excalidraw… Se arrancan y se paran cuando los usas.
- **Programas**: se instalan en tu ordenador. Git, GitHub CLI, Docker, Tailscale, ShareX…

La misma página, en la pantalla de proyectos, enseña lo **global**: lo que comparten todos.

Para los servicios hace falta Docker Desktop (Windows y macOS) o Docker Engine (Linux) en marcha. Si no lo tienes, se instala desde aquí mismo. Los programas no lo necesitan. Los lenguajes (Node, Java, Python…) tienen su página: [Tecnologías](tecnologias.md).

| Pestaña | Qué tiene |
|---|---|
| **En uso** | Lo que ya tiene el proyecto: servicios del catálogo, propios, de las apps y programas |
| **Catálogo** | Todo lo que se puede añadir, con buscador, categorías y orden |
| **Docker** | Todos los contenedores del ordenador y el espacio que ocupan |

## Para quién es cada servicio

Al añadirlo se elige:

| | Quién lo ve | Dónde queda |
|---|---|---|
| **Común al proyecto** | El equipo entero: a quien no lo tenga le sale para instalarlo | En el manifiesto |
| **Privado** | Solo tú, en este proyecto | En `.necodemicon/private/`, fuera de git |
| **Global** | Solo tú, en todos tus proyectos, con una única copia en marcha | En `~/.necodemicon/services/` |

Se cambia cuando quieras en **⋯ → Hacerlo común al proyecto** o **Hacerlo privado**, sin tocar sus datos.

Los programas son siempre globales, porque solo hay uno por ordenador. Con **⋯ → Apuntado en el manifiesto del proyecto** quien [recree el proyecto](invocar.md) sabrá que lo necesita.

## Instalar sin quedarte mirando

La instalación se ve en un panel lateral con lo que va haciendo. Puedes cerrarlo: sigue por detrás y vuelve a abrirse desde **En marcha**, en la cabecera. Ahí están también las terminales, los servicios y las webs de documentación arrancadas, para entrar o pararlas.

## Cada tarjeta

Enseña el estado (en marcha, a medias, parado, con fallos), los puertos, cómo conectarse y el usuario para entrar.

- **Abrir** lleva a su web, cuando la tiene.
- **Arrancar** y **Parar**.
- **Logs**: en directo, con filtro y con los errores resaltados.
- **⋯**: reiniciar, descargar las imágenes nuevas, construir la imagen, editar el compose, copiarlo a `service/` para cambiarlo, crear un ticket o quitarlo.

Quitar un servicio borra sus contenedores, **no sus datos**: los volúmenes se quedan.

Los de varios contenedores (Penpot tiene seis) dicen cuántos están en marcha. Los trabajos que se ejecutan una sola vez, como una migración, no cuentan como parados al terminar bien.

### Entrar en su terminal

**⋯ → Entrar en su terminal** abre una shell dentro del contenedor, en la [terminal integrada](terminal.md). Si el servicio tiene varios contenedores, eliges en cuál. El botón **Terminal** de la cabecera de la página deja elegir cualquier servicio, y tiene **Entrar como root** para lo que lo necesite.

## Catálogo de servicios

| Categoría | Servicios |
|---|---|
| Bases de datos | PostgreSQL, MySQL, MongoDB, Redis, Valkey |
| Búsqueda e IA | Qdrant, Meilisearch, Crawl4AI |
| Colas y mensajería | RabbitMQ |
| Correo | Mailpit |
| Almacenamiento | MinIO (S3) |
| Identidad | Keycloak |
| Observabilidad | Grafana LGTM (Grafana, Loki, Tempo, Mimir, OpenTelemetry), Graylog |
| Diseño | Penpot (con su servidor MCP), draw.io, Excalidraw, GIMP, Inkscape, Krita |
| Notas y conocimiento | AFFiNE |
| Traducción | Tolgee, Weblate |
| Automatización | Activepieces |
| Escritorio remoto | RustDesk Server |

Cada uno dice cuánto se descarga la primera vez y qué puertos usa. Si uno ya está ocupado, avisa de quién lo usa antes de añadirlo.

:::note[Supabase]
Son más de diez contenedores con ficheros propios. Lo más cómodo es su CLI, que gestiona su Docker: `npx supabase init` y `npx supabase start` en la carpeta de la app.
:::

### Contraseñas

Ningún compose lleva contraseñas escritas. Los servicios que las necesitan usan un **secreto** (por ejemplo `POSTGRES_PASSWORD`) con un valor de desarrollo por defecto, y la tarjeta avisa mientras uses ese. Pon el tuyo en [Secretos](secretos.md) y se le pasa al arrancar. En los tuyos, escribe `${NOMBRE}` en el compose y guarda `NOMBRE` en Secretos.

### Solo en tu ordenador

Los puertos se abren en `127.0.0.1`: nadie de tu red llega a ellos. La excepción es RustDesk, que solo tiene sentido desde otros ordenadores; su tarjeta lo marca con **red local**.

## Servicios propios

**Servicio propio** crea `service/<nombre>/compose.yaml` en el proyecto, dentro de su git, de tres formas:

- **Una imagen**: un compose con una imagen de ejemplo.
- **Un Dockerfile**: tu propia imagen, construida desde esa carpeta.
- **Uno del catálogo**: su compose tal cual, para cambiarle puertos, versiones o lo que haga falta.

**⋯ → Editar el compose** abre el `compose.yaml`, el `Dockerfile` y el `.env.example` con números de línea. Al guardar, Docker lo comprueba; si no lo acepta, dice por qué y marca la línea. Un YAML roto no se guarda.

El `compose.yaml` o `docker-compose.yml` que ya tenga el proyecto o una de sus apps sale también en **En uso**, y se arranca igual que con `docker compose up -d` en su carpeta.

## Programas

Se instalan, actualizan y quitan con el gestor de paquetes de tu sistema: **winget** en Windows, **Homebrew** en macOS y **apt**, **dnf**, **pacman** o **zypper** en Linux.

| Grupo | Programas |
|---|---|
| Lo básico | Git, GitHub CLI, Docker, Homebrew (macOS) |
| Lenguajes | Node.js, nvm, mise, pnpm, Python, uv, Java (Temurin), Maven, Go |
| Autoría del código | Git AI |
| Túneles y red | cloudflared, Tailscale, ngrok |
| Secretos | SOPS, age, gopass, Infisical, OpenBao |
| Capturas e imágenes | Flameshot, ShareX (Windows), Upscayl |

**⋯ → Ver los comandos** enseña exactamente qué se ejecuta en tu sistema, por si prefieres hacerlo a mano. GitHub CLI, Infisical y OpenBao tienen además **Conectar cuenta**.

### Permisos de administrador

- **Windows**: el instalador que los necesita los pide con la ventana de siempre. Acéptala y sigue.
- **macOS y Linux**: lo que lleva `sudo` se abre en la [terminal integrada](terminal.md), donde escribes tu contraseña. Necodemicon no la ve.

### Lo que no se toca

- **Node.js** se actualiza, pero no se desinstala desde aquí: Necodemicon funciona sobre él.
- Un Java de otra distribución o un Maven descomprimido a mano no se actualizan ni se quitan. Puedes instalar Temurin al lado.
- **Python**: cada versión es un paquete distinto. Para tener varias a la vez, mejor [Tecnologías](tecnologias.md).
- **Docker Desktop** puede pedir reiniciar el ordenador y aceptar sus condiciones la primera vez. En Linux, para usarlo sin `sudo`, cierra la sesión y vuelve a entrar.

## Docker

La pestaña **Docker** es un panel de todo Docker en el ordenador:

- La versión, la memoria y las CPU del motor.
- Cuánto ocupan imágenes, contenedores, volúmenes y caché, y cuánto se puede recuperar. **Limpiar** borra solo lo que no se usa. Los volúmenes, que son los datos, no se limpian desde aquí.
- Todos los contenedores, para arrancarlos, pararlos, reiniciarlos, entrar en su terminal, ver sus logs o borrarlos. Con los que no son del proyecto pide confirmación.

## Desde la terminal

```bash
neco service catalog                   # el catálogo
neco service up postgres penpot        # los añade (comunes) y los arranca
neco service up mailpit --private      # solo para ti
neco service up postgres --global      # para todos tus proyectos
neco service install                   # los comunes que te faltan
neco service share mailpit             # de privado a común (unshare, al revés)
neco service list                      # su estado
neco service logs penpot --follow
neco service stop penpot
neco service remove penpot             # quita sus contenedores; los datos se quedan
neco service new api --dockerfile      # service/api/ con compose.yaml y Dockerfile
neco service new pg --from postgres    # copia el del catálogo para cambiarlo
```

## Un servicio tuyo en un marketplace

Es un `services/<nombre>.yaml`. Para un contenedor basta con `image`, `ports`, `env` y `volumes`; para varios, `compose:` con sus servicios (con nombres que empiecen por el del servicio, como `penpot-backend`) y sus volúmenes. Ver [Plantillas y marketplace](plantillas-marketplace.md).

```yaml title="services/mi-herramienta.yaml"
description: Mi herramienta (qué es y para qué sirve)
category: Automatización
url: http://localhost:8090
login: "admin / admin (o el secreto MI_PASSWORD)"
download: ~300 MB
image: miorg/mi-herramienta:1.2
ports: ["8090:8080"]
env:
  ADMIN_PASSWORD: "{{secret:MI_PASSWORD|admin}}"
volumes: ["data:/data"]
secrets: [MI_PASSWORD]
```
