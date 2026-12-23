<div align="center">

<img src="web/brand/mago.png" width="132" alt="" />

# Necodemicon

**Invoca orden en el caos.**

Un framework de desarrollo con IA que vive en tu ordenador.<br/>
Reúne los asistentes, el planner, el código, las notas, los servicios y los secretos de cada proyecto,<br/>
y hace que todas tus IA trabajen con el mismo contexto.

[Instalar](#instalar) · [Empezar](#empezar-en-cinco-minutos) · [Qué trae](#qué-trae) · [Comandos](#la-terminal) · [Documentación](#documentación) · [Contribuir](#trabajar-en-necodemicon)

</div>

---

Cada asistente de código tiene su fichero de instrucciones, empieza de cero en cada sesión y no deja rastro de lo que hizo. Necodemicon pone orden: declaras **una vez** qué debe saber la IA y qué puede hacer, y cada asistente lo recibe en su formato. Los tickets, las notas y las decisiones son ficheros Markdown en tu disco que la IA también lee.

- **Sin nube ni cuenta.** Todo corre en tu ordenador y se guarda en ficheros normales, con git.
- **Con el asistente que quieras.** OpenCode, Claude Code, Codex, Gemini CLI, GitHub Copilot y Grok Build.
- **Vale para lo que ya tienes.** `neco adopt` convierte una carpeta con tu código en un proyecto, con cada repositorio como una app.
- **Se recrea con un comando.** `neco summon org/mi-manifiesto` monta el proyecto entero en otro ordenador.
- **En español y en inglés**, en el ordenador y en el móvil, donde se instala como una aplicación.

![El inicio de un proyecto en Necodemicon](website/static/img/guias/inicio.webp)

## Instalar

No hace falta tener nada: el instalador trae Node.js y Git si faltan, instala la última versión y abre el dashboard.

**Windows** (PowerShell)

```powershell
irm https://raw.githubusercontent.com/Indenaiten/necodemicon/main/scripts/install.ps1 | iex
```

**macOS y Linux**

```bash
curl -fsSL https://raw.githubusercontent.com/Indenaiten/necodemicon/main/scripts/install.sh | bash
```

**A mano**, con Node.js 20 o superior y git:

```bash
npm install -g github:Indenaiten/necodemicon#release
```

Lo demás (asistentes, Docker, Java, Python, bases de datos…) se instala desde el dashboard. Para actualizar, `neco update`.

## Empezar en cinco minutos

```bash
neco                              # abre el dashboard: http://localhost:4666
```

1. **Crea el proyecto** en **Nuevo proyecto**: desde cero, en una carpeta que ya tenga código o desde el repositorio de tu equipo.
2. **Instala un asistente** en **Asistentes** y conecta tu cuenta.
3. **Crea un ticket** en el planner y pulsa **Trabajar con IA**.

El asistente se abre con el ticket, las reglas, la memoria y las decisiones del proyecto. Al terminar, el ticket tiene sus commits, el tiempo y el coste, y con un botón más, su pull request.

Lo mismo desde la terminal:

```bash
neco init tienda --template react-spa
cd tienda
neco planner new "Pantalla de pago"
neco work TIEN-1 --pr
```

¿Ya tienes el código? En la carpeta donde esté, `neco adopt` encuentra tus proyectos, enseña lo que va a hacer y pregunta antes de mover nada.

## Qué trae

| | |
|---|---|
| ![El planner](website/static/img/guias/tablero.webp) | ![La Oficina](website/static/img/guias/oficina.webp) |
| ![El Marketplace](website/static/img/guias/marketplace.webp) | ![Las branches de todos los repositorios](website/static/img/guias/git.webp) |

### La IA

| | |
|---|---|
| **Asistentes** | Se instalan con un clic. Comparten agentes, skills, reglas, prompts, hooks y conexiones MCP |
| **Oficina** | Quién está trabajando ahora, sobre qué fichero y si te espera. Se entra en cada sesión y se le contesta |
| **Memoria** | Lo que la IA aprende del proyecto y por dónde seguir en la próxima sesión, sea con el asistente que sea. En la misma página, la personal: lo que sabe de ti, solo en tu ordenador |
| **Marketplace** | Agentes, skills, reglas, plantillas y más de 70 MCP listos para añadir, y colecciones propias |
| **MCP de Necodemicon** | El proyecto entero como herramientas, para tus asistentes y para ChatGPT, Claude o Gemini, con registro de cada llamada |
| **Actividad** | Qué ha hecho, cuánto código ha escrito, cuánto ha costado, revisiones y evaluaciones |

### El trabajo

| | |
|---|---|
| **Planner** | Tablero, épicas, sprints y tickets en Markdown. Del ticket a la pull request, en su branch |
| **Workspace y Git** | Las apps con su README, su changelog y sus TODOs, y todas las branches de todos los repositorios en una página |
| **Editor y terminal** | VS Code y terminales de verdad en el navegador, abajo, arriba, a un lado, a pantalla completa o en su pestaña. También desde el móvil, con sus teclas |
| **Catálogo** | Piezas probadas, con versiones, que tú y la IA reutilizáis. Las copias se actualizan sin perder tus cambios |
| **API** | Especificaciones OpenAPI navegables, con pruebas y un editor visual |

### El conocimiento

| | |
|---|---|
| **Notebook** | Páginas, bloques y bases de datos al estilo de Notion, en Markdown y compatibles con Obsidian |
| **Pocket** | La documentación, las referencias y las webs del proyecto, con carpetas, etiquetas y notas |
| **Documentación** | Todas las del proyecto juntas, y sus webs (Docusaurus, VitePress, Starlight, MkDocs, Storybook…) arrancadas con un clic |
| **Medios** | Imágenes, vídeos, documentos y diagramas de todo el proyecto, con capturas y un editor de imágenes vectorial y de píxeles |

### Lo que necesita para arrancar

| | |
|---|---|
| **Servicios** | PostgreSQL, Redis, Penpot, Mailpit, Keycloak… con Docker. Comunes al equipo, privados o para todos tus proyectos |
| **Tecnologías** | Varias versiones de Node, Java, Python, Go… a la vez, y la que pide cada proyecto |
| **Scripts** | Los comandos que ya tienen tus apps, con los secretos si hacen falta |
| **Secretos** | Cifrados en tu ordenador, en git con SOPS, en pass, en Infisical o en OpenBao. La IA ve los nombres, nunca los valores |
| **Salud** | En qué estado está todo y cómo arreglar lo que falla |

## Dónde se guarda cada cosa

```text
tienda/
├── manifest/         la configuración del proyecto: con ella se recrea entero       ⎇ su git
├── planner/          tickets, épicas y sprints                                      ⎇ su git
├── notebook/         las notas                                                      ⎇ su git
├── pocket/           los sitios web guardados                                       ⎇ su git
├── catalog/          las piezas reutilizables                                       ⎇ su git
├── workspace/        las apps, cada una con su git, y donde se abre cada asistente
├── docs/             la documentación y las decisiones
├── service/          tus propios servicios de Docker
└── .necodemicon/     lo que es solo tuyo: memoria de la IA, sesiones, registros y contenido privado
```

Cada carpeta con su git se conecta a su repositorio desde **Ajustes → Compartir** y se sincroniza sola. Así el código, los tickets y las notas no se mezclan en el mismo historial.

En `~/.necodemicon/` está lo que es de tu ordenador: los secretos cifrados, tu perfil, tu memoria personal, tus contraseñas y la lista de proyectos. `NECO_HOME` cambia esa carpeta, y `neco paths` lo enseña todo con detalle.

### Trabajar en equipo

```bash
neco sync setup org/tienda-manifiesto     # una persona publica el manifiesto
neco summon org/tienda-manifiesto         # las demás recrean el proyecto: apps, tickets, notas y servicios
```

Notas, sitios y tickets pueden ser **privados**: se quedan en tu ordenador, y no los ven ni el equipo ni la IA.

## La terminal

Todo lo del dashboard se hace también con `neco`. Lo más usado:

| Comando | Qué hace |
|---|---|
| `neco` | Abre el dashboard (el del proyecto, si estás dentro de uno) |
| `neco init [nombre]` · `neco adopt` | Crea un proyecto, de cero o con el código que ya tienes |
| `neco summon <qué>` | Invoca cualquier cosa: `app api-node`, `service postgres`, `doc rfc "Pagos"`, `claude`, un proyecto entero… |
| `neco work TIEN-1 [--worktree] [--pr]` | La IA trabaja en un ticket, en su branch |
| `neco pr TIEN-1` · `neco review TIEN-1` | Pull request y revisión con IA |
| `neco run claude` | Abre un asistente con el contexto del proyecto |
| `neco add agent architect` · `neco marketplace <texto>` | Añade recursos y busca más |
| `neco git` · `neco git pull` | El estado de todos los repositorios, o pull en todos |
| `neco service up postgres` · `neco runtimes use node@22` | Servicios y tecnologías |
| `neco secrets set TOKEN` · `neco scripts run dev` | Secretos y scripts |
| `neco notebook` · `neco pocket` · `neco doc` · `neco api` · `neco media` | El conocimiento del proyecto |
| `neco me remember "…"` | Apunta algo que la IA debe saber de ti en todos tus proyectos |
| `neco health` · `neco doctor` | Qué falla y cómo se arregla |
| `neco help` | Todos los comandos |

## Documentación

Va dentro de la instalación y siempre es la de tu versión. Se abre con el botón **?** del dashboard (o en `http://localhost:4666/docs`), con buscador y sin internet. El **?** junto al título de cada página abre su guía al lado.

También se lee aquí:

| | |
|---|---|
| **Empezar** | [Qué es](website/docs/intro.md) · [Instalación](website/docs/instalacion.mdx) · [Primeros pasos](website/docs/primeros-pasos.md) · [Conceptos](website/docs/conceptos.md) · [El dashboard](website/docs/guias/consola-web.md) · [Desde otro dispositivo](website/docs/guias/otro-dispositivo.md) |
| **Proyecto y equipo** | [Crear e invocar](website/docs/guias/invocar.md) · [Compartir](website/docs/guias/config-sync.md) · [Apps y repositorios](website/docs/guias/workspaces-repos.md) · [Equipo](website/docs/guias/equipo.md) · [Perfil y contraseñas](website/docs/guias/perfil.md) · [Lo privado](website/docs/guias/privado.md) |
| **Tickets** | [Planner](website/docs/guias/planner.md) · [Del ticket a la pull request](website/docs/guias/ticket-pr.md) · [Sesiones](website/docs/guias/sesiones-ia.md) · [Revisión](website/docs/guias/revision.md) |
| **La IA** | [Asistentes](website/docs/guias/asistentes.md) · [Oficina y actividad](website/docs/guias/actividad.md) · [Agentes y prompts](website/docs/guias/agentes-prompts.md) · [Permisos](website/docs/guias/permisos.md) · [Memoria](website/docs/guias/memoria.md) · [Coste](website/docs/guias/uso-coste.md) · [Evaluación](website/docs/guias/evaluacion.md) · [MCP](website/docs/guias/mcp.md) · [MCP de Necodemicon](website/docs/guias/mcp-necodemicon.md) |
| **Código** | [Workspace](website/docs/guias/workspace.md) · [Git](website/docs/guias/git.md) · [Catálogo](website/docs/guias/catalogo.md) · [Plantillas de apps](website/docs/guias/plantillas-apps.md) · [API](website/docs/guias/api.md) · [Terminal y VS Code](website/docs/guias/terminal.md) |
| **Conocimiento** | [Notebook](website/docs/guias/notebook.md) · [Pocket](website/docs/guias/pocket.md) · [Documentación](website/docs/guias/documentacion.md) · [Decisiones](website/docs/guias/decisiones.md) · [Medios](website/docs/guias/medios.md) |
| **Operación** | [Servicios](website/docs/guias/servicios.md) · [Tecnologías](website/docs/guias/tecnologias.md) · [Herramientas](website/docs/guias/herramientas.md) · [Scripts](website/docs/guias/scripts.md) · [Secretos](website/docs/guias/secretos.md) · [Salud](website/docs/guias/salud.md) |
| **Recursos** | [Recursos](website/docs/guias/recursos.md) · [Plantillas y marketplace](website/docs/guias/plantillas-marketplace.md) |
| **Referencia** | [Comandos](website/docs/referencia/cli.md) · [Manifiesto](website/docs/referencia/manifiesto.md) · [Ficheros generados](website/docs/referencia/ficheros-generados.md) · [Formato de recursos](website/docs/referencia/formato-recursos.md) · [Problemas frecuentes](website/docs/problemas.md) |

## Seguridad

- El dashboard solo contesta a tu propio ordenador. Para entrar desde el móvil hace falta una puerta que pongas tú: [cómo se hace](website/docs/guias/otro-dispositivo.md).
- Los secretos y las contraseñas van cifrados y nunca se le dan a la IA. Un hook impide que lleguen a un commit.
- El acceso remoto del MCP está apagado hasta que lo enciendes, y cada conexión la apruebas tú.
- Los contenedores abren sus puertos solo en `127.0.0.1`.

## Trabajar en Necodemicon

```bash
git clone https://github.com/Indenaiten/necodemicon.git
cd necodemicon
npm run setup        # dependencias y compilación del planner
npm link             # usa esta copia como comando neco
npm test
```

| Carpeta | Qué hay |
|---|---|
| `bin/`, `src/` | El comando `neco`, el servidor y todo el núcleo. JavaScript, sin compilar |
| `web/` | El dashboard: Preact y htm, sin compilar |
| `planner/` | El planner: TypeScript y React |
| `marketplace/` | Los recursos, servicios, plantillas y piezas que vienen de serie |
| `website/docs/` | La documentación |
| `test/` | Las pruebas |

### Publicar una versión

Se trabaja en `develop`. En cada push y pull request, la action [`tests`](.github/workflows/tests.yml) pasa las pruebas y dice qué versión saldría. Al hacer merge en `main`, la action [`release`](.github/workflows/release.yml) hace el resto:

1. Calcula la versión con los commits desde el último tag ([Conventional Commits](https://www.conventionalcommits.org/es/v1.0.0/)): `tipo!:` o `BREAKING CHANGE` sube la mayor, `feat` la menor y lo demás el parche. Un pie `Release-As: 3.0.0` la fija a mano.
2. Pasa las pruebas, compila el planner y crea el tag.
3. Publica la branch `release`, que es lo que se instala, y la release de GitHub con las novedades.

`node scripts/release.mjs plan` dice qué versión saldría. Si algo falla a mitad, se relanza la action y retoma el tag ya creado.

## Licencia

[MIT](https://opensource.org/license/mit). Los logos de productos son de [Simple Icons](https://simpleicons.org) (CC0); las marcas son de sus dueños.
