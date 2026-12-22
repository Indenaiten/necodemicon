---
title: Servicios con Docker
description: Bases de datos, correo de pruebas, Penpot, AFFiNE, traducciones, logs… en marcha en tu equipo con un clic, servicios propios en service/, los compose de tus apps y un panel de Docker.
---

# Servicios

La página **Servicios** (grupo Operación) arranca lo que el proyecto necesita en tu equipo: bases de datos, colas, un
correo de pruebas, herramientas como **Penpot** o **AFFiNE**… Todo con **Docker**, sin escribir un `docker-compose` a
mano, y la IA sabe cómo conectarse (se apunta en su `AGENTS.md`).

Hace falta Docker Desktop (Windows y macOS) o Docker Engine (Linux), en marcha.

## Del proyecto

Enseña, cada uno en su tarjeta, con su estado (en marcha, a medias, parado, sano o con fallos), sus puertos, cómo
conectarse y el usuario para entrar:

- **Del catálogo**: los que has añadido.
- **Propios**: los de `service/<nombre>/` (ver más abajo).
- **De las apps**: el `compose.yaml` o `docker-compose.yml` que ya tenga el proyecto o cualquiera de sus repositorios.
  Se arrancan igual que si hicieras `docker compose up -d` en su carpeta.

Cada tarjeta tiene **Abrir** (la web del servicio, cuando la tiene), **Arrancar**, **Parar** y **Registros** (se
actualizan solos, con filtro y resaltando los errores). En **⋯**: reiniciar, descargar las imágenes nuevas, construir la
imagen (si tiene Dockerfile), editar el compose, copiarlo a `service/` para cambiarlo, o quitarlo. Quitar un servicio
borra sus contenedores, **no sus datos**: los volúmenes se quedan.

Los servicios de varios contenedores (Penpot tiene seis) enseñan cuántos están en marcha y el estado de cada uno. Los
trabajos que se ejecutan una vez (como la migración de AFFiNE) no cuentan como parados cuando terminan bien.

## Catálogo

| Categoría | Servicios |
|---|---|
| Bases de datos | PostgreSQL, MySQL, MongoDB, Redis, Valkey |
| Búsqueda e IA | Qdrant, Meilisearch, Crawl4AI |
| Colas | RabbitMQ |
| Correo | Mailpit |
| Almacenamiento | MinIO (S3) |
| Identidad | Keycloak |
| Observabilidad | Grafana LGTM (Grafana, Loki, Tempo, Mimir, OpenTelemetry), Graylog |
| Diseño | Penpot, con su servidor MCP |
| Notas | AFFiNE |
| Traducción | Tolgee, Weblate |
| Automatización | Activepieces |
| Escritorio remoto | RustDesk Server |

Cada uno dice cuánto se descarga la primera vez y qué puertos usa. Si uno de sus puertos ya lo ocupa otro servicio o un
contenedor en marcha, lo avisa antes de añadirlo. **Añadir** lo apunta en el proyecto y lo arranca.

:::note Supabase
Supabase son más de diez contenedores con ficheros de configuración propios. Lo más cómodo es su CLI, que gestiona su
Docker: `npx supabase init` y `npx supabase start` en la carpeta de la app.
:::

### Contraseñas

Ningún compose lleva contraseñas. Los que las necesitan usan un **secreto** (por ejemplo `POSTGRES_PASSWORD`) con un valor
de desarrollo por defecto; la tarjeta avisa de cuáles usan aún ese valor. Pon el tuyo en **Secretos** y se inyecta al
arrancar. En los propios, escribe `${NOMBRE}` en el compose y guarda `NOMBRE` en Secretos.

### Solo en tu equipo

Los puertos se abren en `127.0.0.1`: nadie de tu red llega a ellos. La excepción es RustDesk, que tiene sentido desde
otros equipos; su tarjeta lo marca con **red local**.

## Servicios propios

**Servicio propio** crea `service/<nombre>/compose.yaml` en el proyecto (va en su git, para que lo tenga todo el
equipo), de tres formas:

- **Una imagen**: un compose con una imagen de ejemplo, para cambiarla.
- **Un Dockerfile**: tu propia imagen, construida desde esa carpeta (`build: .`).
- **Uno del catálogo**: su compose tal cual, para cambiar puertos, versiones o lo que haga falta.

El editor (⋯ → **Editar el compose**) tiene el `compose.yaml`, el `Dockerfile` y el `.env.example` de la carpeta, con
números de línea. Al guardar (`Ctrl+S`), Docker lo comprueba (`docker compose config`) y, si no lo acepta, dice por qué y
marca la línea. Un YAML roto no se guarda.

## Docker

La pestaña **Docker** es un panel de todo Docker en la máquina:

- La versión, la memoria y las CPU del motor.
- Cuánto ocupan las imágenes, los contenedores, los volúmenes y la caché de construcción, y cuánto se puede recuperar.
  **Limpiar** borra solo lo que no se usa: imágenes sin etiqueta, contenedores parados o la caché de `docker build`.
  Los volúmenes (los datos) no se limpian desde aquí.
- Todos los contenedores (**del proyecto**, **en marcha** o **todos**), con su proyecto, imagen, estado y puertos, para
  arrancarlos, pararlos, reiniciarlos, ver sus registros o borrarlos. Con los que no son del proyecto pide confirmación.

La página solo pregunta a Docker mientras la tienes delante.

## Desde la terminal

```bash
neco service catalog                 # el catálogo
neco service up postgres penpot      # los añade y los arranca
neco service list                    # su estado
neco service logs penpot             # los registros (con --follow, en vivo)
neco service stop penpot
neco service remove penpot           # quita sus contenedores; los datos se quedan
neco service new api --dockerfile    # service/api/ con compose.yaml y Dockerfile
neco service new pg --from postgres  # copia el del catálogo para cambiarlo
```

## Tus propios servicios en un marketplace

Un servicio del catálogo es un `services/<nombre>.yaml` en un marketplace. Para uno de un contenedor basta con `image`,
`ports`, `env` y `volumes`; para varios, `compose:` con sus servicios (cuyos nombres empiezan por el del servicio, como
`penpot-backend`) y sus volúmenes. Ver [Plantillas y marketplace](plantillas-marketplace.md).

```yaml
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
