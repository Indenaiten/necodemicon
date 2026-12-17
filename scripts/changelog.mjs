// Genera changelog.json (las novedades que muestra el dashboard) para instalaciones sin historial de Git.
import { writeChangelogFile } from '../src/changelog.js';

try {
  const c = writeChangelogFile();
  console.log(`changelog: ${c.releases.reduce((n, r) => n + r.commits.length, 0)} cambios en ${c.releases.length} versiones`);
} catch {
  console.log('changelog: sin historial de Git; se mantiene el changelog.json existente');
}
