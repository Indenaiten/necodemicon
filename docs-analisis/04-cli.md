# 04 · CLI relacionada

La consola es una UI sobre la CLI `aicontext`. Comandos conocidos:

```bash
aicontext console [--port] [--workspace] [--host] [--no-open] [--allowed-origin] [--json] [--debug]
aicontext install                 # genera/actualiza el runtime
aicontext upgrade [version]       # actualiza la CLI (y completions)
aicontext tools list|install|uninstall|update|status|health|goals|info|run <name> [goal]
```
Opciones globales: `--workspace`, `--json` (salida para CI), `--no-check-update`.

Tools: descriptores con scripts de ciclo de vida (install, uninstall, update), health check y *goals* (acciones con nombre e inputs).

Flujo diario (doc): pull de la config del equipo → install → trabajar → publicar cambios de config.
