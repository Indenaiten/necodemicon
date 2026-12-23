---
name: accessibility
description: Audita y corrige la accesibilidad de interfaces web según WCAG 2.2 AA.
---
# Accesibilidad web (WCAG 2.2 AA)

Al revisar o construir una interfaz, comprueba:

1. **Semántica**: encabezados en orden, landmarks (`header`, `nav`, `main`), listas y tablas reales.
2. **Teclado**: todo se alcanza con Tab en orden lógico, foco visible, sin trampas de foco; los modales lo atrapan y lo devuelven al cerrar; Escape cierra.
3. **Nombres accesibles**: botones e iconos con texto o `aria-label`; campos con `label`; `alt` en imágenes.
4. **ARIA** solo si no hay HTML nativo; patrones de WAI-ARIA APG para tabs, menús, combobox y diálogos.
5. **Contraste** ≥ 4,5:1 (texto) y 3:1 (componentes y texto grande). No transmitas información solo con color.
6. **Formularios**: errores asociados al campo y anunciados; instrucciones antes del campo.
7. **Movimiento**: respeta `prefers-reduced-motion`; nada parpadea más de 3 veces por segundo.
8. **Zoom** al 200 % y anchos de 320 px sin perder contenido.

Si hay navegador disponible, usa axe (`@axe-core/cli` o Playwright + axe) y combínalo con revisión manual. Entrega: problema · criterio WCAG · dónde · arreglo.
