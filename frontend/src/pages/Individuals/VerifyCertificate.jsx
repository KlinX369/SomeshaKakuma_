import { useEffect, useState } from 'react';
import { CheckCircle2, GraduationCap, ShieldAlert } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { secureFetch } from '../../auth/authApi';

export default function VerifyCertificate() {
  const { code = '' } = useParams();
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    secureFetch(`/api/individual-learning/certificates/verify/${encodeURIComponent(code)}`)
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || 'This certificate could not be verified.');
        return data;
      })
      .then((data) => { if (active) setResult(data); })
      .catch((verifyError) => { if (active) setError(verifyError.message); });
    return () => { active = false; };
  }, [code]);

  return (
    <main className="certificate-verify-page">
      <style>{styles}</style>
      <section className="certificate-verify-card">
        <div className="certificate-verify-brand"><GraduationCap size={24} /> SomeshaKakuma</div>
        {result?.status === 'verified' ? (
          <>
            <CheckCircle2 className="verified-mark" size={48} />
            {result.certificate.logoUrl && <img className="verify-logo" src={result.certificate.logoUrl} alt="Certificate issuer logo" />}
            <span className="verify-status">GENUINE CERTIFICATE</span>
            <h1>{result.certificate.courseTitle}</h1>
            <p>This certificate was awarded to <strong>{result.certificate.learnerName}</strong> by {result.certificate.issuerName || 'SomeshaKakuma'}.</p>
            <small>Issued {new Date(result.certificate.issuedAt).toLocaleDateString()}</small>
            <code>{result.certificate.verificationCode}</code>
          </>
        ) : result?.status === 'revoked' ? (
          <>
            <ShieldAlert className="revoked-mark" size={48} />
            <span className="verify-status revoked">CERTIFICATE REVOKED</span>
            <p>This certificate is no longer active.</p>
          </>
        ) : (
          <>
            <ShieldAlert className="revoked-mark" size={48} />
            <span className="verify-status revoked">CERTIFICATE NOT VERIFIED</span>
            <p>{error || 'Checking certificate authenticity…'}</p>
          </>
        )}
      </section>
    </main>
  );
}

const styles = `
.certificate-verify-page{min-height:100vh;background:#f2f6f3;display:grid;place-items:center;padding:24px;box-sizing:border-box;font-family:Inter,system-ui,sans-serif;color:#25382b}
.certificate-verify-card{background:#fff;border:1px solid #dfe8e0;border-radius:20px;box-shadow:0 12px 40px #1a402115;width:min(100%,520px);box-sizing:border-box;padding:38px;text-align:center;display:flex;flex-direction:column;align-items:center}
.certificate-verify-brand{display:flex;align-items:center;gap:8px;font-weight:800;color:#174d37;margin-bottom:28px}.verified-mark{color:#2c9150;margin:6px 0 16px}.revoked-mark{color:#a34837;margin:6px 0 16px}.verify-logo{max-width:100px;max-height:70px;object-fit:contain;margin-bottom:12px}
.verify-status{font-size:11px;letter-spacing:.14em;font-weight:850;color:#217743}.verify-status.revoked{color:#a34837}.certificate-verify-card h1{font-family:Georgia,serif;color:#174d37;margin:12px 0}.certificate-verify-card p{color:#65736a;line-height:1.6}.certificate-verify-card small{color:#718075;margin-top:8px}.certificate-verify-card code{margin-top:16px;background:#eff5f0;padding:8px 12px;border-radius:8px;color:#245b37;font-weight:800}
`;
