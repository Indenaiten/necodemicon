---
name: api-design
description: Diseña o revisa APIs HTTP (REST/JSON) consistentes - recursos, verbos, códigos de estado, errores, paginación y versionado.
---
# Diseño de APIs HTTP

1. **Recursos en plural y sustantivos**: `/orders`, `/orders/{id}/items`. Nada de verbos en la ruta salvo acciones que no son CRUD (`POST /orders/{id}/cancel`).
2. **Verbos**: GET lee (sin efectos), POST crea, PUT reemplaza, PATCH modifica parcialmente, DELETE borra. PUT y DELETE son idempotentes.
3. **Códigos**: 200/201 (con `Location`)/204; 400 validación, 401 sin autenticar, 403 sin permiso, 404, 409 conflicto, 422 regla de negocio, 429 límite; 5xx solo errores del servidor.
4. **Errores** con un formato único (RFC 9457 `application/problem+json`): `type`, `title`, `status`, `detail` y la lista de campos inválidos.
5. **Listas** paginadas (`?limit=&cursor=` mejor que `page`), con filtros y orden explícitos y un máximo de `limit`.
6. **Compatibilidad**: añadir campos es compatible; quitar o cambiar su significado no. Versiona (`/v2` o cabecera) solo cuando rompes.
7. **Seguridad**: valida todo en el servidor, no expongas ids internos si no hace falta, limita la tasa y no devuelvas trazas.
8. Documenta con OpenAPI y genera los ejemplos desde tests reales.

Al revisar una API, devuelve una tabla: endpoint · problema · propuesta.
