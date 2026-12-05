export default function BrandLogo({ label, compact = false, className = '' }) {
  const classes = [
    'sk-brand-lockup',
    compact ? 'sk-brand-lockup-compact' : '',
    className,
  ].filter(Boolean).join(' ');

  return (
    <span className={classes}>
      <img src="/web-app-manifest-512x512.png" alt="SomeshaKakuma" />
      {label && <span className="sk-brand-label">{label}</span>}
    </span>
  );
}
