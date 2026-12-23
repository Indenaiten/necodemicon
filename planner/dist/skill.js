import os from 'node:os';
import path from 'node:path';
import { deflateRawSync } from 'node:zlib';
/*
 Skill de Necodemicon para agentes de IA (Claude, Codex…): cómo trabajar con los tickets de un proyecto,
 con el MCP si está conectado y, si no, con el CLI. Se descarga desde el panel o con «neco skill».
*/
export function skillMarkdown(version) {
    return `---
name: necodemicon
description: Gestiona los tickets de un proyecto de Necodemicon (Jira local sobre Markdown): buscar, crear y actualizar issues, checklist, campos personalizados, vínculos, comentarios, estados, sprints y Git. Úsala cuando el usuario hable de tickets, issues, tareas, bugs, sprints, el backlog o el planner de un proyecto con necodemicon.yaml, o cuando trabajes en código de un proyecto que lo use.
---

# Necodemicon (v${version})

Necodemicon es un gestor de proyectos estilo Jira que guarda todo en archivos Markdown dentro de la carpeta
del proyecto (la que contiene \`necodemicon.yaml\`) y se versiona con Git. Cada cambio que haces con el MCP o con
\`neco\` se guarda solo como su propio commit (Conventional Commits, firmado como tuyo).

## Cómo acceder

1. **MCP (preferido)**: si tienes herramientas como \`project_overview\`, \`search\`, \`create_issue\`… úsalas.
   Lo que hagas queda en el historial como hecho por ti (el agente) en nombre de la persona.
   Si no encuentras el proyecto: \`list_projects\` y \`use_project\`.
2. **CLI**: si no, \`neco\` desde la carpeta del proyecto. Exporta \`NECO_AGENT="<tu nombre>"\` para firmar como tú
   y añade \`--json\` cuando necesites leer la salida.
3. **Archivos**: solo como último recurso; respeta el formato de abajo y nunca edites \`history.jsonl\`.

Si falta \`neco\`: \`pnpm add -g github:Indenaiten/necodemicon#release\` (o \`npm install -g …\`).
Esta skill sigue el estándar Agent Skills: va en \`.agents/skills/necodemicon/\` (Codex, Cursor, Gemini CLI, Copilot) o
\`.claude/skills/necodemicon/\` (Claude Code); \`neco skill --install\` la pone al día.
Para conectar el MCP: \`claude mcp add necodemicon -- neco mcp\` (Claude Code), \`codex mcp add necodemicon -- neco mcp\`
(Codex), \`gemini mcp add necodemicon neco mcp\` (Gemini CLI) o el JSON de \`neco mcp --config\` (Cursor, VS Code…). Desde otro repositorio: añade \`--dir <carpeta del proyecto>\`.

## Herramientas MCP

| Herramienta | Para qué |
| --- | --- |
| \`project_overview\` | Estados, tipos, prioridades, personas, etiquetas, repos, **campos personalizados**, tipos de vínculo, sprints y tu trabajo. **Llámala primero** y no inventes valores. |
| \`search\` | Buscar por lo que dice algo: issues (título, descripción, checklist, campos y comentarios, las más relevantes primero), comentarios y personas. Con el nombre de una persona trae también sus tickets (asignados, informados, comentados) con el motivo. |
| \`search_issues\` | Listar con filtros (\`assignee:me is:open\`, \`sprint:active\`…), paginado. |
| \`get_issue\` | Detalle: descripción, checklist numerado, campos, vínculos, hijas, comentarios, adjuntos, historial. |
| \`create_issue\` / \`update_issue\` | Crear o cambiar (solo los campos que indiques; \`fields\` para campos personalizados). |
| \`move_issue\` | Cambiar de estado (id, nombre o categoría: «por hacer», «en curso», «hecho»). |
| \`checklist\` | list / add / done n / undo n / remove n. |
| \`add_comment\` | Comentar avances, decisiones y dudas (Markdown). |
| \`link_issues\` | Vincular: bloquea, causa, duplica, clona, implementa, relacionada. |
| \`attach_file\` | Adjuntar un archivo del disco y obtener el Markdown para enlazarlo. |
| \`manage_sprint\` | list / create / start / complete. |
| \`recent_activity\`, \`git\` | Actividad reciente; Git: status, log, sync. |

## Flujo de trabajo

1. **Contexto**: \`project_overview\` (o \`neco status\`).
2. **Buscar antes de crear**: \`search\` con palabras clave (o \`neco find "texto"\`) para no duplicar.
3. **Al empezar**: muévela a «en curso» y asígnatela si te lo piden (\`move_issue\` / \`neco start ID\`).
4. **Mientras trabajas**: comenta decisiones y avances (\`add_comment\` / \`neco comment ID "…"\`) y marca los
   elementos del checklist que vayas cumpliendo (\`checklist\` done n / \`neco check ID done N\`).
5. **Al terminar**: comenta qué se hizo y pásala a «hecho» (\`neco done ID\`). Si queda trabajo, crea issues nuevas
   vinculadas (\`link_issues\`) en lugar de dejar la actual a medias.
6. **Commits de código**: empieza el mensaje con la clave, p. ej. \`LUDO-12: valida el email\`.
7. **No hagas \`git commit\` de las issues a mano**: cada cambio ya es su propio commit. \`git\` sync (o \`neco sync\`)
   solo si la persona lo pide. Si falla por credenciales, no pidas tokens en el chat: que pulse Sync en la web o
   ejecute \`neco auth\`.

## Checklist, subtareas y vínculos

- **Checklist**: casillas dentro de una issue, con porcentaje y barra de progreso. No son issues. Úsalo para pasos
  y criterios de aceptación. Se guarda en el campo \`tasks\` del frontmatter («[ ] texto» / «[x] texto»).
- **Subtareas**: issues hijas (\`parent\`). Úsalas cuando el trabajo necesita su propio responsable, estado o historial.
  Las issues de una épica también se enlazan con \`parent\`.
- **Vínculos**: relaciones entre issues, como en Jira. «A bloquea a B» guarda en B «bloqueada por A».
  Tipos: \`bloquea\`, \`causa\`, \`duplica\`, \`clona\`, \`implementa\`, \`relacionada\`.

## Campos personalizados

Los define el proyecto (\`project_overview.fields\`). Tipos: texto, texto largo, número, lista (\`options\`), lista
múltiple, persona, personas, fecha (AAAA-MM-DD), fecha y hora (AAAA-MM-DDTHH:MM), hora (HH:MM), sí/no, enlace,
email y valoración (1-5).
- MCP: \`update_issue\` con \`fields: { "cliente": "Acme", "plataformas": ["iOS", "Web"], "revisor": "marta", "urgente": true }\`.
  Solo cambia los que das; un valor vacío lo quita. Las opciones y las personas se aceptan por nombre.
- CLI: \`neco edit 12 -f cliente=Acme -f "plataformas=iOS,Web" -f urgente=sí\` (\`-f cliente=\` lo vacía).
- Si un valor no es válido, el error dice qué opciones hay: corrige y reintenta, no inventes opciones nuevas.

## Buscar

Mismo lenguaje que la web: texto libre y filtros combinables. El texto libre busca en título, descripción,
checklist, campos y comentarios (sin distinguir tildes ni mayúsculas, por prefijo de palabra).
\`assignee:me\` · \`assignee:none\` · \`status:progress\` · \`type:bug\` · \`priority:high\` · \`label:ui\` · \`repo:api\` ·
\`sprint:active\` · \`sprint:none\` · \`epic:LUDO-2\` · \`is:open\` · \`is:done\` · \`is:overdue\` · \`is:blocked\` · \`due:<+7d\` ·
\`updated:>-7d\` · \`-label:ui\` (negación). Campos: \`cliente:acme\`, \`revisor:me\`, \`coste:>100\`, \`entrega:<2026-12-31\`,
\`urgente:si\`, \`cliente:none\`.

## Formato de las descripciones y comentarios

Markdown normal, más:
- Listas de tareas \`- [ ]\` dentro del texto (el checklist de la issue es aparte).
- Avisos: \`> 💡 **Consejo:** …\`, \`> ⚠️ **Atención:** …\`, \`> ℹ️ **Nota:** …\` (o \`> [!TIP]\`, \`> [!WARNING]\`…).
  El proyecto puede definir más (\`project_overview\`).
- Código con lenguaje: \`\`\`ts … \`\`\`.
- Desplegables: \`<details><summary>Título</summary>\` + línea en blanco + contenido + línea en blanco + \`</details>\`.
- Columnas: \`<div class="columns">\` con varios \`<div class="column">…</div>\` (2 a 4), con líneas en blanco dentro.
- Menciona otras issues por su clave (\`LUDO-3\`) y enlaza adjuntos con rutas relativas:
  \`![captura](CLAVE-n/attachments/captura.png)\`.

## CLI de referencia

\`\`\`sh
neco status                          # resumen: sprint, tu trabajo, vencidas, Git
neco find "texto"                    # búsqueda general: tickets, comentarios y personas
neco ls [consulta] [--all] [--json]  # lista con filtros (abiertas por defecto)
neco show 12                         # detalle (los ID se pueden abreviar)
neco new "Título" -t bug -p alta -a me -s actual -l a,b -r api,web --parent 3 --body "…" -f cliente=Acme
neco edit 12 --status "en revisión" -p baja --points 3 -f urgente=sí
neco start 12 · neco done 12 · neco move 12 "en curso" · neco assign 12 marta
neco comment 12 "Texto en **Markdown**"
neco check 12 add "Paso" · neco check 12 done 1 · neco check 12   # checklist
neco link 12 bloquea 15 · neco link 12 causa 20 · neco unlink 12 15
neco attach 12 ./captura.png
neco sprint · neco sprint new --goal "…" --end 2026-12-20 · neco sprint start SPRINT-5 · neco sprint close SPRINT-4
neco log 12 · neco sync · neco activity
\`\`\`

## Formato en disco

- \`necodemicon.yaml\`: configuración (estados, tipos, prioridades, personas, etiquetas, repos, campos, avisos…).
- \`issues/CLAVE-n.md\`: frontmatter YAML (\`title\`, \`type\`, \`status\`, \`priority\`, \`assignee\`, \`sprint\`, \`labels\`, \`repos\`,
  \`parent\`, \`points\`, \`due\`, \`links\`, \`tasks\`, \`fields\`…) + descripción en Markdown.
- \`issues/CLAVE-n/comments/*.md\`, \`issues/CLAVE-n/attachments/*\`, \`issues/CLAVE-n/history.jsonl\` (solo lo escribe Necodemicon).
- \`sprints/SPRINT-n.md\`: sprints. \`templates/*.md\`: plantillas.

## Buenas prácticas

- Títulos cortos en imperativo («Validar el email del registro»); la descripción explica el porqué.
- Criterios de aceptación y pasos en el checklist; trabajo con dueño propio, en subtareas.
- No cambies el responsable, el sprint ni la prioridad de otras personas sin que te lo pidan.
- Antes de borrar o cerrar algo que no hayas creado tú, pregunta.
`;
}
/** Versión de un SKILL.md instalado (la de la cabecera «# Necodemicon (vX.Y.Z)»), o null. */
export function skillVersionOf(md) {
    return /^# Necodemicon \(v([^)]+)\)/m.exec(md)?.[1] ?? null;
}
/** Bloque para AGENTS.md / CLAUDE.md de un repositorio: le dice a cualquier agente que use el planner. */
export function agentsBlock(o) {
    return `<!-- necodemicon:start -->
## Planner del proyecto (Necodemicon)

Los tickets de este proyecto (${o.name}, clave ${o.key}) están en Necodemicon${o.here ? ', en esta misma carpeta' : ` (\`${o.root}\`)`}.
- Usa las herramientas MCP de \`necodemicon\` (o el comando \`neco\`${o.here ? '' : ` con \`--dir "${o.root}"\``}) para buscar, crear y actualizar tickets; sigue la skill \`necodemicon\`.
- Antes de empezar algo, busca su ticket (\`search\`); al empezar, pásalo a «en curso»; al terminar, comenta qué se hizo y pásalo a «hecho».
- Empieza los mensajes de commit de código con la clave del ticket, p. ej. \`${o.key}-12: valida el email\`.
- No edites a mano \`issues/\` ni \`necodemicon.yaml\`: cada cambio hecho con Necodemicon ya es su propio commit.
<!-- necodemicon:end -->
`;
}
// ───────────── ZIP mínimo (para descargar la skill sin dependencias) ─────────────
const CRC = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++)
            c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
        t[n] = c >>> 0;
    }
    return t;
})();
const crc32 = (b) => {
    let c = 0xffffffff;
    for (const x of b)
        c = CRC[(c ^ x) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
};
/** Empaqueta archivos (ruta → contenido) en un .zip con compresión deflate. */
export function zip(files) {
    const parts = [];
    const central = [];
    let offset = 0;
    const d = new Date();
    const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
    const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    for (const [name, content] of Object.entries(files)) {
        const data = Buffer.isBuffer(content) ? content : Buffer.from(content, 'utf8');
        const comp = deflateRawSync(data);
        const fname = Buffer.from(name, 'utf8');
        const crc = crc32(data);
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0);
        local.writeUInt16LE(20, 4);
        local.writeUInt16LE(0x0800, 6); // nombres en UTF-8
        local.writeUInt16LE(8, 8);
        local.writeUInt16LE(time, 10);
        local.writeUInt16LE(date, 12);
        local.writeUInt32LE(crc, 14);
        local.writeUInt32LE(comp.length, 18);
        local.writeUInt32LE(data.length, 22);
        local.writeUInt16LE(fname.length, 26);
        parts.push(local, fname, comp);
        const cen = Buffer.alloc(46);
        cen.writeUInt32LE(0x02014b50, 0);
        cen.writeUInt16LE(20, 4);
        cen.writeUInt16LE(20, 6);
        cen.writeUInt16LE(0x0800, 8);
        cen.writeUInt16LE(8, 10);
        cen.writeUInt16LE(time, 12);
        cen.writeUInt16LE(date, 14);
        cen.writeUInt32LE(crc, 16);
        cen.writeUInt32LE(comp.length, 20);
        cen.writeUInt32LE(data.length, 24);
        cen.writeUInt16LE(fname.length, 28);
        cen.writeUInt32LE(offset, 42);
        central.push(cen, fname);
        offset += 30 + fname.length + comp.length;
    }
    const cdir = Buffer.concat(central);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(Object.keys(files).length, 8);
    end.writeUInt16LE(Object.keys(files).length, 10);
    end.writeUInt32LE(cdir.length, 12);
    end.writeUInt32LE(offset, 16);
    return Buffer.concat([...parts, cdir, end]);
}
/** La skill empaquetada: carpeta «necodemicon/» con su SKILL.md. */
export const skillZip = (version) => zip({ 'necodemicon/SKILL.md': skillMarkdown(version) });
/**
 * Dónde se instala la skill. Es el estándar abierto Agent Skills (SKILL.md): lo mismo sirve para todos;
 * cambia la carpeta. .agents/skills la leen Codex, Cursor, Gemini CLI y GitHub Copilot; Claude Code usa .claude/skills.
 */
export function skillDirs(root, home = os.homedir()) {
    return {
        'agents-project': { base: path.join(root, '.agents', 'skills'), shown: '.agents/skills' },
        'claude-project': { base: path.join(root, '.claude', 'skills'), shown: '.claude/skills' },
        'agents-user': { base: path.join(home, '.agents', 'skills'), shown: '~/.agents/skills' },
        'claude-user': { base: path.join(home, '.claude', 'skills'), shown: '~/.claude/skills' },
    };
}
/** Archivos de configuración MCP por proyecto de cada cliente (y la clave donde van los servidores). */
export const MCP_FILES = {
    cursor: { file: '.cursor/mcp.json', key: 'mcpServers' },
    vscode: { file: '.vscode/mcp.json', key: 'servers' },
    gemini: { file: '.gemini/settings.json', key: 'mcpServers' },
};
/** Configuración para conectar el MCP desde distintos clientes. */
export function mcpConfig(command = 'neco', dir) {
    const at = dir ? ` --dir "${dir}"` : '';
    return {
        claudeCode: `claude mcp add necodemicon -- ${command} planner mcp`,
        codex: `codex mcp add necodemicon -- ${command} planner mcp`,
        /** Para usarlo desde cualquier carpeta o repositorio (apunta a este proyecto). */
        claudeCodeGlobal: `claude mcp add necodemicon --scope user -- ${command} planner mcp${at}`,
        codexGlobal: `codex mcp add necodemicon -- ${command} planner mcp${at}`,
        json: { mcpServers: { necodemicon: { command, args: ['planner', 'mcp'] } } },
    };
}
