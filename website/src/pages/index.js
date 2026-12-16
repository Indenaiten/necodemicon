import clsx from 'clsx';
import Link from '@docusaurus/Link';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import Layout from '@theme/Layout';
import Heading from '@theme/Heading';
import HomepageFeatures from '@site/src/components/HomepageFeatures';
import styles from './index.module.css';

function HomepageHeader() {
  const {siteConfig} = useDocusaurusContext();
  return (
    <header className={clsx('hero hero--necodemicon', styles.heroBanner)}>
      <div className="container">
        <Heading as="h1" className="hero__title">{siteConfig.title}</Heading>
        <p className="hero__subtitle">{siteConfig.tagline}</p>
        <div className={styles.buttons}>
          <Link className="button button--secondary button--lg" to="/docs/primeros-pasos">Primeros pasos · 5 min</Link>
          <Link className="button button--outline button--lg" style={{color: '#fff', borderColor: '#fff'}} to="/docs/intro">¿Qué es Necodemicon?</Link>
        </div>
        <div className="assistant-row">
          <span>Claude Code</span><span>OpenCode</span><span>Codex CLI</span><span>Gemini CLI</span><span>GitHub Copilot</span>
        </div>
        <div className="terminal-sample" aria-label="Ejemplo de uso">
          <div><span className="p">$ </span>neco init --assistants claude,opencode,copilot <span className="c"># con planner</span></div>
          <div><span className="p">$ </span>neco template add basic <span className="c"># reglas, skills y memoria</span></div>
          <div><span className="p">$ </span>neco install <span className="c"># genera runtimes/root/</span></div>
          <div><span className="p">$ </span>neco work TIEN-12 <span className="c"># la IA trabaja en el ticket y lo registra</span></div>
          <div><span className="p">$ </span>neco <span className="c"># dashboard</span></div>
        </div>
      </div>
    </header>
  );
}

export default function Home() {
  const {siteConfig} = useDocusaurusContext();
  return (
    <Layout title="Inicio" description={siteConfig.tagline}>
      <HomepageHeader />
      <main><HomepageFeatures /></main>
    </Layout>
  );
}
