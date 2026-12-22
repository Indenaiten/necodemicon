# Instala Necodemicon en Windows con un solo comando (en PowerShell):
#
#   irm https://raw.githubusercontent.com/Indenaiten/necodemicon/main/scripts/install.ps1 | iex
#
# Trae lo que falte (Node.js LTS y Git, con winget), instala la última versión publicada y abre el dashboard, desde
# donde se instala todo lo demás: asistentes, herramientas, motores de memoria y servicios.
# Los instaladores que necesitan permisos de administrador los piden con la ventana de Windows de siempre.
# Variables: NECO_NO_OPEN=1 no abre el dashboard al terminar.

& {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'
  $Repo = 'Indenaiten/necodemicon'

  function Write-Step([string]$Text) { Write-Host "  > $Text" -ForegroundColor Cyan }
  function Write-Ok([string]$Text) { Write-Host "  + $Text" -ForegroundColor Green }
  function Test-Command([string]$Name) { [bool](Get-Command $Name -ErrorAction SilentlyContinue) }
  # Lo que acaba de instalarse está en el PATH del sistema, pero esta sesión aún no lo ve.
  function Update-SessionPath {
    $env:Path = @([Environment]::GetEnvironmentVariable('Path', 'Machine'), [Environment]::GetEnvironmentVariable('Path', 'User')) -join ';'
  }
  function Install-Package([string]$Id, [string]$Name) {
    if (-not (Test-Command 'winget')) {
      throw "Falta winget, el gestor de paquetes de Windows. Instala «App Installer» desde la Microsoft Store (o $Name a mano) y vuelve a ejecutar este comando."
    }
    Write-Step "Instalando $Name con winget..."
    winget install --id $Id --exact --source winget --accept-source-agreements --accept-package-agreements --silent --disable-interactivity
    # -1978335135: ya estaba instalado (pero no en el PATH de esta sesión).
    if ($LASTEXITCODE -ne 0 -and $LASTEXITCODE -ne -1978335135) { throw "No se pudo instalar $Name (winget terminó con el código $LASTEXITCODE)." }
    Update-SessionPath
  }

  Write-Host ''
  Write-Host '  Necodemicon - instalación' -ForegroundColor Magenta
  Write-Host ''

  # 1. Node.js 20 o superior.
  $major = 0
  if (Test-Command 'node') { $major = [int]((node --version).TrimStart('v').Split('.')[0]) }
  if ($major -lt 20) {
    if ($major -gt 0) { Write-Step "Tienes Node.js $major y Necodemicon necesita la 20 o superior." }
    Install-Package 'OpenJS.NodeJS.LTS' 'Node.js LTS'
    if (-not (Test-Command 'node')) { throw 'Node.js se ha instalado, pero esta sesión no lo encuentra. Abre otra ventana de PowerShell y vuelve a ejecutar el comando.' }
  }
  Write-Ok "Node.js $(node --version)"

  # 2. Git: npm lo necesita para instalar desde GitHub, y Necodemicon para los repositorios.
  if (-not (Test-Command 'git')) { Install-Package 'Git.Git' 'Git' }
  if (-not (Test-Command 'git')) { throw 'Git se ha instalado, pero esta sesión no lo encuentra. Abre otra ventana de PowerShell y vuelve a ejecutar el comando.' }
  Write-Ok (git --version)

  # 3. Necodemicon, desde la rama release (la última versión publicada).
  Write-Step 'Instalando Necodemicon...'
  npm install --global "github:$Repo#release" --no-fund --no-audit
  if ($LASTEXITCODE -ne 0) { throw 'npm no pudo instalar Necodemicon: revisa los mensajes de arriba.' }
  Update-SessionPath
  $neco = Get-Command 'neco' -ErrorAction SilentlyContinue
  if (-not $neco) {
    $prefix = (npm prefix --global).Trim()
    throw "Necodemicon está instalado en $prefix, pero esa carpeta no está en el PATH. Añádela al PATH y abre otra ventana de PowerShell."
  }
  Write-Ok "Necodemicon $(neco --version)"

  Write-Host ''
  Write-Host '  Listo. Desde el dashboard instalas los asistentes de IA, Docker, Java y lo demás.' -ForegroundColor Green
  Write-Host '  Para volver a abrirlo: neco dashboard' -ForegroundColor DarkGray
  Write-Host ''

  # 4. El dashboard (Ctrl+C lo cierra).
  if ($env:NECO_NO_OPEN -ne '1') { neco dashboard }
}
