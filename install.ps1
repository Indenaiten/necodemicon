# Instala Necodemicon en Windows: dependencias, compilación y comando «neco».
# Uso: powershell -ExecutionPolicy Bypass -File .\install.ps1
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

function Tiene($c) { [bool](Get-Command $c -ErrorAction SilentlyContinue) }
if (-not (Tiene 'node')) { throw 'Instala Node.js 20 o posterior: https://nodejs.org' }
$major = [int]((node -p 'process.versions.node.split(".")[0]'))
if ($major -lt 20) { throw "Node.js $(node -v) es antiguo: se necesita la versión 20 o posterior." }
if (-not (Tiene 'git')) { Write-Warning 'Git no está instalado: funcionará, pero sin historial ni GitHub.' }

Write-Host '» Instalando dependencias' -ForegroundColor Magenta
$pm = if (Tiene 'pnpm') { 'pnpm' } else { 'npm' }
if ($pm -eq 'pnpm') { pnpm install } else { npm install --no-audit --no-fund }
if ($LASTEXITCODE -ne 0) { throw "$pm install ha fallado." }
Write-Host '» Compilando' -ForegroundColor Magenta
& $pm run build
if ($LASTEXITCODE -ne 0) { throw 'La compilación ha fallado.' }

Write-Host '» Creando el comando neco' -ForegroundColor Magenta
$bin = Join-Path $env:LOCALAPPDATA 'Necodemicon\bin'
New-Item -ItemType Directory -Force -Path $bin | Out-Null
$cli = Join-Path $PSScriptRoot 'dist\cli.js'
foreach ($n in 'neco', 'necodemicon') {
  Set-Content -Path (Join-Path $bin "$n.cmd") -Encoding ASCII -Value "@echo off`r`nnode `"$cli`" %*"
}
$userPath = [Environment]::GetEnvironmentVariable('Path', 'User')
if (-not (($userPath -split ';') -contains $bin)) {
  [Environment]::SetEnvironmentVariable('Path', ($userPath.TrimEnd(';') + ';' + $bin), 'User')
  Write-Host "  Añadido $bin a tu PATH (abre una terminal nueva)."
}
Write-Host "`nListo. Prueba:" -ForegroundColor Green
Write-Host '  neco summon mi-proyecto-wiki      # carpeta nueva + pnpm start'
Write-Host '  neco demo $HOME\ludocon-demo     # proyecto de ejemplo'
Write-Host '  neco init D:\develop\mi-proyecto  # proyecto nuevo'
Write-Host '  neco                              # selector de proyectos'
