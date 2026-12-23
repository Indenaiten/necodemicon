---
title: Evaluar agentes y prompts
description: Casos con comprobaciones para saber si un cambio en un agente o un prompt lo mejora o lo empeora.
---

# Evaluar agentes y prompts

Un **eval** es un conjunto de casos que un agente o un prompt debe resolver bien. Cada caso tiene una tarea y unas comprobaciones automáticas (sin otra IA que juzgue).

```bash
neco eval new rev --example code-reviewer      # parte de un ejemplo
neco eval new mio --target agent:architect      # o de un esqueleto
neco eval list
neco eval run rev [--case sql] [--assistant claude]
neco eval compare rev
```

## Formato

`manifest/evals/<nombre>.yaml`:

```yaml
target: agent:code-reviewer        # o prompt:<nombre>
description: Encuentra los fallos de seguridad
fixture: fixtures/rev              # carpeta (relativa al yaml) que se copia en cada caso
assistant: claude                  # opcional; si no, el de por defecto
timeout: 600
cases:
  - name: sql
    task: Revisa src/users.js
    checks:
      - output_matches: "inyecci[oó]n|sql injection"
      - output_contains: "parametri"
  - name: arregla
    task: Arregla la inyección de src/users.js
    checks:
      - run: node --test
      - file: src/users.js
        contains: "?"
      - file_absent: src/users.js.bak
```

| Comprobación | Pasa si |
|---|---|
| `output_contains` | la respuesta contiene el texto (sin distinguir mayúsculas) |
| `output_matches` | la respuesta cumple la expresión regular |
| `run` | el comando termina con código 0 en la carpeta del caso |
| `file` (+ `contains`) | existe el fichero (y contiene el texto) |
| `file_absent` | no existe el fichero |

## Cómo se ejecuta

Por cada caso: carpeta temporal con la configuración instalada del workspace y el fixture, `git init`, el asistente sin interfaz con permiso para editar, y las comprobaciones. El resultado se guarda en `manifest/evals/results/<nombre>/<fecha>.json` con la **huella del agente o prompt**, así `neco eval compare` muestra qué casos cambiaron de resultado y si fue porque cambió el recurso o el asistente.

En el dashboard están en **Actividad → Evaluaciones**, donde se crean, se ejecutan y se ve qué ha cambiado respecto a la anterior. `neco doctor` avisa de los evals cuya última ejecución falló.
