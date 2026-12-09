import { useEffect, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { secureFetch } from '../auth/authApi';
import './InlineMaterialPreview.css';

function getPreviewType(material) {
  const mimeType = String(material.mimeType || '').toLowerCase();
  const fileName = String(material.fileName || '').toLowerCase();
  if (mimeType === 'application/pdf' || fileName.endsWith('.pdf')) return 'pdf';
  if (mimeType.startsWith('image/')) return 'image';
  if (mimeType.startsWith('video/')) return 'video';
  if (mimeType.startsWith('text/') || ['.txt', '.md'].some((extension) => fileName.endsWith(extension))) return 'text';
  return '';
}

export default function InlineMaterialPreview({ material, onOpened }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const type = getPreviewType(material);
  const hasOnlineText = material.kind === 'document' && Boolean(material.textContent);

  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  const togglePreview = async () => {
    if (open) {
      setOpen(false);
      return;
    }
    setOpen(true);
    if (hasOnlineText || url || loaded || !material.fileUrl) {
      if (!hasOnlineText && !url && !loaded) setError(material.fileAccessError || 'Course file is unavailable.');
      else await onOpened?.();
      return;
    }
    setLoading(true);
    setError('');
    try {
      const response = await secureFetch(material.fileUrl);
      if (!response.ok) throw new Error('You are not authorized to access this course file.');
      const blob = await response.blob();
      if (type === 'text') setText(await blob.text());
      else setUrl(URL.createObjectURL(blob));
      setLoaded(true);
      await onOpened?.();
    } catch (previewError) {
      setError(previewError.message || 'Unable to preview this course material.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="inline-material-preview">
      <button type="button" className="inline-material-preview-toggle" onClick={togglePreview} aria-expanded={open}>
        {open ? <EyeOff size={14} /> : <Eye size={14} />}
        {loading ? 'Loading preview…' : open ? 'Hide preview' : 'View on this page'}
      </button>
      {open && (
        <div className="inline-material-preview-content">
          {error ? <p role="alert">{error}</p>
            : loading ? <p role="status">Loading protected course material…</p>
              : hasOnlineText ? <article className="inline-material-preview-text">{material.textContent}</article>
                : type === 'pdf' && url ? <iframe title={material.title} src={url} />
                  : type === 'image' && url ? <img src={url} alt={material.title || 'Course material'} />
                    : type === 'video' && url ? <video src={url} controls playsInline preload="metadata" />
                      : type === 'text' && loaded ? <article className="inline-material-preview-text">{text || 'This text file is empty.'}</article>
                        : !type ? <p role="status">This file type cannot be previewed in the browser.</p> : null}
        </div>
      )}
    </div>
  );
}
