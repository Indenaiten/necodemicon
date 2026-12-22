# Marketplace integrado de necodemicon

Estructura de cualquier marketplace (carpeta local o repo git):

```
agents/<nombre>.md        rules/<nombre>.md        prompts/<nombre>.md
skills/<nombre>/SKILL.md  hooks/<nombre>.yaml      mcps/<nombre>.yaml
tools/<nombre>/tool.yaml  services/<nombre>.yaml   templates/<t>/template.yaml
components/<nombre>/component.yaml   apps/<nombre>/app.yaml   documents/<nombre>.md
marketplace.yaml          nombre y descripción (opcional)
```

## Qué incluye

- `mcps/`: servidores MCP listos para activar. Los remotos (`url`) piden OAuth o token desde el propio asistente; los locales (`command`) indican en `requires` qué hay que tener instalado y qué variables de entorno definir. `info` enlaza a la ficha revisada en [Nexo IA](https://nexo.indenaiten.com/directorio?tipo=mcp).
- `tools/`: herramientas con ciclo de vida (`neco tools install|update|uninstall`): agentes CLI (Gemini CLI, Qwen Code, Claude Code), OpenSpec, Spec Kit, Oxlint, pnpm, uv, Ollama, llama.cpp, DuckDB, Pandoc, Quarto, Bruno, k6, Infracost, Docling y utilidades que se ejecutan con `npx` (MCP Inspector, npkill, React Doctor, Autoskills).
- `skills/frontend-design`: skill de Anthropic (Apache-2.0, ver su `LICENSE.txt`).

## Evals (`evals/`)

Evaluaciones de ejemplo (`code-reviewer`, `architect`) con su fixture en `evals/fixtures/<nombre>/`. Se copian al proyecto con `neco eval new <nombre> --example <ejemplo>`.

## Servicios (`services/`)

Servicios para `neco service up <nombre>` (Docker Compose): bases de datos, búsqueda, colas, correo, observabilidad, diseño (Penpot, draw.io, Excalidraw, GIMP, Krita, Inkscape), notas, traducción y automatización. Las contraseñas se declaran como `{{secret:NOMBRE|valor-de-desarrollo}}` y nunca se escriben en el compose generado.

## Catálogo (`catalog/`)

No son recursos que se activen solos, sino puntos de partida revisados en Nexo IA:

- `catalog/marketplaces.yaml`: colecciones de skills en GitHub con la misma estructura que este marketplace. Se añaden con `neco marketplace add github:org/repo`.
- `catalog/pricing.yaml`: precios aproximados por millón de tokens de cada familia de modelos, para estimar el coste de las sesiones (`neco usage`). Se sustituyen con `pricing:` en el manifiesto.
- `catalog/repos.yaml`: repositorios open source útiles para desarrollar con IA (agentes, memoria, RAG, navegador, backend, UI, modelos locales, voz e imagen). Se clonan en el workspace con `neco repo add <source>`.

Revisa la licencia y lo que ejecuta cada recurso antes de activarlo.
