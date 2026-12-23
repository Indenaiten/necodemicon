---
title: Desde otro dispositivo
description: Entrar en tu Necodemicon desde el móvil o desde otro ordenador, qué funciona y qué no, y cómo hacerlo sin abrir una puerta a todo el mundo.
---

# Desde otro dispositivo

Necodemicon vive en tu ordenador y solo escucha en él. Para usarlo desde el móvil o desde otro ordenador hace falta algo
en medio que lo publique y que **pida identificarse**.

![El inicio de un proyecto en el móvil](/img/guias/movil.webp)

:::danger[Primero, la puerta]
Quien entra en el dashboard tiene una terminal en tu ordenador, con tu usuario. No publiques nunca una dirección que no
pida iniciar sesión, aunque nadie la conozca.
:::

## Qué opciones hay

| Opción | Cuándo |
|---|---|
| **Una red privada** (Tailscale, WireGuard) | La más sencilla: solo tus dispositivos ven el ordenador |
| **Un túnel con acceso** (Cloudflare Tunnel con Access) | Una dirección tuya que pide iniciar sesión antes de llegar |
| **Tu propio proxy** (Caddy, nginx, Traefik) con autenticación | Si ya tienes un servidor en casa |

Si solo quieres que **ChatGPT, Claude o Gemini** lean el proyecto, no necesitas esto. El
[MCP de Necodemicon](mcp-necodemicon.md#acceso-remoto-chatgpt-claude-y-gemini) tiene su propio acceso remoto, que no
publica el dashboard.

## Qué tiene que hacer el proxy

Necodemicon solo contesta a direcciones locales. El proxy tiene que:

1. cambiar la cabecera `Host` por `localhost:4666`;
2. cambiar la cabecera `Origin`, cuando venga, por `http://localhost:4666`;
3. dejar pasar los **WebSocket**, que usan la terminal y el planner;
4. pedir usuario y contraseña, o mejor un segundo factor.

Con [Caddy](https://caddyserver.com/), por ejemplo:

```
neco.midominio.com {
  basic_auth {
    ana $2a$14$…            # caddy hash-password
  }
  reverse_proxy 127.0.0.1:4666 {
    header_up Host localhost:4666
    header_up Origin http://localhost:4666
  }
}
```

Caddy pone el certificado https y pasa los WebSocket sin más. Cambia la dirección y la contraseña por las tuyas.

## Qué funciona

Casi todo: el dashboard, el planner, el notebook, Pocket, los diagramas, la terminal con los asistentes y VS Code. Las
páginas se adaptan al ancho del móvil, y la terminal se abre a pantalla completa. VS Code funciona, pero no está pensado
para una pantalla pequeña: úsalo desde un portátil o una tableta.

Lo que **no** funciona, porque corre en direcciones que solo existen en el ordenador de casa:

| No funciona | En su lugar |
|---|---|
| El botón **Abrir** de un servicio, como la web de Penpot | Publica también ese puerto, o úsalo desde el ordenador |
| El **chat web de OpenCode** | OpenCode en la terminal |
| La vista de una **web de documentación** en marcha | Leer las páginas en **Documentación** |
| Abrir carpetas o programas del ordenador | Se abren allí, no en tu móvil |

La propia página lo dice cuando entras desde fuera.

## La terminal, desde el móvil

- Pulsa **Terminal**: se abre a pantalla completa. El botón que hay junto al de ocultar la pone **Abajo**, **Arriba** o
  **En una pestaña nueva**; con el móvil girado, también **En una columna a la derecha**.
- Arrastra con el dedo para ver lo anterior, y pellizca para cambiar el tamaño de la letra.
- Debajo están las teclas que no tiene el teclado del móvil: Esc, Tab, Ctrl (vale para la siguiente que escribas), flechas,
  `^C` y **Pegar**. Pegar necesita entrar por `https`.
- Para copiar, **Copiar lo que se ve** en ese mismo menú.
- Si la tienes abierta también en el ordenador, se ajusta a la pantalla que estés usando.
- Las terminales viven en el ordenador: si pierdes la conexión, al volver siguen donde estaban.
- Una sesión larga con la IA se deja trabajando y se mira después en la [Oficina](actividad.md).

## Si la terminal sale vacía

Casi siempre es el proxy: no deja pasar los WebSocket, o no cambia la cabecera `Origin`. Compruébalo en este orden:

1. En el ordenador, la misma terminal funciona en `http://localhost:4666`.
2. En las herramientas del navegador, la conexión a `/api/terminal/…` responde `101`. Si responde `403`, falta `Origin` o
   `Host`; si da `400` o `502`, no pasan los WebSocket.
3. `neco update`: hasta la versión 2.5.0, ni la terminal ni VS Code funcionaban a través de https.
