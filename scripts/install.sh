#!/usr/bin/env bash
# Instala Necodemicon en macOS y Linux con un solo comando:
#
#   curl -fsSL https://raw.githubusercontent.com/Indenaiten/necodemicon/main/scripts/install.sh | bash
#
# Trae lo que falte (Git y Node.js LTS; Node.js con nvm, en tu carpeta personal y sin sudo), instala la última versión
# publicada y abre el dashboard, desde donde se instala todo lo demás: asistentes, herramientas, memoria y servicios.
# Git, si falta, se instala con el gestor de paquetes del sistema y te pide la contraseña.
# Variables: NECO_NO_OPEN=1 no abre el dashboard al terminar.
set -eo pipefail

REPO='Indenaiten/necodemicon'
NVM_VERSION='v0.42.0'

step() { printf '  \033[36m> %s\033[0m\n' "$1"; }
ok() { printf '  \033[32m+ %s\033[0m\n' "$1"; }
die() { printf '  \033[31mx %s\033[0m\n' "$1" >&2; exit 1; }
has() { command -v "$1" >/dev/null 2>&1; }

main() {
  printf '\n  \033[35mNecodemicon - instalación\033[0m\n\n'

  # 1. Git (y curl, que hace falta para lo demás).
  if ! has git; then
    step 'Instalando Git...'
    if [ "$(uname -s)" = Darwin ]; then
      if has brew; then brew install git
      else
        xcode-select --install >/dev/null 2>&1 || true
        die 'Acepta la instalación de las herramientas de línea de comandos de Apple (traen Git) y vuelve a ejecutar este comando.'
      fi
    elif has apt-get; then sudo apt-get update && sudo apt-get install -y git curl
    elif has dnf; then sudo dnf install -y git curl
    elif has pacman; then sudo pacman -S --needed --noconfirm git curl
    elif has zypper; then sudo zypper --non-interactive install git curl
    else die 'Instala Git con el gestor de paquetes de tu sistema y vuelve a ejecutar este comando.'
    fi
  fi
  ok "$(git --version)"

  # 2. Node.js 20 o superior, con nvm.
  local major=0
  if has node; then major="$(node --version | sed 's/^v//; s/\..*//')"; fi
  if [ "${major:-0}" -lt 20 ]; then
    [ "$major" -gt 0 ] && step "Tienes Node.js $major y Necodemicon necesita la 20 o superior."
    export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
    if [ ! -s "$NVM_DIR/nvm.sh" ]; then
      step 'Instalando nvm...'
      curl -fsSL "https://raw.githubusercontent.com/nvm-sh/nvm/$NVM_VERSION/install.sh" | bash
    fi
    # shellcheck disable=SC1091
    . "$NVM_DIR/nvm.sh"
    step 'Instalando Node.js LTS...'
    nvm install --lts
    nvm alias default 'lts/*' >/dev/null
  fi
  ok "Node.js $(node --version)"

  # 3. Necodemicon, desde la rama release (la última versión publicada).
  step 'Instalando Necodemicon...'
  if ! npm install --global "github:$REPO#release" --no-fund --no-audit; then
    die "npm no pudo instalar Necodemicon. Si es un problema de permisos, usa un prefijo propio (npm config set prefix ~/.npm-global y añade ~/.npm-global/bin al PATH) o instala Node.js con nvm."
  fi
  has neco || die "Necodemicon está instalado en $(npm prefix --global), pero su carpeta bin no está en el PATH. Añádela y abre otra terminal."
  ok "Necodemicon $(neco --version)"

  printf '\n  \033[32mListo. Desde el dashboard instalas los asistentes de IA, Docker, Java y lo demás.\033[0m\n'
  printf '  \033[2mEn una terminal nueva, para volver a abrirlo: neco dashboard\033[0m\n\n'

  # 4. El dashboard (Ctrl+C lo cierra). Con «curl | bash» la entrada es el propio script: se usa la terminal.
  if [ "${NECO_NO_OPEN:-}" != 1 ] && [ -r /dev/tty ]; then neco dashboard </dev/tty; fi
}

main "$@"
