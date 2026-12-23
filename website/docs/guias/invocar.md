---
title: Crear e invocar proyectos
description: Crear un proyecto, montar entero el de tu equipo desde su repositorio e invocar piezas ya hechas, como una app base o un PostgreSQL.
---

# Crear e invocar proyectos

**Crear** hace algo nuevo. **Invocar** trae algo que ya existe, montado y listo. Vale para un proyecto entero y para cada
una de sus piezas.

## Traer un proyecto que ya existe

Alguien del equipo ya lo tiene en marcha y lo ha [publicado](config-sync.md). En tu ordenador solo hace falta la dirección
de su **manifiesto**:

```bash
neco summon org/tienda-manifest
```

O en el dashboard: **Invocar**, en la pantalla de proyectos. Vale una dirección de git (`https://…`, `git@…`) u `org/repo`
de GitHub.

Se monta en este orden:

1. Se clona el manifiesto en `manifest/`.
2. Se clonan el código de la raíz y cada app, de su repositorio y en su branch.
3. Se conectan el planner, el notebook, Pocket, el catálogo y la memoria, si el equipo los tiene publicados.
4. Se genera la configuración de los asistentes.
5. Se activa la revisión de secretos en cada commit.
6. Se enseña **lo que falta en este ordenador**, para instalarlo con un clic.

```
Falta en este ordenador
  • Docker                 Contenedores. Con él arrancan los servicios del proyecto…
  • Node.js 22             Lo pide el proyecto (manifiesto)
  • OpenCode               Asistente que usa el proyecto
  • postgres               Servicio común del proyecto (Docker)
  • GITHUB_TOKEN           Secreto que usa github: neco secrets set GITHUB_TOKEN

¿Instalar ahora Docker, Node.js 22, OpenCode, postgres? [S/n]
```

Los programas, las tecnologías, los asistentes y los servicios se instalan si dices que sí. Los **secretos** no viajan: pídeselos a
quien los tenga y guárdalos en [Secretos](secretos.md). Con [SOPS](secretos.md#con-sops--age-en-equipo) sí van cifrados en
el repositorio.

| Opción | Qué hace |
|---|---|
| `neco summon <repositorio> <carpeta>` | Lo monta en esa carpeta |
| `--no-install` | No instala nada: solo dice lo que falta |
| `--yes` | Instala lo que falte sin preguntar |

### Desde un clon del manifiesto

Si prefieres clonarlo tú, hazlo en una carpeta vacía e invoca dentro:

```bash
git clone git@github.com:org/tienda-manifest.git tienda
cd tienda
neco summon .
```

El clon pasa a `manifest/` y lo demás se monta a su alrededor.

:::caution[Solo repositorios en los que confíes]
La configuración de un proyecto puede lanzar comandos cuando abres un asistente (los hooks y los MCP). Trátala como
cualquier código que vayas a ejecutar.
:::

## Completar un proyecto

Dentro de un proyecto, `neco summon .` trae lo que le falte: una app que añadió otra persona, el notebook que alguien
conectó ayer. Se puede repetir cuantas veces quieras, porque solo hace lo que falta y **nunca pisa lo que ya tienes**.

En el dashboard es **Ajustes → Compartir → Traer lo que falta**.

## ¿Se podría recrear el tuyo?

```bash
neco blueprint
```

```
  ✔ Manifiesto           git@github.com:org/tienda-manifest.git
  ✔ Raíz del proyecto    git@github.com:org/tienda.git
  ✖ Planner              sin publicar  Solo está en este ordenador
  ✖ App api              sin publicar  Su código está solo en este ordenador

En otro ordenador: neco summon git@github.com:org/tienda-manifest.git
```

Dice de qué repositorio sale cada parte y qué se perdería. Es la misma lista de **Ajustes → Compartir**, donde cada fila
tiene su botón para publicarla.

## Crear uno nuevo

En el dashboard, **Nuevo proyecto** pregunta de dónde sale:

- **Desde cero**, en una carpeta nueva.
- **Con código que ya tengo**: enseña los proyectos que hay en la carpeta. Cada uno pasa a ser una app en `workspace/`, con
  su git, o se queda donde está. Desde la terminal, [`neco adopt`](workspaces-repos.md#con-el-código-que-ya-tienes).
- **Clonando un repositorio**.
- **De una plantilla de aplicación**, con código que ya arranca. Ver [Plantillas de apps](plantillas-apps.md).
- **De un tablero 1.x**: copia los tickets y sprints del Necodemicon antiguo.

Después eliges los asistentes, qué lleva (planner, documentación, git), la memoria y un punto de partida con agentes y
reglas. Todo se puede cambiar más tarde.

```bash
neco init tienda                                  # la carpeta tienda, con lo recomendado
neco init                                         # en la carpeta actual
neco init tienda --assistants claude,codex --template fullstack --docs
neco init -i                                      # preguntando cada cosa
```

| Opción | Qué hace |
|---|---|
| `--folder <carpeta>` | Otra carpeta que la del nombre |
| `--assistants a,b` | Qué asistentes. Todos: `neco assistants list` |
| `--template basic,fullstack` | Plantillas de recursos |
| `--memory facts\|karpathy\|graph` · `--no-memory` | Qué [memoria](memoria.md) |
| `--docs` | Con documentación en `docs/` |
| `--no-planner` · `--no-git` | Sin planner o sin git |

## Invocar piezas

El botón **Invocar** de la barra de arriba busca en todo lo que ya está hecho: apps base, servicios, componentes,
plantillas de documentos, agentes, skills, reglas, MCP… Eliges y aparece en el proyecto.

```bash
neco summon                                  # todo lo que se puede invocar
neco summon app api-node                     # una app, con su git
neco summon service postgres redis           # servicios con Docker
neco summon component data-table src/ui      # una pieza del catálogo
neco summon doc rfc "Pagos con Bizum"        # un documento desde su plantilla
neco summon ticket "Falla el pago" --type bug
neco summon agent code-reviewer              # abre el asistente con ese agente
```

También vale el nombre a secas: `neco summon postgres`, `neco summon claude` o `neco summon dev`, si es un script del
proyecto.
