---
title: El MCP de Necodemicon
description: Da a cualquier IA (los asistentes del proyecto, Claude Desktop, ChatGPT, Claude o Gemini) acceso al proyecto con herramientas, y registra cada llamada.
---

# El MCP de Necodemicon

Necodemicon trae su propio servidor MCP. Con él, una IA puede leer y gestionar el proyecto entero con herramientas tipadas: el código, la documentación, la memoria, las decisiones, el planner, los servicios, las API, los medios y Git. Cada llamada queda registrada: quién la hizo, con qué argumentos, qué devolvió y cuánto tardó.

![El registro del MCP](/img/guias/mcp.webp)

Hay tres formas de usarlo:

| Quién | Cómo se conecta | Qué hay que hacer |
|---|---|---|
| Los asistentes del proyecto (Claude Code, OpenCode, Codex, Gemini…) | stdio | Nada: lo traen configurado como `necodemicon` |
| Otras apps de este ordenador (Claude Desktop, Cursor, LM Studio…) | stdio | Pegar su configuración (página **MCP → Conectar**) |
| ChatGPT, Claude o Gemini en la web | HTTPS con OAuth | Encender el acceso remoto y publicarlo con un túnel |

## Herramientas

| Herramienta | Qué hace | Cambia el proyecto |
|---|---|---|
| `project_overview` | Resumen: perfil (lema, web, repositorio, licencia, tecnologías, enlaces y equipo), asistentes, repositorios, memoria, planner, documentación, servicios y últimos commits | No |
| `list_files`, `read_file`, `search_code` | Recorrer, leer y buscar en el código (con ripgrep si está instalado) | No |
| `docs_list`, `docs_read` | Los conjuntos de documentación del proyecto y sus páginas | No |
| `memory_search`, `memory_read` | La [memoria](memoria.md) del proyecto, con por dónde va el trabajo | No |
| `memory_save` | Guarda en ella algo que recordar | Sí |
| `memory_handoff` | Apunta dónde queda el trabajo, para la sesión siguiente | Sí |
| `decisions_list` | Las decisiones de arquitectura y su estado | No |
| `services_status` | Los servicios de Docker del proyecto y si están en marcha | No |
| `secrets_list` | Los **nombres** de los secretos, nunca sus valores | No |
| `git_status`, `git_log` | Branch, cambios y commits del proyecto o de un repositorio | No |
| `git_repos` | Todos los repositorios del proyecto: branch, cambios y si están al día | No |
| `api_list`, `api_read` | Las [especificaciones OpenAPI](api.md) y sus operaciones | No |
| `scripts_list` | Los comandos de cada app y los del proyecto | No |
| `runtimes_list` | Las versiones de Node, Java, Python… instaladas y las que pide el proyecto | No |
| `media_list` | Las imágenes, vídeos, documentos y diagramas | No |
| `marketplace_search` | Qué se puede añadir al proyecto | No |
| `project_health` | Lo mismo que `neco doctor`. Solo en este ordenador | No |
| `user_memory` | Tu perfil y tu [memoria personal](memoria.md#tu-memoria-personal). Solo en este ordenador | No |
| `user_remember`, `user_forget` | Apunta o borra algo de tu memoria personal. Solo en este ordenador | Tu memoria |
| `write_file` | Crea o sustituye un fichero de texto | Sí |
| `decision_add` | Registra una decisión | Sí |
| `notebook_search` | Busca en el notebook o lista sus páginas | No |
| `notebook_read` | Lee una página del notebook (y las filas, si es una base de datos) | No |
| `notebook_write` | Crea una página del notebook o cambia su contenido | Sí |
| `catalog_search`, `catalog_read` | Busca en el [catálogo](catalogo.md) y lee una pieza entera: uso, código, cambios y dónde se usa | No |
| `catalog_use` | Copia una pieza a una carpeta o crea un documento desde su plantilla (no pisa ficheros) | Sí |
| `catalog_save` | Guarda código del proyecto como pieza del catálogo | Sí |
| `pocket_search` | Busca en Pocket, los sitios web guardados del proyecto | No |
| `pocket_save` | Guarda un sitio web en Pocket (lee el título de la web si no se lo das) | Sí |
| `planner_*` | Las del planner: buscar, leer, crear y mover tickets, comentar, sprints… | Las que escriben |

La pestaña **Herramientas** de la página MCP las lista todas, marcando las que cambian el proyecto.

Hay cosas que el MCP nunca hace, se conecte quien se conecte:

- No lee ni escribe ficheros `.env`, claves privadas (`.pem`, `id_rsa`…), `.npmrc`, `.netrc`, la carpeta `.git` ni el almacén de secretos.
- No sale de la carpeta del proyecto.
- No enseña lo [privado](privado.md): ni notas, ni sitios, ni tickets privados, ni tus contraseñas personales.
- Por la conexión remota no se ofrece nada tuyo ni de tu ordenador (`user_*`, `project_health`).
- No cambia la configuración de Necodemicon (`manifest/` y `.necodemicon/`) ni los ficheros generados: eso se hace desde el dashboard o con `neco`.
- Si el valor de un secreto del proyecto aparece en una respuesta, lo tapa con `***`.

## Modos: solo lectura o lectura y escritura

Una conexión de **solo lectura** no ve las herramientas que cambian el proyecto, y si intenta usarlas recibe un error. Los asistentes del proyecto usan lectura y escritura. Para otras apps:

```bash
neco mcp serve --read-only
```

En el acceso remoto, cada proyecto compartido tiene un permiso máximo, y cada conexión aprobada o token tiene el suyo. Vale el más restrictivo de los dos: si pasas el proyecto a solo lectura, todas sus conexiones pasan a solo lectura al momento.

## Los asistentes del proyecto

Al aplicar la configuración, Necodemicon añade el MCP `necodemicon` a todos los asistentes del proyecto, con las herramientas del planner incluidas. Su contexto (`AGENTS.md`) explica cuándo usar cada una.

Para quitarlo, apaga el interruptor de **MCP → Conectar → Asistentes de este proyecto**, o pon esto en el manifiesto:

```yaml
# manifest/manifest.yaml
necodemicon_mcp: false
```

Si el proyecto también tiene el MCP del planner (`neco add mcp planner`), el de Necodemicon no repite sus herramientas.

## Otras apps de este ordenador

En **MCP → Conectar → Otras apps de este ordenador** está la configuración lista para copiar. Por ejemplo, para Claude Desktop:

```json
{
  "mcpServers": {
    "necodemicon": {
      "command": "neco",
      "args": ["mcp", "serve", "--dir", "D:/proyectos/mi-tienda"]
    }
  }
}
```

`--dir` le dice qué proyecto abrir, porque esas apps no arrancan en su carpeta. También vale la variable de entorno `NECO_PROJECT`.

## El registro

Cada llamada se guarda en el proyecto, fuera de git, en `.necodemicon/logs/mcp/AAAA-MM.jsonl` (un fichero por mes). Cada entrada lleva:

- el cliente (ChatGPT, Claude Code…) con su versión y, en las remotas, el nombre de la conexión aprobada y la IP;
- la herramienta y sus argumentos;
- si fue bien o el error;
- la duración;
- un extracto de la respuesta (hasta 4.000 caracteres) y su tamaño.

Antes de guardar se tapan los argumentos con nombre de contraseña, token o clave, y los valores de los secretos del proyecto.

En el dashboard, **MCP → Registro** tiene:

- un resumen de los últimos 30 días: llamadas, errores, tiempo medio y llamadas por día;
- un buscador que mira en herramientas, argumentos, respuestas y errores;
- filtros por cliente, herramienta, conexión (local o remota) y resultado;
- orden por fecha, cliente, herramienta o duración;
- el detalle de cada llamada, con la respuesta guardada, para copiarla como JSON o borrarla;
- borrar lo de hace más de 7 o 30 días, o todo el registro.

Desde la terminal:

```bash
neco mcp log                        # las 50 últimas
neco mcp log readme --tool read_file
neco mcp log --client ChatGPT --errors
neco mcp log --json --limit 500     # para procesarlo con otra herramienta
neco mcp log --clear --before 2026-11-01
```

## Acceso remoto: ChatGPT, Claude y Gemini

Las IA de la web no pueden arrancar un programa en tu ordenador: necesitan una URL https. El acceso remoto funciona así:

1. **La puerta.** Necodemicon abre un servidor aparte en `127.0.0.1:47290`. Solo sirve el MCP y su OAuth, nunca el dashboard.
2. **El túnel.** Un túnel o un proxy publica esa puerta en una URL https.
3. **La URL de cada proyecto.** Cada proyecto compartido tiene la suya: `https://<tu-url>/p/<proyecto>/mcp`.
4. **La aprobación.** Al añadir el conector, la app abre una página con un código de 6 letras. Esa conexión entra cuando la apruebas en el dashboard, con el mismo código.

### Encenderlo

En **MCP → Conectar → Acceso remoto**, pulsa **Activar el acceso remoto**. El proyecto queda compartido en solo lectura. Desde ahí puedes:

- cambiar el permiso máximo del proyecto (solo leer, o leer y cambiar);
- dejar de compartirlo: sus conexiones y tokens dejan de valer;
- publicarlo con un túnel;
- ver las conexiones aprobadas y los tokens, y revocarlos.

La puerta vive con el dashboard: se abre al arrancarlo y se cierra al salir. En un servidor sin dashboard, `neco mcp remote serve` la mantiene abierta.

### Publicarlo con un túnel

| Túnel | URL | Necesita | Cómo |
|---|---|---|---|
| Cloudflare Quick Tunnel | Cambia en cada arranque (`*.trycloudflare.com`) | `cloudflared`, sin cuenta | Botón **Arrancar**: Necodemicon lo arranca, lo para y apunta la URL |
| Tailscale Funnel | Fija (`*.ts.net`) | Cuenta de Tailscale con Funnel activado | **Abrir en la terminal** (`tailscale funnel 47290`) y **Detectar la URL** |
| ngrok | Fija (un dominio gratuito) | Cuenta de ngrok y su token | **Abrir en la terminal** (`ngrok http 47290`) y **Detectar la URL** |
| Tu propia URL | La tuya | Un proxy o un túnel con nombre hacia `127.0.0.1:47290` | Escribe la URL base (`https://mcp.midominio.com`) |

`cloudflared`, Tailscale y ngrok se instalan desde el catálogo de [Servicios](servicios.md#programas).

Con el Quick Tunnel la URL cambia cada vez que se arranca, así que hay que volver a añadir el conector en la app. Para uso diario es mejor una URL fija.

### Añadirlo en cada app

- **ChatGPT**:
  1. Ve a Plugins → **Add custom MCP server**.
  2. Pega la URL del MCP, incluido `/mcp`, y elige OAuth.
  3. Aprueba la solicitud en el dashboard.

  OpenAI documenta estos conectores para los planes Business, Enterprise y Edu, en la web. ChatGPT pide confirmación antes de usar las herramientas que cambian el proyecto; las de lectura van marcadas como tales y no la piden.
- **Claude**:
  1. Ve a Ajustes → Conectores → **Añadir conector personalizado**.
  2. Pega la URL. Claude abre la página de autorización.
  3. Aprueba la solicitud en el dashboard.

  Funciona en todos los planes; en Free, con un único conector personalizado. Claude también admite un token personal como «clave de API».

  El modo Research de Claude usa las herramientas sin preguntar: si lo vas a usar, comparte el proyecto en solo lectura.
- **Gemini CLI**: `gemini mcp add --transport http necodemicon <URL>`. Hace OAuth; también admite un token personal en `headers`.
- **Gemini (app)**: Ajustes → Apps conectadas. De momento Google lo limita a cuentas personales en EE. UU. y en inglés.
- **Cualquier otro cliente** con «Streamable HTTP»: la URL y OAuth, o la cabecera `Authorization: Bearer <token>` con un token personal.

### Tokens personales

Son para los clientes que no hacen OAuth y mandan una cabecera `Authorization`. Se crean en **Acceso remoto → Tokens personales**, cada uno con su permiso. El token solo se enseña al crearlo: Necodemicon guarda su huella, no el token. Revocarlo lo corta al momento.

### Seguridad

- **OAuth 2.1 con PKCE (S256).** Los clientes se dan de alta solos (registro dinámico, RFC 7591) y la puerta publica su descubrimiento (RFC 8414 y RFC 9728).
- **Caducidad.** Los tokens de acceso caducan a la hora. Los de refresco cambian en cada uso, y si alguien reutiliza uno viejo se revoca la conexión entera.
- **Aprobación.** Ninguna conexión entra sin que la apruebes en este ordenador. La página pública no se puede incrustar en otra web, y la solicitud caduca a los 10 minutos.
- **Lo que se guarda.** En `~/.necodemicon/mcp/remote.json` solo hay huellas SHA-256 de los tokens.
- **Rebinding.** La puerta solo contesta a sus propias direcciones (127.0.0.1 y la URL pública), contra ataques de DNS rebinding.
- **Límites.** 240 llamadas por minuto por conexión y 30 peticiones de OAuth por minuto por IP.
- **Interruptor.** **Apagar** cierra todo el acceso remoto al momento. Las conexiones aprobadas se conservan para cuando lo vuelvas a encender.

### Desde la terminal

```bash
neco mcp remote                      # estado, URL y solicitudes pendientes
neco mcp remote on --url https://mcp.midominio.com
neco mcp remote on --write           # comparte el proyecto con permiso de escritura
neco mcp remote approve QA2-MJL      # aprueba una solicitud (con --write, en escritura)
neco mcp remote reject QA2-MJL
neco mcp remote token "Gemini CLI"   # token personal de solo lectura
neco mcp remote serve                # la puerta sin el dashboard
neco mcp remote off
```
