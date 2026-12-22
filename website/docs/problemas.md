---
title: Problemas frecuentes
description: Lo que suele fallar y cómo se arregla.
---

# Problemas frecuentes

Antes de nada, abre **Salud** (en la pantalla de proyectos) o ejecuta `neco health` y, dentro de un proyecto, `neco doctor`. Dicen qué pasa y cómo arreglarlo. Ver [Salud](guias/salud.md).

## Al empezar

### «neco: command not found» o no se reconoce

La carpeta donde lo dejó el instalador no está en el `PATH` de esa terminal. Ábrela de nuevo; si sigue igual, repite la [instalación](instalacion.mdx). Dentro de la terminal del dashboard, `neco` funciona siempre.

### «No hay proyecto neco aquí»

Estás fuera del proyecto. `neco` lo busca subiendo desde la carpeta actual. Entra en él o crea uno con `neco init`.

### El puerto está ocupado

`neco dashboard` usa el 4666. Si ya hay un Necodemicon abierto, usa ese. Para otro puerto: `neco dashboard --port 4700`.

### Necodemicon me pide mover carpetas

El proyecto es de una versión anterior, con todo dentro de `.necodemicon/`. `neco migrate --dry-run` enseña qué movería y `neco migrate` lo hace. No borra nada.

## La IA

### El asistente no ve los cambios

La mayoría lee su configuración solo al abrirse: ciérralo y vuelve a lanzarlo. Si has editado el manifiesto a mano, ejecuta antes `neco install`.

### Un recurso no se encuentra

Comprueba su nombre con `neco marketplace <texto>` y que su colección esté en `marketplace:`. Si viene de un repositorio, `neco marketplace --refresh` lo vuelve a descargar.

### Los hooks no se ejecutan

Codex, Qwen Code, Copilot y algunos más no tienen hooks de proyecto; `neco install` lo avisa. Grok Build pide confiar en ellos la primera vez (`/hooks-trust`).

### Un MCP sale con error

`neco mcp verify <nombre>` da el detalle. En los que se ejecutan en tu ordenador suele faltar el programa (`npx`, `uvx`…) o un [secreto](guias/secretos.md); en los remotos, la dirección o la cuenta (`AUTH`).

### La memoria no aparece

`neco install` crea el enlace `.memory/<nombre>` que leen los asistentes. En Windows no necesita permisos de administrador.

## Terminal y VS Code

### «Modo básico (sin PTY)»

No se pudo instalar `@lydell/node-pty`. Reinstala Necodemicon y mira si da algún error. Mientras tanto, abre los asistentes en una terminal del sistema (**Ajustes de este ordenador → Dónde se abren los asistentes → Otra ventana**).

### Desde el móvil, la terminal sale vacía

Pasa si entras por un proxy que no deja pasar los WebSocket o si falta `--allowed-origin`. Está explicado en [Entrar desde otro dispositivo](guias/otro-dispositivo.md).

## Servicios

### Un servicio no arranca

Mira sus **Logs**. Lo más habitual es un puerto ocupado: la tarjeta dice por quién. Para usar otro, cópialo a `service/` (**⋯ → Copiar a service/ para cambiarlo**) y cámbialo en el compose.

### «Docker no está en marcha»

Abre Docker Desktop y espera a que termine de arrancar. En Linux, `sudo systemctl start docker`; si solo funciona con `sudo`, cierra la sesión y vuelve a entrar.

## Compartir

### «YAML inválido en el manifiesto»

Tiene marcas de conflicto de un merge a medias. Resuélvelo en **Ajustes → Compartir**, o edita el fichero y ejecuta `neco sync resolve --continue` (`--abort` lo deja como estaba).

### `sync publish` rechazado

El repositorio tiene cambios que tú no tienes: `neco sync pull`, o `neco sync resolve` si los dos habéis cambiado cosas, y publica otra vez.

### Aparece un fichero «(conflicto …)»

Dos ordenadores cambiaron la misma nota, sitio o ticket. Se quedan las dos versiones: junta lo que quieras conservar y borra la que sobra.

## Cuánto consume

El dashboard abierto y sin usar gasta unos 60 MB de memoria y nada de procesador: no hay tareas en segundo plano, y las páginas que se refrescan solas (Servicios, Oficina) lo hacen mientras las estás viendo.

En disco solo crecen los registros del proyecto, y se recortan solos al abrirlo:

| Qué | Dónde | Cuánto se guarda |
|---|---|---|
| Actividad de los asistentes | `.necodemicon/logs/activity/` | 60 días |
| Llamadas al MCP | `.necodemicon/logs/mcp/` | 6 meses |
| Papelera (recursos, páginas y workspaces eliminados) | `.necodemicon/cache/papelera/` | 90 días |

El espacio de Docker se ve y se limpia en **Servicios → Docker**. `neco paths` enseña dónde está todo lo demás.
