---
title: Primeros pasos
description: Un proyecto con contexto de IA para tus asistentes en cinco minutos.
---

# Primeros pasos

Este recorrido crea la configuración de un proyecto, añade reglas, una skill, un MCP y memoria, y lanza un asistente.

Si aún no tienes Necodemicon, instálalo con un solo comando: ver [Instalación](instalacion.mdx).

## 1. Crear el proyecto

Hay dos formas. La rápida no pregunta nada y usa los valores por defecto: OpenCode y Claude Code, memoria de hechos, planner y un repositorio git.

```bash
neco init mi-proyecto            # crea la carpeta mi-proyecto y el proyecto dentro
neco init                        # o en la carpeta actual
```

La guiada pregunta los ajustes iniciales: nombre y carpeta, asistentes (y cuál va por defecto), memoria, planner, documentación, qué pueden hacer los asistentes sin preguntar y el repositorio git con su remoto. Intro acepta el valor que va entre paréntesis.

```bash
neco init -i
```

```
? Nombre del proyecto (mi-proyecto): Tienda
? Carpeta (tienda):
? Asistentes de IA que trabajarán en él
   1  Claude Code · instalado
   2  OpenCode · instalado
   …
  Elige (separados por comas) (OpenCode): 2, claude
? Asistente por defecto (el de las revisiones, las evaluaciones y los tickets)
…
? Repositorio remoto (URL; vacío para ninguno): git@github.com:yo/tienda.git
```

Al final enseña un resumen y pide confirmación. Se crea la carpeta `.necodemicon/` con el manifiesto y se añaden `runtimes/` y `.necodemicon/cache/` al `.gitignore`. Desde el dashboard, **Nuevo proyecto** hace lo mismo con un formulario.

## 2. Añadir una plantilla

Las [plantillas](guias/plantillas-marketplace.md) agrupan recursos listos para usar. `basic` trae reglas de código y seguridad, una skill de commits convencionales, un hook y una memoria tipo wiki:

```bash
neco template add basic
```

## 3. Añadir recursos sueltos

```bash
neco add mcp context7          # documentación de librerías vía MCP
neco add rule language-es      # responder en español
neco marketplace               # ver todo lo disponible
```

## 4. Instalar

```bash
neco install
```

```
· Workspace root → runtimes\root
· Memoria hechos (Memoria de agente) → .memory/hechos
· Generando Claude Code…
· Generando OpenCode…
· Generando Codex CLI…
! [codex] los hooks no se generan para Codex CLI
· Generando Gemini CLI…
✔ Listo: 31 ficheros.
```

El resultado está en `runtimes/root/`. Puedes revisarlo con `neco install --dry-run` antes de escribir nada.

## 5. Comprobar el estado

```bash
neco status
```

```
mi-proyecto · workspace root · instalado
  runtime     …/mi-proyecto/runtimes/root
  asistentes  claude, opencode, codex, gemini
  plantillas  basic
  repos       —
  recursos    agents:0  skills:1  rules:2  hooks:1  prompts:0  mcps:1  tools:0
  memoria     wiki (karpathy)
```

## 6. Lanzar un asistente

```bash
neco run claude          # abre una terminal nueva dentro del runtime
neco run opencode --here # o en la terminal actual
```

El asistente arranca en `runtimes/root/`, donde encuentra su configuración, las reglas en `AGENTS.md`, las skills, los MCPs y la memoria en `.memory/hechos`.

:::tip[Prueba la memoria]
Dentro del asistente usa `/wiki-save` al final de una conversación para guardar lo aprendido, o `/wiki-query <pregunta>` para consultar la wiki. Más en [Memoria](guias/memoria.md).
:::

## 7. Trabajar en un ticket

```bash
neco planner new "Pantalla de pago"     # crea TIEN-1 (la clave sale del nombre del proyecto)
neco work TIEN-1 --assistant claude
```

El ticket pasa a «en curso», el asistente arranca con él y, al cerrarlo, el ticket recibe el tiempo y los commits de la sesión. Ver [Sesiones de IA](guias/sesiones-ia.md).

## 8. O hazlo todo desde el dashboard

```bash
neco
```

Se abre `http://127.0.0.1:<puerto>` con todo lo anterior en una interfaz gráfica, incluida una [terminal integrada](guias/terminal.md) para lanzar los asistentes. Ver [Dashboard](guias/consola-web.md).

## Qué versionar en git

| Ruta | ¿Versionar? |
|---|---|
| `.necodemicon/manifest.yaml`, `.necodemicon/workspaces/` | Sí, es la fuente de verdad |
| `.necodemicon/resources/` | Sí, recursos propios del proyecto |
| `.necodemicon/memory/` | Sí, la memoria del proyecto |
| `.necodemicon/planner/` | Sí, los tickets (sin `.neco/`, que es caché) |
| `.necodemicon/sessions/` | No (lo importante queda en el ticket) |
| `.necodemicon/cache/` | No (ignorado automáticamente) |
| `runtimes/` | No, se regenera con `neco install` |

Si prefieres que la configuración viaje en una rama aparte del repositorio, usa [Config sync](guias/config-sync.md).
