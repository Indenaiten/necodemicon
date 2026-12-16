---
title: Servidores MCP
description: Declarar servidores MCP una vez para los cuatro asistentes y verificar que conectan.
---

# Servidores MCP

Los servidores MCP se declaran como recursos `mcps` y neco los escribe en el formato de cada asistente (`.mcp.json`, `opencode.json`, `.codex/config.toml`, `.gemini/settings.json`).

```bash
neco add mcp context7
neco add mcp playwright
neco install
```

## Formato

Servidor local (stdio):

```yaml
# .necodemicon/resources/mcps/filesystem.yaml
description: Acceso al sistema de ficheros del runtime
transport: stdio
command: npx
args: ["-y", "@modelcontextprotocol/server-filesystem", "."]
env:
  LOG_LEVEL: info
```

Servidor remoto:

```yaml
# .necodemicon/resources/mcps/interno.yaml
description: API interna
transport: http          # http | sse
url: https://mcp.empresa.com/mcp
headers:
  X-Team: plataforma
```

:::caution[Secretos]
Los ficheros de `.necodemicon/` se versionan y neco copia `headers` y `env` tal cual a la configuración de cada asistente. No escribas tokens en ellos: configúralos fuera del proyecto o usa la sintaxis de variables de entorno del asistente concreto (cambia entre asistentes).
:::

## Verificar

```bash
neco mcp verify            # todos
neco mcp verify context7
```

```
  CONNECTED  context7  HTTP 200
```

neco hace el `initialize` del protocolo MCP: arranca los servidores stdio (y los cierra después) y envía la petición a los remotos.

| Estado | Significado |
|---|---|
| `CONNECTED` | El servidor respondió correctamente |
| `AUTH` | El servidor remoto pide autenticación |
| `ERROR` | No arranca, no responde o responde con error (se muestra el detalle) |

En la consola web, la tabla de MCPs tiene un botón para verificar cada uno o todos.
