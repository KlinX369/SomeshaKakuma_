import { useState } from 'react';
import { ExternalLink, FlaskConical, Atom, Dna, Waves } from 'lucide-react';

const subjects = [
  {
    id: 'physics',
    label: 'Physics',
    Icon: Waves,
    experiments: [
      {
        id: 'circuit-construction-kit-dc',
        title: 'Circuit Construction Kit: DC',
        detail: 'Build circuits and explore current, voltage, and resistance.',
        url: 'https://phet.colorado.edu/sims/html/circuit-construction-kit-dc/latest/circuit-construction-kit-dc_en.html',
      },
      {
        id: 'forces-and-motion-basics',
        title: 'Forces and Motion: Basics',
        detail: 'Explore how forces affect an object’s motion.',
        url: 'https://phet.colorado.edu/sims/html/forces-and-motion-basics/latest/forces-and-motion-basics_en.html',
      },
      {
        id: 'wave-on-a-string',
        title: 'Wave on a String',
        detail: 'Investigate wave speed, amplitude, and frequency.',
        url: 'https://phet.colorado.edu/sims/html/wave-on-a-string/latest/wave-on-a-string_en.html',
      },
      {
        id: 'gravity-and-orbits',
        title: 'Gravity and Orbits',
        detail: 'Model the forces and paths of orbiting bodies.',
        url: 'https://phet.colorado.edu/sims/html/gravity-and-orbits/latest/gravity-and-orbits_en.html',
      },
    ],
  },
  {
    id: 'chemistry',
    label: 'Chemistry',
    Icon: Atom,
    experiments: [
      {
        id: 'build-an-atom',
        title: 'Build an Atom',
        detail: 'Combine protons, neutrons, and electrons to explore atoms.',
        url: 'https://phet.colorado.edu/sims/html/build-an-atom/latest/build-an-atom_en.html',
      },
      {
        id: 'ph-scale',
        title: 'pH Scale',
        detail: 'Compare solutions and explore concentration and pH.',
        url: 'https://phet.colorado.edu/sims/html/ph-scale/latest/ph-scale_en.html',
      },
      {
        id: 'molecule-shapes',
        title: 'Molecule Shapes',
        detail: 'Build molecules and explore their three-dimensional shapes.',
        url: 'https://phet.colorado.edu/sims/html/molecule-shapes/latest/molecule-shapes_en.html',
      },
      {
        id: 'reactants-products-leftovers',
        title: 'Reactants, Products and Leftovers',
        detail: 'Balance chemical reactions with a visual model.',
        url: 'https://phet.colorado.edu/sims/html/reactants-products-and-leftovers/latest/reactants-products-and-leftovers_en.html',
      },
    ],
  },
  {
    id: 'biology',
    label: 'Biology',
    Icon: Dna,
    experiments: [
      {
        id: 'natural-selection',
        title: 'Natural Selection',
        detail: 'Explore how traits and environmental pressures shape populations.',
        url: 'https://phet.colorado.edu/sims/html/natural-selection/latest/natural-selection_en.html',
      },
      {
        id: 'gene-expression-essentials',
        title: 'Gene Expression Essentials',
        detail: 'Model transcription, translation, and protein production.',
        url: 'https://phet.colorado.edu/sims/html/gene-expression-essentials/latest/gene-expression-essentials_en.html',
      },
      {
        id: 'membrane-channels',
        title: 'Membrane Channels',
        detail: 'Investigate how molecules move across cell membranes.',
        url: 'https://phet.colorado.edu/sims/html/membrane-channels/latest/membrane-channels_en.html',
      },
    ],
  },
];

export default function VirtualLabsTab() {
  const [subjectId, setSubjectId] = useState('physics');
  const [experimentIds, setExperimentIds] = useState({
    physics: 'circuit-construction-kit-dc',
    chemistry: 'build-an-atom',
    biology: 'natural-selection',
  });
  const subject = subjects.find((item) => item.id === subjectId) || subjects[0];
  const experiment = subject.experiments.find((item) => item.id === experimentIds[subjectId]) || subject.experiments[0];
  const SubjectIcon = subject.Icon;

  return (
    <section className="virtual-labs">
      <style>{styles}</style>
      <header className="vl-heading">
        <div className="vl-heading-icon"><FlaskConical size={21} /></div>
        <div>
          <span>INTERACTIVE LEARNING</span>
          <h2>Virtual science labs</h2>
          <p>Choose a subject and explore PhET simulations. Experiments open here in a secure embedded view.</p>
        </div>
      </header>

      <div className="vl-subject-tabs" role="tablist" aria-label="Choose a lab subject">
        {subjects.map(({ id, label, Icon }) => (
          <button
            key={id}
            id={`vl-tab-${id}`}
            type="button"
            role="tab"
            aria-selected={subjectId === id}
            aria-controls={`vl-panel-${id}`}
            className={subjectId === id ? 'active' : ''}
            onClick={() => setSubjectId(id)}
          >
            <Icon size={17} />{label}
          </button>
        ))}
      </div>

      <div
        className="vl-lab-layout"
        id={`vl-panel-${subject.id}`}
        role="tabpanel"
        aria-labelledby={`vl-tab-${subject.id}`}
      >
        <aside className="vl-experiment-list" aria-label={`${subject.label} experiments`}>
          <div className="vl-list-heading">
            <SubjectIcon size={17} />
            <div><strong>{subject.label} labs</strong><small>{subject.experiments.length} interactive experiments</small></div>
          </div>
          {subject.experiments.map((item) => (
            <button
              key={item.id}
              type="button"
              className={experiment.id === item.id ? 'selected' : ''}
              aria-current={experiment.id === item.id ? 'true' : undefined}
              onClick={() => setExperimentIds((current) => ({ ...current, [subject.id]: item.id }))}
            >
              <strong>{item.title}</strong>
              <span>{item.detail}</span>
            </button>
          ))}
        </aside>

        <main className="vl-simulation">
          <div className="vl-simulation-heading">
            <div><span>{subject.label.toUpperCase()} EXPERIMENT</span><h3>{experiment.title}</h3><p>{experiment.detail}</p></div>
            <a href={experiment.url} target="_blank" rel="noopener noreferrer">
              Open in PhET <ExternalLink size={14} />
            </a>
          </div>
          <div className="vl-frame-wrap">
            <iframe
              key={experiment.id}
              src={experiment.url}
              title={`PhET ${experiment.title} simulation`}
              loading="lazy"
              allow="fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              sandbox="allow-scripts allow-same-origin allow-forms allow-pointer-lock allow-downloads allow-presentation"
            />
          </div>
          <p className="vl-attribution">PhET Interactive Simulations · University of Colorado Boulder. Simulations are hosted by PhET; availability and language options are managed by PhET.</p>
        </main>
      </div>
    </section>
  );
}

const styles = `
  .virtual-labs { --vl-ink: #17233c; --vl-muted: #728097; --vl-line: #e2e8f0; --vl-surface: #fff; --vl-page: #f7f9fc; display: grid; gap: 18px; color: var(--vl-ink); }
  .vl-heading { display: flex; align-items: flex-start; gap: 13px; }
  .vl-heading-icon { display: grid; flex: 0 0 44px; height: 44px; place-items: center; border-radius: 13px; background: #eaf0ff; color: #295ed8; }
  .vl-heading span, .vl-simulation-heading > div > span { color: #3564c7; font-size: 10px; font-weight: 850; letter-spacing: .1em; }
  .vl-heading h2 { margin: 3px 0 4px; font-size: 21px; letter-spacing: -.03em; }
  .vl-heading p { max-width: 720px; margin: 0; color: var(--vl-muted); font-size: 13px; line-height: 1.55; }
  .vl-subject-tabs { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; padding: 5px; border: 1px solid var(--vl-line); border-radius: 14px; background: var(--vl-page); }
  .vl-subject-tabs button { display: flex; align-items: center; justify-content: center; gap: 8px; min-height: 44px; border: 1px solid transparent; border-radius: 10px; background: transparent; color: #5e6d84; font: inherit; font-size: 13px; font-weight: 750; cursor: pointer; }
  .vl-subject-tabs button.active { border-color: #d7e3ff; background: var(--vl-surface); color: #2355c2; box-shadow: 0 3px 10px rgba(28, 48, 90, .07); }
  .vl-lab-layout { display: grid; grid-template-columns: minmax(220px, .31fr) minmax(0, 1fr); min-height: 520px; overflow: hidden; border: 1px solid var(--vl-line); border-radius: 16px; background: var(--vl-surface); box-shadow: 0 8px 26px rgba(28, 45, 80, .045); }
  .vl-experiment-list { display: flex; flex-direction: column; gap: 7px; padding: 15px 11px; border-right: 1px solid var(--vl-line); background: #f9fbfe; }
  .vl-list-heading { display: flex; align-items: center; gap: 9px; padding: 3px 8px 12px; color: #3862b7; }
  .vl-list-heading div { display: grid; gap: 2px; }
  .vl-list-heading strong { color: var(--vl-ink); font-size: 12px; }
  .vl-list-heading small { color: var(--vl-muted); font-size: 10px; }
  .vl-experiment-list > button { display: grid; gap: 5px; padding: 11px; border: 1px solid transparent; border-radius: 10px; background: transparent; color: var(--vl-ink); text-align: left; cursor: pointer; }
  .vl-experiment-list > button.selected { border-color: #d9e4ff; background: #edf3ff; }
  .vl-experiment-list > button strong { font-size: 12px; line-height: 1.35; }
  .vl-experiment-list > button span { color: var(--vl-muted); font-size: 10px; line-height: 1.45; }
  .vl-simulation { display: flex; min-width: 0; flex-direction: column; padding: 17px; }
  .vl-simulation-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; padding-bottom: 14px; }
  .vl-simulation-heading h3 { margin: 3px 0; font-size: 16px; }
  .vl-simulation-heading p { margin: 0; color: var(--vl-muted); font-size: 11px; line-height: 1.5; }
  .vl-simulation-heading a { display: inline-flex; align-items: center; gap: 5px; flex-shrink: 0; padding: 7px 9px; border: 1px solid var(--vl-line); border-radius: 8px; color: #2b5dc6; font-size: 10px; font-weight: 750; text-decoration: none; }
  .vl-frame-wrap { position: relative; flex: 1; min-height: 390px; overflow: hidden; border: 1px solid var(--vl-line); border-radius: 11px; background: #f8fafc; }
  .vl-frame-wrap iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
  .vl-attribution { margin: 9px 0 0; color: var(--vl-muted); font-size: 9px; line-height: 1.5; }
  html.dark-theme .virtual-labs { --vl-ink: #f1f5f9; --vl-muted: #9aa8bb; --vl-line: #334155; --vl-surface: #172033; --vl-page: #111827; }
  html.dark-theme .vl-heading-icon { background: #1e3158; color: #9bb9ff; }
  html.dark-theme .vl-subject-tabs button.active { border-color: #334f8f; background: #1e3158; color: #bfceff; }
  html.dark-theme .vl-experiment-list { background: #111827; }
  html.dark-theme .vl-experiment-list > button.selected { border-color: #334f8f; background: #1e3158; }
  html.dark-theme .vl-simulation-heading a { border-color: #475569; color: #bfceff; }
  html.dark-theme .vl-frame-wrap { background: #0f172a; }
  @media (max-width: 760px) {
    .vl-lab-layout { grid-template-columns: minmax(0, 1fr); }
    .vl-experiment-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); border-right: 0; border-bottom: 1px solid var(--vl-line); }
    .vl-list-heading { grid-column: 1 / -1; }
    .vl-simulation { min-height: 480px; padding: 12px; }
    .vl-frame-wrap { min-height: 380px; }
  }
  @media (max-width: 480px) {
    .vl-subject-tabs button { gap: 5px; font-size: 11px; }
    .vl-experiment-list { grid-template-columns: minmax(0, 1fr); }
    .vl-simulation-heading { flex-direction: column; }
  }
`;
