# Necodemicon

Gestor de proyectos estilo **Jira** que guarda todo en **archivos Markdown** dentro de una carpeta. Funciona en local, sin base de datos ni cuentas, y se versiona con **Git/GitHub** como el resto de tu código. Abres la carpeta como abrirías una bóveda de Obsidian y la ves como un tablero de proyecto.

- **Tablero** Scrum/Kanban con arrastrar y soltar, carriles (épica, persona, prioridad) y límites WIP.
- **Backlog** con sprints: planificar, iniciar, completar (lo pendiente pasa al siguiente sprint o al backlog), panel de épicas.
- **Lista** de issues con ordenación, agrupación, columnas configurables, edición en bloque y exportación a CSV.
- **Roadmap** de épicas, sprints e issues con fechas, con barras que se arrastran para cambiar fechas.
- **Sprints**: página con el activo, los planificados y los cerrados (progreso, puntos y días restantes). Los nuevos se llaman `SPRINT-1`, `SPRINT-2`… o con el código que elijas en Ajustes → General.
- **Ajustes**: además de flujo, tipos, prioridades, etiquetas, campos, apariencia, Git e IA, las secciones **Equipo** (trabajo abierto, en curso, del sprint y vencido de cada persona), **Repositorios**, **Plantillas** (crear una issue desde ellas) y **Vistas** (filtros guardados con su recuento, para abrirlos como lista, tablero o backlog).
- **Informes**: burndown, velocidad, flujo acumulado, creadas/resueltas, tiempos de ciclo y entrega, distribuciones.
- **Issue completa**: descripción Markdown con checklist, **checklist** (casillas dentro de la issue, que no son issues aparte como las subtareas; su avance se ve en porcentaje y barra en la issue y en la tarjeta), subtareas, vínculos como en Jira (bloquea / bloqueada por, causa / causada por, duplica, clona, implementa, relacionada), campos personalizados que se crean también desde la propia issue, adjuntos (imágenes, vídeo, audio, documentos; pegar, arrastrar o grabar notas de voz), comentarios, historial de cambios y commits de Git que la tocan.
- **Editor estilo Notion**: modo visual con «/» para insertar bloques (títulos, tareas, tablas, citas, avisos, código, imágenes, vídeos, archivos…), «@» para mencionar y «#» para enlazar issues, bloques de código con lenguaje y resaltado, avisos personalizables (Consejo, Importante, Atención… y los que añadas en Ajustes → Avisos), desplegables (`<details>`) y bloques de 2 a 4 columnas, barra flotante de formato, botones para subir archivos (o pegarlos y arrastrarlos) y grabar notas de voz; o modo Markdown para escribir el texto tal cual. El .md sigue siendo la fuente de verdad.
- **Archivos**: biblioteca con todas las imágenes, vídeos, audios y documentos del proyecto, con búsqueda, visor, descarga y borrado, y para insertarlos en cualquier texto.
- **Búsqueda** con sintaxis tipo JQL (`assignee:me type:bug is:open due:<+7d`), vistas guardadas y paleta de comandos (`Ctrl K`).
- **Varios repositorios**: un tablero puede gestionar varios proyectos de código (página Repositorios, o «Editar proyecto» en el panel general: nombre, enlace al repo y descripción). Cada issue indica a qué repositorios afecta, se ve en tarjetas y listas y se filtra con `repo:api`.
- **Configurable**: estados y flujo, tipos de issue (con iconos), prioridades, etiquetas, personas, campos personalizados y plantillas.
- **Git integrado**: cada cambio hecho en la app se guarda como su propio commit con mensaje Conventional Commits (`feat(KEY-1): crear «…»`, `docs(KEY-1): comentar`, `chore(KEY-1): mover a En curso`…, con trailers `Neco-By`/`Neco-Agent`; se desactiva en Ajustes con `git.autoCommit: false`), el botón «Guardar N» para lo editado fuera de la app, y el botón Sync en la cabecera (solo pull + push de la rama actual; sin remoto avisa de cómo añadirlo) con aviso de novedades, cambio de rama, historial de commits del proyecto y de cada issue con sus diferencias.
- **Personalizable**: piel Arcana (la de Necodemi, con el mago y el emblema) o Clásica, modo claro/oscuro, color de acento, icono (iniciales, emblema, emoji o imagen) y portada por proyecto, en Ajustes → Apariencia.
- **Fotos de perfil** para las personas del proyecto (se guardan en `avatars/`).
- **Novedades**: el icono del reloj, abajo en el menú, abre el changelog de Necodemicon (todos sus cambios por versión). Al lado, enlaces al repositorio del proyecto (deshabilitado si no tiene remoto) y al de Necodemicon.
- **En vivo**: si editas un archivo con otro editor o haces `git pull`, la interfaz se actualiza sola.
- Tema claro y oscuro, atajos de teclado y diseño accesible.

## Tableros y preguntas

En **Workspaces** puedes crear y editar espacios con nombre, clave de tickets, descripción y repositorios. Abre el selector al pie del menú lateral y elige **Todos** o marca los workspaces que quieras ver juntos. Cada workspace tiene sus issues, épicas y sprints y puede tener un sprint activo. La página **Proyecto** muestra la información global. Los tableros existentes conservan sus claves y tickets. Los sprints anteriores pertenecen al workspace principal. El filtro `board:DIS,DEV` también funciona en la lista de issues.

Al crear un ticket de tipo **Pregunta**, elige texto libre, opción única o múltiple, sí/no, nota, número, fecha u orden de preferencia. Cada participante usa su identidad local de Necodemicon (configurada con `NECO_USER` o el usuario de Git). Los participantes que comparten el proyecto por Git sincronizan sus respuestas con el flujo habitual. Cada participante puede enviar y actualizar su respuesta. Los resultados son visibles en el ticket. Cada respuesta se guarda en `issues/<ID>/answers/`.

## Instalar

Necesitas [Node.js](https://nodejs.org) 20 o posterior (22.5 o posterior para el índice de búsqueda; ver «Rendimiento»). Desde cualquier equipo:

```sh
pnpm add -g github:Indenaiten/necodemicon#release
# o: npm install -g github:Indenaiten/necodemicon#release
```

Si pnpm dice que no tiene carpeta global, ejecuta antes `pnpm setup` y abre una terminal nueva.

Para actualizar: `neco update` (`neco update --check` solo avisa). Descarga la última versión publicada; no usa Git.

La rama `release` la genera automáticamente GitHub Actions (`.github/workflows/release.yml`) con cada push a `main`: contiene Necodemicon ya compilado.

Después:

```sh
neco demo ~/ludocon-demo           # proyecto de ejemplo para probar
neco init ~/proyectos/mi-app       # crea un proyecto en una carpeta (vale un repo existente)
cd ~/proyectos/mi-app && neco      # abre el proyecto en el navegador
neco                               # fuera de un proyecto: abre el selector de carpetas
```

La interfaz se abre en `http://127.0.0.1:4646`. Solo escucha en tu equipo.

## Formato de los archivos

Todo es texto plano pensado para leerse en GitHub y fusionarse sin dolor:

```
mi-app/
├── necodemicon.yaml          configuración: clave, estados, tipos, prioridades, personas…
├── issues/
│   ├── APP-12.md             una issue: frontmatter YAML + descripción Markdown
│   └── APP-12/
│       ├── comments/*.md     un archivo por comentario o registro de trabajo
│       ├── attachments/*     adjuntos
│       └── history.jsonl     registro de cambios
├── sprints/
│   ├── S-3.md                sprint: nombre, fechas, estado y descripción
│   └── history.jsonl
└── templates/bug.md          plantillas de issue
```

Una issue:

```markdown
---
id: APP-12
title: Lista de espera cuando la quedada está llena
type: story
status: review
priority: high
assignee: marta
labels: [backend]
sprint: S-3
parent: APP-2
points: 5
due: 2026-12-20
---

Si no quedan plazas, el jugador entra en lista de espera.

- [x] Modelo de datos
- [ ] Aviso al promocionado
```

Puedes editar los archivos a mano: los campos que no conoce la aplicación se conservan. Los comentarios van en archivos separados y los registros se fusionan con `merge=union` (lo configura `neco init` en `.gitattributes`), así que dos personas pueden trabajar a la vez sin conflictos. Las imágenes adjuntas se enlazan con rutas relativas (`APP-12/attachments/captura.png`), que también se ven en GitHub.

## Búsqueda

| Filtro | Ejemplo |
| --- | --- |
| Texto libre (título, descripción, checklist, campos y comentarios) | `lista de espera` |
| Persona | `assignee:me`, `assignee:none`, `assignee:marta` |
| Estado (id, nombre o categoría) | `status:progress,review`, `status:done` |
| Tipo, prioridad, etiqueta | `type:bug priority:high label:ux` |
| Sprint | `sprint:active`, `sprint:SPRINT-3`, `sprint:none` |
| Épica o padre | `epic:APP-2` |
| Repositorio | `repo:api`, `repo:api,web`, `repo:none` |
| Estados especiales | `is:open is:overdue is:blocked is:unassigned` |
| Fechas | `due:<+7d`, `updated:>-3d`, `created:>2026-11-01` |
| Puntos | `points:>=5` |
| Campos personalizados | `cliente:acme`, `revisor:me`, `coste:>100`, `entrega:<2026-12-31`, `urgente:si`, `cliente:none` |
| Negación | `-label:mobile` |

El buscador general (`Ctrl K` en la web, `neco find "texto"` en la terminal) separa los resultados en tickets,
comentarios y personas.

## Repositorios privados

Si el remoto pide autenticación, Necodemicon la pide **una sola vez** (como IntelliJ) y la recuerda:

- En la web, al pulsar **Sync** aparece un diálogo para el token HTTPS (GitHub, GitLab…) o la contraseña de tu clave SSH; el botón muestra un candado si el remoto ya ha rechazado el acceso. También en Ajustes → Git y GitHub → «Acceso al remoto» (probar, cambiar u olvidar).
- En la terminal, `neco sync` lo pregunta si hace falta, o `neco auth --token`, `neco auth --passphrase [--key ~/.ssh/id_ed25519]`, `neco auth --check`, `neco auth --forget`.

Antes de guardarlo se comprueba contra el remoto. Se guarda cifrado (AES-256-GCM) en `.neco/credentials.json`, que está en `.gitignore`, con una clave propia de tu usuario y tu equipo (`~/.necodemicon/secret.key`): nunca se sube al repositorio y copiar la carpeta a otro equipo no copia el acceso. Git lo recibe por `GIT_ASKPASS`/`SSH_ASKPASS`, sin escribirlo en la URL ni en la configuración. Si no guardas nada, se usan las credenciales de Git del sistema (agente SSH, gestor de credenciales…).

## Rendimiento

Con Node 22.5 o posterior, Necodemicon mantiene un índice SQLite con búsqueda de texto completo en `.neco/index.sqlite`. Es local de cada equipo: se añade solo a `.gitignore`, se puede borrar cuando quieras y se reconstruye a partir de los `.md`, que siguen siendo la única fuente de verdad. Se actualiza solo con lo que cambia (al guardar, al editar a mano o tras un `git pull`).

A partir de 3000 issues (`NECO_LARGE` cambia el umbral) la interfaz deja de cargarlas todas: lista, tablero, backlog y roadmap piden al servidor solo la página que se ve, con filas virtualizadas y búsqueda en el servidor. Con más de 10 000 coincidencias el total se muestra como «10.000+».

Medido con un millón de issues en un equipo de 2 núcleos:

| Operación | Tiempo |
| --- | --- |
| Primera indexación | ~3 min (una sola vez) |
| Comprobar cambios al abrir | ~7 s en el servidor; instantáneo en la CLI si no hay archivos nuevos ni borrados |
| `is:open`, filtros por persona o tipo | 2–50 ms |
| Texto libre con cientos de miles de coincidencias | 0,2–0,4 s |
| Recuentos por estado o persona | 30–40 ms |

Con Node 20 todo funciona igual, pero en memoria: va bien hasta unos pocos miles de issues.

En la actividad de un ticket, selecciona **Trabajo realizado**, describe lo que has hecho y pulsa **Registrar trabajo**. La entrada guarda el autor, la fecha y el texto Markdown en la carpeta de comentarios del ticket, con `kind: work` en la cabecera. La duración opcional se introduce en días de 8 horas, horas y minutos. Se guarda como un total de minutos. Los agentes pueden usar `add_comment` con `kind: "work"` y `minutes`.

En **Ajustes → General** puedes elegir puntos ágiles, tallas, tiempo o una escala personalizada con equivalencias en puntos (por ejemplo `Bajo=1, Medio=3, Alto=5`). Cada sprint puede heredar esa escala o elegir otra al crearlo o editarlo. Al cerrar el sprint se guardan por persona los puntos de los tickets completados que tenía asignados. El detalle del sprint muestra el ranking y el perfil acumula los puntos de todos los sprints cerrados del proyecto. Para sprints anteriores sin ranking guardado se usan los tickets disponibles actualmente.

## Proyecto y sprints

En **Proyecto** puedes mantener la descripción en Markdown, los criterios de aceptación y los enlaces a documentación, repositorios y herramientas. El editor de los tickets también está disponible para las descripciones del proyecto y de los sprints, con modos visual, Markdown y vista previa. La descripción se guarda en `project/README.md`. Los adjuntos (1 GB por archivo por defecto, configurable para proyecto y tickets en **Ajustes → General → Límite por archivo adjunto**, con unidades MB, GB o TB) están en `project/attachments/`.

En **Sprints**, crea o edita un sprint para definir sus fechas y su descripción Markdown. Abre **Ver detalle** para consultar el estado, el progreso y la descripción completa. La IA puede leer el contexto con la herramienta MCP `read_brief` y añadir notas con `add_brief_note`. Ambas admiten un identificador de sprint opcional.

Desde el móvil, el selector de secciones da acceso al tablero, a Proyecto, los sprints y los ajustes. `neco start . --port 4650` abre el Planner local en el puerto indicado si está disponible. Este modo deshabilita el selector global de proyectos y sus operaciones de gestión.

## Atajos

`Ctrl K` buscar · `C` crear · `/` filtrar · `G B` tablero · `G L` backlog · `G I` issues · `G R` roadmap · `G M` informes · `G A` actividad · `G P` sprints · `G S` ajustes · `Esc` cerrar · `?` ayuda.

## Línea de comandos

Comandos para el día a día:

```sh
neco summon mi-app && cd mi-app   # crea el proyecto (o «neco summon .» en la carpeta actual)
neco                              # abre el tablero (si ya está abierto, solo enfoca la pestaña)
neco status                       # sprint activo, tu trabajo, lo vencido y el estado de Git
neco start                        # abre el panel de proyectos locales (también «neco hub»)
neco start .                      # abre directamente el tablero de la carpeta actual
neco projects --scan              # busca proyectos en disco y los lista en la terminal
neco sync                         # pull + push, como el botón Sync (los commits ya los hace cada acción)
```

El panel de `neco start` lista los proyectos registrados en el equipo. Desde ahí puedes cambiar de proyecto o usar **Buscar en el equipo** para descubrir otros. Ejecuta `neco start .` desde la carpeta que contiene el `necodemicon.yaml` de un proyecto para abrir su tablero directamente. El Dashboard usa por defecto el puerto 4646 y el planner independiente el 4647. Los repositorios que inicializa Necodemicon empiezan en la rama `main`. Ambos comandos admiten `--port 4646` para elegir un puerto exacto y `--no-open` para usar la URL de la terminal.

Issues, con ID abreviados (`12` = `CLAVE-12`) y valores por nombre o id:

```sh
neco new "Falla el login" -t bug -p alta -a me -s actual -l auth
neco ls                           # abiertas
neco ls type:bug assignee:me      # mismo lenguaje de búsqueda que la web
neco mine                         # lo tuyo
neco show 12                      # detalle con comentarios
neco start 12                     # te la asignas y pasa a «en curso»
neco done 12 13                   # hechas
neco move 12 "en revisión"
neco assign 12 marta
neco comment 12 "Listo para revisar"
neco edit 12                      # abre el .md en tu $EDITOR (o cambia campos: neco edit 12 -p baja)
neco sprint                       # el sprint activo como tablero en la terminal
neco check 12 add "Probar en móvil" # checklist de la issue: add, done N, undo N, rm N
neco log 12                       # commits que tocaron la issue
neco link 12 bloquea 15           # vínculos (bloquea, relacionada, duplica) · neco unlink 12 15
neco attach 12 captura.png        # adjuntar archivos
neco sprint new "Sprint 5" --end 2026-12-20 · neco sprint start S-5 · neco sprint close
neco activity · neco files · neco rm 12
```

`neco help` lista todo y `neco help COMANDO` explica cada uno. Con `--json` la salida sirve para scripts y agentes de IA, que además pueden leer y escribir los mismos archivos.

## IA y agentes

Para que una IA (Claude, Codex, Cursor…) trabaje bien con el planner necesita tres cosas. En la web las tienes,
con su estado y un botón para ponerlas al día, en **Ajustes → IA y agentes**.

1. **Acceso: el servidor MCP.** Se conecta una vez en tu cliente de IA:

   ```sh
   claude mcp add necodemicon -- neco mcp                                    # Claude Code, abierto en la carpeta del proyecto
   claude mcp add necodemicon --scope user -- neco mcp --dir "/ruta/proyecto" # desde cualquier repositorio
   codex mcp add necodemicon -- neco mcp                                     # Codex
   neco mcp --config                                                         # JSON para Claude Desktop, Cursor y otros
   ```

2. **Cómo se trabaja: la skill.** Flujo, herramientas, búsqueda, checklist frente a subtareas, campos y formato.
   Cambia con cada versión: la web avisa si la instalada está desactualizada.

   ```sh
   neco skill --install                       # en .claude/skills del proyecto (va al repo, para todo el equipo)
   neco skill --install ~/.claude/skills      # para todos tus proyectos
   neco skill --zip necodemicon.zip           # paquete para Claude.ai u otros clientes
   ```

3. **Que sepa que hay planner: AGENTS.md / CLAUDE.md.** Un bloque corto (marcado, se puede poner al día sin tocar el
   resto del archivo) que le dice dónde están los tickets, que use el MCP y la skill y cómo nombrar los commits.
   Se añade desde la web; para un repositorio de código en otra carpeta, «Copiar para otro repositorio».

Todo lo que hace la IA queda en el historial firmado como suyo y en tu nombre, con el distintivo «IA», y cada cambio
es su propio commit. Sin MCP, puede usar el CLI: con `NECO_AGENT="Nombre"` sus cambios quedan firmados como suyos.

## Desarrollo

```sh
npm run dev         # interfaz con recarga en caliente (necesita «neco» corriendo en el puerto 4646)
npm run build
npm test            # pruebas del núcleo, del servidor y de extremo a extremo (necesita Chrome)
```

El núcleo (`src/`) no tiene más dependencias que `yaml`; la interfaz (`web/`) usa React y se compila con Vite.

Inspirado en Jira, Linear y [Backlog.md](https://github.com/MrLesk/Backlog.md). Licencia MIT.


## Empezar un proyecto nuevo

```
neco summon mi-proyecto-wiki
cd mi-proyecto-wiki
pnpm start
```

`neco install` (una vez) instala el comando `neco` en el PATH. Desde una copia nueva del repositorio: `pnpm install && pnpm run install`.

`summon` crea la carpeta (o usa la actual con `neco summon .`, sin tocar lo que ya haya) con el proyecto, un `package.json` con el script `start` (`neco open`), `.gitignore` y un repositorio git. Necesita el comando `neco` global (`install.ps1`).

## Desarrollar con una copia del repositorio

```sh
git clone git@github.com:Indenaiten/necodemicon.git
cd necodemicon
pnpm install
pnpm run install     # compila y crea el comando «neco» apuntando a esta copia
```

`neco uninstall` quita ese atajo (por ejemplo, antes de pasarte a la versión instalada con `pnpm add -g`).
