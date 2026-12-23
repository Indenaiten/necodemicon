// Herramientas del equipo: lo que necesitan los proyectos y no trae Necodemicon (Git, Docker, Java, Python…).
//
// Se instalan con el gestor de paquetes del sistema (winget en Windows, Homebrew en macOS; apt, dnf, pacman o zypper
// en Linux) o con el instalador oficial de cada una. Lo que pide la contraseña de administrador (sudo) no puede
// ejecutarse sin terminal: el dashboard lo abre en la terminal integrada para que la escribas tú. En Windows, los
// instaladores que necesitan permisos de administrador los piden con la ventana de Windows de siempre.
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { NecoError, exists, which } from './util.js';
import { refreshPath } from './harness.js';
import { track } from './tasks.js';
import { ROOT_WS, readRaw, updateRaw } from './manifest.js';

const WIN = process.platform === 'win32', MAC = process.platform === 'darwin';
export const PLATFORM = WIN ? 'windows' : MAC ? 'macos' : 'linux';

const NVM_VERSION = 'v0.42.0';
const NVM_SH = `curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/${NVM_VERSION}/install.sh | bash`;
const LOAD_NVM = 'export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"; . "$NVM_DIR/nvm.sh"';
const BREW_SH = '/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"';

/* ---------- instalación portátil (Windows): carpeta en ~/.necodemicon/tools y PATH del usuario ---------- */

// Quita del PATH del usuario las carpetas de una herramienta portátil y, si se le pasa, añade otra.
const setUserPath = (name, add) => `$p = @(([Environment]::GetEnvironmentVariable('Path', 'User')) -split ';' | Where-Object { $_ -and $_ -notlike '*\\.necodemicon\\tools\\${name}\\*' })${add ? `; $p += ${add}` : ''}; [Environment]::SetEnvironmentVariable('Path', ($p -join ';'), 'User')`;

// Maven no está en winget: se descarga de Maven Central (la última 3.x), se comprueba su SHA-512 y se descomprime.
const MAVEN_PS = [
  "$ErrorActionPreference = 'Stop'; $ProgressPreference = 'SilentlyContinue'",
  "$base = 'https://repo.maven.apache.org/maven2/org/apache/maven/apache-maven'",
  "$meta = [xml](Invoke-WebRequest -UseBasicParsing \"$base/maven-metadata.xml\").Content",
  "$v = $meta.metadata.versioning.versions.version | Where-Object { $_ -match '^3\\.\\d+\\.\\d+$' } | Sort-Object { [version]$_ } | Select-Object -Last 1",
  "$url = \"$base/$v/apache-maven-$v-bin.zip\"; $zip = Join-Path $env:TEMP \"apache-maven-$v-bin.zip\"",
  "Write-Output \"Descargando Maven $v de Maven Central…\"",
  'Invoke-WebRequest -UseBasicParsing $url -OutFile $zip',
  "$sum = (Invoke-WebRequest -UseBasicParsing \"$url.sha512\").Content; if ($sum -is [byte[]]) { $sum = [Text.Encoding]::ASCII.GetString($sum) }",
  "if ((Get-FileHash $zip -Algorithm SHA512).Hash -ne (($sum.Trim() -split '\\s+')[0]).ToUpper()) { Remove-Item $zip; throw 'La descarga no coincide con su suma SHA-512: no se instala.' }",
  "$dest = Join-Path $HOME '.necodemicon\\tools\\maven'; if (Test-Path $dest) { Remove-Item $dest -Recurse -Force }",
  'Expand-Archive $zip -DestinationPath $dest -Force; Remove-Item $zip',
  "$bin = Join-Path $dest \"apache-maven-$v\\bin\"",
  setUserPath('maven', '$bin'),
  'Write-Output "Maven $v instalado en $bin"',
].join('; ');
const MAVEN_RM_PS = [
  "$ErrorActionPreference = 'Stop'",
  "$dest = Join-Path $HOME '.necodemicon\\tools\\maven'; if (Test-Path $dest) { Remove-Item $dest -Recurse -Force }",
  setUserPath('maven'),
  "Write-Output 'Maven desinstalado'",
].join('; ');

/**
 * Catálogo. Por sistema:
 *   winget            id del paquete en Windows ({v} = versión elegida)
 *   brew / cask       fórmula o cask de Homebrew en macOS (los cask pueden pedir la contraseña)
 *   pkg               { apt, dnf, pacman, zypper }: paquetes en Linux (con sudo)
 *   win / unix / linux / mac   { install, update, uninstall }: comandos propios (instalador oficial)
 *   detect            [comando, argumentos] que imprime la versión (código 0 y una versión = instalada)
 *   track             'major' | 'minor': qué parte de la versión instalada da el paquete que se actualiza ({v})
 *   vendor / owned    cómo saber si la instalación es la nuestra (Temurin, la carpeta de Necodemicon); si no lo
 *                     es, no se ofrece actualizarla ni quitarla: se haría con otro paquete
 *   bin               carpetas (relativas a tu carpeta personal) que el instalador añade al PATH
 */
/** Programas con ventana, que no se ponen en el PATH: basta con encontrar su ejecutable o su app. */
const appAt = (win = [], mac, linux) => (WIN
  ? ['powershell', ['-NoProfile', '-NonInteractive', '-Command', `if (${win.map((p) => `(Test-Path "${p}")`).join(' -or ') || '$false'}) { exit 0 } else { exit 1 }`]]
  : MAC ? ['test', ['-d', mac || '/nonexistent']] : ['sh', ['-c', linux || 'false']]);

export const MACHINE_TOOLS = {
  homebrew: {
    name: 'Homebrew', group: 'base', only: 'macos', maker: 'Gestor de paquetes de macOS',
    about: 'El gestor de paquetes de macOS. Necodemicon instala con él el resto de herramientas.',
    detect: ['brew', ['--version']], docs: 'https://brew.sh/',
    mac: { install: BREW_SH, update: 'brew update' }, bin: [], paths: ['/opt/homebrew/bin', '/usr/local/bin'],
  },
  git: {
    name: 'Git', group: 'base', maker: 'Control de versiones',
    about: 'Guarda la historia del código. Lo usan los repositorios, la memoria, las plantillas y el planner.',
    detect: ['git', ['--version']], docs: 'https://git-scm.com/downloads',
    winget: 'Git.Git', brew: 'git', pkg: { apt: 'git', dnf: 'git', pacman: 'git', zypper: 'git' },
  },
  gh: {
    name: 'GitHub CLI', group: 'base', maker: 'GitHub', login: 'gh auth login', account: ['gh', ['auth', 'status']],
    about: 'Crea repositorios y pull requests en GitHub desde Necodemicon, sin salir del dashboard.',
    detect: ['gh', ['--version']], docs: 'https://cli.github.com/',
    winget: 'GitHub.cli', brew: 'gh', pkg: { apt: 'gh', dnf: 'gh', pacman: 'github-cli', zypper: 'gh' },
  },
  docker: {
    name: 'Docker', group: 'base', maker: 'Contenedores',
    about: 'Contenedores. Con él arrancan los servicios del proyecto: bases de datos, Penpot, buzones de correo de prueba…',
    note: { windows: 'Docker Desktop puede pedir reiniciar el ordenador, y aceptar sus condiciones la primera vez que lo abres.', macos: 'Ábrelo una vez después de instalarlo para aceptar sus condiciones.', linux: 'Para usarlo sin sudo, cierra la sesión y vuelve a entrar después de instalarlo.' },
    detect: ['docker', ['--version']], docs: 'https://docs.docker.com/get-started/get-docker/',
    winget: 'Docker.DockerDesktop', cask: 'docker-desktop',
    linux: { install: 'curl -fsSL https://get.docker.com | sudo sh && sudo usermod -aG docker "$USER"' },
  },
  node: {
    name: 'Node.js', group: 'lang', maker: 'JavaScript · versión LTS', keep: true,
    about: 'JavaScript fuera del navegador. Necodemicon funciona sobre él, así que aquí solo se actualiza.',
    detect: ['node', ['--version']], docs: 'https://nodejs.org/es/download',
    winget: 'OpenJS.NodeJS.LTS', brew: 'node',
    linux: { install: `${NVM_SH} && ${LOAD_NVM} && nvm install --lts`, update: `${LOAD_NVM} && nvm install --lts --reinstall-packages-from=current` },
  },
  nvm: {
    name: 'nvm', group: 'lang', maker: 'Versiones de Node.js',
    about: 'Varias versiones de Node.js en el mismo ordenador, y cambiar entre ellas con un comando.',
    note: { windows: 'nvm para Windows se lleva mal con un Node.js instalado aparte: al instalarlo te ofrece quedarse con él.' },
    // nvm para Windows no escribe su versión si no está en una consola: basta con encontrarlo.
    detect: WIN ? ['where', ['nvm']] : ['bash', ['-c', `${LOAD_NVM} && nvm --version`]], versionless: WIN,
    docs: WIN ? 'https://github.com/coreybutler/nvm-windows' : 'https://github.com/nvm-sh/nvm',
    winget: 'CoreyButler.NVMforWindows', unix: { install: NVM_SH, update: NVM_SH },
  },
  mise: {
    name: 'mise', group: 'lang', maker: 'Versiones de todo',
    about: 'Varias versiones de Node, Java, Python, Go… a la vez, y la que pide cada proyecto. Lo usa la página Tecnologías.',
    detect: ['mise', ['--version']], docs: 'https://mise.jdx.dev/',
    winget: 'jdx.mise', brew: 'mise', linux: { install: 'curl -fsSL https://mise.run | sh', update: 'mise self-update --yes', uninstall: 'rm -f "$HOME/.local/bin/mise"' }, bin: ['.local/bin'],
  },
  pnpm: {
    name: 'pnpm', group: 'lang', maker: 'Paquetes de Node.js',
    about: 'Gestor de paquetes de Node.js rápido y que ahorra disco.',
    detect: ['pnpm', ['--version']], docs: 'https://pnpm.io/installation',
    winget: 'pnpm.pnpm', brew: 'pnpm', linux: { install: 'curl -fsSL https://get.pnpm.io/install.sh | sh -', update: 'pnpm self-update' }, bin: ['.local/share/pnpm'],
  },
  python: {
    name: 'Python', group: 'lang', maker: 'Python 3 con pip',
    about: 'El lenguaje Python con pip. Lo usan muchas herramientas de IA y algunos MCP.',
    detect: WIN ? ['python', ['--version']] : ['python3', ['--version']], docs: 'https://www.python.org/downloads/',
    // Cada versión de Python es un paquete aparte: se instala la 3.14 y se actualiza la que tengas.
    defaultVersion: '3.14', track: 'minor', winget: 'Python.Python.{v}', brew: 'python@{v}',
    pkg: { apt: 'python3 python3-pip python3-venv', dnf: 'python3 python3-pip', pacman: 'python python-pip', zypper: 'python3 python3-pip' },
  },
  uv: {
    name: 'uv', group: 'lang', maker: 'Astral · Python',
    about: 'Gestor de Python muy rápido: paquetes, entornos y versiones. Lo usan Mistral Vibe y varios MCP.',
    detect: ['uv', ['--version']], docs: 'https://docs.astral.sh/uv/getting-started/installation/',
    winget: 'astral-sh.uv', brew: 'uv', linux: { install: 'curl -LsSf https://astral.sh/uv/install.sh | sh', update: 'uv self update' }, bin: ['.local/bin'],
  },
  java: {
    name: 'Java', group: 'lang', maker: 'Eclipse Temurin · JDK',
    about: 'El JDK gratuito de Eclipse Adoptium. Las versiones que se ofrecen son las de soporte largo (LTS).',
    detect: ['java', ['-version']], docs: 'https://adoptium.net/installation/',
    versions: ['25', '21', '17'], track: 'major', sideBySide: true,
    vendor: /temurin/i, foreign: 'Tienes Java de otra distribución: actualízala o quítala con su propio instalador. Puedes instalar Temurin al lado.',
    // Además de añadirlo al PATH, que deje JAVA_HOME: lo buscan Maven, Gradle y los editores.
    winget: 'EclipseAdoptium.Temurin.{v}.JDK', wingetArgs: '--custom "ADDLOCAL=FeatureMain,FeatureEnvironment,FeatureJarFileRunWith,FeatureJavaHome"',
    cask: 'temurin@{v}', pkg: { apt: 'openjdk-{v}-jdk', dnf: 'java-{v}-openjdk-devel', pacman: 'jdk{v}-openjdk', zypper: 'java-{v}-openjdk-devel' },
  },
  maven: {
    name: 'Maven', group: 'lang', maker: 'Apache · Java', requires: 'java',
    about: 'Compila los proyectos Java y gestiona sus dependencias.',
    note: { windows: 'Se instala en tu carpeta personal (.necodemicon/tools/maven), sin pedir permisos.' },
    owned: { windows: /[\\/]\.necodemicon[\\/]tools[\\/]maven[\\/]/i }, foreign: 'Este Maven no lo instaló Necodemicon: actualízalo como lo instalaste.',
    detect: ['mvn', ['-v']], docs: 'https://maven.apache.org/install.html',
    win: { install: MAVEN_PS, update: MAVEN_PS, uninstall: MAVEN_RM_PS }, brew: 'maven', pkg: { apt: 'maven', dnf: 'maven', pacman: 'maven', zypper: 'maven' },
  },
  go: {
    name: 'Go', group: 'lang', maker: 'Google',
    about: 'El lenguaje de Google. Con él se instalan muchas herramientas de la terminal.',
    detect: ['go', ['version']], docs: 'https://go.dev/doc/install',
    winget: 'GoLang.Go', brew: 'go', pkg: { apt: 'golang-go', dnf: 'golang', pacman: 'go', zypper: 'go' },
  },
  gitai: {
    name: 'Git AI', group: 'ai', maker: 'Autoría del código · Apache-2.0',
    about: 'Apunta qué líneas escribe cada asistente de IA y cuáles la persona, en notas de git. Con él, Actividad mide el código de la IA línea a línea.',
    note: Object.fromEntries(['windows', 'macos', 'linux'].map((p) => [p, 'Instala sus hooks en la configuración global de Claude Code, Codex, Cursor, Gemini CLI y OpenCode, y envía telemetría anónima salvo que la apagues (ver su documentación).'])),
    detect: ['git-ai', ['--version']], docs: 'https://usegitai.com/docs',
    win: { install: 'irm https://usegitai.com/install.ps1 | iex' }, unix: { install: 'curl -sSL https://usegitai.com/install.sh | bash' },
  },
  cloudflared: {
    name: 'cloudflared', group: 'net', maker: 'Cloudflare Tunnel · Apache-2.0',
    about: 'Publica el MCP de Necodemicon en una URL https sin abrir puertos ni crear una cuenta (Quick Tunnel). La URL cambia en cada arranque.',
    detect: ['cloudflared', ['--version']], docs: 'https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/downloads/',
    winget: 'Cloudflare.cloudflared', brew: 'cloudflared',
  },
  tailscale: {
    name: 'Tailscale', group: 'net', maker: 'Red privada · Funnel',
    about: 'Con Funnel publica el MCP en una URL https fija (*.ts.net). Necesita una cuenta de Tailscale con Funnel activado.',
    detect: ['tailscale', ['version']], docs: 'https://tailscale.com/download',
    winget: 'Tailscale.Tailscale', linux: { install: 'curl -fsSL https://tailscale.com/install.sh | sudo sh' },
  },
  ngrok: {
    name: 'ngrok', group: 'net', maker: 'Túneles',
    about: 'Publica el MCP en un dominio https fijo y gratuito. Necesita una cuenta de ngrok y guardar su token una vez.',
    detect: ['ngrok', ['version']], docs: 'https://ngrok.com/download',
    winget: 'Ngrok.Ngrok', cask: 'ngrok',
  },
  sops: {
    name: 'SOPS', group: 'secrets', maker: 'CNCF · Mozilla Public License 2.0',
    about: 'Cifra los secretos en un fichero que puede ir en git (secrets.enc.yaml). Con age, cada persona del equipo los abre con su clave.',
    detect: ['sops', ['--version']], docs: 'https://getsops.io/docs/#download',
    winget: 'SecretsOPerationS.SOPS', brew: 'sops', pkg: { pacman: 'sops' },
  },
  age: {
    name: 'age', group: 'secrets', maker: 'Cifrado sencillo · BSD-3',
    about: 'Claves de cifrado pequeñas y modernas. SOPS las usa para saber quién puede abrir los secretos del proyecto.',
    detect: ['age', ['--version']], docs: 'https://github.com/FiloSottile/age#installation',
    winget: 'FiloSottile.age', brew: 'age', pkg: { apt: 'age', dnf: 'age', pacman: 'age', zypper: 'age' },
  },
  gopass: {
    name: 'gopass', group: 'secrets', maker: 'Compatible con pass · MIT',
    about: 'Gestor de contraseñas con GPG compatible con pass (el estándar de Unix), también en Windows. Para guardar los secretos del proyecto en tu almacén de pass.',
    detect: ['gopass', ['--version']], docs: 'https://github.com/gopasspw/gopass/blob/master/docs/setup.md',
    winget: 'gopass.gopass', brew: 'gopass', pkg: { pacman: 'gopass' },
  },
  infisical: {
    name: 'Infisical CLI', group: 'secrets', maker: 'Infisical', login: 'infisical login',
    about: 'Para guardar los secretos del proyecto en Infisical (su nube o uno autoalojado), con entornos y permisos por persona.',
    detect: ['infisical', ['--version']], docs: 'https://infisical.com/docs/cli/overview',
    winget: 'infisical.infisical', brew: 'infisical/get-cli/infisical',
  },
  openbao: {
    name: 'OpenBao', group: 'secrets', maker: 'Linux Foundation · MPL-2.0', login: 'bao login',
    about: 'Gestor de secretos abierto compatible con Vault. Para guardar los secretos del proyecto en un servidor OpenBao.',
    detect: ['bao', ['version']], docs: 'https://openbao.org/docs/install/',
    winget: 'OpenBao.OpenBao', brew: 'openbao',
  },
  flameshot: {
    name: 'Flameshot', group: 'media', maker: 'Capturas de pantalla · GPL-3.0', command: 'flameshot', versionless: true,
    about: 'Capturas con flechas, texto y difuminado desde un atajo de teclado, en cualquier ventana. Para capturar sin instalar nada está Medios → Capturar.',
    detect: appAt(['$env:ProgramFiles\\Flameshot\\bin\\flameshot.exe'], '/Applications/flameshot.app', 'command -v flameshot'), docs: 'https://flameshot.org/',
    winget: 'Flameshot.Flameshot', cask: 'flameshot', pkg: { apt: 'flameshot', dnf: 'flameshot', pacman: 'flameshot', zypper: 'flameshot' },
  },
  sharex: {
    name: 'ShareX', group: 'media', only: 'windows', maker: 'Capturas y grabaciones · GPL-3.0', command: 'ShareX', versionless: true,
    about: 'Capturas, grabaciones de la pantalla en vídeo o GIF, y textos reconocidos en una imagen (OCR).',
    detect: appAt(['$env:ProgramFiles\\ShareX\\ShareX.exe']), docs: 'https://getsharex.com/', winget: 'ShareX.ShareX',
  },
  upscayl: {
    name: 'Upscayl', group: 'media', maker: 'Ampliar imágenes con IA · AGPL-3.0', command: 'Upscayl', versionless: true,
    about: 'Amplía y mejora imágenes con modelos de IA que corren en tu ordenador, sin subirlas a ningún sitio. Necesita una tarjeta gráfica compatible con Vulkan.',
    detect: appAt(['$env:LOCALAPPDATA\\Programs\\upscayl\\Upscayl.exe', '$env:ProgramFiles\\Upscayl\\Upscayl.exe'], '/Applications/Upscayl.app', 'flatpak info org.upscayl.Upscayl >/dev/null 2>&1 || command -v upscayl'),
    docs: 'https://upscayl.org/', winget: 'Upscayl.Upscayl', cask: 'upscayl', linux: { install: 'flatpak install -y flathub org.upscayl.Upscayl', uninstall: 'flatpak uninstall -y org.upscayl.Upscayl' },
  },
};

export const TOOL_GROUPS = [['base', 'Imprescindibles'], ['lang', 'Lenguajes y gestores'], ['ai', 'IA'], ['media', 'Capturas e imágenes'], ['secrets', 'Secretos del equipo'], ['net', 'Túneles para el acceso remoto']];

/* ---------- cómo se instala cada una aquí ---------- */

const PKG = {
  apt: { install: (p) => `sudo apt-get update && sudo apt-get install -y ${p}`, update: (p) => `sudo apt-get update && sudo apt-get install -y --only-upgrade ${p}`, uninstall: (p) => `sudo apt-get remove -y ${p}` },
  dnf: { install: (p) => `sudo dnf install -y ${p}`, update: (p) => `sudo dnf upgrade -y ${p}`, uninstall: (p) => `sudo dnf remove -y ${p}` },
  pacman: { install: (p) => `sudo pacman -S --needed --noconfirm ${p}`, update: (p) => `sudo pacman -S --noconfirm ${p}`, uninstall: (p) => `sudo pacman -R --noconfirm ${p}` },
  zypper: { install: (p) => `sudo zypper --non-interactive install ${p}`, update: (p) => `sudo zypper --non-interactive update ${p}`, uninstall: (p) => `sudo zypper --non-interactive remove ${p}` },
};

const WINGET_VERB = { install: 'install', update: 'upgrade', uninstall: 'uninstall' };
export function wingetLine(action, id, extra = '') {
  const agree = action === 'uninstall' ? '--accept-source-agreements' : '--accept-source-agreements --accept-package-agreements';
  return `winget ${WINGET_VERB[action]} --id ${id} --exact --source winget ${agree} --silent --disable-interactivity${extra && action !== 'uninstall' ? ` ${extra}` : ''}`;
}
const BREW_VERB = { install: 'install', update: 'upgrade', uninstall: 'uninstall' };
const brewLine = (action, name, cask) => `brew ${BREW_VERB[action]}${cask ? ' --cask' : ''} ${name}`;

let manager;
/** El gestor de paquetes de esta distribución de Linux (apt, dnf, pacman o zypper), o null. */
export function linuxManager() {
  if (manager !== undefined) return manager;
  manager = null;
  if (PLATFORM !== 'linux') return manager;
  for (const [bin, id] of [['apt-get', 'apt'], ['dnf', 'dnf'], ['pacman', 'pacman'], ['zypper', 'zypper']]) {
    if (spawnSync('sh', ['-c', `command -v ${bin}`], { windowsHide: true }).status === 0) { manager = id; break; }
  }
  return manager;
}

/**
 * Cómo instalar, actualizar o quitar una herramienta en este sistema → { line, ps, sudo, via } o null.
 * `ps`: es PowerShell; `sudo`: pide la contraseña de administrador, así que va a una terminal.
 */
export function toolSpec(id, action = 'install', { version, platform = PLATFORM, pm } = {}) {
  const t = MACHINE_TOOLS[id];
  if (!t) throw new NecoError(`Herramienta desconocida: ${id}`);
  if (!['install', 'update', 'uninstall'].includes(action)) throw new NecoError(`Acción no válida: ${action}`);
  if (t.only && t.only !== platform) return null;
  if (action === 'uninstall' && t.keep) return null;
  const v = String(version || t.versions?.[0] || t.defaultVersion || '');
  const sub = (s) => s.replaceAll('{v}', v);
  if (platform === 'windows') {
    if (t.win?.[action]) return { line: t.win[action], ps: true, sudo: false, via: 'script' };
    if (t.winget) return { line: wingetLine(action, sub(t.winget), t.wingetArgs), ps: true, sudo: false, via: 'winget' };
    return null;
  }
  if (platform === 'macos') {
    const own = t.mac?.[action] ?? t.unix?.[action];
    if (own) return { line: own, ps: false, sudo: own === BREW_SH, via: 'script' };
    if (t.cask) return { line: brewLine(action, sub(t.cask), true), ps: false, sudo: true, via: 'brew' };
    if (t.brew) return { line: brewLine(action, sub(t.brew)), ps: false, sudo: false, via: 'brew' };
    return null;
  }
  const own = t.linux?.[action] ?? t.unix?.[action];
  if (own) return { line: own, ps: false, sudo: /\bsudo\b/.test(own), via: 'script' };
  const m = pm === undefined ? linuxManager() : pm;
  const pkg = m && t.pkg?.[m];
  return pkg ? { line: PKG[m][action](sub(pkg)), ps: false, sudo: true, via: m } : null;
}

/* ---------- detección ---------- */

const run = (cmd, args, timeout = 15000) => new Promise((resolve) => {
  let out = '';
  let child;
  try { child = spawn(cmd, args, { shell: WIN, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, NO_COLOR: '1' } }); } catch (e) { resolve({ code: 127, out: e.message }); return; }
  const timer = setTimeout(() => { child.kill(); resolve({ code: null, out }); }, timeout);
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  child.on('error', () => { clearTimeout(timer); resolve({ code: 127, out }); });
  child.on('close', (code) => { clearTimeout(timer); resolve({ code, out }); });
});

/** La primera versión que aparece en la salida («git version 2.47.1» → 2.47.1, «go1.25.3» → 1.25.3). */
export const parseVersion = (out) => (String(out).match(/\d+\.\d+(?:\.\d+)?/) || [null])[0];

/** El trozo de la versión instalada que nombra su paquete: Java 21.0.5 → 21 (y 1.8.0 → 8), Python 3.12.8 → 3.12. */
export function trackVersion(t, version) {
  if (!version || !t.track) return undefined;
  const [a, b] = version.split('.');
  if (t.track === 'major') return a === '1' && b ? b : a;
  return b === undefined ? undefined : `${a}.${b}`;
}

/** Dónde está un comando (la primera coincidencia del PATH), o null. */
const locate = async (cmd) => which(cmd);

const cache = new Map();

/** Lo que le falta a una herramienta para poder instalarse aquí (otra herramienta o el gestor de paquetes), o null. */
async function requirement(id, t, spec) {
  if (t.requires) {
    const dep = await detectTool(t.requires);
    if (!dep.installed) return { tool: t.requires, text: `Necesita ${MACHINE_TOOLS[t.requires].name}` };
  }
  if (spec?.via === 'brew' && id !== 'homebrew' && !(await detectTool('homebrew')).installed) return { tool: 'homebrew', text: 'Necesita Homebrew' };
  if (spec?.via === 'winget' && !(await wingetReady())) return { text: 'Necesita winget', docs: 'https://learn.microsoft.com/windows/package-manager/winget/' };
  return null;
}
// Una sola comprobación aunque la pidan varias herramientas a la vez.
let winget;
const wingetReady = () => (winget ??= run('winget', ['--version'], 30000).then((r) => r.code === 0 || exists(path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WindowsApps', 'winget.exe'))));

/** Estado de una herramienta en este ordenador. */
export async function detectTool(id, { refresh = false } = {}) {
  const t = MACHINE_TOOLS[id];
  if (!t) throw new NecoError(`Herramienta desconocida: ${id}`);
  if (!refresh && cache.has(id)) return cache.get(id);
  const job = (async () => {
    const [cmd, args] = t.detect;
    const r = await run(cmd, args);
    const version = r.code === 0 ? parseVersion(r.out) : null;
    const installed = r.code === 0 && (!!version || !!t.versionless);
    // Una instalación que no es la nuestra (otra distribución de Java, un Maven descomprimido a mano) no se toca.
    let foreign = false;
    if (installed && t.vendor) foreign = !t.vendor.test(r.out);
    if (installed && t.owned?.[PLATFORM]) foreign = !t.owned[PLATFORM].test((await locate(cmd)) || '');
    const current = installed ? trackVersion(t, version) : undefined;
    const specs = {
      install: toolSpec(id, 'install'),
      update: foreign ? null : toolSpec(id, 'update', { version: current }),
      uninstall: foreign ? null : toolSpec(id, 'uninstall', { version: current }),
    };
    const base = {
      id, name: t.name, maker: t.maker, group: t.group, about: t.about, note: (foreign ? t.foreign : t.note?.[PLATFORM]) || null, docs: t.docs, login: t.login || null,
      installed, version, current: current || null, foreign, versions: t.versions || null, command: t.command || (cmd === 'bash' ? 'nvm' : cmd === 'where' ? args[0] : cmd),
      via: specs.install?.via || specs.update?.via || null,
      can: { install: !!specs.install, update: !!specs.update, uninstall: !!specs.uninstall },
      sudo: Object.fromEntries(Object.entries(specs).map(([a, s]) => [a, !!s?.sudo])),
      lines: Object.fromEntries(Object.entries(specs).map(([a, s]) => [a, s?.line || null])),
    };
    const account = installed && t.account ? (await run(...t.account)).code === 0 : null;
    return { ...base, account, sideBySide: !!(foreign && t.sideBySide && specs.install), requires: installed && !foreign ? null : await requirement(id, t, specs.install) };
  })();
  cache.set(id, job);
  return job;
}

/** Las herramientas de este sistema (Homebrew solo en macOS). */
export const toolIds = () => Object.entries(MACHINE_TOOLS).filter(([, t]) => !t.only || t.only === PLATFORM).map(([id]) => id);
export const detectTools = ({ refresh = false } = {}) => {
  if (refresh) { cache.clear(); winget = undefined; }
  return Promise.all(toolIds().map((id) => detectTool(id)));
};

/* ---------- instalar, actualizar y quitar ---------- */

// winget devuelve estos códigos cuando no hay nada que hacer, y los instaladores de Windows 3010 cuando piden reiniciar.
const NO_UPDATE = 0x8A15002B, ALREADY = 0x8A150061, REBOOT = 3010;

/** Prepara la acción: el comando y si necesita terminal (sudo). */
export async function toolPlan(id, action, { version } = {}) {
  const t = MACHINE_TOOLS[id];
  if (!t) throw new NecoError(`Herramienta desconocida: ${id}`);
  const now = await detectTool(id, { refresh: true });
  if (t.versions && version && !t.versions.includes(String(version))) throw new NecoError(`${t.name}: elige una de estas versiones: ${t.versions.join(', ')}`);
  if (action !== 'install' && now.foreign) throw new NecoError(`${t.name}: ${t.foreign}`);
  const v = action === 'install' ? version : now.current || undefined;
  const spec = toolSpec(id, action, { version: v });
  if (!spec) {
    if (action === 'uninstall' && t.keep) throw new NecoError(`${t.name} no se desinstala desde aquí: Necodemicon lo necesita para funcionar.`);
    throw new NecoError(`${t.name} no se puede ${action === 'install' ? 'instalar' : action === 'update' ? 'actualizar' : 'desinstalar'} desde aquí en este sistema: sigue su guía (${t.docs}).`);
  }
  if (action !== 'uninstall' && now.requires && !now.installed) throw new NecoError(`${t.name}: ${now.requires.text}`);
  return { ...spec, tool: t, before: now };
}

/** Ejecuta la acción mostrando la salida. Lo que pide sudo no pasa por aquí: va a una terminal. */
// Las barras de descarga de winget y de curl llegan a trozos: «#######», «██▒▒ 47,2 %».
export const PROGRESS = /^(?=.*[#█▒%]|\D+$)[-\\|/█▒#=\s\d.,%]+$/;
export async function manageTool(id, action, { version, onOutput = () => {} } = {}) {
  const plan = await toolPlan(id, action, { version });
  if (plan.sudo) throw new NecoError(`${plan.tool.name} pide la contraseña de administrador: ábrelo en una terminal.`);
  onOutput('info', `$ ${plan.line.length > 240 ? `${plan.line.slice(0, 240)}…` : plan.line}`);
  const env = { ...process.env, NO_COLOR: '1', HOMEBREW_NO_ENV_HINTS: '1', HOMEBREW_NO_AUTO_UPDATE: '1' };
  const code = await new Promise((resolve) => {
    const child = track(plan.ps
      ? spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', plan.line], { windowsHide: true, env })
      : spawn(plan.line, { shell: true, windowsHide: true, env }));
    // winget dibuja barras de progreso con retornos de carro: se queda la última versión de cada línea.
    for (const s of ['stdout', 'stderr']) child[s].on('data', (d) => String(d).split(/\r?\n/).map((l) => l.split('\r').pop().trim()).filter((l) => l && !PROGRESS.test(l)).forEach((l) => onOutput(s, l)));
    child.on('error', (e) => { onOutput('stderr', e.message); resolve(127); });
    child.on('close', (c) => resolve(c ?? 1));
  });
  return finish(id, action, plan, code, onOutput);
}

/** Comprueba el resultado: lo que cuenta es si la herramienta está (o ya no está) en este ordenador. */
export async function finish(id, action, plan, code, onOutput = () => {}) {
  const t = MACHINE_TOOLS[id];
  refreshPath([...(t.bin || [])]);
  if (t.paths) for (const d of t.paths) refreshPath([path.relative(os.homedir(), d)]);
  const after = await detectTool(id, { refresh: true });
  const u = code >>> 0;
  let ok;
  if (action === 'uninstall') ok = !after.installed;
  else if (action === 'install') ok = after.installed;
  else ok = after.installed && (code === 0 || u === NO_UPDATE || u === ALREADY || after.version !== plan.before.version);
  if (action === 'update' && ok && after.version === plan.before.version && code !== 0) onOutput('info', `${t.name} ya estaba al día (${after.version}).`);
  if (code === REBOOT || /restart|reinici/i.test(String(code))) onOutput('info', 'Reinicia el ordenador para terminar la instalación.');
  if (!ok && code === 0) {
    onOutput('stderr', action === 'uninstall'
      ? `${t.name} sigue respondiendo: hay otra instalación aparte de la de ${plan.via}.`
      : `Se ha instalado, pero \`${after.command}\` aún no está en el PATH de Necodemicon. Ciérralo y vuelve a abrirlo.`);
  }
  return { ok, code, state: after };
}

/* ---------- los que necesita un proyecto ---------- */

/** `programs: [node, ffmpeg]` en el manifiesto: lo que hay que tener instalado para trabajar en el proyecto. */
export const requiredPrograms = (root) => [].concat(readRaw(root, ROOT_WS).programs || []).map(String).filter((id) => MACHINE_TOOLS[id]);
export function setRequiredProgram(root, id, on = true) {
  if (!MACHINE_TOOLS[id]) throw new NecoError(`Programa desconocido: ${id}`);
  updateRaw(root, ROOT_WS, (m) => { const l = [].concat(m.programs || []).filter((x) => x !== id); if (on) l.push(id); if (l.length) m.programs = l; else delete m.programs; });
  return requiredPrograms(root);
}
