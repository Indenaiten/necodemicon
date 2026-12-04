import { deflateRawSync } from 'node:zlib';
/*
 Skill de Necodemicon para agentes de IA (Claude, Codex…): cómo trabajar con los tickets de un proyecto,
 con el MCP si está conectado y, si no, con el CLI. Se descarga desde el panel o con «neco skill».
*/
export function skillMarkdown(version) {
    return `---
name: necodemicon
description: Gestiona los tickets de un proyecto de Necodemicon (Jira local sobre Markdown): buscar, crear y actualizar issues, comentar avances, mover estados, sprints y Git. Úsala cuando el usuario hable de tickets, issues, tareas, bugs, sprints o el backlog de un proyecto con necodemicon.yaml, o cuando trabajes en código de un proyecto que lo use.
---

# Necodemicon (v${version})

Necodemicon es un gestor de proyectos estilo Jira que guarda todo en archivos Markdown dentro de la carpeta
del proyecto (la que contiene \`necodemicon.yaml\`) y se versiona con Git.

## Cómo acceder

1. **MCP (preferido)**: si tienes las herramientas \`project_overview\`, \`search_issues\`, \`create_issue\`… úsalas.
   Todo lo que hagas queda registrado como hecho por ti (el agente) en nombre de la persona.
2. **CLI**: si no, usa el comando \`neco\` desde la carpeta del proyecto. Exporta \`NECO_AGENT="<tu nombre>"\`
   para que tus cambios queden firmados como tuyos. Añade \`--json\` cuando necesites leer la salida.
3. **Archivos**: solo como último recurso; respeta el formato descrito abajo y nunca edites \`history.jsonl\`.

Si falta el comando: \`pnpm add -g github:Indenaiten/necodemicon#release\` (o \`npm install -g …\`).
Para conectar el MCP: \`claude mcp add necodemicon -- neco mcp\` (Claude Code) o el JSON de \`neco mcp --config\`.

## Flujo de trabajo

1. **Contexto**: \`project_overview\` (o \`neco status\`) para conocer estados, tipos, personas y el sprint activo.
   No inventes valores: usa los que devuelve.
2. **Buscar antes de crear**: \`search_issues\` (o \`neco ls <consulta>\`) para no duplicar.
3. **Al empezar una issue**: muévela a «en curso» (\`move_issue\` / \`neco start ID\`).
4. **Mientras trabajas**: comenta decisiones, avances y dudas (\`add_comment\` / \`neco comment ID "…"\`).
   Marca las casillas \`- [ ]\` de la descripción que vayas cumpliendo (\`update_issue\` con el cuerpo nuevo).
5. **Al terminar**: comenta qué se hizo y muévela a «hecho» (\`neco done ID\`). Si quedó trabajo, crea issues nuevas
   enlazadas (\`link_issues\` / \`neco link\`) en lugar de dejar la actual a medias.
6. **Commits de código**: empieza el mensaje con la clave, p. ej. \`LUDO-12: valida el email\`.
7. **Commits**: cada cambio que haces con \`neco\`/MCP ya se guarda como su propio commit (Conventional Commits, con trailer \`Neco-Agent\`); no hagas \`git commit\` a mano de las issues.
8. **Sincronizar**: \`git\` con action \`sync\` (o \`neco sync\`) solo si la persona lo pide. Si falla por autenticación, no pidas tokens ni contraseñas en el chat: dile que pulse Sync en el tablero o ejecute \`neco auth\` en su terminal, que lo guarda cifrado una sola vez.

## Buscar

Mismo lenguaje que la web: texto libre y filtros combinables.
\`assignee:me\` · \`assignee:none\` · \`status:progress\` · \`type:bug\` · \`priority:high\` · \`label:ui\` · \`sprint:active\` ·
\`sprint:none\` · \`epic:LUDO-2\` · \`is:open\` · \`is:done\` · \`is:overdue\` · \`is:blocked\` · \`due:<+7d\` · \`updated:>-7d\` · \`-label:ui\` (negación).

## CLI de referencia

\`\`\`sh
neco status                          # resumen: sprint, tu trabajo, vencidas, Git
neco ls [consulta] [--all] [--json]  # lista (abiertas por defecto)
neco show 12                         # detalle (los ID se pueden abreviar)
neco new "Título" -t bug -p alta -a me -s actual -l a,b -r api,web --parent 3 --body "…"
neco edit 12 --status "en revisión" -p baja --points 3
neco start 12 · neco done 12 · neco move 12 "en curso" · neco assign 12 marta
neco comment 12 "Texto en **Markdown**"
neco link 12 bloquea 15 · neco unlink 12 15
neco attach 12 ./captura.png
neco sprint · neco sprint new "Sprint 5" --goal "…" --end 2026-12-20 · neco sprint start S-5 · neco sprint close S-4
neco log 12 · neco sync · neco activity
\`\`\`

## Formato en disco

- \`necodemicon.yaml\`: configuración (estados, tipos, prioridades, personas, etiquetas…).
- \`issues/CLAVE-n.md\`: una issue = frontmatter YAML (\`title\`, \`type\`, \`status\`, \`priority\`, \`assignee\`, \`sprint\`,
  \`labels\`, \`repos\` (repositorios afectados), \`parent\`, \`points\`, \`due\`, \`links\`…) + descripción en Markdown.
- \`issues/CLAVE-n/comments/*.md\`, \`issues/CLAVE-n/attachments/*\`, \`issues/CLAVE-n/history.jsonl\` (solo lo escribe Necodemicon).
- \`sprints/S-n.md\`: sprints. \`templates/*.md\`: plantillas.
- Enlaza adjuntos con rutas relativas: \`![captura](CLAVE-n/attachments/captura.png)\`.

## Buenas prácticas

- Títulos cortos en imperativo («Validar el email del registro»); la descripción explica el porqué y los criterios.
- Usa listas de tareas \`- [ ]\` para criterios de aceptación.
- No cambies el responsable, el sprint ni las prioridades de otras personas sin que te lo pidan.
- Antes de borrar o cerrar algo que no hayas creado tú, pregunta.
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
/** Configuración para conectar el MCP desde distintos clientes. */
export function mcpConfig(command = 'neco') {
    return {
        claudeCode: `claude mcp add necodemicon -- ${command} mcp`,
        codex: `codex mcp add necodemicon -- ${command} mcp`,
        json: { mcpServers: { necodemicon: { command, args: ['mcp'] } } },
    };
}
