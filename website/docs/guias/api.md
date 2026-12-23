---
title: API, las especificaciones OpenAPI
description: Documentación navegable de las especificaciones OpenAPI y Swagger del proyecto, pruebas contra la API y un editor con avisos mientras escribes.
---

# API

La página **API** (en el grupo Código) enseña las especificaciones **OpenAPI 3.x** y **Swagger 2.0** del proyecto y de
sus apps, como una documentación navegable, deja **probar** cada operación contra la API y **editarlas** con avisos
mientras escribes. No hace falta Swagger UI ni otro programa.

![Una API por dentro](/img/guias/api.webp)

## Qué especificaciones encuentra

Busca en el proyecto (sin entrar en `node_modules`, `dist`, `build`, `.git` y parecidas) ficheros YAML o JSON:

- que se llamen `openapi`, `swagger`, `api` o `spec` (`openapi.yaml`, `swagger.json`…) o terminen en `.openapi.yaml` o
  `.swagger.json`;
- o cualquier `.yaml` o `.json` dentro de una carpeta `api/`, `docs/`, `spec/`, `openapi/` o `swagger/`;

y que empiecen como una especificación (`openapi: 3…` o `"swagger": "2.0"`).

## Varias API

Cada una es una **tarjeta** (o una fila, en la vista de lista) con su versión, cuántas operaciones tiene, de qué app es y si tiene
errores. Se buscan, se filtran y se ordenan, y se entra en la que quieras. **Nueva API** crea una con un ejemplo (`GET /health`) para
empezar. En **⋯** se le cambia el nombre, se copia (también de YAML a JSON) o se elimina.

## Documentación

- Arriba, el título, la versión, la descripción, el contacto y la licencia. Si la especificación tiene errores, un aviso
  lleva al editor.
- Las **operaciones**, agrupadas por etiqueta y con su color por método. Al abrir una se ven sus parámetros (con tipo,
  valores permitidos, por defecto y límites), el cuerpo de la petición y las respuestas, cada una con su **esquema**
  (desplegable, siguiendo los `$ref`) o un **ejemplo** (el de la especificación o uno generado del esquema).
- Un candado indica las que necesitan autorización; las obsoletas salen tachadas.
- Al final, todos los **esquemas** de `components.schemas` (o `definitions` en Swagger 2).
- **Buscar operaciones** filtra por ruta, método, resumen, `operationId` o etiqueta.

## Probar

La pestaña **Probar** de cada operación rellena la dirección con el **servidor** elegido arriba (los de `servers`), deja
escribir los parámetros y el cuerpo (empieza con un ejemplo generado del esquema) y **Enviar** enseña el código, el
tiempo, las cabeceras y la respuesta (formateada si es JSON).

- La petición sale **desde Necodemicon**, no desde el navegador, así que no hay problemas de CORS.
- Por seguridad solo llama a **este ordenador** (`localhost`, `127.0.0.1`, `*.localhost`, `*.test`) o a los servidores que
  declara la propia especificación en `servers`.
- La **autorización** (un token, que se envía como `Bearer`, o `Basic …`) se guarda solo en esa pestaña del navegador y
  se olvida al cerrarla.

## Editar

Hay dos formas de hacerlo, y se cambia de una a otra cuando quieras:

- **Con formularios**, en la pestaña **Documentación**: **Editar información** cambia los datos generales y los servidores,
  **Operación** añade una, y al abrir cualquiera, su pestaña **Editar** cambia los parámetros, el cuerpo y las respuestas. Los
  esquemas llevan un lápiz al lado. Respeta los comentarios y el orden del fichero.
- **En el fichero**, en la pestaña **YAML** (o **JSON**), con con números de línea y, al lado, los **avisos** (se actualizan mientras escribes; pulsa uno para ir a su
  línea) o la **vista previa** de la documentación.

Se comprueba lo que más falla: la versión, `info.title` e `info.version`, que haya rutas y que empiecen por `/`, que cada
operación tenga respuestas, que los parámetros de ruta `{id}` estén declarados (y al revés), los `operationId`
repetidos y los **`$ref` que no llevan a ningún sitio**.

`Ctrl+S` guarda. Un fichero que no se puede leer (YAML o JSON roto) **no se guarda**, para no perder la versión buena, y
si el fichero cambió fuera mientras lo editabas (la IA, otro editor) avisa en vez de pisarlo.

## Desde la terminal

```bash
neco api               # las especificaciones del proyecto
neco api check         # las valida todas; sale con error si hay errores (para CI o un hook de git)
neco api check workspace/api/openapi.yaml
neco api new docs/pagos.openapi.yaml "Pagos"
neco api rename docs/pagos.openapi.yaml "Cobros"
neco api copy docs/pagos.openapi.yaml docs/pagos-v2.openapi.json "Pagos v2"
neco api remove docs/pagos-v2.openapi.json --yes
```

:::tip Para la IA
Pide a tu asistente que mantenga la especificación al día cuando cambie la API («añade el endpoint a
`workspace/api/openapi.yaml`») y que pase `neco api check` antes de terminar.
:::
