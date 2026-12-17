# snap

Contexto de IA de snap

> Generado por **necodemicon** (workspace `root`). No lo edites a mano: cambia `.necodemicon/` y ejecuta `neco install`.

## Reglas

### Tests

- Todo cambio de comportamiento lleva su test; todo bug arreglado, su test de regresión.
- Ejecuta los tests afectados antes de dar una tarea por terminada y enseña el resultado real.
- Un test falla por una sola razón y su nombre dice qué comprueba.
- Nada de `skip`, `only` ni tests desactivados en lo que se entrega.
- No hagas pasar un test cambiando la aserción sin explicar por qué la anterior era incorrecta.

## Secretos

Las claves, tokens y contraseñas los guarda Necodemicon fuera del repositorio (`neco secrets`). No los pidas, no los imprimas y no los escribas en ficheros: en configuración usa `{{secret:NOMBRE}}` o variables de entorno, y ejecuta lo que los necesite con `neco secrets exec -- <comando>`. Nunca crees ni edites ficheros `.env` con valores reales.

## Agentes especializados

Si tu herramienta no soporta subagentes, lee el fichero del rol y adóptalo cuando la tarea encaje:

- **architect** (`.codex/agents/architect.md`): Diseña planes de implementación y evalúa decisiones de arquitectura antes de escribir código.
