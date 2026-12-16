# 05 · Guía para replicarla con IA (versión personal)

Propuesta inspirada en lo observado; la implementación interna real no se conoce.

## Arquitectura
- **CLI + servidor local** (Rust o Node/Go): lee/escribe `manifest.yaml`, resuelve plantillas y marketplace (git clone/sparse checkout con caché), genera ficheros por asistente, gestiona repos (worktree o clone), sync con rama git dedicada.
- **SPA** (React + TS + Vite) servida por el propio binario; API REST en el mismo origen.

## Modelo de datos
```ts
Manifest { name, version, description, assistants: ('copilot'|'opencode'|'claude')[], linkMode, gitignore, syncMode: 'push'|'pull-request', marketplace: string[], templates: string[], repos: Repo[], packages: Package[], tools: Record<string, ToolCfg> }
Repo     { name, source /* github:org/repo@ref */, depth?, tags[] }
RepoState{ name, mode: 'worktree'|'clone', branch, commit, status: 'clean'|'dirty', ahead, behind, savedBranch }
Resource { kind: 'agent'|'skill'|'rule'|'hook'|'prompt'|'mcp'|'tool', name, description, origin, fromTemplate: boolean }
McpState { name, transport: 'stdio'|'remote', status: 'connected'|'error' }
ToolState{ name, status: 'installed'|'missing', health: 'healthy'|'unhealthy', scope: 'global'|'workspace' }
SyncState{ path, remote, branch, mode, ahead, behind, status: 'in-sync'|'diverged'|'checking', branchBackup: {repo, saved, current}[] }
```

## API sugerida
```
GET  /api/workspaces                    GET/PUT /api/workspaces/:ws/manifest
GET  /api/workspaces/:ws/resources      POST/DELETE /api/workspaces/:ws/resources/:kind/:name
GET  /api/workspaces/:ws/repos          POST /api/workspaces/:ws/repos (add) /refresh /sync
GET  /api/workspaces/:ws/changes?repo=  (diff)
POST /api/workspaces/:ws/install        (stream de progreso, SSE)
POST /api/workspaces/:ws/mcps/verify
GET  /api/marketplace?q=&kind=          GET /api/marketplace/item/:id (preview)
GET  /api/sync  POST /api/sync/{pull,publish,fast-forward,update-saved-branches}
WS   /api/terminal
```

## Generadores por asistente
Una función por asistente que, dado el manifiesto resuelto, escribe en el runtime: `AGENTS.md`, `.opencode/{agent,skills,…}`, `.github/{instructions,prompts,agents,skills}`, `.claude/…`, `.mcp.json`/`opencode.json`. Modo `symlink` o copia.

## Plan por fases (prompts)
1. "CLI que lee/valida manifest.yaml (schema JSON) y lista recursos."
2. "Resolución de plantillas y marketplace desde repos git con caché y lockfile."
3. "Comando install que genera el runtime para OpenCode y Copilot."
4. "Servidor local + SPA con cabecera, navegación por anclas y tablas de recursos (ver 02/03)."
5. "Repos: worktree/clone, estado git, vista de diffs."
6. "Marketplace con búsqueda y preview; añadir/quitar recursos."
7. "Config sync con rama `aicontext` (pull/publish/fast-forward, detección de divergencia)."
8. "Verificación de MCPs y health de tools; terminal integrada; tema oscuro."

## Checklist
- [ ] Editar manifiesto desde UI y ver el YAML.
- [ ] Añadir plantilla y ver sus recursos marcados como TEMPLATE.
- [ ] Install genera ficheros correctos por asistente.
- [ ] Estado de repos y diffs.
- [ ] Verify MCP muestra CONNECTED/ERROR.
- [ ] Sync detecta ahead/behind.
