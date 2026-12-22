---
title: Problemas frecuentes
description: Errores habituales y cómo resolverlos.
---

# Problemas frecuentes

### `necodemicon: command not found` / no se reconoce

Falta `npm link` en la carpeta de necodemicon, o la carpeta global de npm (`npm prefix -g`) no está en el `PATH`. Dentro de la terminal integrada de la consola `neco` siempre está disponible.

### "No hay proyecto neco aquí"

Estás fuera del proyecto. neco busca `.necodemicon/` subiendo desde la carpeta actual; ejecuta `neco init` si el proyecto aún no lo tiene.

### Un recurso aparece como no encontrado

`neco list` o **Diagnóstico** en la consola lo indican. Comprueba el nombre (`neco marketplace <texto>`), que el marketplace esté en la lista `marketplace:` del manifiesto y, si es un repo git, `neco marketplace --refresh`.

### El asistente no ve los cambios

Después de cambiar el manifiesto o los recursos hay que ejecutar `neco install` y reiniciar el asistente: la mayoría lee su configuración solo al arrancar.

### Los hooks no se ejecutan en Codex

Codex CLI no tiene hooks de proyecto; `neco install` lo avisa. Los demás asistentes sí los reciben.

### "YAML inválido en el manifiesto (¿conflicto de sync sin resolver?)"

El manifiesto tiene marcas de conflicto de un merge de [Config sync](guias/config-sync.md). Edita el fichero (o usa el editor de conflictos de la consola) y ejecuta `neco sync resolve --continue`, o descarta con `neco sync resolve --abort`.

### `sync publish` rechazado en modo push

El remoto tiene cambios que no tienes. Ejecuta `neco sync pull` (o `neco sync resolve` si hay divergencia) y vuelve a publicar.

### La terminal integrada dice "modo básico (sin PTY)"

No se pudo instalar la dependencia opcional `@lydell/node-pty`. Reinstala con `npm install` en la carpeta de neco y revisa los errores. Mientras tanto, lanza los asistentes en una terminal externa.

### Un MCP aparece como `ERROR`

Ejecuta `neco mcp verify <nombre>` para ver el detalle. En servidores stdio suele faltar el comando (`npx`, `uvx`…) o una variable de entorno; en remotos, la URL o la autenticación (`AUTH`).

### La memoria no aparece en el runtime

Ejecuta `neco install`: es quien crea el enlace `.memory/<nombre>`. En Windows se usa una junction, que no requiere permisos de administrador.

## Cuánto consume

El dashboard abierto y sin usar gasta unos 60 MB de memoria y nada de procesador: no hay tareas en segundo plano, y las
páginas que se refrescan solas (Servicios, Docker, Oficina) lo hacen mientras las estás viendo.

En disco solo crecen los registros del proyecto, y se recortan solos al abrirlo:

| Qué | Dónde | Cuánto se guarda |
|---|---|---|
| Actividad de los asistentes | `.necodemicon/logs/activity/` | 60 días |
| Llamadas al MCP | `.necodemicon/logs/mcp/` | 6 meses |
| Papelera (recursos, páginas y workspaces eliminados) | `.necodemicon/cache/papelera/` | 90 días |

El espacio de Docker (imágenes, volúmenes y caché de construcción) se ve y se limpia en **Servicios → Docker**. `neco paths`
enseña dónde está todo lo demás.
