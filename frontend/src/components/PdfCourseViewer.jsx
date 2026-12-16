import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, LoaderCircle } from 'lucide-react';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import './PdfCourseViewer.css';

export default function PdfCourseViewer({ url, title }) {
  const canvasRef = useRef(null);
  const documentRef = useRef(null);
  const renderTaskRef = useRef(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [documentState, setDocumentState] = useState({
    key: '',
    loading: true,
    pageCount: 0,
    progress: 0,
    error: '',
  });
  const loadKey = `${url}:${loadAttempt}`;
  const stateIsCurrent = documentState.key === loadKey;
  const pageCount = stateIsCurrent ? documentState.pageCount : 0;
  const progress = stateIsCurrent ? documentState.progress : 0;
  const error = stateIsCurrent ? documentState.error : '';
  const loading = !stateIsCurrent || documentState.loading;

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
          if (active && total) {
            setDocumentState((current) => current.key === loadKey
              ? { ...current, progress: Math.min(100, Math.round((loaded / total) * 100)) }
              : current);
          }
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
        setDocumentState({
          key: loadKey,
          loading: false,
          pageCount: pdfDocument.numPages,
          progress: 100,
          error: '',
        });
        setPageNumber(1);
      })
      .catch((loadError) => {
        if (active && loadError?.name !== 'AbortException') {
          const status = Number(loadError?.status);
          let message;
          if (status === 404) {
            message = 'This PDF is missing or is no longer published. Ask the course administrator to check the uploaded file.';
          } else if (status === 401 || status === 403) {
            message = 'Your access to this PDF has expired. Sign in again, then retry.';
          } else if (status >= 500) {
            message = 'The server could not read this PDF. Please retry; if the problem continues, contact support.';
          } else {
            message = 'The PDF could not be loaded or rendered. Check your connection and retry.';
          }
          setDocumentState({
            key: loadKey,
            loading: false,
            pageCount: 0,
            progress: 0,
            error: message,
          });
        }
      });

    return () => {
      active = false;
      if (loadingTask) void loadingTask.destroy();
      documentRef.current = null;
    };
  }, [url, loadAttempt, loadKey]);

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
          setDocumentState((current) => current.key === loadKey
            ? { ...current, error: 'The PDF page could not be rendered. Retry loading the document.' }
            : current);
        }
      });

    return () => {
      active = false;
      if (renderTaskRef.current) renderTaskRef.current.cancel();
      renderTaskRef.current = null;
    };
  }, [loadKey, pageCount, pageNumber]);

  if (loading) {
    return (
      <div className="pdf-course-viewer pdf-course-viewer-status">
        <LoaderCircle size={22} />
        <span>Loading PDF… {progress ? `${progress}%` : ''}</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="pdf-course-viewer pdf-course-viewer-error" role="alert">
        <span>{error}</span>
        <button type="button" onClick={() => setLoadAttempt((attempt) => attempt + 1)}>Retry loading PDF</button>
      </div>
    );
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
