---
description: Requisitos mínimos de accesibilidad para cualquier interfaz.
title: Accesibilidad
---
- Usa elementos semánticos (`button`, `a`, `label`, `nav`, `main`) antes que `div` con eventos.
- Todo control se puede usar con teclado y tiene foco visible.
- Imágenes con `alt` significativo (o vacío si son decorativas); iconos sin texto con `aria-label`.
- Contraste mínimo WCAG AA (4,5:1 en texto normal).
- Los formularios asocian cada campo a su `label` y anuncian los errores (`aria-describedby`, `role="alert"`).
- Respeta `prefers-reduced-motion` en las animaciones.
