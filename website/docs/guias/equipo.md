---
title: El equipo
description: Las personas del proyecto, las mismas en Necodemicon, el planner, el notebook y Pocket, reconocidas por sus commits.
---

# El equipo

El equipo de un proyecto es **uno solo**: el mismo en Necodemicon, el [Planner](planner.md), el [Notebook](notebook.md) y
[Pocket](pocket.md). Está en el [perfil del proyecto](perfil.md#el-perfil-del-proyecto).

## Quién lo forma

No hay que darse de alta. **Quien hace un commit** en el proyecto o en una de sus apps aparece solo, con su nombre, su
usuario de GitHub y cuántos commits lleva. También puedes añadir a mano a quien no programa.

De cada persona se puede apuntar su **papel** (Frontend, Diseño, Producto…). La IA lo lee, así que sabe a quién preguntar o
a quién asignar un ticket.

| Si… | Haz esto |
|---|---|
| Alguien sale dos veces, por firmar con dos correos | **Es la misma persona que…**, en su menú |
| Alguien ya no está, o no es del equipo | **Quitar del equipo**. No vuelve a aparecer |
| No se reconoce su cuenta | Escribe su usuario de GitHub |

Los bots (Dependabot, Renovate, GitHub Actions…) no cuentan.

## Quién eres tú

Necodemicon usa tu identidad de git: `user.name` y `user.email`. Es con la que firmas los commits, los comentarios del
planner y los cambios del notebook. Si tu ordenador no la tiene, **Mi perfil** la pide:

```bash
git config --global user.name "Ana Ruiz"
git config --global user.email ana@example.com
```

## Las fotos

La tuya es la de [Mi perfil](perfil.md). Para ver las de los demás, activa **Mi perfil → Fotos de GitHub**: se pide a
github.com la foto pública de cada usuario y se guarda una semana en tu ordenador. Viene apagado, porque es una petición a
internet.

## Compartir el trabajo

- El perfil y los papeles van en el manifiesto: [publícalo](config-sync.md) y los tendrá todo el equipo.
- Los tickets, las notas y los sitios se comparten conectando su carpeta a un repositorio. Ver
  [Compartir el proyecto](config-sync.md#lo-demás-planner-notas-sitios-catálogo-y-memoria).
- Lo que quieras solo para ti, márcalo como [privado](privado.md).
