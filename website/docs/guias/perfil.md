---
title: Tu perfil y el del proyecto
description: Quién eres en este ordenador, tus contraseñas cifradas y lo que presenta al proyecto.
---

# Tu perfil y el del proyecto

Son dos cosas distintas:

- **Mi perfil** es tuyo. Vive en este ordenador, en `~/.necodemicon/me`, y no va a ningún repositorio.
- El **perfil del proyecto** presenta el proyecto a las personas y a la IA. Va en el manifiesto y lo comparte el equipo.

A los dos se llega pulsando tu foto, arriba a la derecha.

## Mi perfil

Tu foto, tu nombre, a qué te dedicas y tu usuario de GitHub. Con él y con tu correo de git se te reconoce en el equipo de
cada proyecto, y tu foto sale en el planner, en el notebook y en Pocket.

Debajo está tu actividad: tus commits en los proyectos de este ordenador en el último año y dónde trabajas más.

Lo que la IA sabe de ti va con el resto de la memoria: ver [Tu memoria personal](memoria.md#tu-memoria-personal).

## Contraseñas

Una caja para tus accesos **personales**: el correo, el banco, un foro. No son los [secretos del proyecto](secretos.md),
que los usan los servicios y los scripts.

1. Elige una **clave maestra** de al menos 10 caracteres. Una frase de cuatro o cinco palabras es larga y se recuerda bien.
2. Guarda accesos con usuario, contraseña, web, notas y etiquetas, o impórtalos de Chrome, Edge, Firefox o Bitwarden con
   un CSV.
3. Cópialos cuando te hagan falta. También puede generar los códigos de la verificación en dos pasos.

Avisa de las que son fáciles de adivinar o se repiten, y crea contraseñas nuevas.

:::warning[Si olvidas la clave maestra, no se recupera]
No está guardada en ningún sitio, así que nadie puede abrir la caja sin ella. **Descarga una copia cifrada** de vez en
cuando y guárdala fuera del ordenador.
:::

**Cómo se protegen**: todo va cifrado en `~/.necodemicon/me/vault.json` con AES-256-GCM, y la llave sale de tu clave
maestra con scrypt. La caja se bloquea sola a los pocos minutos sin usarla y al cerrar Necodemicon. No está en el MCP ni
en la CLI: **la IA no puede leerla**.

## El perfil del proyecto

Imagen, nombre, lema, descripción, web, repositorio, licencia, tecnologías, enlaces y [equipo](equipo.md). La IA lo lee
para saber de qué va el proyecto, así que merece la pena completarlo. La página dice qué falta y propone las tecnologías
que ha encontrado en tus apps.

```bash
neco profile
neco profile set name "Taller 3"
neco profile set description "Muebles a medida, por encargo"
neco profile set tagline "La tienda online del taller"
neco profile set website https://taller3.example
```

Se guarda en `manifest/profile.yaml`:

```yaml title="manifest/profile.yaml"
tagline: La tienda online del taller
website: https://taller3.example
repository: https://github.com/org/tienda   # si no lo pones, se usa el remoto de git
license: MIT
stack: [TypeScript, React, PostgreSQL]
links:
  - { label: Diseño en Penpot, url: https://design.penpot.app/… }
team:
  - { name: Ana Ruiz, role: Frontend, github: anaruiz }
```
