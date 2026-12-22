---
title: Servidores MCP
description: Declarar una vez las conexiones con otras herramientas (GitHub, Figma, una base de datos…) para todos los asistentes, y comprobar que funcionan.
---

# Servidores MCP

Un servidor **MCP** da a la IA acceso a algo de fuera: GitHub, Linear, una base de datos, el navegador… Lo añades una vez y Necodemicon lo escribe en el formato de cada asistente.

En el marketplace hay más de 70: GitHub, GitLab, Linear, Atlassian, Sentry, Supabase, Cloudflare, Stripe, Playwright, Context7… Se añaden desde **Marketplace → MCP** o con:

```bash
neco add mcp context7
neco add mcp playwright
```

:::tip[¿Y el de Necodemicon?]
Ese viene puesto. Deja a la IA leer y gestionar el proyecto: [El MCP de Necodemicon](mcp-necodemicon.md).
:::

## Con contraseñas o tokens

Los ficheros del manifiesto se comparten, así que nunca lleves en ellos un valor. Cita un [secreto](secretos.md):

```yaml title="manifest/resources/mcps/interno.yaml"
description: API interna
transport: http          # http | sse
url: https://mcp.empresa.com/mcp
headers:
  Authorization: "Bearer {{secret:MCP_INTERNO}}"
```

El fichero generado, que la IA puede leer, tampoco lleva el valor: se añade al arrancar.

## Uno propio

El de arriba es remoto. Uno que se ejecuta en tu ordenador (stdio) dice qué programa lanzar:

```yaml title="manifest/resources/mcps/ventas.yaml"
description: Consultas de solo lectura a la base de datos de ventas
transport: stdio
command: npx
args: ["-y", "mi-mcp-de-postgres"]
env:
  DATABASE_URL: "{{secret:VENTAS_URL}}"
```

`neco new mcp <nombre>` crea el esqueleto.

## Comprobar que funcionan

En **Recursos → MCP**, **Probar conexión** comprueba uno y **Probar todas**, el resto. Desde la terminal:

```bash
neco mcp verify            # todos
neco mcp verify context7
```

| Resultado | Qué significa |
|---|---|
| `CONNECTED` | Responde bien |
| `AUTH` | Pide una cuenta. Se conecta desde el propio asistente (`/mcp` en Claude Code) |
| `ERROR` | No arranca o no responde. Se enseña el detalle |

Se hace el saludo del protocolo: los que se ejecutan en tu ordenador se arrancan y se cierran, y a los remotos se les manda la petición.

## Dónde se escribe

| Asistente | Fichero en `workspace/main` |
|---|---|
| Claude Code | `.mcp.json` |
| OpenCode | `opencode.json` |
| Codex CLI | `.codex/config.toml` |
| Gemini CLI, Qwen Code | `.gemini/settings.json`, `.qwen/settings.json` |
| GitHub Copilot | `.vscode/mcp.json` y `.copilot/mcp-config.json` |
| Los demás | Ver [Asistentes](asistentes.md#qué-genera-cada-uno) |
