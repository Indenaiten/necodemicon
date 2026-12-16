import clsx from 'clsx';
import Link from '@docusaurus/Link';
import Heading from '@theme/Heading';
import styles from './styles.module.css';

const FeatureList = [
  { title: 'Un manifiesto, cuatro asistentes', to: '/docs/guias/asistentes',
    text: 'Agentes, skills, reglas, hooks, prompts y MCPs se declaran una vez en YAML y neco genera el formato nativo de Claude Code, OpenCode, Codex y Gemini.' },
  { title: 'Memoria persistente', to: '/docs/guias/memoria',
    text: 'Sistemas de memoria enchufables: una LLM Wiki al estilo Karpathy que el asistente mantiene, o un MEMORY.md sencillo. Versionada con el proyecto.' },
  { title: 'Consola web y terminal', to: '/docs/guias/consola-web',
    text: 'Administra todo desde el navegador: recursos, marketplace, repositorios, memoria, herramientas, y lanza los asistentes en una terminal integrada.' },
  { title: 'Workspaces y repositorios', to: '/docs/guias/workspaces-repos',
    text: 'Cada workspace hereda del root y monta sus repos (clone o worktree) en un runtime aislado donde trabaja el asistente.' },
  { title: 'Herramientas con goals', to: '/docs/guias/herramientas',
    text: 'Scripts con ciclo de vida: instalar, health check y acciones con inputs que los asistentes pueden invocar.' },
  { title: 'Config sync para el equipo', to: '/docs/guias/config-sync',
    text: 'La configuración vive en una rama del repo de la aplicación: publish, pull, resolución de conflictos y modo pull request.' },
];

function Feature({title, text, to}) {
  return (
    <div className={clsx('col col--4', styles.feature)}>
      <Heading as="h3"><Link to={to}>{title}</Link></Heading>
      <p>{text}</p>
    </div>
  );
}

export default function HomepageFeatures() {
  return (
    <section className={styles.features}>
      <div className="container">
        <div className="row">{FeatureList.map((p) => <Feature key={p.title} {...p} />)}</div>
      </div>
    </section>
  );
}
