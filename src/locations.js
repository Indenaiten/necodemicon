// Dónde guarda Necodemicon cada cosa. El criterio:
//   raíz del proyecto   lo que es del proyecto y se comparte, cada cosa con su git: manifest/ (la configuración),
//                       planner/, notebook/, pocket/ y catalog/. Y workspace/, donde están las apps y arrancan los asistentes
//   .necodemicon/       lo privado de esta persona en este proyecto: notas, sitios y tickets suyos, sesiones, caché
//   ~/.necodemicon/     lo que es de esta persona y este ordenador: secretos, lista de proyectos, descargas compartidas
// Lo usan `neco paths` y el apartado «Ubicaciones» del dashboard. Los proyectos de antes lo tienen todo en .necodemicon/.
import path from 'node:path';
import { DIR, configDir, configName, listWorkspaces, loadManifest, plannerDir, runtimeDir, wsLabel } from './manifest.js';
import { defaultFolder } from './media.js';
import { PKG_ROOT } from './resources.js';
import { contentDir } from './docs.js';
import { resolvedMemory, store, decisionStore } from './memory/index.js';
import { homePath, necoHome } from './home.js';
import { exists } from './util.js';

export const SCOPES = {
  root: 'Raíz del proyecto',
  manifest: 'El manifiesto: la configuración del proyecto',
  necodemicon: `${DIR}/ del proyecto: solo tuyo`,
  pc: 'Este ordenador',
};

/** [{ scope, name, path, abs, git: true (se versiona) | false | 'own' (git propio), exists, why }] */
export function locations(root) {
  const out = [];
  const add = (scope, name, abs, git, why) => out.push({ scope, name, path: scope === 'pc' ? abs : (path.relative(root, abs).split(path.sep).join('/') || '.'), abs, git, exists: exists(abs), why });
  if (root) {
    const p = (...x) => path.join(root, ...x), c = (...x) => configDir(root, ...x), n = (...x) => p(DIR, ...x), m = loadManifest(root), own = configName(root) !== DIR;
    add('root', 'Manifiesto', c(), own ? 'own' : true, 'La configuración del proyecto. Con ella se puede recrear entero en otra carpeta u otro ordenador');
    add('root', 'Planner', plannerDir(root), own ? 'own' : true, 'Tickets, epics y sprints. Con su propio git, para compartirlo con el equipo');
    add('root', 'Notebook', p('notebook'), 'own', 'Las notas del proyecto: una página por Markdown (el nombre es el título), las subpáginas en la carpeta del mismo nombre y los adjuntos en adjuntos/. Con su propio git');
    add('root', 'Pocket', p('pocket'), 'own', 'Los sitios web guardados: un Markdown por sitio con su ficha (url, etiquetas, estado, valoración) y tus notas; las carpetas son carpetas. Con su propio git');
    add('root', 'Catálogo', p('catalog'), 'own', 'Las piezas probadas del proyecto (interfaz, snippets, apps base y plantillas de documentos), con sus versiones. Con su propio git: súbelo a un repositorio y úsalo como marketplace en otros proyectos');
    for (const ws of listWorkspaces(root)) add('root', `Workspace ${wsLabel(ws)}`, runtimeDir(root, loadManifest(root, ws)), false, 'Sus apps, cada una con su git, y donde arranca cada asistente. Lo de los asistentes se genera desde el manifiesto, así que no se versiona');
    add('root', 'Documentación', contentDir(root), true, 'Markdown que cualquiera lee en el repositorio, sin Necodemicon');
    add('root', 'Decisiones (ADR)', decisionStore(root).dir, true, 'El porqué de cada decisión, junto a la documentación');
    add('root', 'Servicios propios', p('service'), true, 'Un compose.yaml por servicio (service/<nombre>/), con su Dockerfile si lo necesita. Las contraseñas, en Secretos');
    add('manifest', 'Manifiesto y workspaces', c('manifest.yaml'), true, 'Asistentes, recursos, repositorios y permisos del proyecto');
    add('manifest', 'Perfil del proyecto', c('profile.yaml'), true, 'Lema, web, repositorio, licencia, tecnologías, enlaces y equipo. La imagen está en profile/');
    add('manifest', 'Recursos propios', c('resources'), true, 'Tus agentes, skills, reglas, MCP… Tienen prioridad sobre el marketplace');
    add('manifest', 'Piezas en uso', c('uses'), true, 'Qué pieza del catálogo se copió, dónde y en qué versión, para poder actualizarla sin perder tus cambios');
    add('manifest', 'Evaluaciones y revisiones', c('evals'), true, 'Casos de prueba de tus agentes e informes de revisión');
    add('manifest', 'Servicios', c('services'), true, 'Docker Compose generado, sin contraseñas');
    add('manifest', 'Web de la documentación', c('docs'), true, 'Configuración de Docusaurus; el contenido está en docs/');
    for (const [name, what] of [['Imágenes y ficheros nuevos', 'media'], ['Diagramas nuevos', 'diagrams']]) add('manifest', name, p(defaultFolder(root, what)), true, 'La carpeta que se propone al guardar. Medios reúne lo que haya en cualquier otra');
    const mem = resolvedMemory(root, m)[0];
    add('necodemicon', 'Memoria', mem ? store(root, mem).dir : n('memory'), 'own', 'Lo que la IA aprende del proyecto, con su propio historial');
    add('necodemicon', 'Contenido privado', n('private'), false, 'Tus notas, sitios y tickets privados, con su historial: no van a ningún repositorio ni los ve la IA');
    add('necodemicon', 'Sesiones de IA y caché', n('sessions'), false, 'Registro local de este ordenador');
  }
  add('pc', 'Secretos', homePath('secrets'), false, 'Cifrados y fuera de los repositorios');
  add('pc', 'Tu perfil, tu memoria personal y tus contraseñas', homePath('me'), false, 'Solo tuyo y fuera de cualquier repositorio. Las contraseñas, cifradas con tu clave maestra');
  add('pc', 'Lista de proyectos y preferencias', homePath('projects.json'), false, 'Lo que ves en la pantalla de proyectos');
  add('pc', 'Marketplaces descargados', homePath('cache', 'marketplace'), false, 'Se clonan una vez y los usan todos los proyectos');
  add('pc', 'VS Code web y herramientas globales', homePath('vscode'), false, 'Una sola descarga para todos los proyectos');
  add('pc', 'Programa', PKG_ROOT, false, 'Necodemicon y su marketplace. `neco update` la sustituye: no guardes nada aquí');
  return { home: necoHome(), scopes: SCOPES, items: out };
}
