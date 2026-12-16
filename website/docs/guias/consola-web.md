---
title: Dashboard
description: El proyecto entero desde el navegador.
---

# Dashboard

```bash
neco              # dentro de un proyecto
neco dashboard    # equivalente (alias: console, web, ui)
```

Abre en el navegador un dashboard local con todo lo que hace la CLI.

| Opción | Uso |
|---|---|
| `--port 8765` | Puerto (por defecto, uno libre) |
| `--host 127.0.0.1` | Interfaz de escucha |
| `--no-open` | No abrir el navegador |
| `-w frontend` | Workspace inicial |
| `--allowed-origin URL` | Permite incrustar la consola desde ese origen |

Para cerrarla, `Ctrl+C` en la terminal donde se lanzó.

## Portada

Tarjetas con el estado del proyecto y acciones directas:

| Tarjeta | Qué muestra | Acciones |
|---|---|---|
| Planner | Tickets por estado | Abrir planner |
| Sesiones de IA | Última sesión | Trabajar en ticket, Historial ([sesiones](sesiones-ia.md)) |
| Agentes · Prompts | Cuántos hay | Ver e [invocar](agentes-prompts.md) |
| Componentes | Cuántos tienen test | Ver ([componentes](componentes.md)) |
| Memoria | Decisiones vigentes | Ver ([decisiones](decisiones.md)) |
| Repositorios | Clonados en el runtime | Ver |
| Documentación | Si existe el sitio | Crear, Arrancar ([docs](documentacion.md)) |
| Salud | Avisos de `neco doctor` | Detalle |

## Partes de la interfaz

**Cabecera**
- Selector de **workspace** (y creación de uno nuevo).
- Nombre y ruta del proyecto, versión.
- Botón **Config sync** con el estado de la sincronización. Ver [Config sync](config-sync.md).
- Tema claro / oscuro.

**Secciones** (menú lateral)
- **Asistentes**: activar/desactivar cada asistente, ver si está disponible en el `PATH` y lanzarlo. Ver [Terminal integrada](terminal.md).
- **Repositorios**: tabla con tags, rama, commit, estado y commits por delante/detrás; *fetch*; vista de cambios con diff por fichero.
- **Memoria**: tarjetas por memoria, explorador de páginas y fuentes con editor, añadir fuentes, lint y búsqueda.
- **Recursos**: plantillas activas y una tabla por tipo (agentes, skills, reglas, hooks, prompts, MCPs, herramientas, componentes). Los recursos de plantilla llevan la etiqueta `TEMPLATE`. Desde cada tabla se puede añadir, quitar, crear un recurso local y, en MCPs, verificar la conexión.

**Pie**
- **Terminal**: abre el panel de [terminal integrada](terminal.md).
- **Diagnóstico**: avisos de la resolución (recursos no encontrados, marketplaces inaccesibles…).
- **Marketplace**: búsqueda, filtro por tipo, vista previa, añadir, y gestión de marketplaces.
- **Ver config**: editor YAML del manifiesto y vista del manifiesto resuelto.
- **Ficheros generados**: lo que hay en el runtime, con su contenido.
- Estado del runtime e **Instalar configuración**, con el log de la instalación en vivo.

## Seguridad

El dashboard puede modificar ficheros y ejecutar comandos, así que está protegida para que ninguna web externa pueda usarla:

- Escucha solo en `127.0.0.1` por defecto.
- Rechaza peticiones con una cabecera `Host` no local (protección frente a *DNS rebinding*).
- Las peticiones que modifican algo exigen la cabecera `X-Neco` (protección CSRF).
- La terminal exige además `Origin` propio y un token aleatorio por arranque.

:::danger
No expongas el dashboard en una interfaz de red pública (`--host 0.0.0.0`). Da acceso a una shell en tu máquina.
:::
