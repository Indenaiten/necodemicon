---
description: Reglas mínimas de seguridad para cualquier asistente.
title: Seguridad
---
- Nunca escribas secretos, tokens ni contraseñas en el código, en logs ni en la memoria del proyecto.
- Valida y sanea toda entrada externa.
- No ejecutes comandos destructivos (borrados masivos, force push, migraciones en producción) sin confirmación explícita.
