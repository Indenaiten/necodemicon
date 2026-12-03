# Necodemicon

Gestor de proyectos estilo **Jira** que guarda todo en **archivos Markdown** dentro de una carpeta. Funciona en local, sin base de datos ni cuentas, y se versiona con **Git/GitHub** como el resto de tu código. Abres la carpeta como abrirías una bóveda de Obsidian y la ves como un tablero de proyecto.

- **Tablero** Scrum/Kanban con arrastrar y soltar, carriles (épica, persona, prioridad) y límites WIP.
- **Backlog** con sprints: planificar, iniciar, completar (lo pendiente pasa al siguiente sprint o al backlog), panel de épicas.
- **Lista** de issues con ordenación, agrupación, columnas configurables, edición en bloque y exportación a CSV.
- **Roadmap** de épicas con barras que se arrastran para cambiar fechas.
- **Informes**: burndown, velocidad, flujo acumulado, creadas/resueltas, tiempos de ciclo y entrega, distribuciones.
- **Issue completa**: descripción Markdown con checklist, subtareas, vínculos (bloquea, relacionada, duplica), adjuntos (imágenes, vídeo, audio, documentos; pegar, arrastrar o grabar notas de voz), comentarios, historial de cambios y commits de Git que la tocan.
- **Búsqueda** con sintaxis tipo JQL (`assignee:me type:bug is:open due:<+7d`), vistas guardadas y paleta de comandos (`Ctrl K`).
- **Configurable**: estados y flujo, tipos de issue (con iconos), prioridades, etiquetas, personas, campos personalizados y plantillas.
- **Git integrado**: estado, commit, pull, push y sincronizar desde la barra lateral.
- **En vivo**: si editas un archivo con otro editor o haces `git pull`, la interfaz se actualiza sola.
- Tema claro y oscuro, atajos de teclado y diseño accesible.

## Empezar

Necesitas [Node.js](https://nodejs.org) 20 o posterior y Git.

```sh
git clone <este repositorio> necodemicon
cd necodemicon
npm install
npm run build
npm link            # deja los comandos «neco» y «necodemicon» disponibles
```

En Windows también puedes ejecutar `install.ps1` (hace lo mismo y crea el comando `neco`):

```powershell
powershell -ExecutionPolicy Bypass -File .\install.ps1
```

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
│       ├── comments/*.md     un archivo por comentario
│       ├── attachments/*     adjuntos
│       └── history.jsonl     registro de cambios
├── sprints/
│   ├── S-3.md                sprint: nombre, objetivo, fechas, estado y notas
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
| Texto libre | `lista de espera` |
| Persona | `assignee:me`, `assignee:none`, `assignee:marta` |
| Estado (id, nombre o categoría) | `status:progress,review`, `status:done` |
| Tipo, prioridad, etiqueta | `type:bug priority:high label:ux` |
| Sprint | `sprint:active`, `sprint:S-3`, `sprint:none` |
| Épica o padre | `epic:APP-2` |
| Estados especiales | `is:open is:overdue is:blocked is:unassigned` |
| Fechas | `due:<+7d`, `updated:>-3d`, `created:>2026-11-01` |
| Puntos | `points:>=5` |
| Negación | `-label:mobile` |

## Atajos

`Ctrl K` buscar · `C` crear · `/` filtrar · `G B` tablero · `G L` backlog · `G I` issues · `G R` roadmap · `G M` informes · `G A` actividad · `G S` ajustes · `Esc` cerrar · `?` ayuda.

## Línea de comandos

```sh
neco new "Arreglar login" --type bug --priority high --assignee marta
neco list --open --assignee marta
neco show APP-12
neco move APP-12 done
neco comment APP-12 "Listo para revisar"
```

Útil también para agentes de IA, que pueden leer y escribir los mismos archivos.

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

## Actualizar Necodemicon

Desde cualquier carpeta: `neco update` (descarga los cambios del repositorio de Necodemicon, instala dependencias y recompila). `neco update --check` solo avisa de si hay novedades.
