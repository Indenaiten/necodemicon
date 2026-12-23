---
name: react-patterns
description: Buenas prácticas de React moderno - componentes, estado, efectos, datos remotos, rendimiento y tests.
---
# React: patrones recomendados

- **Componentes** pequeños y con una responsabilidad. Props explícitas; evita pasar objetos enormes "por si acaso".
- **Estado**: el mínimo posible y lo más cerca de quien lo usa. Lo derivado se calcula al renderizar, no se guarda en `useState`.
- **Efectos** solo para sincronizar con algo externo (suscripciones, DOM, red). Si un efecto solo transforma datos de props/estado, sobra.
- **Datos remotos** con una librería de caché (TanStack Query, SWR) o los loaders del framework; gestiona carga, error y vacío.
- **Formularios**: componentes controlados o librería (React Hook Form) y validación con esquema (zod).
- **Listas** con `key` estable (id, nunca el índice si el orden cambia).
- **Rendimiento**: mide antes de optimizar (Profiler). `memo`/`useMemo`/`useCallback` solo donde haya un problema medido.
- **Accesibilidad**: HTML semántico; los componentes interactivos propios gestionan foco y teclado.
- **Tests** con Testing Library: interactúa como el usuario (`getByRole`), no pruebes detalles de implementación.
- Antes de crear un componente común (modal, tabs, toast…), busca en los componentes probados del proyecto (`neco component list`).
