---
title: Secretos
description: Contraseñas y claves que usan los MCP, los servicios y los scripts sin acabar en git ni en la conversación con la IA. Guardados en tu ordenador, cifrados en el repositorio con SOPS, en pass, en Infisical o en OpenBao.
---

# Secretos

:::tip[¿Buscas tus contraseñas personales?]
Las tuyas (el banco, el correo, la VPN) van en [Contraseñas](perfil.md#contraseñas), con una clave maestra. Los secretos son **del proyecto**.
:::

La página **Secretos** (grupo Operación) guarda las contraseñas y claves que necesitan las conexiones [MCP](mcp.md), los
[servicios](servicios.md) y los [scripts](scripts.md). Se citan por su nombre y cada proceso recibe el valor al arrancar:

- `{{secret:GITHUB_TOKEN}}` en un MCP o en los argumentos de `neco secrets exec`. Con valor por defecto:
  `{{secret:PUERTO|5432}}`.
- `${GITHUB_TOKEN}` en un `compose.yaml` de Servicios.
- Como variable de entorno en un script lanzado **con secretos**.

Una vez guardado, el valor no se vuelve a enseñar: solo se puede cambiar. **Faltan** avisa de los que pide el proyecto y
no tienes.

## Quién puede ver qué

La IA conoce los **nombres**, no los valores: Necodemicon no se los da, y los tapa con `***` en lo que devuelve su MCP. No
es una caja fuerte frente a ella: un asistente con permiso para ejecutar comandos lo hace con tu usuario, así que podría
lanzar un programa que los imprimiera. Los [permisos](permisos.md) deciden qué comandos puede ejecutar sin preguntarte.

## Dónde se guardan

Lo elige el proyecto en **Se guardan en… → Cambiar**, y vale para todas las personas del proyecto. Puedes llevarte los que ya hay: si algo
falla a mitad, se queda como estaba. Los marcados **para todos mis proyectos** siguen siempre en tu ordenador.

| Almacén | Cuándo | Qué necesita |
| --- | --- | --- |
| **Necodemicon** (por defecto) | Trabajas tú solo, o cada persona tiene sus claves | Nada. Cifrados con AES-256-GCM en `~/.necodemicon/secrets` |
| **SOPS + age** | El equipo comparte los secretos por git, sin servidor | SOPS y age |
| **pass / gopass** | Ya usas pass, con tu clave GPG | pass, o gopass en Windows |
| **Infisical** | Hay un servidor (el suyo o uno vuestro) con entornos y permisos | Su CLI, con `infisical login` hecho |
| **OpenBao** | Tenéis un OpenBao (compatible con Vault) | Su CLI, con `bao login` hecho |

Los programas que hacen falta se instalan desde el catálogo de [Servicios](servicios.md#programas), o con **Instalar** al elegir
el almacén.

### Con SOPS + age, en equipo

1. Quien empieza elige **SOPS + age**. Se crea su clave, `secrets.enc.yaml` y `.sops.yaml`. Los dos ficheros van en git:
   el primero está cifrado (los nombres se leen, los valores no) y el segundo dice quién puede abrirlo.
2. Otra persona abre la página, pulsa **Crear mi clave** y pasa su **clave pública** (empieza por `age1`). No es secreta.
3. Quien ya tiene acceso pulsa **Dar acceso**, la pega y hace push del commit.

Tu clave privada se queda en tu ordenador: en `~/.necodemicon/secrets/age.key`, o en la carpeta habitual de SOPS si ya tenías
una. **Haz copia**: sin ella no podrás abrir los secretos, salvo que otra persona te dé acceso con una nueva. Al quitar el
acceso a alguien, cambia también las contraseñas que conocía: las versiones antiguas siguen en la historia de git.

### Con Infisical y OpenBao

Infisical pide el id del proyecto y el entorno (`dev`, `prod`…). OpenBao guarda todos los del proyecto en un secreto KV
(`necodemicon/<proyecto>` si no dices otra ruta). Los nombres se recuerdan un minuto para no preguntar al servidor a cada
paso; los valores no se guardan.

:::note
La CLI de Infisical recibe el valor como argumento al guardarlo, así que durante un instante lo ve cualquier programa de
tu usuario que mire la lista de procesos.
:::

## En los MCP

Un MCP cita sus secretos con `{{secret:NOMBRE}}` en `args`, `env` o `headers`, o los declara en `secrets: [NOMBRE]`. Al
aplicar la configuración, los que se ejecutan en tu ordenador se lanzan con `neco secrets exec`, y los remotos con cabeceras
secretas pasan por `mcp-remote`: así el `.mcp.json` generado, que la IA puede leer, nunca lleva el valor.

## Que no lleguen a git

**Protegerlos** instala un hook que revisa cada commit y lo frena si lleva algo con pinta de clave. **Revisar el commit**
hace lo mismo con lo que ya tienes preparado. Reconoce las claves más
comunes (AWS, GitHub, GitLab, Anthropic, OpenAI, Google, Slack, Stripe, JWT, claves privadas, direcciones con contraseña),
los ficheros `.env` y los valores exactos de tus secretos. Si se equivoca: `git commit --no-verify`.

Además, `neco init` deja `.env`, `.env.*` (salvo `.env.example`) y `*.pem` en el `.gitignore`.

## Desde la terminal

```bash
neco secrets list                          # nombres, nunca valores
neco secrets set GITHUB_TOKEN              # pide el valor sin enseñarlo
neco secrets set NPM_TOKEN --global        # para todos tus proyectos
neco secrets exec -- pnpm dev              # el comando los recibe como variables de entorno
neco secrets exec --only DB_URL -- psql {{secret:DB_URL}}
neco secrets where                         # dónde se guardan y si está listo
neco secrets use sops --migrate            # cambia de almacén y se lleva los que hay
neco secrets protect                       # revisa cada commit
```
