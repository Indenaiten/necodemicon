---
title: Componentes y snippets
description: Código probado que los asistentes reutilizan en lugar de reescribirlo.
---

# Componentes y snippets

Un **componente** es una carpeta con código probado y un `component.yaml` que lo describe. Los asistentes ven la lista en `AGENTS.md` y los copian con `neco component use` en lugar de escribirlos desde cero.

```bash
neco add component toast           # desde el marketplace
neco new component date-range      # uno propio en .necodemicon/resources/components
neco component list
neco component show toast
neco component use toast src/ui    # copia los ficheros a src/ui
neco component test                # ejecuta los tests de todos
```

## component.yaml

```yaml
name: toast
description: Avisos emergentes como Web Component <neco-toast>.
type: component            # component | snippet
stack: [web-component, vue, react, html]
tags: [ui, feedback]
files: [toast.js]          # lo que copia `use` (por defecto, todo salvo preview y tests)
usage: |
  import './toast.js'
  document.querySelector('neco-toast').show('Guardado', { type: 'success' })
preview: preview.html      # vista previa en el dashboard
test: node toast.test.mjs  # comando de prueba (se ejecuta en la carpeta del componente)
design: https://www.figma.com/file/…   # opcional: enlace al diseño (Figma, Penpot…)
```

## En el dashboard

La sección **Componentes** es una **galería**: miniatura de la vista previa, filtros por texto, tipo, stack y etiqueta, y el estado del último test. **Probar todos** ejecuta los tests de todos. **+ Componente** crea uno nuevo. **Ver** abre la vista previa (en un iframe aislado), los ficheros, el comando de uso, el enlace al diseño y **Probar**, que ejecuta el test y muestra la salida.

Si `design` es un enlace de Figma o Penpot, la pestaña **Diseño** lo muestra incrustado.

## Crear uno

```bash
neco component new date-picker --stack vue,react,html --design https://www.figma.com/design/…
neco component new clamp --snippet
```

Crea en `.necodemicon/resources/components/<nombre>/` el `component.yaml`, el código, su test y (en los componentes) `preview.html`, y lo añade al manifiesto.

`neco doctor` avisa de los componentes sin test; `neco doctor --deep` los prueba.

## Integrados

| Nombre | Tipo | Para qué |
|---|---|---|
| `debounce` | snippet | Retrasar llamadas (buscadores, resize), con `cancel` y `flush` |
| `fetch-json` | snippet | `fetch` con JSON, tiempo límite y errores claros |
| `toast` | componente | Avisos emergentes como Web Component (Vue, React o HTML) |
| `modal` | componente | Diálogo accesible sobre `<dialog>` |
| `tabs` | componente | Pestañas con teclado (WAI-ARIA) |
| `dropdown` | componente | Menú desplegable accesible |
| `copy-to-clipboard` | componente | Botón que copia texto, con aviso |
| `form-validation` | snippet | Reglas de validación de formularios con mensajes |
| `retry` | snippet | Reintentos con espera exponencial |
| `storage` | snippet | `localStorage` con JSON, caducidad y valores por defecto |
| `format-date` | snippet | Fechas relativas y absolutas con `Intl` |
