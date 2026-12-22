---
title: Herramientas (scripts)
description: Scripts con instalación, health check y goals que el equipo y los asistentes pueden ejecutar.
---

# Herramientas (scripts)

Una herramienta es un script o programa que el equipo declara una vez, con su **ciclo de vida** (comprobar, instalar, actualizar, desinstalar), un **health check** y **goals**: acciones con nombre e inputs. Son un tipo de recurso más (`tools`), así que vienen del marketplace, de plantillas o de `manifest/resources/tools/<nombre>/`.

Para lanzar los comandos que ya tienen tus apps (`npm run dev`, `make test`…) no hace falta declarar nada: están en [Scripts](scripts.md). Para instalar programas como Git o Docker, [Servicios](servicios.md#programas).

## Uso básico

```bash
neco add tool git-stats
neco tools                          # estado, health y alcance
neco tools info git-stats           # descriptor, comandos y goals
neco tools goals git-stats
neco tools run git-stats summary days=7
```

`neco tools` muestra para cada herramienta:

| Columna | Valores |
|---|---|
| Estado | `INSTALLED` / `MISSING` |
| Health | `HEALTHY` / `UNHEALTHY` |
| Alcance | `WORKSPACE` (por workspace) / `GLOBAL` (una vez por ordenador) |

## Ciclo de vida

```bash
neco tools install ripgrep
neco tools update ripgrep
neco tools uninstall ripgrep
neco tools health ripgrep
```

:::warning[Los instaladores los ejecutas tú]
`neco install` **nunca** ejecuta instaladores de herramientas. Instalar, actualizar o desinstalar siempre es una acción explícita (`neco tools install …` o el botón del dashboard, que muestra el comando exacto y pide confirmación).
:::

## Configuración

Los valores por defecto del descriptor se pueden sobrescribir por proyecto:

```bash
neco tools config git-stats                 # ver
neco tools config git-stats repos=app,api   # cambiar
```

Se guardan en el manifiesto con el formato de mapa:

```yaml
tools:
  git-stats: { repos: app,api }
  context-size: {}
```

## Herramientas del marketplace integrado

| Herramienta | Alcance | Goals |
|---|---|---|
| `context-size` | workspace | Tokens aproximados del contexto que genera neco para cada asistente |
| `git-stats` | workspace | `summary` (commits, autores y ficheros por repo), `authors` (ranking) |
| `ripgrep` | global | `search` (busca un patrón). Instalación con winget, brew o apt |

## Uso por los asistentes

`neco install` añade a `AGENTS.md` una sección **Herramientas del proyecto** con cada herramienta, sus goals y la orden para ejecutarlos (`neco tools run <tool> <goal> input=valor`). Así el asistente puede usarlas por su cuenta. Funciona desde cualquier carpeta del proyecto, también desde la de los asistentes.

Requiere que `neco` esté en el `PATH` (`npm link`). En la [terminal integrada](terminal.md) siempre lo está.

## Crear una herramienta

```bash
neco new tool informe
```

Crea `manifest/resources/tools/informe/tool.yaml`. El formato completo:

```yaml
description: Búsqueda en código
version: 14.x
scope: global                 # global | workspace
check: rg --version           # exit 0 => INSTALLED (sin check se usa el registro de necodemicon)
install:                      # texto, o { windows: …, posix: … }
  windows: winget install --id BurntSushi.ripgrep.MSVC -e
  posix: brew install ripgrep
update: …
uninstall: …
health: rg --version          # exit 0 => HEALTHY
config: { repos: all }        # valores por defecto
goals:
  - name: search
    description: Busca un patrón
    inputs:
      - { name: pattern, required: true }
      - { name: path, default: repos, enum: [repos, .] }
    run: rg -n {{input.pattern}} {{input.path}}
```

### Variables

| Variable | Valor |
|---|---|
| `{{toolDir}}` | Carpeta de la herramienta |
| `{{root}}` | Raíz del proyecto |
| `{{runtime}}` | Carpeta de los asistentes (`workspace/<ws>`) |
| `{{workspace}}` | Nombre del workspace |
| `{{config.X}}` | Valor de configuración `X` |
| `{{input.X}}` | Input `X` del goal |

Se sustituyen **ya entrecomilladas** para la shell: no las pongas entre comillas. También están en el entorno del proceso: `NECO_TOOL_DIR`, `NECO_ROOT`, `NECO_RUNTIME`, `NECO_WORKSPACE`, `NECO_TOOL`, `NECO_CONFIG_<X>`, `NECO_INPUT_<X>`. Para valores que vengan de fuera, leerlos del entorno desde el script es lo más seguro.

### Dónde se ejecuta

- Alcance `workspace`: en la carpeta del workspace. El registro de instalación está en `.necodemicon/cache/tools-<ws>.json`.
- Alcance `global`: en la carpeta de la herramienta. El registro está en `~/.necodemicon/tools.json` (cambia la carpeta con `NECO_HOME`).

Los inputs se validan antes de ejecutar: obligatorios, valores de `enum` e inputs desconocidos.

## En el dashboard

**Recursos → Herramientas** muestra estado, health y alcance. El menú **⋯** de cada fila permite instalar, actualizar, desinstalar, comprobar el health, ver detalles y editar la configuración. **Goals** abre un formulario con los inputs y muestra la salida en vivo.
