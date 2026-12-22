// Dónde guarda Necodemicon cada cosa. El criterio:
//   raíz del proyecto   lo que se lee y edita sin Necodemicon (docs/) y donde arrancan los asistentes (runtimes/)
//   .necodemicon/       la configuración y los datos de trabajo del proyecto; el equipo los comparte por git
//   ~/.necodemicon/     lo que es de esta persona y este ordenador: secretos, lista de proyectos, descargas compartidas
// Lo usan `neco paths` y el apartado «Ubicaciones» del dashboard.
import path from 'node:path';
import { DIR, listWorkspaces, loadManifest, runtimeDir } from './manifest.js';
import { PKG_ROOT } from './resources.js';
import { contentDir } from './docs.js';
import { resolvedMemory, store, decisionStore } from './memory/index.js';
import { homePath, necoHome } from './home.js';
import { exists } from './util.js';

export const SCOPES = {
  root: 'Raíz del proyecto',
  necodemicon: `${DIR}/ del proyecto`,
  pc: 'Este ordenador',
};

/** [{ scope, name, path, abs, git: true (se versiona) | false | 'own' (git propio), exists, why }] */
export function locations(root) {
  const out = [];
  const add = (scope, base, name, abs, git, why) => out.push({ scope, name, path: scope === 'pc' ? abs : (path.relative(base, abs).split(path.sep).join('/') || '.'), abs, git, exists: exists(abs), why });
  if (root) {
    const p = (...x) => path.join(root, ...x);
    const n = (...x) => p(DIR, ...x);
    const m = loadManifest(root);
    add('root', root, 'Documentación', contentDir(root), true, 'Markdown que cualquiera lee en el repositorio, sin Necodemicon');
    add('root', root, 'Decisiones (ADR)', decisionStore(root).dir, true, 'El porqué de cada decisión, junto a la documentación');
    add('root', root, 'Medios', p('media'), true, 'Capturas, imágenes, vídeos y audio del proyecto (las capturas del dashboard van a media/capturas)');
    add('root', root, 'Notebook', p('notebook'), 'own', 'Las notas del proyecto: una página por Markdown (el nombre es el título), las subpáginas en la carpeta del mismo nombre y los adjuntos en adjuntos/. Con su propio git');
    add('root', root, 'Catálogo', p('catalog'), 'own', 'Las piezas probadas del proyecto (interfaz, snippets, apps base y plantillas de documentos), con sus versiones. Con su propio git: súbelo a un repositorio y úsalo como marketplace en otros proyectos');
    add('root', root, 'Servicios propios', p('service'), true, 'Un compose.yaml por servicio (service/<nombre>/), con su Dockerfile si lo necesita. Van en el git del proyecto; las contraseñas, en Secretos');
    add('root', root, 'Pocket', p('pocket'), 'own', 'Los sitios web guardados: un Markdown por sitio con su ficha (url, etiquetas, estado, valoración) y tus notas; las carpetas son carpetas. Con su propio git');
    add('root', root, 'Diagramas', p('diagrams'), true, 'Diagramas de draw.io guardados como .drawio.svg: se ven como imagen y se vuelven a abrir para cambiarlos');
    add('root', root, 'Apps del proyecto', p('workspace'), 'own', 'Las apps creadas aquí, cada una con su propio git (el del proyecto no las incluye)');
    for (const ws of listWorkspaces(root)) add('root', root, ws === 'root' ? 'Asistentes y repositorios' : `Asistentes del workspace ${ws}`, runtimeDir(root, loadManifest(root, ws)), false, 'Donde arranca cada asistente. Se genera desde .necodemicon/, así que no se versiona');
    add('necodemicon', root, 'Manifiesto y workspaces', n('manifest.yaml'), true, 'Asistentes, recursos, repositorios y permisos del proyecto');
    add('necodemicon', root, 'Perfil del proyecto', n('profile.yaml'), true, 'Lema, web, repositorio, licencia, tecnologías, enlaces y equipo. La imagen está en profile/');
    add('necodemicon', root, 'Recursos propios', n('resources'), true, 'Tus agentes, skills, reglas, MCP… Tienen prioridad sobre el marketplace');
    add('necodemicon', root, 'Piezas en uso', n('uses'), true, 'Qué pieza del catálogo se copió, dónde y en qué versión, para poder actualizarla sin perder tus cambios');
    add('necodemicon', root, 'Planner', n('planner'), true, 'Tickets y sprints: el equipo los comparte por git');
    const mem = resolvedMemory(root, m)[0];
    add('necodemicon', root, 'Memoria', mem ? store(root, mem).dir : n('memory'), 'own', 'Lo que la IA aprende del proyecto, con su propio historial');
    add('necodemicon', root, 'Evaluaciones y revisiones', n('evals'), true, 'Casos de prueba de tus agentes e informes de revisión');
    add('necodemicon', root, 'Servicios', n('services'), true, 'Docker Compose generado, sin contraseñas');
    add('necodemicon', root, 'Web de la documentación', n('docs'), true, 'Configuración de Docusaurus; el contenido está en docs/');
    add('necodemicon', root, 'Sesiones de IA y caché', n('sessions'), false, 'Registro local de este ordenador');
  }
  add('pc', null, 'Secretos', homePath('secrets'), false, 'Cifrados y fuera de los repositorios');
  add('pc', null, 'Lista de proyectos y preferencias', homePath('projects.json'), false, 'Lo que ves en la pantalla de proyectos');
  add('pc', null, 'Marketplaces descargados', homePath('cache', 'marketplace'), false, 'Se clonan una vez y los usan todos los proyectos');
  add('pc', null, 'VS Code web y herramientas globales', homePath('vscode'), false, 'Una sola descarga para todos los proyectos');
  add('pc', null, 'Programa', PKG_ROOT, false, 'Necodemicon y su marketplace. `neco update` la sustituye: no guardes nada aquí');
  return { home: necoHome(), scopes: SCOPES, items: out };
}
