import { useCallback, useEffect, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, CheckCircle2, FileText, LoaderCircle, Plus, RefreshCw, Settings2, Trash2, Upload, X } from 'lucide-react';
import { secureFetch } from '../../auth/authApi';

async function requestJson(path, options) {
  const response = await secureFetch(path, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || 'The request could not be completed.');
  return data;
}

const draftPath = (draftId) => `/api/system-admin/course-generation/drafts/${encodeURIComponent(draftId)}`;

function stepForStatus(status) {
  if (status === 'outline_ready') return 'outline';
  if (status === 'review_ready') return 'review';
  if (status === 'committed') return 'committed';
  return 'processing';
}

function sourceUnitLabel(source) {
  if (source?.mimeType === 'application/pdf') return 'page';
  if (source?.mimeType === 'application/vnd.openxmlformats-officedocument.presentationml.presentation') return 'slide';
  if (source?.mimeType?.startsWith('image/')) return 'image';
  if (['text/csv', 'application/csv', 'application/vnd.ms-excel', 'application/x-csv'].includes(source?.mimeType)) return 'record segment';
  return 'source segment';
}

function TaxonomySelect({ label, type, value, options, onChange, onManage, required = false }) {
  const activeOptions = options.filter((option) => option.type === type && option.isActive);
  const valueIsActive = activeOptions.some((option) => option.value === value);
  return (
    <label>{label}
      <div className="cg-taxonomy-field">
        <select value={value} onChange={(event) => onChange(event.target.value)} required={required}>
          {type === 'category' && <option value="">Uncategorized</option>}
          {value && !valueIsActive && <option value={value}>{value} · existing course value</option>}
          {activeOptions.map((option) => <option key={option._id} value={option.value}>{option.value}</option>)}
        </select>
        <button className="cg-taxonomy-manage" type="button" onClick={onManage}><Settings2 size={13} /> Manage</button>
      </div>
    </label>
  );
}

export default function CourseGenerationWizard({ onClose, onCommitted, taxonomyOptions = [], onManageTaxonomy }) {
  const [capabilities, setCapabilities] = useState(null);
  const [savedDrafts, setSavedDrafts] = useState([]);
  const [sourceFiles, setSourceFiles] = useState([]);
  const [metadata, setMetadata] = useState({
    title: '',
    description: '',
    category: '',
    level: 'Beginner',
    certificateFee: '',
  });
  const [draft, setDraft] = useState(null);
  const [step, setStep] = useState('start');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [preview, setPreview] = useState(null);

  const loadDraft = useCallback(async (draftId) => {
    const result = await requestJson(draftPath(draftId));
    setDraft(result.draft);
    setStep(stepForStatus(result.draft.status));
    return result.draft;
  }, []);

  const loadSavedDrafts = useCallback(async () => {
    const result = await requestJson('/api/system-admin/course-generation/drafts');
    setSavedDrafts(result.drafts || []);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      requestJson('/api/system-admin/course-generation/capabilities'),
      requestJson('/api/system-admin/course-generation/drafts'),
    ]).then(([capabilityData, draftData]) => {
      if (!active) return;
      setCapabilities(capabilityData);
      setSavedDrafts(draftData.drafts || []);
    }).catch((loadError) => {
      if (active) setError(loadError.message);
    });
    return () => { active = false; };
  }, []);

  const activeDraftId = draft?.id;
  const activeDraftStatus = draft?.status;
  useEffect(() => {
    if (!activeDraftId || !['analyzing', 'generating'].includes(activeDraftStatus)) return undefined;
    let active = true;
    const refresh = async () => {
      try {
        const result = await requestJson(draftPath(activeDraftId));
        if (active) {
          setDraft(result.draft);
          setStep(stepForStatus(result.draft.status));
        }
      } catch (loadError) {
        if (active) setError(loadError.message);
      }
    };
    const timer = window.setInterval(refresh, 2000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [activeDraftId, activeDraftStatus]);

  useEffect(() => () => {
    if (preview?.url) URL.revokeObjectURL(preview.url);
  }, [preview?.url]);

  const handleFiles = (event) => {
    const selected = Array.from(event.target.files || []);
    const maxFileSize = capabilities?.maxFileSize || 100 * 1024 * 1024;
    const maxFiles = capabilities?.maxFiles || 30;
    const withinSizeLimit = selected.filter((file) => file.size <= maxFileSize);
    const remainingSlots = Math.max(0, maxFiles - sourceFiles.length);
    const accepted = withinSizeLimit.slice(0, remainingSlots);
    const rejectedCount = selected.length - accepted.length;
    if (rejectedCount) {
      setError(`${rejectedCount} selected file${rejectedCount === 1 ? ' was' : 's were'} not added. Check the ${Math.round(maxFileSize / (1024 * 1024))} MB per-file and ${maxFiles}-file limits.`);
    } else {
      setError('');
    }
    setSourceFiles((current) => [...current, ...accepted]);
    event.target.value = '';
  };

  const moveFile = (index, direction) => {
    setSourceFiles((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const startAnalysis = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const body = new FormData();
      Object.entries(metadata).forEach(([key, value]) => body.append(key, value));
      sourceFiles.forEach((file) => body.append('sources', file, file.name));
      const result = await requestJson('/api/system-admin/course-generation/drafts', {
        method: 'POST',
        body,
      });
      await loadDraft(result.draftId);
      await loadSavedDrafts();
    } catch (startError) {
      setError(startError.message);
    } finally {
      setBusy(false);
    }
  };

  const resumeDraft = async (draftId) => {
    setBusy(true);
    setError('');
    try {
      await loadDraft(draftId);
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setBusy(false);
    }
  };

  const retryAnalysis = async () => {
    if (!draft) return;
    setBusy(true);
    setError('');
    try {
      await requestJson(`${draftPath(draft.id)}/retry-analysis`, { method: 'POST' });
      await loadDraft(draft.id);
    } catch (retryError) {
      setError(retryError.message);
    } finally {
      setBusy(false);
    }
  };

  const updateChapter = (chapterId, updates) => {
    setDraft((current) => ({
      ...current,
      chapters: current.chapters.map((chapter) => (
        chapter.chapterId === chapterId ? { ...chapter, ...updates } : chapter
      )),
    }));
  };

  const saveOutline = async () => {
    const result = await requestJson(`${draftPath(draft.id)}/outline`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chapters: draft.chapters }),
    });
    setDraft(result.draft);
    return result.draft;
  };

  const addChapter = () => {
    const firstReadable = draft.pages.find((page) => page.readable);
    const firstPage = firstReadable?.globalPage || 1;
    setDraft((current) => ({
      ...current,
      chapters: [...current.chapters, {
        chapterId: `new-${crypto.randomUUID()}`,
        title: 'New chapter',
        pageStart: firstPage,
        pageEnd: firstPage,
        included: true,
        assignmentCount: 1,
        difficulty: 'Beginner',
      }],
    }));
  };

  const generateContent = async (chapterId = '') => {
    if (!draft) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (chapterId && draft.status === 'review_ready') {
        const saved = await requestJson(`${draftPath(draft.id)}/content`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            generatedLessons: draft.generatedLessons,
            generatedAssignments: draft.generatedAssignments,
          }),
        });
        setDraft(saved.draft);
      }
      if (!chapterId) await saveOutline();
      const result = await requestJson(`${draftPath(draft.id)}/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(chapterId ? { chapterId } : {}),
      });
      setDraft((current) => ({
        ...current,
        status: result.status,
        progressMessage: 'Preparing lesson and assignment drafts…',
      }));
      setStep('processing');
    } catch (generationError) {
      setError(generationError.message);
    } finally {
      setBusy(false);
    }
  };

  const rebuildOutline = async () => {
    if (!draft) return;
    setBusy(true);
    setError('');
    try {
      const result = await requestJson(`${draftPath(draft.id)}/rebuild-outline`, { method: 'POST' });
      setDraft(result.draft);
      setStep('outline');
      setNotice('The outline was rebuilt using the corrected page text.');
    } catch (outlineError) {
      setError(outlineError.message);
    } finally {
      setBusy(false);
    }
  };

  const savePageText = async (page) => {
    setBusy(true);
    setError('');
    try {
      const result = await requestJson(`${draftPath(draft.id)}/pages/${page.globalPage}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: page.text }),
      });
      setDraft(result.draft);
      setNotice(`Source section ${page.globalPage} text saved. Rebuild the outline to use the correction.`);
    } catch (pageError) {
      setError(pageError.message);
    } finally {
      setBusy(false);
    }
  };

  const openSource = async (sourceId, sourcePage = 1) => {
    if (!draft) return;
    setError('');
    try {
      const source = draft.sources.find((item) => item.sourceId === sourceId);
      const response = await secureFetch(`${draftPath(draft.id)}/sources/${encodeURIComponent(sourceId)}`);
      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.message || 'Unable to open the source file.');
      }
      const url = URL.createObjectURL(await response.blob());
      setPreview((current) => {
        if (current?.url) URL.revokeObjectURL(current.url);
        return {
          url: source?.mimeType === 'application/pdf' ? `${url}#page=${sourcePage}` : url,
          name: source?.fileName || 'Course source',
          mimeType: source?.mimeType || '',
        };
      });
    } catch (previewError) {
      setError(previewError.message);
    }
  };

  const deleteSource = async (sourceId) => {
    if (!draft || !window.confirm('Delete this stored source file? Generated text and page references will remain.')) return;
    setBusy(true);
    setError('');
    try {
      const result = await requestJson(`${draftPath(draft.id)}/sources/${encodeURIComponent(sourceId)}`, { method: 'DELETE' });
      setDraft(result.draft);
    } catch (deleteError) {
      setError(deleteError.message);
    } finally {
      setBusy(false);
    }
  };

  const updateLesson = (itemId, key, value) => {
    setDraft((current) => ({
      ...current,
      generatedLessons: current.generatedLessons.map((lesson) => (
        lesson.itemId === itemId ? { ...lesson, [key]: value } : lesson
      )),
    }));
  };

  const updateAssignment = (itemId, key, value) => {
    setDraft((current) => ({
      ...current,
      generatedAssignments: current.generatedAssignments.map((assignment) => (
        assignment.itemId === itemId ? { ...assignment, [key]: value } : assignment
      )),
    }));
  };

  const commitDraft = async () => {
    if (!draft) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await requestJson(`${draftPath(draft.id)}/commit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          metadata: draft.metadata,
          generatedLessons: draft.generatedLessons,
          generatedAssignments: draft.generatedAssignments,
        }),
      });
      await loadSavedDrafts();
      await onCommitted(result.courseId);
    } catch (commitError) {
      setError(commitError.message);
      await loadDraft(draft.id).catch(() => {});
    } finally {
      setBusy(false);
    }
  };

  const applySuggestion = (field) => {
    if (!draft?.suggestedMetadata?.[field]) return;
    setDraft((current) => ({
      ...current,
      metadata: { ...current.metadata, [field]: current.suggestedMetadata[field] },
    }));
  };

  const deleteDraft = async () => {
    if (!draft || !window.confirm('Delete this generation draft and its stored source files?')) return;
    setBusy(true);
    setError('');
    try {
      await requestJson(draftPath(draft.id), { method: 'DELETE' });
      setDraft(null);
      setStep('start');
      await loadSavedDrafts();
    } catch (deleteError) {
      setError(deleteError.message);
    } finally {
      setBusy(false);
    }
  };

  const continueInBackground = async () => {
    setError('');
    try {
      await loadSavedDrafts();
      setDraft(null);
      setStep('start');
    } catch (loadError) {
      setError(loadError.message);
    }
  };

  const updatePageDraft = (globalPage, text) => {
    setDraft((current) => ({
      ...current,
      pages: current.pages.map((page) => (
        page.globalPage === globalPage ? { ...page, text } : page
      )),
    }));
  };

  const updateMetadata = (field, value) => {
    setDraft((current) => ({
      ...current,
      metadata: { ...current.metadata, [field]: value },
    }));
  };

  const sourceFor = (sourceId) => draft?.sources.find((source) => source.sourceId === sourceId);

  return (
    <section className="cg-panel">
      <style>{styles}</style>
      <header className="cg-header">
        <div>
          <span className="cg-eyebrow">System Admin · Independent learning</span>
          <h2>AI-assisted course draft</h2>
          <p>Turn documents, presentations, images, and audio/video into an editable course outline and draft learning materials. Nothing is published automatically.</p>
        </div>
        <button className="cg-icon-button" type="button" onClick={onClose} aria-label="Close course builder"><X size={18} /></button>
      </header>

      {error && <div className="cg-alert error" role="alert">{error}</div>}
      {notice && <div className="cg-alert" role="status">{notice}</div>}

      {!draft && (
        <>
          <div className="cg-saved-drafts">
            <div className="cg-section-heading"><h3>Recent AI drafts</h3><button className="cg-secondary" type="button" onClick={() => loadSavedDrafts().catch((loadError) => setError(loadError.message))}><RefreshCw size={14} /> Refresh</button></div>
            {savedDrafts.length ? savedDrafts.map((saved) => (
              <button className="cg-draft-row" type="button" key={saved.id} onClick={() => resumeDraft(saved.id)} disabled={busy}>
                <span><b>{saved.title}</b><small>{saved.sources.join(', ') || 'No sources'} · {new Date(saved.updatedAt).toLocaleString()}</small></span>
                <em>{saved.status.replaceAll('_', ' ')}</em>
              </button>
            )) : <p className="cg-muted">No saved AI drafts yet.</p>}
          </div>

          <form className="cg-form" onSubmit={startAnalysis}>
            <div className="cg-section-heading"><div><h3>Start with source material</h3><p>AI suggestions are editable; set the certificate fee yourself.</p></div></div>
            {!capabilities?.enabled && (
              <div className="cg-alert warning">
                {capabilities?.message || 'Checking approved AI provider settings…'}
                <small>Source documents will not be sent to a provider until the provider is approved and enabled by the platform administrator.</small>
              </div>
            )}
            <div className="cg-grid">
              <label>Course title suggestion<input value={metadata.title} onChange={(event) => setMetadata({ ...metadata, title: event.target.value })} maxLength={200} placeholder="Optional; AI can suggest a title" /></label>
              <TaxonomySelect
                label="Category"
                type="category"
                value={metadata.category}
                options={taxonomyOptions}
                onChange={(value) => setMetadata((current) => ({ ...current, category: value }))}
                onManage={() => onManageTaxonomy?.('category', (option) => setMetadata((current) => ({ ...current, category: option.value })))}
              />
              <TaxonomySelect
                label="Level"
                type="level"
                value={metadata.level}
                options={taxonomyOptions}
                required
                onChange={(value) => setMetadata((current) => ({ ...current, level: value }))}
                onManage={() => onManageTaxonomy?.('level', (option) => setMetadata((current) => ({ ...current, level: option.value })))}
              />
              <label>Certificate fee (KES)<input type="number" min="1" max="150000" step="1" required value={metadata.certificateFee} onChange={(event) => setMetadata({ ...metadata, certificateFee: event.target.value })} /></label>
            </div>
            <label>Course description suggestion<textarea value={metadata.description} onChange={(event) => setMetadata({ ...metadata, description: event.target.value })} maxLength={5000} placeholder="Optional; AI can suggest a description from the source" /></label>
            <div className="cg-upload">
              <div className="cg-upload-heading"><div><Upload size={18} /><span><b>Upload course source files</b><small>PDF, DOCX, PPTX, CSV, TXT/Markdown, PNG/JPEG/WebP, and common audio/video · max {Math.round((capabilities?.maxFileSize || 100 * 1024 * 1024) / (1024 * 1024))} MB each, {capabilities?.maxFiles || 30} files, {capabilities?.maxPages || 500} pages/slides or segments, and {(capabilities?.maxTextCharacters || 500000).toLocaleString()} extracted characters.</small></span></div>
                <label className="cg-secondary cg-file-button">Choose files<input type="file" accept=".pdf,.png,.jpg,.jpeg,.webp,.docx,.pptx,.csv,.txt,.md,.mp4,.webm,.mov,.mkv,.avi,.mpeg,.mpg,.3gp,.mp3,.wav,.m4a,.aac,.ogg,.flac,.weba,application/pdf,image/png,image/jpeg,image/webp,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.openxmlformats-officedocument.presentationml.presentation,text/csv,application/csv,application/vnd.ms-excel,application/x-csv,text/plain,text/markdown,video/mp4,video/webm,video/quicktime,video/x-matroska,video/x-msvideo,video/mpeg,video/3gpp,audio/mpeg,audio/wav,audio/x-wav,audio/mp4,audio/x-m4a,audio/aac,audio/ogg,audio/flac,audio/webm" multiple onChange={handleFiles} disabled={busy || !capabilities?.enabled} /></label>
              </div>
              {sourceFiles.length > 0 && (
                <div className="cg-file-list">
                  {sourceFiles.map((file, index) => (
                    <div className="cg-file-row" key={`${file.name}-${file.size}-${index}`}>
                      <FileText size={16} /><span><b>{index + 1}. {file.name}</b><small>{(file.size / (1024 * 1024)).toFixed(1)} MB</small></span>
                      <button type="button" aria-label="Move source up" onClick={() => moveFile(index, -1)} disabled={index === 0}><ArrowUp size={15} /></button>
                      <button type="button" aria-label="Move source down" onClick={() => moveFile(index, 1)} disabled={index === sourceFiles.length - 1}><ArrowDown size={15} /></button>
                      <button type="button" aria-label="Remove source" onClick={() => setSourceFiles((current) => current.filter((_, fileIndex) => fileIndex !== index))}><Trash2 size={15} /></button>
                    </div>
                  ))}
                </div>
              )}
            </div>
            <div className="cg-footer">
              <span className="cg-muted">Image order defines page order. You can review detected chapters before generating any materials.</span>
              <button className="cg-primary" disabled={busy || !capabilities?.enabled || sourceFiles.length === 0}>
                {busy ? <><LoaderCircle className="cg-spin" size={16} /> Starting…</> : 'Analyze sources'}
              </button>
            </div>
          </form>
        </>
      )}

      {draft && step === 'processing' && (
        <div className="cg-progress">
          <LoaderCircle className="cg-spin" size={28} />
          <h3>{draft.status === 'generating' ? 'Preparing course content' : 'Analyzing course sources'}</h3>
          <p>{draft.progressMessage || 'This may take a few minutes for scanned pages.'}</p>
          {draft.errorMessage && <div className="cg-alert error">{draft.errorMessage}</div>}
          {draft.status === 'failed' && (
            <div className="cg-actions">
              {draft.generationChapterId
                ? <button className="cg-primary" type="button" onClick={() => generateContent(draft.generationChapterId)} disabled={busy}>Retry this chapter</button>
                : draft.chapters.length > 0
                  ? <button className="cg-primary" type="button" onClick={() => setStep('outline')}>Review outline and retry generation</button>
                  : capabilities?.enabled && <button className="cg-primary" type="button" onClick={retryAnalysis} disabled={busy}>Retry analysis</button>}
              {!!draft.pages.length && <button className="cg-secondary" type="button" onClick={() => setStep('outline')}>Review source sections</button>}
              <button className="cg-secondary" type="button" onClick={deleteDraft} disabled={busy}>Delete draft</button>
            </div>
          )}
          {draft.status !== 'failed' && <button className="cg-secondary" type="button" onClick={continueInBackground}>Continue in background</button>}
        </div>
      )}

      {draft && step === 'outline' && (
        <div className="cg-workspace">
          <div className="cg-step-heading">
          <div><h3>Review the detected outline</h3><p>Adjust chapter names and source-page ranges before generating lessons and assignments.</p></div>
            <span className="cg-step-count">Step 2 of 3</span>
          </div>
          {draft.errorMessage && <div className="cg-alert error">{draft.errorMessage}</div>}
          {draft.progressMessage && <div className="cg-alert warning">{draft.progressMessage}</div>}
          <MetadataSuggestions draft={draft} updateMetadata={updateMetadata} applySuggestion={applySuggestion} taxonomyOptions={taxonomyOptions} onManageTaxonomy={onManageTaxonomy} />
          <div className="cg-source-list">
            <h4>Source pages and segments</h4>
            {draft.pages.map((page) => {
              const source = sourceFor(page.sourceId);
              return (
                <details className={`cg-page ${page.readable ? '' : 'needs-review'}`} key={page.globalPage}>
                  <summary><span>Section {page.globalPage} · {source?.fileName} ({sourceUnitLabel(source)} {page.sourcePage})</span><em>{page.readable ? 'Readable' : 'Needs review'}</em></summary>
                  {page.warning && <p className="cg-warning-text">{page.warning}</p>}
                  <div className="cg-page-actions">
                    <button className="cg-secondary" type="button" onClick={() => openSource(page.sourceId, page.sourcePage)}>Open original source</button>
                    <button className="cg-primary" type="button" onClick={() => savePageText(page)} disabled={busy || !page.text.trim()}>Save corrected text</button>
                  </div>
                  <textarea value={page.text} onChange={(event) => updatePageDraft(page.globalPage, event.target.value)} maxLength={50000} placeholder="Enter or correct this page's readable text." />
                </details>
              );
            })}
            <button className="cg-secondary" type="button" onClick={rebuildOutline} disabled={busy}>Rebuild outline from reviewed page text</button>
            <div className="cg-stored-sources">
              {draft.sources.map((source) => <div key={source.sourceId}><span>{source.fileName} · {(source.fileSize / (1024 * 1024)).toFixed(1)} MB</span><button type="button" onClick={() => deleteSource(source.sourceId)} disabled={busy}>Delete stored source</button></div>)}
            </div>
          </div>
          <div className="cg-section-heading"><div><h4>Chapter outline</h4><p>Pages use the combined upload order shown above. Included chapter ranges must not overlap.</p></div><button className="cg-secondary" type="button" onClick={addChapter} disabled={!draft.pages.length}><Plus size={14} /> Add chapter</button></div>
          <div className="cg-chapters">
            {draft.chapters.map((chapter, index) => (
              <article className={`cg-chapter ${chapter.included ? '' : 'excluded'}`} key={chapter.chapterId}>
                <div className="cg-chapter-heading"><b>Chapter {index + 1}</b><label className="cg-toggle"><input type="checkbox" checked={chapter.included} onChange={(event) => updateChapter(chapter.chapterId, { included: event.target.checked })} /> Include</label></div>
                <div className="cg-grid">
                  <label>Chapter name<input value={chapter.title} onChange={(event) => updateChapter(chapter.chapterId, { title: event.target.value })} maxLength={120} /></label>
                  <label>Start page<input type="number" min="1" value={chapter.pageStart} onChange={(event) => updateChapter(chapter.chapterId, { pageStart: Number(event.target.value) })} /></label>
                  <label>End page<input type="number" min="1" value={chapter.pageEnd} onChange={(event) => updateChapter(chapter.chapterId, { pageEnd: Number(event.target.value) })} /></label>
                  <label>Assignments for this chapter<select value={chapter.assignmentCount} onChange={(event) => updateChapter(chapter.chapterId, { assignmentCount: Number(event.target.value) })}>{[0, 1, 2, 3, 4, 5].map((count) => <option key={count} value={count}>{count}</option>)}</select></label>
                  <label>Difficulty<select value={chapter.difficulty} onChange={(event) => updateChapter(chapter.chapterId, { difficulty: event.target.value })}><option>Beginner</option><option>Intermediate</option><option>Advanced</option></select></label>
                </div>
                <button className="cg-remove" type="button" onClick={() => setDraft((current) => ({ ...current, chapters: current.chapters.filter((item) => item.chapterId !== chapter.chapterId) }))} aria-label={`Remove chapter ${index + 1}`}><Trash2 size={15} /> Remove chapter</button>
              </article>
            ))}
          </div>
          <div className="cg-footer">
            <button className="cg-secondary" type="button" onClick={() => { setDraft(null); setStep('start'); }}><ArrowLeft size={15} /> Back to drafts</button>
            <button className="cg-primary" type="button" onClick={() => generateContent()} disabled={busy || !draft.chapters.some((chapter) => chapter.included)}>
              {busy ? <><LoaderCircle className="cg-spin" size={16} /> Saving outline…</> : 'Save outline and generate drafts'}
            </button>
          </div>
        </div>
      )}

      {draft && step === 'review' && (
        <div className="cg-workspace">
          <div className="cg-step-heading">
            <div><h3>Review generated drafts</h3><p>Check every lesson, completion answer, assignment rubric and answer key. Saving creates a course draft only.</p></div>
            <span className="cg-step-count">Step 3 of 3</span>
          </div>
          <MetadataSuggestions draft={draft} updateMetadata={updateMetadata} applySuggestion={applySuggestion} taxonomyOptions={taxonomyOptions} onManageTaxonomy={onManageTaxonomy} />
          <div className="cg-review-list">
            {draft.generatedLessons.map((lesson) => {
              const chapter = draft.chapters.find((item) => item.chapterId === lesson.chapterId);
              return (
                <article className="cg-review-card" key={lesson.itemId}>
                  <div className="cg-card-title"><div><span>Lesson · {chapter?.title}</span><h4>{lesson.title}</h4></div><button className="cg-secondary" type="button" onClick={() => generateContent(lesson.chapterId)} disabled={busy}>Regenerate chapter</button></div>
                  <div className="cg-grid">
                    <label>Lesson title<input value={lesson.title} onChange={(event) => updateLesson(lesson.itemId, 'title', event.target.value)} maxLength={200} /></label>
                    <label>Description<input value={lesson.description} onChange={(event) => updateLesson(lesson.itemId, 'description', event.target.value)} maxLength={2000} /></label>
                  </div>
                  <label>Lesson notes<textarea value={lesson.textContent} onChange={(event) => updateLesson(lesson.itemId, 'textContent', event.target.value)} maxLength={50000} /></label>
                  <div className="cg-grid">
                    <label>Completion question<input value={lesson.completionQuestion} onChange={(event) => updateLesson(lesson.itemId, 'completionQuestion', event.target.value)} maxLength={1000} /></label>
                    <label>Expected answer (private)<input value={lesson.completionAnswer} onChange={(event) => updateLesson(lesson.itemId, 'completionAnswer', event.target.value)} minLength={8} maxLength={200} /></label>
                  </div>
                  <SourceReferences references={lesson.sourceReferences} sourceFor={sourceFor} openSource={openSource} />
                </article>
              );
            })}
            {draft.generatedAssignments.map((assignment) => {
              const chapter = draft.chapters.find((item) => item.chapterId === assignment.chapterId);
              return (
                <article className="cg-review-card" key={assignment.itemId}>
                  <div className="cg-card-title"><div><span>Assignment · {chapter?.title}</span><h4>{assignment.title}</h4></div></div>
                  <label>Assignment title<input value={assignment.title} onChange={(event) => updateAssignment(assignment.itemId, 'title', event.target.value)} maxLength={200} /></label>
                  <label>Instructions for learners<textarea value={assignment.instructions} onChange={(event) => updateAssignment(assignment.itemId, 'instructions', event.target.value)} maxLength={10000} /></label>
                  <label>Marking rubric<textarea value={assignment.gradingCriteria} onChange={(event) => updateAssignment(assignment.itemId, 'gradingCriteria', event.target.value)} maxLength={5000} /></label>
                  <label>Answer key (admin-only)<textarea value={assignment.answerKey} onChange={(event) => updateAssignment(assignment.itemId, 'answerKey', event.target.value)} maxLength={10000} /></label>
                  <div className="cg-grid score-grid">
                    <label>Maximum score<input type="number" min="1" max="100000" value={assignment.maxScore} onChange={(event) => updateAssignment(assignment.itemId, 'maxScore', Number(event.target.value))} /></label>
                    <label>Pass mark<input type="number" min="0" max={assignment.maxScore} value={assignment.passMark} onChange={(event) => updateAssignment(assignment.itemId, 'passMark', Number(event.target.value))} /></label>
                  </div>
                  <SourceReferences references={assignment.sourceReferences} sourceFor={sourceFor} openSource={openSource} />
                </article>
              );
            })}
          </div>
          <div className="cg-footer">
            <button className="cg-secondary" type="button" onClick={() => setStep('outline')}><ArrowLeft size={15} /> Edit outline</button>
            <button className="cg-primary" type="button" onClick={commitDraft} disabled={busy || !draft.generatedLessons.length}>
              {busy ? <><LoaderCircle className="cg-spin" size={16} /> Saving draft…</> : 'Save course as draft'}
            </button>
          </div>
          <p className="cg-muted cg-publish-note"><CheckCircle2 size={15} /> Learners cannot access this course until you review it in Courses and publish it.</p>
        </div>
      )}

      {draft && step === 'committed' && (
        <div className="cg-progress">
          <CheckCircle2 className="cg-success-icon" size={32} />
          <h3>Course saved as a draft</h3>
          <p>Open Courses to review the saved curriculum and publish it when ready.</p>
          {draft.sources.map((source) => <div className="cg-stored-source-row" key={source.sourceId}><button className="cg-secondary" type="button" onClick={() => openSource(source.sourceId)}>Open {source.fileName}</button><button className="cg-remove" type="button" onClick={() => deleteSource(source.sourceId)} disabled={busy}>Delete source</button></div>)}
          <button className="cg-primary" type="button" onClick={onClose}>Return to Courses</button>
        </div>
      )}

      {preview && (
        <div className="cg-preview-backdrop" role="presentation" onClick={() => setPreview(null)}>
          <div className="cg-preview-dialog" role="dialog" aria-modal="true" aria-label={`Source preview: ${preview.name}`} onClick={(event) => event.stopPropagation()}>
            <div><b>{preview.name}</b><button className="cg-icon-button" type="button" onClick={() => setPreview(null)} aria-label="Close source preview"><X size={18} /></button></div>
            {preview.mimeType?.startsWith('video/') ? (
              <video controls src={preview.url} style={{ width: '100%', height: '100%', minHeight: 0, objectFit: 'contain' }} />
            ) : null}
            {preview.mimeType?.startsWith('audio/') ? (
              <audio controls src={preview.url} style={{ width: 'min(100%, 720px)', margin: 'auto' }} />
            ) : null}
            {preview.mimeType === 'application/pdf' || preview.mimeType?.startsWith('image/') ? (
              <iframe title={preview.name} src={preview.url} />
            ) : null}
            {!preview.mimeType?.startsWith('video/') && !preview.mimeType?.startsWith('audio/') &&
              preview.mimeType !== 'application/pdf' && !preview.mimeType?.startsWith('image/') && (
                <div style={{ display: 'grid', alignContent: 'center', justifyItems: 'center', gap: 12 }}>
                  <p>This file format cannot be previewed in the browser.</p>
                  <a className="cg-secondary" href={preview.url} download={preview.name}>Download source file</a>
                </div>
              )}
          </div>
        </div>
      )}
    </section>
  );
}

function MetadataSuggestions({ draft, updateMetadata, applySuggestion, taxonomyOptions, onManageTaxonomy }) {
  const fields = [
    { key: 'title', label: 'Course title', maxLength: 200 },
    { key: 'description', label: 'Course description', maxLength: 5000, multiline: true },
    { key: 'category', label: 'Category', type: 'category' },
    { key: 'level', label: 'Level', type: 'level' },
  ];
  return (
    <section className="cg-metadata">
      <div className="cg-section-heading"><div><h4>Course details</h4><p>AI suggestions are optional. Confirm them before saving.</p></div></div>
      <div className="cg-grid">
        {fields.map((field) => (
          field.type ? (
            <div className="cg-taxonomy-control" key={field.key}>
              <TaxonomySelect
                label={field.label}
                type={field.type}
                value={draft.metadata[field.key] || ''}
                options={taxonomyOptions}
                required={field.type === 'level'}
                onChange={(value) => updateMetadata(field.key, value)}
                onManage={() => onManageTaxonomy?.(field.type, (option) => updateMetadata(field.key, option.value))}
              />
              {draft.suggestedMetadata?.[field.key] && draft.suggestedMetadata[field.key] !== draft.metadata[field.key] && (() => {
                const suggestion = draft.suggestedMetadata[field.key];
                const existing = taxonomyOptions.find((option) => (
                  option.type === field.type && option.value.toLowerCase() === suggestion.toLowerCase()
                ));
                return existing?.isActive
                  ? <button className="cg-suggestion" type="button" onClick={() => updateMetadata(field.key, suggestion)}>Use suggestion: {suggestion}</button>
                  : <button className="cg-suggestion" type="button" onClick={() => onManageTaxonomy?.(
                    field.type,
                    (option) => updateMetadata(field.key, option.value),
                    suggestion
                  )}>{existing ? 'Reactivate' : 'Add'} suggested {field.label.toLowerCase()}: {suggestion}</button>;
              })()}
            </div>
          ) : (
            <label key={field.key}>
              {field.label}
              {field.multiline
                ? <textarea value={draft.metadata[field.key] || ''} onChange={(event) => updateMetadata(field.key, event.target.value)} maxLength={field.maxLength} />
                : <input value={draft.metadata[field.key] || ''} onChange={(event) => updateMetadata(field.key, event.target.value)} maxLength={field.maxLength} />}
              {draft.suggestedMetadata?.[field.key] && draft.suggestedMetadata[field.key] !== draft.metadata[field.key] &&
                <button className="cg-suggestion" type="button" onClick={() => applySuggestion(field.key)}>Use suggestion: {draft.suggestedMetadata[field.key]}</button>}
            </label>
          )
        ))}
        <label>Certificate fee (KES)<input type="number" min="1" max="150000" step="1" value={draft.metadata.certificateFee || ''} onChange={(event) => updateMetadata('certificateFee', Number(event.target.value))} required /></label>
      </div>
    </section>
  );
}

function SourceReferences({ references, sourceFor, openSource }) {
  if (!references?.length) return <p className="cg-muted">No source references available.</p>;
  return (
    <div className="cg-references">
      <span>Source references:</span>
      {references.map((reference) => {
        const source = sourceFor(reference.sourceId);
        return <button type="button" key={`${reference.sourceId}-${reference.sourcePage}`} onClick={() => openSource(reference.sourceId, reference.sourcePage)}>{source?.fileName || 'Source'} · page {reference.sourcePage}</button>;
      })}
    </div>
  );
}

const styles = `
.cg-panel{background:#fff;border:1px solid #dfe8e1;border-radius:16px;padding:22px;margin-top:18px;color:#24342a}.cg-header{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;margin-bottom:18px}.cg-header h2{margin:4px 0 6px;font-size:21px}.cg-header p,.cg-section-heading p,.cg-step-heading p{margin:0;color:#6b786d;font-size:12px}.cg-eyebrow{color:#287348;font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:.06em}.cg-icon-button{border:1px solid #d5e0d7;background:#fff;border-radius:8px;padding:7px;display:grid;place-items:center;cursor:pointer;color:#415348}.cg-alert{padding:10px 12px;background:#eaf5ed;color:#24683b;border-radius:8px;font-size:12px;margin:12px 0}.cg-alert.error{background:#fff0ed;color:#a23a2b}.cg-alert.warning{background:#fff7e6;color:#805d17}.cg-alert small{display:block;margin-top:5px}.cg-saved-drafts,.cg-form,.cg-workspace{border:1px solid #e3eae4;border-radius:12px;padding:16px;margin-top:14px}.cg-section-heading,.cg-step-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin:2px 0 12px}.cg-section-heading h3,.cg-section-heading h4,.cg-step-heading h3{margin:0 0 4px;font-size:15px}.cg-secondary,.cg-primary{display:inline-flex;align-items:center;justify-content:center;gap:7px;border-radius:8px;padding:9px 12px;font:inherit;font-size:12px;font-weight:700;cursor:pointer}.cg-secondary{border:1px solid #d5e0d7;background:#fff;color:#315d3d}.cg-primary{border:0;background:#17653e;color:#fff}.cg-primary:disabled,.cg-secondary:disabled{opacity:.55;cursor:not-allowed}.cg-form,.cg-workspace{display:grid;gap:12px;background:#fafcfb}.cg-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.cg-form label,.cg-grid label,.cg-workspace label{display:grid;gap:5px;color:#506054;font-size:11px;font-weight:700}.cg-form input,.cg-form textarea,.cg-form select,.cg-workspace input,.cg-workspace textarea,.cg-workspace select{box-sizing:border-box;width:100%;border:1px solid #d8e1da;border-radius:7px;background:#fff;padding:9px;font:inherit;font-size:12px;color:#27372c}.cg-form textarea,.cg-workspace textarea{min-height:78px;resize:vertical}.cg-upload{border:1px dashed #b6cbbb;border-radius:10px;padding:13px;background:#fff}.cg-upload-heading,.cg-upload-heading>div{display:flex;align-items:center;justify-content:space-between;gap:10px}.cg-upload-heading>div{justify-content:flex-start;color:#287348}.cg-upload-heading span,.cg-upload-heading small{display:block}.cg-upload-heading small{font-size:10px;color:#718075;margin-top:3px}.cg-file-button{position:relative;overflow:hidden}.cg-file-button input{position:absolute;inset:0;opacity:0;cursor:pointer}.cg-file-list{display:grid;gap:6px;margin-top:12px}.cg-file-row,.cg-draft-row{display:flex;align-items:center;gap:9px;border:1px solid #e7ece8;border-radius:8px;padding:8px;background:#fff}.cg-file-row>span,.cg-draft-row>span{flex:1;min-width:0}.cg-file-row b,.cg-file-row small,.cg-draft-row b,.cg-draft-row small{display:block;overflow-wrap:anywhere}.cg-file-row small,.cg-draft-row small{color:#77827a;font-size:10px;margin-top:3px}.cg-file-row button{border:0;background:transparent;color:#4f6c56;padding:5px;cursor:pointer}.cg-draft-row{width:100%;text-align:left;cursor:pointer;margin-top:7px;color:#34433a}.cg-draft-row em{font-size:10px;color:#607166;font-style:normal;text-transform:capitalize}.cg-footer,.cg-actions{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}.cg-muted{color:#748078;font-size:11px}.cg-progress{text-align:center;padding:35px 12px}.cg-progress h3{margin:12px 0 6px}.cg-progress p{color:#6b786d;font-size:12px}.cg-progress .cg-actions{justify-content:center;margin-top:15px}.cg-spin{animation:cg-spin 1.1s linear infinite}@keyframes cg-spin{to{transform:rotate(360deg)}}.cg-step-count{white-space:nowrap;color:#287348;background:#eaf5ed;border-radius:20px;padding:5px 9px;font-size:10px;font-weight:800}.cg-source-list{border:1px solid #e4eae5;border-radius:9px;padding:12px;background:#fff}.cg-source-list>h4{margin:0 0 8px;font-size:13px}.cg-page{border-top:1px solid #edf1ee;padding:8px 0}.cg-page summary{display:flex;justify-content:space-between;gap:8px;cursor:pointer;font-size:11px}.cg-page summary em{font-style:normal;color:#287348}.cg-page.needs-review summary em,.cg-warning-text{color:#9a6b0e}.cg-page textarea{margin-top:7px}.cg-page-actions{display:flex;gap:8px;margin-top:8px}.cg-stored-sources{display:grid;gap:6px;margin-top:10px}.cg-stored-sources>div,.cg-stored-source-row{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:10px;color:#657369}.cg-stored-sources button,.cg-remove{border:0;background:transparent;color:#a1483b;cursor:pointer;font:inherit}.cg-chapters,.cg-review-list{display:grid;gap:10px}.cg-chapter,.cg-review-card{border:1px solid #e0e8e2;border-radius:10px;background:#fff;padding:13px}.cg-chapter.excluded{opacity:.65}.cg-chapter-heading,.cg-card-title{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;margin-bottom:10px}.cg-card-title span{font-size:10px;color:#6b786d}.cg-card-title h4{margin:3px 0;font-size:14px}.cg-toggle{display:flex!important;align-items:center;gap:6px!important}.cg-toggle input{width:auto}.cg-remove{display:inline-flex;align-items:center;gap:5px;margin-top:8px}.cg-metadata{border:1px solid #e4eae5;background:#fff;border-radius:9px;padding:12px}.cg-suggestion{border:0;background:transparent;padding:2px 0;text-align:left;color:#17653e;font-size:10px;cursor:pointer}.cg-references{display:flex;flex-wrap:wrap;align-items:center;gap:6px;border-top:1px solid #eef1ef;padding-top:8px;font-size:10px;color:#69766d}.cg-references button{border:0;background:#edf5ee;color:#25623b;border-radius:12px;padding:5px 7px;cursor:pointer;font:inherit}.score-grid{max-width:400px}.cg-publish-note{display:flex;align-items:center;gap:6px}.cg-publish-note svg,.cg-success-icon{color:#277345}.cg-stored-source-row{justify-content:center;margin:8px 0}.cg-preview-backdrop{position:fixed;inset:0;background:#15251dcc;z-index:1000;display:grid;place-items:center;padding:20px}.cg-preview-dialog{background:#fff;border-radius:12px;width:min(1100px,96vw);height:min(820px,92vh);display:grid;grid-template-rows:auto 1fr;overflow:hidden}.cg-preview-dialog>div{display:flex;align-items:center;justify-content:space-between;padding:8px 12px;border-bottom:1px solid #e3eae4}.cg-preview-dialog iframe{width:100%;height:100%;border:0}.cg-success-icon{margin:5px auto}
.cg-taxonomy-field{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:end;gap:6px}.cg-taxonomy-manage{display:inline-flex;align-items:center;gap:4px;border:0;background:transparent;color:#315d3d;padding:7px 2px;cursor:pointer;font:inherit;font-size:10px;font-weight:700}.cg-taxonomy-manage:hover{text-decoration:underline;text-underline-offset:3px}.cg-taxonomy-field :focus-visible{outline:3px solid #8fc39b;outline-offset:2px}.cg-taxonomy-control{display:grid;align-content:start;gap:4px}
@media(max-width:720px){.cg-panel{padding:14px}.cg-grid{grid-template-columns:1fr}.cg-header h2{font-size:18px}.cg-page-actions{flex-wrap:wrap}.cg-step-heading,.cg-section-heading{align-items:flex-start}.cg-card-title{flex-direction:column}.cg-footer{align-items:stretch}.cg-footer>button{width:100%}.cg-file-row{gap:4px}.cg-preview-backdrop{padding:8px}.cg-preview-dialog{width:100%;height:95vh}}
`;
