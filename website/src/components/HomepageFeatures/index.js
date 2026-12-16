import clsx from 'clsx';
import Link from '@docusaurus/Link';
import Heading from '@theme/Heading';
import styles from './styles.module.css';

const FeatureList = [
  { title: 'Un manifiesto, cinco asistentes', to: '/docs/guias/asistentes',
    text: 'Agentes, skills, reglas, hooks, prompts y MCPs se declaran una vez y se generan para Claude Code, OpenCode, Codex, Gemini CLI y GitHub Copilot.' },
  { title: 'Planner con sesiones de IA', to: '/docs/guias/sesiones-ia',
    text: 'Tickets y sprints en Markdown dentro del proyecto. «Trabajar con IA» abre el asistente sobre un ticket y deja en él el tiempo y los commits.' },
  { title: 'Componentes probados', to: '/docs/guias/componentes',
    text: 'Snippets y componentes con test y vista previa que la IA copia con neco component use en lugar de reescribirlos.' },
  { title: 'Memoria y decisiones', to: '/docs/guias/memoria',
    text: 'Una LLM Wiki que mantiene el asistente, notas sencillas y un registro de decisiones que la IA respeta.' },
  { title: 'Dashboard y terminal', to: '/docs/guias/consola-web',
    text: 'Planner, sesiones, agentes, prompts, componentes, memoria, repos, documentación y salud del proyecto en una sola pantalla.' },
  { title: 'Workspaces, repos y equipo', to: '/docs/guias/workspaces-repos',
    text: 'Varios repositorios montados en runtimes aislados, y la configuración compartida en una rama del repo.' },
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
