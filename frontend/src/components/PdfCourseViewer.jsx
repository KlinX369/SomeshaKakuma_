import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, LoaderCircle } from 'lucide-react';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import './PdfCourseViewer.css';

export default function PdfCourseViewer({ url, title }) {
  const canvasRef = useRef(null);
  const documentRef = useRef(null);
  const renderTaskRef = useRef(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [pageCount, setPageCount] = useState(0);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let loadingTask;
    import('pdfjs-dist')
      .then(({ GlobalWorkerOptions, getDocument }) => {
        if (!active) return;
        GlobalWorkerOptions.workerSrc = workerUrl;
        const authToken = localStorage.getItem('auth_token');
        loadingTask = getDocument({
          url,
          httpHeaders: authToken ? { Authorization: `Bearer ${authToken}` } : {},
          withCredentials: true,
          rangeChunkSize: 64 * 1024,
          disableAutoFetch: false,
          disableStream: false,
        });
        loadingTask.onProgress = ({ loaded, total }) => {
          if (active && total) setProgress(Math.min(100, Math.round((loaded / total) * 100)));
        };
        return loadingTask.promise;
      })
      .then((pdfDocument) => {
        if (!pdfDocument) return;
        if (!active) {
          void pdfDocument.destroy();
          return;
        }
        documentRef.current = pdfDocument;
        setPageCount(pdfDocument.numPages);
        setPageNumber(1);
        setLoading(false);
      })
      .catch((loadError) => {
        if (active && loadError?.name !== 'AbortException') {
          setError(loadError?.message || 'The PDF could not be loaded.');
          setLoading(false);
        }
      });

    return () => {
      active = false;
      if (loadingTask) void loadingTask.destroy();
      documentRef.current = null;
    };
  }, [url]);

  useEffect(() => {
    const pdfDocument = documentRef.current;
    const canvas = canvasRef.current;
    if (!pdfDocument || !canvas || !pageCount) return undefined;

    let active = true;
    const renderTask = renderTaskRef.current;
    if (renderTask) renderTask.cancel();

    pdfDocument.getPage(pageNumber)
      .then((page) => {
        if (!active) return;
        const baseViewport = page.getViewport({ scale: 1 });
        const availableWidth = Math.max(280, canvas.parentElement?.clientWidth || 720);
        const scale = Math.min(1.6, availableWidth / baseViewport.width);
        const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
        const viewport = page.getViewport({ scale });
        canvas.width = Math.floor(viewport.width * pixelRatio);
        canvas.height = Math.floor(viewport.height * pixelRatio);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const context = canvas.getContext('2d');
        if (!context) throw new Error('PDF rendering is not supported by this browser.');
        const currentRender = page.render({
          canvasContext: context,
          viewport,
          transform: pixelRatio === 1 ? null : [pixelRatio, 0, 0, pixelRatio, 0, 0],
        });
        renderTaskRef.current = currentRender;
        return currentRender.promise;
      })
      .catch((renderError) => {
        if (active && renderError?.name !== 'RenderingCancelledException') {
          setError(renderError?.message || 'The PDF page could not be rendered.');
        }
      });

    return () => {
      active = false;
      if (renderTaskRef.current) renderTaskRef.current.cancel();
      renderTaskRef.current = null;
    };
  }, [pageCount, pageNumber]);

  if (loading) {
    return (
      <div className="pdf-course-viewer pdf-course-viewer-status">
        <LoaderCircle size={22} />
        <span>Loading PDF… {progress ? `${progress}%` : ''}</span>
      </div>
    );
  }

  if (error) {
    return <div className="pdf-course-viewer pdf-course-viewer-error" role="alert">{error}</div>;
  }

  return (
    <div className="pdf-course-viewer">
      <div className="pdf-course-viewer-toolbar">
        <span>{title}</span>
        <div>
          <button type="button" onClick={() => setPageNumber((current) => Math.max(1, current - 1))} disabled={pageNumber <= 1} aria-label="Previous PDF page">
            <ChevronLeft size={16} />
          </button>
          <span>Page {pageNumber} of {pageCount}</span>
          <button type="button" onClick={() => setPageNumber((current) => Math.min(pageCount, current + 1))} disabled={pageNumber >= pageCount} aria-label="Next PDF page">
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
      <div className="pdf-course-viewer-page">
        <canvas ref={canvasRef} />
      </div>
    </div>
  );
}
