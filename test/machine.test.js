// Herramientas del equipo: qué comando se ejecuta en cada sistema y cómo se lee la versión instalada.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MACHINE_TOOLS, PROGRESS, parseVersion, toolSpec, trackVersion, wingetLine } from '../src/machine.js';

test('herramientas: winget en Windows, Homebrew en macOS y el gestor de la distribución en Linux', () => {
  const win = toolSpec('git', 'install', { platform: 'windows' });
  assert.equal(win.ps, true);
  assert.equal(win.sudo, false);
  assert.match(win.line, /^winget install --id Git\.Git --exact --source winget --accept-source-agreements --accept-package-agreements --silent/);
  assert.equal(toolSpec('git', 'install', { platform: 'macos' }).line, 'brew install git');
  const apt = toolSpec('git', 'install', { platform: 'linux', pm: 'apt' });
  assert.equal(apt.line, 'sudo apt-get update && sudo apt-get install -y git');
  assert.equal(apt.sudo, true, 'lo que lleva sudo va a una terminal');
  assert.equal(toolSpec('gh', 'install', { platform: 'linux', pm: 'pacman' }).line, 'sudo pacman -S --needed --noconfirm github-cli');
  assert.equal(toolSpec('git', 'install', { platform: 'linux', pm: null }), null, 'sin gestor de paquetes conocido no hay comando');
  // Desinstalar con winget no lleva el acuerdo de paquetes.
  assert.doesNotMatch(wingetLine('uninstall', 'Git.Git'), /package-agreements/);
  assert.match(wingetLine('update', 'Git.Git'), /^winget upgrade /);
});

test('herramientas: versiones (Java LTS, Python) y lo que no se toca', () => {
  assert.match(toolSpec('java', 'install', { platform: 'windows' }).line, /EclipseAdoptium\.Temurin\.25\.JDK .*FeatureJavaHome/);
  assert.match(toolSpec('java', 'install', { platform: 'windows', version: '21' }).line, /Temurin\.21\.JDK/);
  const cask = toolSpec('java', 'install', { platform: 'macos', version: '17' });
  assert.deepEqual([cask.line, cask.sudo], ['brew install --cask temurin@17', true]);
  assert.equal(toolSpec('java', 'install', { platform: 'linux', pm: 'dnf', version: '21' }).line, 'sudo dnf install -y java-21-openjdk-devel');
  assert.match(toolSpec('python', 'install', { platform: 'windows' }).line, /Python\.Python\.3\.14 /);
  assert.match(toolSpec('python', 'update', { platform: 'windows', version: '3.12' }).line, /^winget upgrade --id Python\.Python\.3\.12 /);
  assert.equal(trackVersion(MACHINE_TOOLS.java, '1.8.0'), '8');
  assert.equal(trackVersion(MACHINE_TOOLS.java, '21.0.5'), '21');
  assert.equal(trackVersion(MACHINE_TOOLS.python, '3.12.8'), '3.12');
  assert.equal(trackVersion(MACHINE_TOOLS.git, '2.46.0'), undefined);
  // Node.js no se desinstala desde aquí: Necodemicon funciona sobre él. Homebrew solo existe en macOS.
  assert.equal(toolSpec('node', 'uninstall', { platform: 'windows' }), null);
  assert.equal(toolSpec('homebrew', 'install', { platform: 'windows' }), null);
  assert.equal(toolSpec('homebrew', 'install', { platform: 'macos' }).sudo, true);
});

test('herramientas: instaladores propios', () => {
  // Maven no está en winget: se descarga de Maven Central y se comprueba su SHA-512 antes de descomprimirlo.
  const mvn = toolSpec('maven', 'install', { platform: 'windows' });
  assert.equal(mvn.via, 'script');
  assert.match(mvn.line, /repo\.maven\.apache\.org/);
  assert.match(mvn.line, /SHA512/);
  assert.match(toolSpec('maven', 'uninstall', { platform: 'windows' }).line, /Remove-Item/);
  assert.equal(toolSpec('maven', 'install', { platform: 'macos' }).line, 'brew install maven');
  // En Linux, uv, pnpm, nvm y Node.js se instalan en tu carpeta personal, sin sudo.
  for (const id of ['uv', 'pnpm', 'nvm', 'node']) assert.equal(toolSpec(id, 'install', { platform: 'linux', pm: 'apt' }).sudo, false, id);
  assert.equal(toolSpec('docker', 'install', { platform: 'linux', pm: 'apt' }).sudo, true);
  assert.equal(toolSpec('docker', 'install', { platform: 'macos' }).line, 'brew install --cask docker-desktop');
});

test('herramientas: versión en la salida de cada programa', () => {
  assert.equal(parseVersion('git version 2.46.0.windows.1'), '2.46.0');
  assert.equal(parseVersion('go version go1.25.3 windows/amd64'), '1.25.3');
  assert.equal(parseVersion('java version "1.8.0_501"'), '1.8.0');
  assert.equal(parseVersion('Apache Maven 3.9.8 (36645f6c9b5079805ea5009217e36f2cffd34256)'), '3.9.8');
  assert.equal(parseVersion('v20.20.2'), '20.20.2');
  assert.equal(parseVersion(''), null);
});

test('las barras de descarga no llenan la salida', () => {
  for (const l of ['#######', '####   47.2%', '64.5%', '██▒▒ 47,2 %', '- \\ |']) assert.match(l, PROGRESS);
  for (const l of ['22.24.0', '3', 'mise: installed successfully', '# nota', '100% listo']) assert.doesNotMatch(l, PROGRESS);
});
