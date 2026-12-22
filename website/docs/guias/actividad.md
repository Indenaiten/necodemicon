---
title: Actividad de la IA y oficina
description: Qué hacen los asistentes en directo, el registro de todo lo que han hecho la IA y las personas, y cuánto código ha escrito cada una.
---

# Actividad de la IA y oficina

Necodemicon registra lo que hacen los asistentes en el proyecto. Con ese registro hay tres vistas:

![La Oficina, con lo que hace cada asistente ahora mismo](/img/guias/oficina.webp)

- **Oficina**: quién trabaja ahora y en qué, en directo.
- **Actividad → Registro**: lo que han hecho la IA y las personas, día a día.
- **Actividad → Código**: cuántas líneas ha escrito la IA (con qué asistente y modelo) y cuántas las personas.

## Cómo se registra

Al aplicar la configuración, Necodemicon añade unos hooks a los asistentes que los admiten. Cada evento lanza
`neco-hook <asistente> <evento>`, que apunta una línea en `.necodemicon/logs/activity/AAAA-MM-DD.jsonl`.

| Asistente | Cómo avisa |
|---|---|
| Claude Code, Gemini CLI, Grok Build | Hooks del proyecto (`SessionStart`, `UserPromptSubmit`, `PreToolUse`, `Notification`, `Stop`, `SessionEnd`) |
| OpenCode | Su plugin `.opencode/plugins/neco-hooks.js` escribe la línea desde dentro, sin lanzar procesos |
| El resto | Aparecen en la oficina cuando se lanzan desde el planner (`neco work` o «Trabajar con IA») |

Cada línea guarda el momento, el asistente, la sesión, el evento y un resumen: la herramienta y el fichero, la orden
o el patrón sobre el que actúa. **Nunca guarda el contenido** de los ficheros ni las respuestas. De los mensajes
guarda los 200 primeros caracteres.

`neco-hook` va aparte de `neco` para arrancar rápido: solo usa `fs` y `path`. Nunca falla ni escribe nada en la
salida, así que no puede bloquear al asistente. Solo se engancha al empezar cada herramienta, no al terminar, para
que el asistente espere la mitad.

Los registros están en el proyecto, fuera de git (`.necodemicon/logs/` va en el `.gitignore`). Los días de hace
más de 60 se borran solos al abrir el dashboard.

Para quitar los hooks:

```bash
neco activity off      # y neco activity on para volver a ponerlos
```

O, en el manifiesto:

```yaml
# manifest/manifest.yaml
activity: false
```

:::note[Grok Build y Claude Code]
Grok Build pide confiar en los hooks del proyecto la primera vez (`/hooks-trust`). Claude Code los ejecuta cuando
el proyecto es de confianza.
:::

## Oficina

Cada sesión de un asistente ocupa un puesto, con su avatar. Se pueden buscar, filtrar por estado o asistente y ordenar (primero, las
que te esperan):

| Estado | Cuándo | Qué se ve |
|---|---|---|
| Trabajando | Usa una herramienta o piensa tras un mensaje | La pantalla escribe, lee o ejecuta según la herramienta, y el puesto dice sobre qué fichero u orden |
| Te espera | Pide permiso o una respuesta | Un «?» sobre la cabeza y el puesto resaltado: hay que ir a su terminal |
| En pausa | Terminó su turno | La pantalla atenuada y unas «z» |

Una sesión sale de la oficina al cerrarse o tras 30 minutos sin hacer nada.

En la **recepción** aparecen las IA de fuera (ChatGPT, Claude, Gemini) que han usado el
[MCP de Necodemicon](mcp-necodemicon.md) en los últimos 10 minutos.

### Ver lo que hace

**Ver lo que hace** abre la sesión por dentro, en directo: tus mensajes, los ficheros que ha cambiado y cuántas veces, los comandos y las
herramientas que ha usado, con buscador y filtro. Desde ahí:

- **Abrir su terminal**, si se lanzó desde el dashboard, para verla tal cual.
- **Responder** a un asistente que te espera, sin salir de la página.
- **Seguir la sesión** donde se quedó, si ya se cerró. **Copiar el comando** hace lo mismo desde tu terminal.

### Historial

Las sesiones de los últimos 30 días, para volver a ver qué hicieron o seguir una. Se buscan por lo que pediste.

### Avatares

Cada asistente y cada agente tiene el suyo. En **Avatares** puedes cambiarlo pieza a pieza (pelo, ojos, ropa, colores…), pedir **otro al
azar** o repartirlos **todos al azar**. Se guardan en el manifiesto: todo el equipo ve los mismos.

La oficina se actualiza cada 2,5 segundos mientras está a la vista. El servidor lee solo lo nuevo de los registros,
no el día entero. Si el sistema pide reducir el movimiento, no hay animaciones.

## Registro

**Actividad → Registro** junta en una línea de tiempo, por días:

- lo que han hecho los asistentes: cada herramienta, mensaje, espera, fin de turno y sesión;
- los commits del periodo, de la IA o de personas, con las líneas añadidas y quitadas.

Se puede buscar (en ficheros, órdenes, mensajes y commits), filtrar por quién (IA o personas), por asistente y por
tipo, y elegir el periodo (hoy, 7 o 30 días).

## Código: la IA frente a las personas

**Actividad → Código** cuenta las líneas añadidas en el proyecto y en sus repositorios, de dos formas:

1. **Exacta, con [Git AI](https://usegitai.com)**. Si está instalado, Git AI guarda en `refs/notes/ai` qué líneas de
   cada commit escribió la IA, con qué herramienta y con qué modelo. Necodemicon lee esas notas con una sola llamada a
   git: no hace falta tener el programa abierto.
2. **Estimada**, sin Git AI. Se atribuye a la IA el commit entero cuando:
   - lo hizo una sesión de un asistente lanzada desde el planner;
   - lleva un `Co-Authored-By` de un asistente (Claude, Copilot, Gemini, Codex…);
   - su autor es un bot de IA.

   El resto cuenta como de personas.

La vista enseña:

- el total de cada una, con el porcentaje;
- las líneas por día;
- el reparto por asistente y modelo, y por persona;
- los ficheros con más código de la IA;
- los últimos commits, con de dónde sale cada cifra.

Git AI se instala desde el catálogo de [Servicios](servicios.md#programas). Ten en cuenta dos cosas:

- Añade hooks globales a `~/.claude/settings.json` y `~/.gemini/settings.json`.
- Su telemetría está activada por defecto. Puedes desactivarla en su configuración.

## Desde la terminal

```bash
neco activity                 # lo de hoy
neco activity --days 7 --assistant claude
neco activity live            # quién trabaja ahora (lo mismo que la oficina)
neco activity code --days 30  # líneas de la IA y de personas
neco activity code --json     # para procesarlo con otra herramienta
```
