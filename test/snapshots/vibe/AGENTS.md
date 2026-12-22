# snap

Contexto de IA de snap

> Generado por **necodemicon** (workspace `root`). No lo edites a mano: cambia `.necodemicon/` y ejecuta `neco install`.

## Carpeta del proyecto

Arrancas en una carpeta generada que solo contiene tu configuración. **El proyecto está en `../../`**: lee, busca, edita y ejecuta sus comandos allí, y no dejes ficheros del proyecto en esta carpeta.

## Reglas

### Tests

- Todo cambio de comportamiento lleva su test; todo bug arreglado, su test de regresión.
- Ejecuta los tests afectados antes de dar una tarea por terminada y enseña el resultado real.
- Un test falla por una sola razón y su nombre dice qué comprueba.
- Nada de `skip`, `only` ni tests desactivados en lo que se entrega.
- No hagas pasar un test cambiando la aserción sin explicar por qué la anterior era incorrecta.

## Decisiones

Si existe `../../docs/decisions/INDEX.md`, léelo al empezar: es corto. Abre una decisión solo si afecta a tu tarea y no contradigas una vigente sin decírselo al usuario. Cuando se tome una que condicione el futuro del proyecto, regístrala: `neco decide "título" "decisión" --why "por qué"`.

## Secretos

Las claves, tokens y contraseñas los guarda Necodemicon fuera del repositorio (`neco secrets`). No los pidas, no los imprimas y no los escribas en ficheros: en configuración usa `{{secret:NOMBRE}}` o variables de entorno, y ejecuta lo que los necesite con `neco secrets exec -- <comando>`. Nunca crees ni edites ficheros `.env` con valores reales.

## MCP de Necodemicon

El MCP `necodemicon` te da el proyecto entero. Empieza con `project_overview`; busca con `search_code` y `memory_search` antes de abrir ficheros enteros; la documentación está en `docs_list` y `docs_read`, y las decisiones en `decisions_list`. Los secretos solo se ven por su nombre (`secrets_list`). Cada llamada queda registrada.

## Agentes especializados

Si tu herramienta no soporta subagentes, lee el fichero del rol y adóptalo cuando la tarea encaje:

- **architect** (`.agents/roles/architect.md`): Diseña planes de implementación y evalúa decisiones de arquitectura antes de escribir código.
