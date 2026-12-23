---
title: Salud
description: En qué estado están el proyecto y Necodemicon, qué falla y cómo se arregla cada cosa.
---

# Salud

La página **Salud** comprueba que todo lo que hace falta está en su sitio. Cada aviso dice **cómo arreglarlo**, y muchos
tienen un botón que lo hace.

Hay dos pestañas:

| | Qué mira | En la terminal |
|---|---|---|
| **Este proyecto** | Lo que el proyecto necesita para funcionar aquí | `neco doctor` |
| **Necodemicon** | El programa y este ordenador | `neco health` |

## Este proyecto

- La configuración generada: si está al día con el manifiesto y si alguien ha cambiado un fichero a mano.
- Los asistentes, los programas, las tecnologías y los servicios que usa y aquí no están.
- Los secretos que faltan, y si los commits se revisan.
- La memoria: errores, o fuentes por incorporar.
- El planner, los worktrees de tickets terminados y las evaluaciones que fallan.
- La estructura de carpetas: si es la de una versión anterior, un botón la actualiza.

**Comprobar a fondo** hace además lo que tarda: conecta con cada MCP y ejecuta los tests de los componentes.

```bash
neco doctor
neco doctor --deep
```

```
Ordenador
  ✔ Node 22.21.1
  ✔ git disponible
Configuración generada
  ! Hay cambios sin aplicar a los asistentes: 4 ficheros  → neco install
Secretos
  ✔ Pre-commit de secretos instalado
```

## Necodemicon

La versión, los programas de los que depende, los asistentes instalados, dónde están tus datos y cuánto ocupan, y cómo está
cada proyecto de la lista. Al final, los **fallos recientes** del propio Necodemicon, si los ha habido.

**Copiar el informe** deja en el portapapeles las versiones y los problemas, **sin rutas ni nombres de tus proyectos**.
Pégalo si abres una incidencia.

## Qué consume

Abierto y sin usar, el dashboard gasta unos 60 MB de memoria y nada de procesador. Las páginas que se refrescan solas
(Servicios, Oficina) solo lo hacen mientras las miras.

En disco crecen los registros, y se recortan solos:

| Qué | Cuánto se guarda |
|---|---|
| Actividad de los asistentes | 60 días |
| Llamadas al MCP | 6 meses |
| Papelera de recursos y páginas | 90 días |

El espacio de Docker se ve y se limpia en **Servicios → Docker**.

¿No sale lo que te pasa? Mira [Problemas frecuentes](../problemas.md).
