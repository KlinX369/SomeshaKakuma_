import { useEffect, useRef, useState } from 'react';
import JsBarcode from 'jsbarcode';
import QRCode from 'qrcode';

const structuralFieldKeys = new Set(['crest', 'schoolName', 'photo', 'barcode', 'qrCode']);

const idValue = (key, student, school, config, verification) => {
  const values = {
    schoolName: config.schoolName || school?.name || 'SomeshaKakuma',
    studentName: student?.name || 'Student name',
    admissionNumber: student?.studentId || 'Admission number',
    className: student?.className || 'Class',
    streamName: student?.streamName || 'Stream',
    gender: student?.gender || 'Gender',
    dateOfBirth: student?.dateOfBirth
      ? new Date(student.dateOfBirth).toLocaleDateString()
      : 'Date of birth',
    guardianPhone: student?.guardianPhone || 'Guardian phone',
    barcode: student?.studentId || student?._id || '',
    qrCode: verification?.verificationUrl || verification?.verificationCode || student?.studentId || student?._id || '',
  };
  return values[key] || '';
};

export default function StudentIdCardPreview({ template, student, school, verification }) {
  const config = template?.config || {};
  const photoUrl = student?.photoUrl || student?.avatar || '';
  const logoUrl = config.logoUrl || school?.logo || '';
  const fields = template?.fields || [];
  const headerFields = fields.filter((field) => ['crest', 'schoolName'].includes(field.key));
  const photoField = fields.find((field) => field.key === 'photo');
  const barcodeField = fields.find((field) => field.key === 'barcode');
  const qrCodeField = fields.find((field) => field.key === 'qrCode');
  const detailFields = fields.filter((field) => !structuralFieldKeys.has(field.key));
  const codeValue = String(verification?.verificationCode || student?.studentId || student?._id || '');
  const qrValue = String(verification?.verificationUrl || codeValue);
  const barcodeValue = codeValue.replace(/[^\x20-\x7E]/g, '') || String(student?._id || '');
  const qrDarkColor = config.primaryColor || '#102d59';
  const hasQrCode = Boolean(qrCodeField);
  const hasBarcode = Boolean(barcodeField);
  const barcodeRef = useRef(null);
  const [qrCodeState, setQrCodeState] = useState({ value: '', data: '', error: '' });
  const qrCodeData = qrCodeState.value === qrValue ? qrCodeState.data : '';
  const qrCodeError = qrCodeState.value === qrValue ? qrCodeState.error : '';

  useEffect(() => {
    let active = true;
    if (!hasQrCode || !qrValue) return () => { active = false; };

    QRCode.toDataURL(qrValue, {
      errorCorrectionLevel: 'M',
      margin: 1,
      width: 160,
      color: { dark: qrDarkColor, light: '#ffffff' },
    }).then((dataUrl) => {
      if (active) {
        setQrCodeState({ value: qrValue, data: dataUrl, error: '' });
      }
    }).catch((error) => {
      console.error('[ID CARD QR CODE ERROR]', error);
      if (active) {
        setQrCodeState({ value: qrValue, data: '', error: 'QR code unavailable' });
      }
    });

    return () => { active = false; };
  }, [qrValue, hasQrCode, qrDarkColor]);

  useEffect(() => {
    if (!hasBarcode || !barcodeRef.current || !codeValue) return;
    JsBarcode(barcodeRef.current, barcodeValue, {
      format: 'CODE128',
      width: 1.1,
      height: 24,
      displayValue: false,
      margin: 0,
      lineColor: '#111827',
      background: '#ffffff',
    });
  }, [barcodeValue, codeValue, hasBarcode]);

  if (!template) return null;

  return (
    <article
      className="id-card-preview"
      style={{
        '--id-primary': config.primaryColor || '#102d59',
        '--id-accent': config.accentColor || '#e8b916',
        '--id-paper': config.backgroundColor || '#ffffff',
      }}
    >
      <div className="id-card-band" />
      {!!headerFields.length && (
        <header className="id-card-header">
          {headerFields.map((field) => field.key === 'crest' ? (
            <div className="id-card-crest" key={field.key}>
              {logoUrl ? <img src={logoUrl} alt={field.label} /> : <span>CREST</span>}
            </div>
          ) : (
            <div className="id-card-school" key={field.key}>
              <strong>{idValue(field.key, student, school, config, verification)}</strong>
            </div>
          ))}
        </header>
      )}
      <main className={`id-card-main ${photoField ? 'has-photo' : ''}`}>
        {photoField && (
          <div className="id-card-photo">
            {photoUrl ? <img src={photoUrl} alt={`${student?.name || 'Student'} portrait`} /> : <span>PHOTO</span>}
          </div>
        )}
        <div className="id-card-details">
          {detailFields.map((field) => (
            <div className={`id-card-detail id-card-detail-${field.key}`} key={field.key}>
              <span>{field.label}</span>
              <strong>{idValue(field.key, student, school, config, verification) || '—'}</strong>
            </div>
          ))}
        </div>
      </main>
      {(barcodeField || qrCodeField) && (
        <div className="id-card-codes">
          {barcodeField && (
            <div className="id-card-barcode" aria-label={barcodeField.label}>
              <svg ref={barcodeRef} role="img" aria-label={`Barcode for ${codeValue}`} />
            </div>
          )}
          {qrCodeField && (
            <div className="id-card-qr" aria-label={qrCodeField.label}>
              {qrCodeData
                ? <img src={qrCodeData} alt={`QR code for ${codeValue}`} />
                : <span>{qrCodeError || 'Preparing QR code…'}</span>}
            </div>
          )}
          {verification?.verificationCode && (
            <small className="id-card-verification-code">{verification.verificationCode}</small>
          )}
        </div>
      )}
      <div className="id-card-bottom-bar">
        <span>{config.footerText || 'SomeshaKakuma Student Identity'}</span>
        {config.validUntil && <span>Valid to {config.validUntil}</span>}
      </div>
    </article>
  );
}
