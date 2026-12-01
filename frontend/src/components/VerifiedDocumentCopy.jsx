import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import ReportCardDocument from '../pages/Sch-admin/ReportCardDocument';
import StudentIdCardPreview from '../pages/Sch-admin/StudentIdCardPreview';
import { createDefaultIdTemplate, createDefaultReportTemplate } from '../pages/Sch-admin/reportTemplateDefaults';
import '../pages/Sch-admin/reportDesigner.css';
import './VerifiedDocumentCopy.css';

const labelFor = (value) => String(value)
  .replace(/([a-z])([A-Z])/g, '$1 $2')
  .replace(/[_-]/g, ' ')
  .replace(/^./, (letter) => letter.toUpperCase());

function ReadonlyFields({ value, depth = 0 }) {
  if (depth > 5 || value == null || typeof value !== 'object') {
    return <span>{value == null || value === '' ? '—' : String(value)}</span>;
  }
  if (Array.isArray(value)) {
    return (
      <ul className="verified-copy-list">
        {value.map((item, index) => <li key={index}><ReadonlyFields value={item} depth={depth + 1} /></li>)}
      </ul>
    );
  }
  return (
    <dl className="verified-copy-fields">
      {Object.entries(value).map(([key, item]) => (
        <div key={key}>
          <dt>{labelFor(key)}</dt>
          <dd><ReadonlyFields value={item} depth={depth + 1} /></dd>
        </div>
      ))}
    </dl>
  );
}

export default function VerifiedDocumentCopy({ result }) {
  const verificationUrl = result?.verificationUrl || '';
  const [verificationQrState, setVerificationQrState] = useState({ url: '', data: '' });
  const verificationQr = verificationQrState.url === verificationUrl ? verificationQrState.data : '';
  useEffect(() => {
    let active = true;
    if (!verificationUrl) return () => { active = false; };
    QRCode.toDataURL(verificationUrl, { width: 120, margin: 1 })
      .then((dataUrl) => {
        if (active) setVerificationQrState({ url: verificationUrl, data: dataUrl });
      })
      .catch((error) => {
        console.error('[VERIFIED DOCUMENT QR ERROR]', error);
        if (active) setVerificationQrState({ url: verificationUrl, data: '' });
      });
    return () => { active = false; };
  }, [verificationUrl]);
  if (result?.status === 'revoked') {
    return <div className="verified-copy-status revoked" role="status">{result.message}</div>;
  }
  if (result?.status !== 'verified' || !result.document) return null;

  const { snapshot } = result.document;
  const reportTemplate = snapshot?.template || createDefaultReportTemplate();
  const report = snapshot?.report;
  const exam = snapshot?.exam;
  const school = snapshot?.school;
  const verification = {
    verificationCode: result.verificationCode,
    verificationUrl: result.verificationUrl,
    issuedAt: result.document.issuedAt,
  };

  return (
    <section className="verified-copy" aria-label="Verified read-only document">
      <div className="verified-copy-status" role="status">
        <strong>Verified authentic</strong>
        <span>Read-only copy issued by {school?.name || 'the institution'} on {new Date(result.document.issuedAt).toLocaleDateString()}.</span>
      </div>
      {result.document.type === 'report_card' && report ? (
        <ReportCardDocument
          template={reportTemplate}
          report={report}
          exam={exam}
          school={school}
          verification={verification}
        />
      ) : result.document.type === 'id_card' && snapshot?.student ? (
        <StudentIdCardPreview
          template={snapshot.template || createDefaultIdTemplate()}
          student={snapshot.student}
          school={school}
          verification={verification}
        />
      ) : (
        <article className="verified-generic-document">
          <header>
            {school?.logo && <img src={school.logo} alt="" />}
            <div><h3>{school?.name || 'Issuing institution'}</h3><p>{school?.address || ''}</p></div>
          </header>
          <h2>{snapshot?.title || 'Official document'}</h2>
          <ReadonlyFields value={snapshot?.data || {}} />
          <footer>
            <span>Document type: {labelFor(result.document.type)} · Issued {new Date(result.document.issuedAt).toLocaleDateString()}</span>
            <span>Verification code: <strong>{verification.verificationCode}</strong></span>
            <span>{verification.verificationUrl}</span>
            {verificationQr && <img className="verified-copy-qr" src={verificationQr} alt="Document verification QR code" />}
          </footer>
        </article>
      )}
    </section>
  );
}
