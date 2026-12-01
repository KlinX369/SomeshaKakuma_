import { useState } from 'react';
import { FlaskConical, RotateCcw, Zap } from 'lucide-react';

const labs = [
  { id: 'circuit', label: 'Electric circuit', detail: 'Voltage, resistance, and current' },
  { id: 'fractions', label: 'Fraction model', detail: 'Compare parts of a whole' },
  { id: 'water', label: 'States of water', detail: 'Explore temperature and phase' },
];

export default function VirtualLabsTab() {
  const [activeLab, setActiveLab] = useState('circuit');
  const [switchOn, setSwitchOn] = useState(false);
  const [voltage, setVoltage] = useState(6);
  const [resistance, setResistance] = useState(20);
  const [denominator, setDenominator] = useState(4);
  const [numerator, setNumerator] = useState(2);
  const [temperature, setTemperature] = useState(20);

  const currentMilliamps = switchOn ? (voltage / resistance) * 1000 : 0;
  const brightness = switchOn ? Math.min(1, currentMilliamps / 500) : 0;
  const fractionPercent = (numerator / denominator) * 100;
  const waterPhase = temperature < 0 ? 'Solid (ice)' : temperature < 100 ? 'Liquid' : 'Gas (water vapour)';

  const resetCircuit = () => {
    setSwitchOn(false);
    setVoltage(6);
    setResistance(20);
  };

  return (
    <div className="virtual-labs">
      <style>{styles}</style>
      <div className="vl-notice" role="note">
        These interactive models run in this browser only. They are practice activities; no scores or student data are saved.
      </div>

      <div className="vl-picker" role="tablist" aria-label="Choose a virtual lab">
        {labs.map((lab) => (
          <button
            key={lab.id}
            className={`vl-picker-item ${activeLab === lab.id ? 'active' : ''}`}
            type="button"
            role="tab"
            aria-selected={activeLab === lab.id}
            aria-controls={`virtual-lab-${lab.id}`}
            onClick={() => setActiveLab(lab.id)}
          >
            <b>{lab.label}</b>
            <span>{lab.detail}</span>
          </button>
        ))}
      </div>

      {activeLab === 'circuit' && (
        <section className="vl-lab" id="virtual-lab-circuit" role="tabpanel">
          <div className="vl-lab-heading">
            <div className="vl-icon"><Zap size={22} /></div>
            <div>
              <h3>Build a simple circuit</h3>
              <p>Change the voltage and resistance, then close the switch to observe current and bulb brightness.</p>
            </div>
          </div>
          <div className="vl-circuit-stage">
            <div className={`vl-bulb ${switchOn ? 'lit' : ''}`} style={{ '--brightness': brightness }}>
              <span aria-hidden="true" />
              <b>{switchOn ? 'Circuit closed' : 'Circuit open'}</b>
            </div>
            <div className="vl-circuit-controls">
              <label>
                <span>Voltage <b>{voltage} V</b></span>
                <input type="range" min="1" max="12" value={voltage} onChange={(event) => setVoltage(Number(event.target.value))} />
              </label>
              <label>
                <span>Resistance <b>{resistance} Ω</b></span>
                <input type="range" min="5" max="100" step="5" value={resistance} onChange={(event) => setResistance(Number(event.target.value))} />
              </label>
              <div className="vl-action-row">
                <button className="vl-action primary" type="button" onClick={() => setSwitchOn((value) => !value)}>
                  {switchOn ? 'Open switch' : 'Close switch'}
                </button>
                <button className="vl-action" type="button" onClick={resetCircuit}>
                  <RotateCcw size={15} /> Reset
                </button>
              </div>
              <div className="vl-readout" aria-live="polite">
                <span>Current</span>
                <strong>{currentMilliamps.toFixed(0)} mA</strong>
                <small>Ohm’s law: current = voltage ÷ resistance.</small>
              </div>
            </div>
          </div>
        </section>
      )}

      {activeLab === 'fractions' && (
        <section className="vl-lab" id="virtual-lab-fractions" role="tabpanel">
          <div className="vl-lab-heading">
            <div className="vl-icon"><FlaskConical size={22} /></div>
            <div>
              <h3>Explore fractions</h3>
              <p>Choose how many equal parts make a whole, then shade some parts.</p>
            </div>
          </div>
          <div className="vl-fraction-stage">
            <div className="vl-fraction-controls">
              <label>
                <span>Parts in the whole</span>
                <select
                  value={denominator}
                  onChange={(event) => {
                    const nextDenominator = Number(event.target.value);
                    setDenominator(nextDenominator);
                    setNumerator((value) => Math.min(value, nextDenominator));
                  }}
                >
                  {[2, 3, 4, 5, 8].map((value) => <option key={value} value={value}>{value} equal parts</option>)}
                </select>
              </label>
              <label>
                <span>Shaded parts <b>{numerator}</b></span>
                <input
                  type="range"
                  min="1"
                  max={denominator}
                  value={numerator}
                  onChange={(event) => setNumerator(Number(event.target.value))}
                />
              </label>
              <div className="vl-readout">
                <span>Fraction shaded</span>
                <strong>{numerator}/{denominator}</strong>
                <small>{fractionPercent.toFixed(0)}% of the whole</small>
              </div>
            </div>
            <div
              className="vl-fraction-bar"
              role="img"
              aria-label={`${numerator} of ${denominator} equal parts shaded`}
              style={{ '--parts': denominator, '--shaded': numerator }}
            >
              {Array.from({ length: denominator }, (_, index) => (
                <span key={index} className={index < numerator ? 'shaded' : ''} />
              ))}
            </div>
          </div>
        </section>
      )}

      {activeLab === 'water' && (
        <section className="vl-lab" id="virtual-lab-water" role="tabpanel">
          <div className="vl-lab-heading">
            <div className="vl-icon"><FlaskConical size={22} /></div>
            <div>
              <h3>Change the temperature</h3>
              <p>Explore a simplified model of water’s physical state at standard pressure.</p>
            </div>
          </div>
          <div className="vl-water-stage">
            <label className="vl-temperature">
              <span>Temperature <b>{temperature}°C</b></span>
              <input type="range" min="-20" max="120" value={temperature} onChange={(event) => setTemperature(Number(event.target.value))} />
              <span className="vl-range-labels"><small>-20°C</small><small>120°C</small></span>
            </label>
            <div className="vl-water-result" aria-live="polite">
              <div className={`vl-water-visual ${temperature < 0 ? 'ice' : temperature >= 100 ? 'vapour' : 'liquid'}`} aria-hidden="true">
                <span /><span /><span />
              </div>
              <div>
                <small>Modelled state</small>
                <strong>{waterPhase}</strong>
                <p>In this simplified model, water freezes at 0°C and boils at 100°C.</p>
              </div>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

const styles = `
  .virtual-labs { display: grid; gap: 16px; }
  .vl-notice { padding: 12px 14px; border: 1px solid #bfdbfe; border-radius: 10px; background: #eff6ff; color: #1e3a8a; font-size: 13px; line-height: 1.5; }
  .vl-picker { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
  .vl-picker-item { min-width: 0; display: grid; gap: 5px; text-align: left; padding: 13px 15px; border: 1px solid var(--border, #e2e8f0); border-radius: 12px; background: var(--surface, #fff); color: var(--text, #0f172a); cursor: pointer; }
  .vl-picker-item.active { border-color: #2563eb; box-shadow: 0 0 0 2px rgba(37,99,235,.12); }
  .vl-picker-item b { font-size: 14px; }
  .vl-picker-item span { color: var(--muted, #64748b); font-size: 12px; }
  .vl-lab { min-width: 0; padding: 20px; border: 1px solid var(--border, #e2e8f0); border-radius: 14px; background: var(--surface, #fff); }
  .vl-lab-heading { display: flex; align-items: flex-start; gap: 12px; margin-bottom: 20px; }
  .vl-icon { display: grid; place-items: center; flex: 0 0 42px; height: 42px; border-radius: 12px; background: #dbeafe; color: #1d4ed8; }
  .vl-lab-heading h3 { margin: 0 0 5px; font-size: 17px; }
  .vl-lab-heading p { margin: 0; color: var(--muted, #64748b); font-size: 13px; line-height: 1.5; }
  .vl-circuit-stage, .vl-fraction-stage, .vl-water-stage { display: grid; grid-template-columns: minmax(180px, .8fr) minmax(0, 1.2fr); gap: 24px; align-items: center; }
  .vl-bulb { display: grid; justify-items: center; gap: 12px; color: var(--muted, #64748b); }
  .vl-bulb > span { width: 92px; height: 92px; border: 5px solid #94a3b8; border-radius: 50%; background: #e2e8f0; box-shadow: 0 0 0 10px #f1f5f9; transition: background .2s, box-shadow .2s; }
  .vl-bulb.lit > span { background: #fde68a; border-color: #f59e0b; box-shadow: 0 0 30px rgba(245,158,11,var(--brightness)), 0 0 0 10px #fef3c7; }
  .vl-circuit-controls, .vl-fraction-controls { display: grid; gap: 16px; }
  .vl-circuit-controls label, .vl-fraction-controls label, .vl-temperature { display: grid; gap: 8px; color: var(--text, #0f172a); font-size: 13px; }
  .vl-circuit-controls label span, .vl-fraction-controls label span, .vl-temperature > span:first-child { display: flex; justify-content: space-between; gap: 10px; }
  .vl-circuit-controls input[type=range], .vl-fraction-controls input[type=range], .vl-temperature input[type=range] { width: 100%; accent-color: #2563eb; }
  .vl-fraction-controls select { min-height: 40px; padding: 8px 10px; border: 1px solid var(--border, #cbd5e1); border-radius: 8px; background: var(--surface, #fff); color: var(--text, #0f172a); }
  .vl-action-row { display: flex; flex-wrap: wrap; gap: 8px; }
  .vl-action { display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-height: 40px; padding: 8px 13px; border: 1px solid var(--border, #cbd5e1); border-radius: 8px; background: var(--surface, #fff); color: var(--text, #0f172a); font-weight: 600; cursor: pointer; }
  .vl-action.primary { border-color: #1d4ed8; background: #1d4ed8; color: white; }
  .vl-readout { display: grid; gap: 3px; padding: 12px 14px; border-radius: 10px; background: var(--page, #f8fafc); }
  .vl-readout span, .vl-readout small { color: var(--muted, #64748b); font-size: 12px; }
  .vl-readout strong { font-size: 19px; }
  .vl-fraction-bar { display: grid; grid-template-columns: repeat(var(--parts), minmax(0, 1fr)); gap: 5px; min-height: 104px; }
  .vl-fraction-bar span { border: 1px solid #93c5fd; border-radius: 7px; background: #eff6ff; }
  .vl-fraction-bar span.shaded { border-color: #2563eb; background: #3b82f6; }
  .vl-temperature { max-width: 460px; }
  .vl-range-labels { display: flex; justify-content: space-between; color: var(--muted, #64748b); }
  .vl-water-result { display: flex; align-items: center; gap: 18px; padding: 18px; border: 1px solid var(--border, #e2e8f0); border-radius: 12px; }
  .vl-water-result > div:last-child { display: grid; gap: 4px; }
  .vl-water-result small, .vl-water-result p { margin: 0; color: var(--muted, #64748b); font-size: 12px; }
  .vl-water-result strong { font-size: 17px; }
  .vl-water-visual { position: relative; display: flex; align-items: center; justify-content: center; flex: 0 0 78px; height: 78px; border-radius: 50%; background: #dbeafe; }
  .vl-water-visual span { width: 8px; height: 8px; border-radius: 50%; background: #2563eb; }
  .vl-water-visual.ice span { border-radius: 2px; background: #0ea5e9; }
  .vl-water-visual.vapour span { animation: vl-float 1.2s ease-in-out infinite alternate; }
  .vl-water-visual.vapour span:nth-child(2) { animation-delay: .2s; }
  .vl-water-visual.vapour span:nth-child(3) { animation-delay: .4s; }
  @keyframes vl-float { to { transform: translateY(-12px); opacity: .45; } }
  html.dark-theme .vl-picker-item, html.dark-theme .vl-lab { background: #1e293b; border-color: #334155; color: #f8fafc; }
  html.dark-theme .vl-picker-item span, html.dark-theme .vl-lab-heading p, html.dark-theme .vl-readout span,
  html.dark-theme .vl-readout small, html.dark-theme .vl-range-labels, html.dark-theme .vl-water-result small,
  html.dark-theme .vl-water-result p { color: #94a3b8; }
  html.dark-theme .vl-picker-item.active { border-color: #60a5fa; }
  html.dark-theme .vl-notice { background: #172554; border-color: #1d4ed8; color: #bfdbfe; }
  html.dark-theme .vl-fraction-bar span { background: #0f172a; border-color: #334155; }
  html.dark-theme .vl-fraction-bar span.shaded { background: #2563eb; border-color: #3b82f6; }
  html.dark-theme .vl-fraction-controls select, html.dark-theme .vl-action { background: #0f172a; border-color: #475569; color: #f8fafc; }
  html.dark-theme .vl-action.primary { background: #1d4ed8; border-color: #1d4ed8; }
  html.dark-theme .vl-readout, html.dark-theme .vl-water-result { background: #0f172a; border-color: #334155; }
  html.dark-theme .vl-bulb > span { background: #334155; border-color: #64748b; box-shadow: 0 0 0 10px #0f172a; }
  html.dark-theme .vl-bulb.lit > span { background: #fde68a; border-color: #f59e0b; box-shadow: 0 0 30px rgba(245,158,11,var(--brightness)), 0 0 0 10px #422006; }
  @media (max-width: 700px) {
    .vl-picker { grid-template-columns: minmax(0, 1fr); }
    .vl-circuit-stage, .vl-fraction-stage, .vl-water-stage { grid-template-columns: minmax(0, 1fr); }
    .vl-lab { padding: 16px; }
    .vl-bulb { padding: 8px 0; }
    .vl-water-result { align-items: flex-start; padding: 14px; }
  }
`;
