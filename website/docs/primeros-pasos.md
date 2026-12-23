---
title: Primeros pasos
description: De una carpeta vacía a la IA trabajando en tu primer ticket, en cinco minutos.
---

# Primeros pasos

Este recorrido crea un proyecto, le da criterio a la IA y la pone a trabajar en un ticket. Cada paso se puede hacer desde
el dashboard o desde la terminal: es lo mismo.

¿Aún no lo tienes? [Instálalo con un comando](instalacion.mdx).

## 1. Abre el dashboard

```bash
neco
```

La primera vez no hay proyectos. Si no tienes ningún asistente, la propia página ofrece instalar **OpenCode**, que es de
código abierto y funciona con cualquier modelo. Los demás están en **Asistentes**.

## 2. Crea el proyecto

Pulsa **Nuevo proyecto** y elige de dónde sale:

| Opción | Para qué |
|---|---|
| **Desde cero** | Una carpeta nueva |
| **Con código que ya tengo** | Añade Necodemicon a una carpeta, sin tocar su código |
| **Clonando un repositorio** | De GitHub, GitLab o cualquier git |
| **De una plantilla de aplicación** | Con código de partida que ya arranca |
| **Invocar uno que ya existe** | El proyecto de tu equipo, [montado entero](guias/invocar.md) |

Desde la terminal, los valores por defecto valen para empezar:

```bash
neco init tienda
```

```
· Creando manifest/…
· Repositorio git creado (branch main)
· Planner creado
· Memoria creada
· Generando la configuración de los asistentes…
· Los commits se revisan para que no lleven secretos
✔ Proyecto tienda listo
```

Con `neco init -i` te va preguntando nombre, asistentes, memoria, permisos y repositorio.

¿Ya tienes el código en una carpeta? `neco adopt` crea el proyecto con lo que haya en ella: ver
[Con el código que ya tienes](guias/workspaces-repos.md#con-el-código-que-ya-tienes).

## 3. Dale criterio

Un asistente recién instalado no sabe cómo trabajáis. En **Marketplace** hay reglas, skills, agentes y MCP para
añadir con un clic. Una **plantilla** trae varios de golpe:

```bash
neco template add basic        # reglas de código y de seguridad
neco add rule language-es      # que responda en español
neco add mcp playwright        # que pueda abrir y probar páginas
```

Desde el dashboard los cambios llegan solos a los asistentes. Desde la terminal, aplícalos:

```bash
neco install
```

```
· Workspace → workspace
· Memoria hechos (Memoria) → .memory/hechos
· Generando OpenCode…
· Generando Claude Code…
✔ Listo: 2 nuevos · 3 actualizados · 9 sin cambios · 0 eliminados.
```

Los proyectos nuevos ya traen las convenciones de commits, branches, changelog y versiones, y el MCP `context7`, con la
documentación al día de las librerías.

El resultado está en `workspace/`, que es donde se abren los asistentes. No edites esos ficheros: salen del
[manifiesto](referencia/manifiesto.md).

## 4. Añade el código

En **Workspace → Nueva app** eliges un repositorio que ya existe, una plantilla o una carpeta vacía. Desde la terminal:

```bash
neco repo add github:org/web         # una que ya existe
neco repo new api --template api-node  # una nueva, desde una plantilla
```

Cada app queda en `workspace/<nombre>`, con su propio git. Ver [Workspace](guias/workspace.md).

## 5. Pon a la IA a trabajar

Crea un ticket y ábrelo con ella:

```bash
neco planner new "Pantalla de pago"
neco work TIEN-1
```

O, en el [Planner](guias/planner.md), abre el ticket y pulsa **Trabajar con IA**. Pasa esto:

1. Se crea la branch del ticket y pasa a **En curso**.
2. El asistente arranca con el ticket, las reglas del proyecto y lo que haya en la memoria.
3. En la [Oficina](guias/actividad.md) ves qué está haciendo.
4. Al cerrarlo, el ticket recibe el tiempo, los commits y lo que ha costado.

Cuando esté listo, `neco pr TIEN-1` hace push y abre la pull request.

## 6. Compártelo

En **Ajustes → Compartir** publicas el manifiesto en un repositorio. Desde ese momento cualquiera del equipo monta el
proyecto entero con un comando:

```bash
neco summon org/tienda-manifest
```

Ver [Compartir el proyecto](guias/config-sync.md).

## Y después

- [Conceptos](conceptos.md): qué es el manifiesto, el workspace o un recurso.
- [El dashboard](guias/consola-web.md), página a página.
- [Memoria](guias/memoria.md): lo que la IA recuerda del proyecto entre sesiones.
- [Tu perfil](guias/perfil.md): cómo quieres que te hable, en todos tus proyectos.
