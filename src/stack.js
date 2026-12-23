// Con qué está hecho un proyecto, mirando lo que declaran sus apps: package.json, pyproject, pom, go.mod, Dockerfile…
import fs from 'node:fs';
import path from 'node:path';

const NPM = { typescript: 'TypeScript', react: 'React', 'react-native': 'React Native', preact: 'Preact', vue: 'Vue', svelte: 'Svelte', '@angular/core': 'Angular', 'solid-js': 'Solid', next: 'Next.js', nuxt: 'Nuxt', astro: 'Astro', vite: 'Vite', '@docusaurus/core': 'Docusaurus', express: 'Express', fastify: 'Fastify', '@nestjs/core': 'NestJS', hono: 'Hono', electron: 'Electron', '@tauri-apps/api': 'Tauri', tailwindcss: 'Tailwind CSS', '@supabase/supabase-js': 'Supabase', firebase: 'Firebase', '@prisma/client': 'Prisma', prisma: 'Prisma', 'drizzle-orm': 'Drizzle', mongoose: 'MongoDB', mongodb: 'MongoDB', pg: 'PostgreSQL', mysql2: 'MySQL', redis: 'Redis', ioredis: 'Redis', graphql: 'GraphQL', three: 'Three.js', vitest: 'Vitest', jest: 'Jest', '@playwright/test': 'Playwright', cypress: 'Cypress', storybook: 'Storybook' };
const PY = { django: 'Django', fastapi: 'FastAPI', flask: 'Flask', pandas: 'pandas', torch: 'PyTorch', sqlalchemy: 'SQLAlchemy', pytest: 'pytest' };
const IMAGES = { postgres: 'PostgreSQL', mysql: 'MySQL', mariadb: 'MariaDB', mongo: 'MongoDB', redis: 'Redis', rabbitmq: 'RabbitMQ', elasticsearch: 'Elasticsearch', nginx: 'Nginx', kafka: 'Kafka', minio: 'MinIO' };
const read = (...p) => { try { const f = path.join(...p); return fs.statSync(f).size < 2e6 ? fs.readFileSync(f, 'utf8') : ''; } catch { return ''; } };

function ofDir(dir, add) {
  let files; try { files = new Set(fs.readdirSync(dir)); } catch { return; }
  if (files.has('package.json')) {
    let p = {}; try { p = JSON.parse(read(dir, 'package.json')); } catch { /* a medias */ }
    const deps = { ...p.dependencies, ...p.devDependencies };
    if (!deps.typescript && !files.has('tsconfig.json')) add('JavaScript');
    if (files.has('tsconfig.json')) add('TypeScript');
    for (const d of Object.keys(deps)) if (NPM[d]) add(NPM[d]);
    if (p.engines?.node || p.bin || deps.express || deps.fastify) add('Node.js');
  }
  const py = read(dir, 'pyproject.toml') + read(dir, 'requirements.txt') + read(dir, 'Pipfile');
  if (py || files.has('setup.py')) { add('Python'); for (const [k, v] of Object.entries(PY)) if (new RegExp(`(^|["'\\s])${k}\\b`, 'im').test(py)) add(v); }
  const jvm = read(dir, 'pom.xml') + read(dir, 'build.gradle') + read(dir, 'build.gradle.kts');
  if (jvm) { add(/kotlin/i.test(jvm) ? 'Kotlin' : 'Java'); if (/spring-boot/.test(jvm)) add('Spring Boot'); if (/quarkus/.test(jvm)) add('Quarkus'); }
  if (files.has('go.mod')) add('Go');
  if (files.has('Cargo.toml')) add('Rust');
  if (files.has('Gemfile')) { add('Ruby'); if (/rails/.test(read(dir, 'Gemfile'))) add('Ruby on Rails'); }
  if (files.has('composer.json')) { add('PHP'); if (/laravel\/framework/.test(read(dir, 'composer.json'))) add('Laravel'); }
  if (files.has('pubspec.yaml')) add('Flutter');
  if ([...files].some((f) => /\.(csproj|sln)$/.test(f))) add('.NET');
  const compose = ['compose.yaml', 'compose.yml', 'docker-compose.yml', 'docker-compose.yaml'].map((f) => read(dir, f)).join('\n');
  if (files.has('Dockerfile') || compose.trim()) add('Docker');
  for (const m of compose.matchAll(/^\s*image:\s*["']?(?:[\w.-]+\/)*([\w-]+)/gm)) { const k = Object.keys(IMAGES).find((x) => m[1].startsWith(x)); if (k) add(IMAGES[k]); }
  if (files.has('openapi.yaml') || files.has('openapi.json')) add('OpenAPI');
}
const HEAVY = /^(node_modules|dist|build|out|target|vendor|\..*|manifest|planner|notebook|pocket|catalog|workspace)$/;
/** Las tecnologías de unas carpetas y de lo que tengan a un nivel (monorepos: apps/*, packages/*), de más a menos repetidas. */
export function detectStack(dirs) {
  const found = new Map(), add = (t) => found.set(t, (found.get(t) || 0) + 1), subs = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory() && !HEAVY.test(e.name)).map((e) => path.join(d, e.name)).slice(0, 60); } catch { return []; } };
  const all = new Set();
  for (const d of dirs) { all.add(path.resolve(d)); for (const s of subs(d)) { all.add(s); if (/^(apps|packages|services|libs|modules)$/.test(path.basename(s))) for (const x of subs(s)) all.add(x); } }
  for (const d of all) ofDir(d, add);
  return [...found].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t]) => t);
}
