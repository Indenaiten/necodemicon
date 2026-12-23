import { execSync } from 'node:child_process';

// Comprime la carpeta que indica el usuario en la petición HTTP.
export function backup(req) {
  const dir = req.query.dir;
  return execSync(`tar -czf /tmp/backup.tgz ${dir}`).toString();
}
