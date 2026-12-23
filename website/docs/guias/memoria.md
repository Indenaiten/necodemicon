---
title: Memoria
description: Lo que la IA recuerda del proyecto entre sesiones y entre asistentes, por dónde seguir, qué se decidió y lo que sabe de ti.
---

# Memoria

Lo que la IA aprende trabajando en el proyecto **no se pierde al cerrar la sesión**, y vale para todos los asistentes: lo
que apunta Claude Code lo lee después OpenCode o Codex.

Se guarda en ficheros de texto en `.necodemicon/memory/`, con **su propio git** y su historial. Todo está en tu ordenador:
no depende de ningún servicio.

![El grafo de la memoria](/img/guias/grafo.webp)

:::tip[Es la del proyecto, no la tuya]
Lo que la IA sabe **de ti** (cómo prefieres trabajar, qué dominas) va aparte, en tu [memoria personal](#tu-memoria-personal),
que no se comparte con nadie.
:::

## Los tres tipos

Cada proyecto tiene **una memoria**, de uno de estos tipos:

| Tipo | Cómo funciona | Para qué proyecto |
|---|---|---|
| **Memoria** (`facts`) | Hechos y lecciones sueltos, con un índice corto que la IA lee siempre | La recomendada: casi todos |
| **Wiki** (`karpathy`) | Páginas enlazadas que la IA escribe a partir de los documentos que le das | Con mucho que estudiar: actas, normativa, artículos |
| **Grafo** (`graph`) | Las piezas del sistema y cómo se relacionan | Con muchas partes: servicios, equipos, dependencias |

Se elige al crear el proyecto, o después en la página **Memoria**. Desde la terminal:

```bash
neco memory add facts          # crea la memoria del proyecto, con su git
neco memory                    # la que hay
neco memory search "pagos"     # busca en ella
neco memory lint               # la revisa: enlaces rotos, hechos fuera del índice…
```

### Cambiar de tipo

En **Memoria → ⋯ → Cambiar de tipo**. Se crea la nueva y, si quieres, un asistente pasa lo que siga valiendo. Los ficheros
de la anterior se quedan en su carpeta.

## Dónde lo dejamos

Las tres memorias guardan en `NOW.md` por dónde va el trabajo: **en qué estamos**, el **siguiente paso** y los **bloqueos y
dudas**. La IA lo lee al empezar, así que la sesión siguiente sigue sin que tengas que contárselo otra vez, aunque uses
otro asistente.

Se escribe al cerrar la sesión:

- En el asistente, con `/<nombre>-handoff` (en la Memoria, `/hechos-handoff`).
- En el dashboard, con **Memoria → ⋯ → Cerrar la sesión con IA**.
- A mano, con **Editar** en ese mismo recuadro.

Se ve arriba de la página **Memoria** y en el inicio del proyecto. En la terminal, con `neco memory now`.

## Memoria (`facts`)

Un hecho por fichero y un índice, `MEMORY.md`, con una línea por hecho. La IA lee solo el índice al empezar y abre los
hechos que tienen que ver con la tarea, así que la memoria crece sin gastar contexto.

| Tipo de hecho | Qué guarda |
|---|---|
| **Proyecto** (`proyecto`) | Objetivos, plazos y restricciones que no están en el código |
| **Lecciones** (`feedback`) | Cómo hay que trabajar aquí: correcciones, errores que no repetir y lo que funcionó, con el porqué |
| **Usuario** (`usuario`) | Con quién trabaja la IA: su papel, lo que sabe y qué prefiere |
| **Referencias** (`referencia`) | Dónde está algo fuera del repositorio: paneles, tickets, documentos |

La IA apunta sola las lecciones cuando la corriges o algo le sale mal. También puedes pedírselo en el
asistente, con `/hechos-remember`, o apuntarlo tú:

```bash
neco memory note "Se despliega desde main, nunca en viernes" --type feedback --why "El viernes no hay guardia"
```

En **Lo que sabe**, la primera pestaña, están todos los hechos: se buscan, se filtran por tipo, se ordenan y se ven en
tarjetas o en lista. Al abrir uno se lee entero, con los que tienen que ver con él, y se edita o se olvida.

## Wiki (`karpathy`)

Sigue el patrón *LLM Wiki* de Andrej Karpathy: tú pones los documentos y **la IA escribe y mantiene una wiki** con ellos.

```text
.necodemicon/memory/wiki/
  index.md         el catálogo: lo primero que lee la IA
  log.md           qué se ha hecho y cuándo
  SCHEMA.md        cómo se organiza
  raw/             tus documentos, tal cual
  wiki/
    sources/       un resumen por documento
    entities/      las piezas: sistemas, servicios, personas…
    concepts/      decisiones, patrones, glosario…
```

1. **Añade documentos.** En **Memoria → Fuentes**, arrastrándolos, o con `neco memory ingest docs/acta.md`.
2. **Que la IA los incorpore.** El botón **Incorporar**, o `/wiki-ingest` en el asistente: lee los nuevos, escribe su
   resumen, actualiza las páginas relacionadas y las enlaza.
3. **Pregúntale.** `/wiki-query ¿por qué elegimos Postgres?` responde citando las páginas.
4. **Guarda lo que aprendas** en una conversación con `/wiki-save`, y revisa la wiki de vez en cuando con `/wiki-lint`.

:::info[Los documentos no se tocan]
Lo que hay en `raw/` es la prueba original: ni la IA ni el dashboard lo modifican. Las páginas de `wiki/`, sí.
:::

## Grafo (`graph`)

Guarda **entidades** (personas, módulos, servicios, conceptos), lo que se sabe de cada una y **cómo se relacionan**. La IA
lo consulta y lo amplía con el [servidor MCP de memoria](https://github.com/modelcontextprotocol/servers/tree/main/src/memory)
de referencia, que Necodemicon añade a todos los asistentes y corre en tu ordenador.

En la pestaña **Entidades** se buscan, también por lo que se sabe de ellas, y se ordenan por las más relacionadas. Al abrir
una puedes apuntar algo más, relacionarla con otra, cambiarle el nombre o borrarla. En el asistente, `/grafo-remember`.

## El grafo

Los tres tipos tienen una pestaña **Grafo**, con cada hecho, página o entidad y sus enlaces:

- Arrastra el fondo para moverte y usa la rueda (o dos dedos) para acercar. Un clic abre lo que toques.
- Los más enlazados son más grandes. Los punteados son enlaces a algo que todavía no existe: un clic propone crearlo.
- La leyenda oculta cada grupo, y puedes quitar los sueltos.

## Decisiones

Lo que se decide y **por qué** se guarda aparte, en `docs/decisions/`, versionado con el proyecto. Vale para cualquier tipo
de memoria, y también si no hay ninguna.

```bash
neco decide "Usar Postgres" "Una sola base de datos para todo" --why "El equipo ya la conoce"
neco decide list
neco decide "Usar SQLite" --supersedes 0001      # sustituye a otra
```

En la pestaña **Decisiones** se escriben, se buscan y se ve cuáles ya no se aplican. Más en [Decisiones](decisiones.md).

## Historial

La pestaña **Historial** enseña qué ha cambiado la IA, versión a versión, con sus diferencias y **Volver a esta versión**.
Al terminar cada sesión de IA se guarda una versión sola; también con `neco memory commit "qué ha cambiado"`.

Para tenerla en varios ordenadores o compartirla con el equipo, [conéctala a un repositorio](config-sync.md).

## Tu memoria personal

Lo que la IA sabe **de ti**, y no de un proyecto: cómo quieres que te hable, qué personalidad te gusta, qué prefieres.
La lee al empezar cada sesión, en todos tus proyectos. Está en **Memoria → Personal** y, fuera de los proyectos, en la
página **Memoria** del menú. Se guarda en este ordenador, en `~/.necodemicon/me`, y no se comparte.

Tiene dos partes:

- **Lo que cuentas tú**: cómo quieres que te hable, qué personalidad quieres que tenga, y qué te gusta y qué no.
- **Los apuntes**: frases sueltas, tuyas o que la IA va guardando cuando descubre algo que durará. Se buscan, se corrigen y
  se borran.

Dos interruptores deciden qué puede hacer: **leerla** y **apuntar cosas nuevas**. Si apagas el primero, los asistentes no
saben nada de ti.

```bash
neco me                                           # lo que lee la IA
neco me set style "Breve y sin rodeos. Tutéame."
neco me remember "Prefiero pnpm a npm" --kind gustos
neco me forget a1b2
neco me share off                                 # que la IA no la lea
neco me learn off                                 # que no apunte nada nuevo
```

| Campo de `me set` | Qué es |
|---|---|
| `name`, `github`, `headline` | Nombre, usuario de GitHub y a qué te dedicas |
| `about` | Quién eres |
| `style` | Cómo quieres que te hable |
| `persona` | Qué personalidad quieres que tenga |
| `likes` | Qué te gusta y qué no |

:::note[Dónde llega y dónde no]
La leen los asistentes de tus proyectos, en tu ordenador. Las [conexiones remotas](mcp-necodemicon.md) (ChatGPT, Claude o
Gemini en la web) no la ven nunca, y el resto del equipo tampoco.
:::

## Si tu proyecto usaba otro tipo

Las notas, el diario de sesiones, las lecciones, las decisiones como memoria y los motores Hindsight, Engram y Beads **ya no
se usan**: hacían lo mismo que la Memoria, o la parte de «Dónde lo dejamos».

Tu proyecto sigue funcionando: la IA lee lo que hubiera, pero no escribe. Para pasarlo, usa **Pasarla a la Memoria** en la
página Memoria, o:

```bash
neco memory convert
```

Las notas y las lecciones se convierten en hechos; el diario deja su «Dónde lo dejamos», y las decisiones van a
`docs/decisions/`. Los ficheros antiguos no se borran. De los tres motores no se puede leer lo guardado: se queda en su
propia base de datos.

## Para quien amplía Necodemicon

Las plantillas pueden traer una memoria (`memory: [{ name: hechos, system: facts }]`). Un tipo nuevo es un módulo en
`src/memory/`, registrado en `src/memory/index.js`, con la misma interfaz que los tres que hay.
