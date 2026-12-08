import { useEffect, useRef, useState } from 'react';
import {
  FileText, Video, Image as ImageIcon, Link as LinkIcon,
  ChevronRight, ClipboardList, AlertCircle, Bot, Send, Sparkles, RotateCcw,
  ChevronDown,
} from 'lucide-react';
import { secureFetch } from '../../auth/authApi';

const formatBytes = (bytes) => {
  if (!bytes) return '';
  const u = ['B', 'KB', 'MB', 'GB'];
  let i = 0, n = bytes;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(1)} ${u[i]}`;
};

const formatDate = (d) => (d ? new Date(d).toLocaleDateString() : '—');
const totalPoints = (qs) => (qs || []).reduce((s, q) => s + (Number(q.points) || 0), 0);

const assignmentsForTopics = (topics) => (
  topics.flatMap((topic) => topic.assignments || [])
);

const calculateTopicPercent = (topics, assignments = []) => {
  const progressValues = [];
  topics.forEach((topic) => {
    const savedProgress = new Map((topic.progress || []).map((item) => (
      [`${item.resourceType}:${item.resourceKey}`, Number(item.percent) || 0]
    )));
    const addResource = (resourceType, resourceKey) => {
      const percent = Number(savedProgress.get(`${resourceType}:${resourceKey}`));
      progressValues.push(Number.isFinite(percent) ? Math.min(100, Math.max(0, percent)) : 0);
    };

    (topic.materials || []).forEach((material) => {
      if (['document', 'image', 'video', 'link'].includes(material.kind)) {
        addResource(material.kind, String(material._id));
      }
      if (material.aiSummary) addResource('summary', String(material._id));
      if (material.transcript) addResource('transcript', String(material._id));
      (material.flashcards || []).forEach((_, index) => {
        addResource('flashcards', `${material._id}:${index}`);
      });
    });
  });
  assignments.forEach((assignment) => {
    progressValues.push(assignment.mySubmission ? 100 : 0);
  });
  if (!progressValues.length) return 0;
  return Math.round(progressValues.reduce((sum, value) => sum + value, 0) / progressValues.length);
};

export default function StudentMaterialsTab({ data, loading, onSubmitAssignment }) {
  const [selectedCS, setSelectedCS] = useState('');
  const [expanded, setExpanded] = useState({});
  const subjectIds = (data?.classSubjects || []).map((cs) => String(cs.classSubjectId));
  const activeCS = selectedCS && subjectIds.includes(selectedCS) ? selectedCS : subjectIds[0] || '';

  const toggle = (id) => setExpanded((e) => ({ ...e, [id]: !e[id] }));

  if (loading || !data) {
    return (
      <div className="smt-wrap">
        <style>{smtCSS}</style>
        <div className="smt-loading">
          <div className="smt-spinner" />
          <p>Loading materials…</p>
        </div>
      </div>
    );
  }

  if (!data.classSubjects?.length) {
    return (
      <div className="smt-wrap">
        <style>{smtCSS}</style>
        <div className="smt-empty-card">
          <AlertCircle size={40} />
          <h4>No subjects enrolled</h4>
          <p>Once you're enrolled in subjects, materials and assignments will appear here.</p>
        </div>
      </div>
    );
  }

  const visibleTopics = (data.topics || []).filter((t) => String(t.classSubjectId) === activeCS);
  const activeSubject = data.classSubjects.find((cs) => String(cs.classSubjectId) === activeCS);

  return (
    <div className="smt-wrap">
      <style>{smtCSS}</style>

      <div className="smt-subjects" role="tablist">
        {data.classSubjects.map((cs) => {
          const active = String(cs.classSubjectId) === activeCS;
          return (
            <button
              key={cs.classSubjectId}
              role="tab"
              aria-selected={active}
              className={`smt-subject-pill ${active ? 'active' : ''}`}
              onClick={() => setSelectedCS(String(cs.classSubjectId))}
            >
              <span className="smt-subject-name">{cs.subjectName}</span>
              {cs.subjectCode && <span className="smt-subject-code">{cs.subjectCode}</span>}
              <span className="smt-subject-count">{cs.topicCount}</span>
            </button>
          );
        })}
      </div>

      {visibleTopics.length === 0 ? (
        <div className="smt-empty-card">
          <ClipboardList size={40} />
          <h4>No topics yet</h4>
          <p>{activeSubject?.subjectName || 'This subject'} has no published topics yet. Check back later.</p>
        </div>
      ) : (
        <div className="smt-topic-list">
          {(() => {
            const chapters = visibleTopics.filter((topic) => topic.kind === 'chapter');
            const subtopics = visibleTopics.filter((topic) => topic.kind === 'subtopic');
            const legacy = visibleTopics.filter((topic) => !topic.kind);
            if (chapters.length === 0 && subtopics.length === 0) {
              return legacy.map((topic) => (
                <LearningTopicCard
                  key={topic._id}
                  topic={topic}
                  expanded={!!expanded[topic._id]}
                  onToggle={() => toggle(topic._id)}
                  onSubmitAssignment={onSubmitAssignment}
                />
              ));
            }
            return chapters.map((chapter) => {
              const chapterSubtopics = subtopics.filter((topic) => String(topic.parentTopicId) === String(chapter._id));
              const isOpen = !!expanded[chapter._id];
              const chapterPercent = calculateTopicPercent(
                [...chapterSubtopics, chapter],
                assignmentsForTopics([...chapterSubtopics, chapter])
              );
              return (
                <div key={chapter._id} className="smt-topic smt-chapter">
                  <button
                    className="smt-topic-head"
                    aria-expanded={isOpen}
                    onClick={() => toggle(chapter._id)}
                  >
                    <span className={`smt-chevron ${isOpen ? 'open' : ''}`}>
                      {isOpen ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                    </span>
                    <div className="smt-topic-title">
                      <h3>{chapter.title}</h3>
                      {chapter.description && <span className="smt-topic-meta">{chapter.description}</span>}
                    </div>
                    <span className="smt-topic-progress" aria-label={`${chapterPercent}% complete`}>
                      {chapterPercent}% complete
                    </span>
                  </button>
                  {isOpen && (
                    <div className="smt-topic-body">
                      {chapterSubtopics.length === 0 ? (
                        <p className="smt-topic-empty">No subtopics have been added to this chapter.</p>
                      ) : chapterSubtopics.map((topic) => (
                        <LearningTopicCard
                          key={topic._id}
                          topic={topic}
                          expanded={!!expanded[topic._id]}
                          onToggle={() => toggle(topic._id)}
                          onSubmitAssignment={onSubmitAssignment}
                          nested
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            });
          })()}
        </div>
      )}
    </div>
  );
}

function Flashcard({ card, onFlipped }) {
  const [showAnswer, setShowAnswer] = useState(false);
  return (
    <button
      type="button"
      className="smt-flashcard"
      onClick={() => {
        const nextShowAnswer = !showAnswer;
        setShowAnswer(nextShowAnswer);
        if (nextShowAnswer) onFlipped?.();
      }}
      aria-label={showAnswer ? 'Show flashcard question' : 'Show flashcard answer'}
    >
      <small>{card.materialTitle} · {showAnswer ? 'ANSWER' : 'QUESTION'}</small>
      <span>{showAnswer ? card.answer : card.question}</span>
    </button>
  );
}

function LearningTopicCard({ topic, expanded, onToggle, onSubmitAssignment, nested = false }) {
  const [activeTab, setActiveTab] = useState('documents');
  const materials = topic.materials || [];
  const assignments = topic.assignments || [];
  const docs = materials.filter((material) => material.kind === 'document');
  const images = materials.filter((material) => material.kind === 'image');
  const videos = materials.filter((material) => material.kind === 'video');
  const flashcards = materials.flatMap((material) => (
    (material.flashcards || []).map((card, index) => ({
      ...card,
      materialTitle: material.title,
      materialId: String(material._id),
      cardIndex: index,
    }))
  ));
  const mnemonics = materials.flatMap((material) => material.aiMnemonics || []);
  const summaries = materials.filter((material) => material.aiSummary).map((material) => ({
    title: material.title,
    summary: material.aiSummary,
    materialId: String(material._id),
  }));

  const [progressError, setProgressError] = useState('');
  const ownPercent = calculateTopicPercent([topic], assignments);

  const saveProgress = async ({
    resourceType,
    resourceKey,
    materialId = null,
    percent = 100,
    completed = true,
  }) => {
    try {
      const response = await secureFetch('/api/student-materials/progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          topicId: topic._id,
          materialId,
          resourceType,
          resourceKey,
          percent,
          completed,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.message || 'Learning progress could not be saved.');
      setProgressError('');
    } catch (error) {
      setProgressError(error.message || 'Learning progress could not be saved.');
    }
  };

  const selectTab = (tab) => {
    setActiveTab(tab);
    if (tab === 'study') {
      summaries.forEach((summary) => {
        void saveProgress({
          resourceType: 'summary',
          resourceKey: summary.materialId,
          materialId: summary.materialId,
        });
      });
    }
  };

  return (
    <div className={`smt-topic ${nested ? 'smt-subtopic' : ''}`}>
      <button
        className="smt-topic-head"
        aria-expanded={expanded}
        onClick={onToggle}
      >
        <span className={`smt-chevron ${expanded ? 'open' : ''}`}>
          {expanded ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
        </span>
        <div className="smt-topic-title">
          <h3>{topic.title}</h3>
          {topic.description && <span className="smt-topic-meta">{topic.description}</span>}
          {topic.learningObjective && <span className="smt-topic-meta">Learning goal: {topic.learningObjective}</span>}
        </div>
        <span className="smt-topic-progress" aria-label={`${ownPercent}% complete`}>
          {ownPercent}% complete
        </span>
      </button>
      {expanded && (
        <div className="smt-topic-body">
          <nav className="smt-learning-tabs" aria-label={`Learning tools for ${topic.title}`}>
            {[
              ['documents', 'PDFs and text', FileText],
              ['images', 'Images', ImageIcon],
              ['videos', 'Videos', Video],
              ['flashcards', 'Flashcards', Sparkles],
              ['study', 'Summary and mnemonics', Bot],
              ['assignments', 'Assignments', ClipboardList],
            ].map(([tab, label, Icon]) => (
              <button
                key={tab}
                type="button"
                className={activeTab === tab ? 'active' : ''}
                aria-selected={activeTab === tab}
                onClick={() => selectTab(tab)}
              >
                <Icon size={14} /> {label}
              </button>
            ))}
          </nav>
            {progressError && <p className="smt-progress-error" role="status">{progressError}</p>}

          {activeTab === 'documents' && (
            <div className="smt-section-body">
              {docs.length ? docs.map((material) => (
                <MaterialRow
                  key={material._id}
                  material={material}
                  onOpened={() => saveProgress({
                    resourceType: 'document',
                    resourceKey: material._id,
                    materialId: material._id,
                  })}
                />
              )) : <p className="smt-topic-empty">No PDF or typed-word resources are published for this subtopic.</p>}
            </div>
          )}

          {activeTab === 'images' && (
            <div className="smt-section-body">
              {images.length ? images.map((material) => (
                <MaterialRow
                  key={material._id}
                  material={material}
                  onOpened={() => saveProgress({
                    resourceType: 'image',
                    resourceKey: material._id,
                    materialId: material._id,
                  })}
                />
              )) : <p className="smt-topic-empty">No images are published for this subtopic.</p>}
            </div>
          )}

          {activeTab === 'videos' && (
            <div className="smt-video-grid">
              {videos.length ? videos.map((material) => (
                <div className="smt-video-card" key={material._id}>
                  <SecureVideo
                    material={material}
                    onProgress={(percent, positionSeconds) => saveProgress({
                      resourceType: 'video',
                      resourceKey: material._id,
                      materialId: material._id,
                      percent,
                      completed: percent >= 90,
                      positionSeconds,
                    })}
                  />
                  <div className="smt-video-meta"><b>{material.title}</b></div>
                  {material.transcript && (
                    <details
                      className="smt-transcript"
                      onToggle={(event) => {
                        if (event.currentTarget.open) {
                          void saveProgress({
                            resourceType: 'transcript',
                            resourceKey: String(material._id),
                            materialId: material._id,
                          });
                        }
                      }}
                    >
                      <summary>Video transcript</summary>
                      <p>{material.transcript}</p>
                    </details>
                  )}
                </div>
              )) : <p className="smt-topic-empty">No videos are published for this subtopic.</p>}
            </div>
          )}

          {activeTab === 'flashcards' && (
            <div className="smt-study-grid">
              {flashcards.length ? flashcards.map((card, index) => (
                <Flashcard
                  key={`${card.materialId}-${index}`}
                  card={card}
                  onFlipped={() => saveProgress({
                    resourceType: 'flashcards',
                    resourceKey: `${card.materialId}:${card.cardIndex}`,
                    materialId: card.materialId,
                  })}
                />
              )) : <p className="smt-topic-empty">Prepare AI indexing for a PDF, text, image, or video to generate flashcards.</p>}
            </div>
          )}

          {activeTab === 'study' && (
            <div className="smt-study-grid">
              {summaries.length ? summaries.map((item) => (
                <article className="smt-study-card" key={item.title}>
                  <strong>{item.title}</strong>
                  <p>{item.summary}</p>
                </article>
              )) : <p className="smt-topic-empty">No AI summary is available yet.</p>}
              {mnemonics.length > 0 && (
                <article className="smt-study-card">
                  <strong>Mnemonics</strong>
                  <ul>{mnemonics.map((item, index) => <li key={`${item}-${index}`}>{item}</li>)}</ul>
                </article>
              )}
            </div>
          )}

          {activeTab === 'assignments' && (
            <div className="smt-section-body">
              {assignments.length ? assignments.map((assignment) => {
                const submitted = assignment.mySubmission;
                const isGraded = submitted?.status === 'graded';
                const pts = totalPoints(assignment.questions);
                return (
                  <div className="smt-row assignment" key={assignment._id}>
                    <div className="smt-row-icon kind-assignment"><ClipboardList size={16} /></div>
                    <div className="smt-row-main">
                      <b>{assignment.title}</b>
                      <span>
                        {assignment.dueDate ? `Due ${formatDate(assignment.dueDate)} · ` : ''}
                        Max {assignment.maxScore}
                        {assignment.questions?.length > 0 ? ` · ${assignment.questions.length} question${assignment.questions.length === 1 ? '' : 's'} · ${pts} pt${pts === 1 ? '' : 's'}` : ''}
                      </span>
                    </div>
                    <div className="smt-row-action">
                      {submitted ? (
                        <span className={`smt-status ${isGraded ? 'graded' : 'submitted'}`}>
                          {isGraded ? `Graded ${submitted.score}/${assignment.maxScore}` : 'Submitted'}
                        </span>
                      ) : (
                        <button className="smt-btn primary small" onClick={() => onSubmitAssignment(assignment)}>
                          Submit
                        </button>
                      )}
                    </div>
                  </div>
                );
              }) : <p className="smt-topic-empty">No assignments are published for this subtopic.</p>}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function MaterialRow({ material, onOpened }) {
  const Icon = material.kind === 'image' ? ImageIcon
    : material.kind === 'link' ? LinkIcon
    : material.kind === 'video' ? Video
    : FileText;
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState(material.fileAccessError || '');
  const openMaterial = async (event) => {
    if (material.kind === 'link') return;
    event.preventDefault();
    if (opening) return;
    setOpening(true);
    setError('');
    try {
      const response = await secureFetch(material.fileUrl);
      if (!response.ok) throw new Error('You are not authorized to access this course file.');
      if (onOpened) await onOpened();
      const objectUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = String(material.fileName || material.title || 'course-material').replace(/[\\/:*?"<>|]/g, '_');
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
    } catch (openError) {
      setError(openError.message || 'Unable to open course file.');
    } finally {
      setOpening(false);
    }
  };
  if (material.kind === 'link') {
    return (
      <a
        className="smt-row material"
        href={material.externalUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={() => onOpened?.()}
      >
        <div className={`smt-row-icon kind-${material.kind}`}><Icon size={16} /></div>
        <div className="smt-row-main"><b>{material.title}</b><span>link</span></div>
        <span className="smt-row-open">Open →</span>
      </a>
    );
  }
  if (!material.fileUrl) {
    return (
      <div className="smt-row material" role="status">
        <div className={`smt-row-icon kind-${material.kind}`}><Icon size={16} /></div>
        <div className="smt-row-main"><b>{material.title}</b><span>{error || 'Course file is unavailable.'}</span></div>
      </div>
    );
  }
  return (
    <div className="smt-study-resource">
      <a className="smt-row material" href="#" onClick={openMaterial} aria-disabled={opening}>
        <div className={`smt-row-icon kind-${material.kind}`}><Icon size={16} /></div>
        <div className="smt-row-main">
          <b>{material.title}</b>
          <span>
            {material.kind}
            {error ? ` · ${error}` : ''}
            {material.fileName ? ` · ${material.fileName}` : ''}
            {material.fileSize ? ` · ${formatBytes(material.fileSize)}` : ''}
          </span>
        </div>
        <span className="smt-row-open">{opening ? 'Loading…' : 'Download →'}</span>
      </a>
      <FileStudyAssistant material={material} />
    </div>
  );
}

function FileStudyAssistant({ material }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [cardIndex, setCardIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);
  const flashcards = material.flashcards || [];
  const card = flashcards[cardIndex];
  const ready = material.ragStatus === 'ready';

  const send = async (event) => {
    event.preventDefault();
    const message = draft.trim();
    if (!message || sending || !ready) return;
    const history = messages.slice(-6).map(({ role, content }) => ({ role, content }));
    setMessages((current) => [...current, { role: 'user', content: message }]);
    setDraft('');
    setError('');
    setSending(true);
    try {
      const response = await secureFetch(`/api/ai/materials/${encodeURIComponent(material._id)}/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, history }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.message || 'The file assistant is unavailable.');
      setMessages((current) => [...current, {
        role: 'assistant',
        content: data.answer,
        citations: data.citations || [],
      }]);
    } catch (requestError) {
      setError(requestError.message || 'Unable to send your question.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="smt-file-ai">
      <button
        className="smt-file-ai-toggle"
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        disabled={!ready}
      >
        <Bot size={14} />
        {ready ? 'AI study guide' : material.ragStatus === 'indexing' ? 'Preparing AI guide…' : 'AI guide unavailable'}
      </button>
      {!ready && material.ragError && <span className="smt-file-ai-status" role="status">{material.ragError}</span>}
      {open && ready && (
        <div className="smt-file-ai-panel">
          <div className="smt-file-ai-summary">
            <strong><Sparkles size={14} /> Brief summary</strong>
            <p>{material.aiSummary || 'No summary is available for this file.'}</p>
          </div>
          {flashcards.length > 0 && (
            <div className="smt-flashcards">
              <div className="smt-flashcards-heading">
                <strong>Flashcards</strong>
                <span>{cardIndex + 1} / {flashcards.length}</span>
              </div>
              <button
                type="button"
                className="smt-flashcard"
                onClick={() => setShowAnswer((value) => !value)}
                aria-label={showAnswer ? 'Show flashcard question' : 'Show flashcard answer'}
              >
                <small>{showAnswer ? 'ANSWER' : 'QUESTION'} · click to flip</small>
                <span>{showAnswer ? card.answer : card.question}</span>
              </button>
              <div className="smt-flashcard-controls">
                <button type="button" onClick={() => { setCardIndex((cardIndex + flashcards.length - 1) % flashcards.length); setShowAnswer(false); }}>
                  Previous
                </button>
                <button type="button" onClick={() => { setCardIndex((cardIndex + 1) % flashcards.length); setShowAnswer(false); }}>
                  Next <RotateCcw size={12} />
                </button>
              </div>
            </div>
          )}
          <div className="smt-file-ai-chat">
            <strong>Ask about this file</strong>
            <div className="smt-file-ai-messages" aria-live="polite">
              {messages.map((item, index) => (
                <p className={`smt-file-ai-message ${item.role}`} key={`${item.role}-${index}`}>
                  <b>{item.role === 'user' ? 'You' : 'AI'}:</b> {item.content}
                  {item.citations?.length > 0 && <small>{item.citations.map((citation) => citation.page ? `p. ${citation.page}` : 'File content').join(' · ')}</small>}
                </p>
              ))}
              {!messages.length && <span>Answers use only this course file.</span>}
            </div>
            {error && <p className="smt-file-ai-error" role="alert">{error}</p>}
            <form onSubmit={send}>
              <input
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                maxLength={2000}
                placeholder="Ask a question about this file…"
                aria-label={`Ask about ${material.title}`}
                disabled={sending}
              />
              <button type="submit" disabled={sending || !draft.trim()} aria-label="Send question"><Send size={14} /></button>
            </form>
            {sending && <small className="smt-file-ai-pending">Searching this file…</small>}
          </div>
        </div>
      )}
    </div>
  );
}

function SecureVideo({ material, onProgress }) {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(material.fileAccessError || '');
  const lastProgress = useRef({ seconds: 0, percent: -1 });
  useEffect(() => {
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [url]);
  const loadVideo = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await secureFetch(material.fileUrl);
      if (!response.ok) throw new Error('You are not authorized to access this course file.');
      setUrl(URL.createObjectURL(await response.blob()));
    } catch (loadError) {
      setError(loadError.message || 'Unable to load course video.');
    } finally {
      setLoading(false);
    }
  };
  if (error) return <p role="alert">{error}</p>;
  if (!material.fileUrl) return <p role="status">Course video is unavailable.</p>;
  if (!url) return <button type="button" onClick={loadVideo} disabled={loading}>{loading ? 'Loading protected video…' : 'Load video'}</button>;
  const reportVideoProgress = (event) => {
    const video = event.currentTarget;
    if (!video.duration || !Number.isFinite(video.duration)) return;
    const percent = Math.min(100, Math.round((video.currentTime / video.duration) * 100));
    if (
      percent < 100
      && percent < lastProgress.current.percent + 5
      && video.currentTime - lastProgress.current.seconds < 10
    ) return;
    lastProgress.current = { seconds: video.currentTime, percent };
    onProgress?.(percent, Math.round(video.currentTime));
  };
  return (
    <video
      src={url}
      controls
      preload="metadata"
      playsInline
      onTimeUpdate={reportVideoProgress}
      onEnded={(event) => {
        const video = event.currentTarget;
        onProgress?.(100, Math.round(video.duration || video.currentTime));
      }}
    />
  );
}

const smtCSS = `
  .smt-wrap {
    --smt-text: #0f172a;
    --smt-muted: #64748b;
    --smt-border: #e2e8f0;
    --smt-surface: #ffffff;
    --smt-bg: #f8fafc;
    --smt-primary: #2563eb;
    --smt-primary-hover: #1d4ed8;
    padding: 16px 18px 18px;
    display: flex;
    flex-direction: column;
    gap: 16px;
    color: var(--smt-text);
    font-family: Inter, system-ui, sans-serif;
  }
  html.dark-theme .smt-wrap {
    --smt-text: #f8fafc;
    --smt-muted: #94a3b8;
    --smt-border: #334155;
    --smt-surface: #1e293b;
    --smt-bg: #0f172a;
  }

  /* Subject pills */
  .smt-subjects { display: flex; gap: 8px; flex-wrap: wrap; }
  .smt-subject-pill {
    display: inline-flex; align-items: center; gap: 8px;
    padding: 9px 14px; border-radius: 999px;
    background: var(--smt-surface); border: 1px solid var(--smt-border);
    color: var(--smt-text); font-size: 13px; font-weight: 600;
    cursor: pointer; transition: all 0.15s; font-family: inherit;
  }
  .smt-subject-pill:hover { border-color: var(--smt-primary); }
  .smt-subject-pill.active { background: var(--smt-primary); color: #fff; border-color: var(--smt-primary); }
  .smt-subject-name { font-weight: 700; }
  .smt-subject-code {
    font-size: 10px; font-weight: 700; padding: 2px 6px; border-radius: 4px;
    background: var(--smt-bg); color: var(--smt-muted);
    border: 1px solid var(--smt-border);
    text-transform: uppercase; letter-spacing: 0.04em;
  }
  .smt-subject-count {
    font-size: 10px; font-weight: 800; padding: 2px 7px; border-radius: 999px;
    background: var(--smt-bg); color: var(--smt-muted);
    border: 1px solid var(--smt-border);
  }
  .smt-subject-pill.active .smt-subject-code,
  .smt-subject-pill.active .smt-subject-count {
    background: rgba(255, 255, 255, 0.18);
    color: rgba(255, 255, 255, 0.9);
    border-color: transparent;
  }

  /* Topic accordion */
  .smt-topic-list { display: flex; flex-direction: column; gap: 12px; }
  .smt-topic {
    background: var(--smt-surface); border: 1px solid var(--smt-border);
    border-radius: 14px; overflow: hidden;
  }
  .smt-topic-head {
    display: flex; align-items: center; gap: 12px;
    width: 100%; text-align: left; padding: 14px 16px;
    background: transparent; border: 0; cursor: pointer;
    color: var(--smt-text); font-family: inherit;
    transition: background 0.1s;
  }
  .smt-topic-head:hover { background: var(--smt-bg); }
  .smt-chevron {
    color: var(--smt-muted); display: grid; place-items: center;
    transition: transform 0.15s; flex-shrink: 0;
  }
  .smt-chevron.open { transform: rotate(90deg); }
  .smt-topic-title { flex: 1; min-width: 0; }
  .smt-topic-title h3 {
    margin: 0; font-size: 15px; font-weight: 700; color: var(--smt-text);
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .smt-topic-meta { display: block; margin-top: 2px; font-size: 11px; color: var(--smt-muted); }
  .smt-topic-count {
    font-size: 11px; font-weight: 800; padding: 3px 8px; border-radius: 999px;
    background: var(--smt-bg); color: var(--smt-muted);
    border: 1px solid var(--smt-border); flex-shrink: 0;
  }
  .smt-topic-body { padding: 4px 16px 16px; border-top: 1px solid var(--smt-border); background: var(--smt-bg); }
  .smt-topic-desc {
    margin: 12px 0; font-size: 13px; color: var(--smt-muted);
    line-height: 1.6; white-space: pre-wrap;
  }
  .smt-topic-empty { margin: 12px 0 0; font-size: 12px; color: var(--smt-muted); font-style: italic; }

  /* Sections */
  .smt-section { margin-top: 14px; }
  .smt-section:first-of-type { margin-top: 8px; }
  .smt-section-head { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
  .smt-section-icon { width: 24px; height: 24px; border-radius: 6px; display: grid; place-items: center; }
  .smt-section-icon.green { background: #dcfce7; color: #15803d; }
  .smt-section-icon.red { background: #fee2e2; color: #b91c1c; }
  .smt-section-icon.indigo { background: #e0e7ff; color: #4338ca; }
  .smt-section-icon.blue { background: #dbeafe; color: #1d4ed8; }
  .smt-section-icon.amber { background: #fef3c7; color: #92400e; }
  html.dark-theme .smt-section-icon.green { background: #064e3b; color: #34d399; }
  html.dark-theme .smt-section-icon.red { background: #7f1d1d; color: #fca5a5; }
  html.dark-theme .smt-section-icon.indigo { background: #312e81; color: #a5b4fc; }
  html.dark-theme .smt-section-icon.blue { background: #1e3a8a; color: #93c5fd; }
  html.dark-theme .smt-section-icon.amber { background: #78350f; color: #fbbf24; }
  .smt-section-title {
    font-size: 11px; font-weight: 800; text-transform: uppercase;
    letter-spacing: 0.06em; color: var(--smt-muted);
  }
  .smt-section-count {
    font-size: 10px; font-weight: 800; padding: 1px 6px; border-radius: 999px;
    background: var(--smt-surface); color: var(--smt-muted);
    border: 1px solid var(--smt-border);
  }
  .smt-section-body { display: flex; flex-direction: column; gap: 6px; }

  /* Rows */
  .smt-row {
    display: flex; align-items: center; gap: 10px; padding: 10px 12px;
    background: var(--smt-surface); border: 1px solid var(--smt-border);
    border-radius: 10px; text-decoration: none; color: inherit;
    transition: background 0.1s, border-color 0.1s;
  }
  .smt-row:hover { background: #f1f5f9; border-color: #cbd5e1; }
  html.dark-theme .smt-row:hover { background: #0f172a; border-color: #475569; }
  .smt-row.assignment { background: #fffbeb; border-color: #fde68a; }
  html.dark-theme .smt-row.assignment { background: #422006; border-color: #78350f; }
  .smt-row-icon { width: 34px; height: 34px; border-radius: 9px; display: grid; place-items: center; flex-shrink: 0; }
  .smt-row-icon.kind-document { background: #dcfce7; color: #15803d; }
  .smt-row-icon.kind-image { background: #e0e7ff; color: #4338ca; }
  .smt-row-icon.kind-link { background: #dbeafe; color: #1d4ed8; }
  .smt-row-icon.kind-assignment { background: #fef3c7; color: #92400e; }
  html.dark-theme .smt-row-icon.kind-document { background: #064e3b; color: #34d399; }
  html.dark-theme .smt-row-icon.kind-image { background: #312e81; color: #a5b4fc; }
  html.dark-theme .smt-row-icon.kind-link { background: #1e3a8a; color: #93c5fd; }
  html.dark-theme .smt-row-icon.kind-assignment { background: #78350f; color: #fbbf24; }
  .smt-row-main { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .smt-row-main b {
    font-size: 13px; color: var(--smt-text);
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .smt-row-main span {
    font-size: 11px; color: var(--smt-muted);
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .smt-row-open { font-size: 11px; font-weight: 700; color: var(--smt-primary); flex-shrink: 0; }
  .smt-row-action { flex-shrink: 0; }

  /* Status pills */
  .smt-status {
    display: inline-block; font-size: 10px; font-weight: 800;
    text-transform: uppercase; letter-spacing: 0.04em;
    padding: 3px 9px; border-radius: 999px; white-space: nowrap;
  }
  .smt-status.submitted { background: #fef3c7; color: #92400e; }
  .smt-status.graded { background: #d1fae5; color: #065f46; }
  html.dark-theme .smt-status.submitted { background: #78350f; color: #fbbf24; }
  html.dark-theme .smt-status.graded { background: #064e3b; color: #34d399; }

  /* Buttons */
  .smt-btn {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 8px 12px; border-radius: 8px;
    font-size: 12px; font-weight: 700; cursor: pointer;
    border: 1px solid transparent; transition: 0.15s; font-family: inherit;
  }
  .smt-btn.small { padding: 6px 12px; }
  .smt-btn.primary { background: var(--smt-primary); color: #fff; }
  .smt-btn.primary:hover { background: var(--smt-primary-hover); }

  /* Video grid */
  .smt-video-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; }
  .smt-video-card {
    background: var(--smt-surface); border: 1px solid var(--smt-border);
    border-radius: 10px; overflow: hidden; display: flex; flex-direction: column;
  }
  .smt-video-card video {
    width: 100%; max-height: 200px; background: #000; object-fit: contain;
  }
  .smt-video-meta { padding: 8px 10px; display: flex; flex-direction: column; gap: 2px; }
  .smt-video-meta b {
    font-size: 12px; color: var(--smt-text);
    overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  }
  .smt-video-meta span { font-size: 10px; color: var(--smt-muted); }
  .smt-study-resource { display: grid; gap: 7px; }
  .smt-file-ai { display: grid; gap: 6px; padding: 0 2px; }
  .smt-file-ai-toggle { justify-self: start; display: inline-flex; align-items: center; gap: 6px; padding: 6px 9px; border: 1px solid #bfdbfe; border-radius: 999px; background: #eff6ff; color: #1d4ed8; font: inherit; font-size: 11px; font-weight: 750; cursor: pointer; }
  .smt-file-ai-toggle:disabled { color: #64748b; border-color: var(--smt-border); background: var(--smt-bg); cursor: not-allowed; }
  .smt-file-ai-status { color: #64748b; font-size: 11px; }
  .smt-file-ai-panel { display: grid; gap: 12px; padding: 13px; border: 1px solid #bfdbfe; border-radius: 12px; background: var(--smt-surface); }
  .smt-file-ai-summary { display: grid; gap: 6px; }
  .smt-file-ai-summary strong { display: inline-flex; align-items: center; gap: 6px; color: var(--smt-text); font-size: 12px; }
  .smt-file-ai-summary p { margin: 0; color: var(--smt-muted); font-size: 12px; line-height: 1.55; white-space: pre-wrap; }
  .smt-flashcards { display: grid; gap: 7px; }
  .smt-flashcards-heading, .smt-flashcard-controls { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .smt-flashcards-heading { color: var(--smt-text); font-size: 12px; }
  .smt-flashcards-heading span, .smt-flashcard small { color: var(--smt-muted); font-size: 10px; }
  .smt-flashcard { display: grid; gap: 7px; min-height: 85px; padding: 12px; border: 1px solid var(--smt-border); border-radius: 9px; background: var(--smt-bg); color: var(--smt-text); text-align: left; cursor: pointer; }
  .smt-flashcard span { font-size: 13px; line-height: 1.5; }
  .smt-flashcard-controls button { display: inline-flex; align-items: center; gap: 4px; padding: 5px 8px; border: 0; border-radius: 6px; background: var(--smt-bg); color: var(--smt-primary); font: inherit; font-size: 11px; font-weight: 700; cursor: pointer; }
  .smt-file-ai-chat { display: grid; gap: 7px; border-top: 1px solid var(--smt-border); padding-top: 10px; }
  .smt-file-ai-chat > strong { color: var(--smt-text); font-size: 12px; }
  .smt-file-ai-messages { display: grid; gap: 5px; max-height: 190px; overflow: auto; color: var(--smt-muted); font-size: 11px; }
  .smt-file-ai-message { margin: 0; padding: 7px 8px; border-radius: 7px; background: var(--smt-bg); color: var(--smt-text); line-height: 1.45; white-space: pre-wrap; }
  .smt-file-ai-message.user { background: #eff6ff; }
  .smt-file-ai-message small { display: block; margin-top: 4px; color: var(--smt-muted); }
  .smt-file-ai-chat form { display: flex; gap: 6px; }
  .smt-file-ai-chat input { flex: 1; min-width: 0; padding: 8px 9px; border: 1px solid var(--smt-border); border-radius: 7px; background: var(--smt-surface); color: var(--smt-text); font: inherit; font-size: 11px; }
  .smt-file-ai-chat form button { display: grid; place-items: center; width: 34px; border: 0; border-radius: 7px; background: var(--smt-primary); color: white; cursor: pointer; }
  .smt-file-ai-chat form button:disabled { opacity: .5; cursor: not-allowed; }
  .smt-file-ai-error { margin: 0; color: #b91c1c; font-size: 11px; }
  .smt-file-ai-pending { color: var(--smt-muted); font-size: 10px; }
  html.dark-theme .smt-file-ai-toggle { border-color: #1e3a8a; background: #172554; color: #bfdbfe; }
  html.dark-theme .smt-file-ai-message.user { background: #172554; }

  .smt-chapter { border-left: 3px solid #17815b; }
  .smt-subtopic { margin: 10px 0 0 12px; border-radius: 11px; box-shadow: 0 5px 18px rgba(20,91,67,.05); }
  .smt-topic-progress {
    flex-shrink: 0;
    min-width: 94px;
    text-align: right;
    color: #145b43;
    font-size: 11px;
    font-weight: 800;
  }
  .smt-progress-error {
    margin: 0 0 10px;
    color: #a33a32;
    font-size: 11px;
    line-height: 1.4;
  }
  .smt-learning-tabs {
    display: flex;
    gap: 6px;
    margin: 12px 0;
    overflow-x: auto;
    padding-bottom: 2px;
  }
  .smt-learning-tabs button {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex: 0 0 auto;
    min-height: 36px;
    padding: 8px 10px;
    border: 1px solid var(--smt-border);
    border-radius: 8px;
    background: var(--smt-surface);
    color: var(--smt-muted);
    font: inherit;
    font-size: 11px;
    font-weight: 750;
    cursor: pointer;
  }
  .smt-learning-tabs button.active {
    border-color: #145b43;
    background: #edf5f0;
    color: #145b43;
  }
  .smt-study-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .smt-study-card {
    min-width: 0;
    padding: 12px;
    border: 1px solid var(--smt-border);
    border-radius: 10px;
    background: var(--smt-surface);
  }
  .smt-study-card strong { color: var(--smt-text); font-size: 12px; }
  .smt-study-card p, .smt-study-card li { color: var(--smt-muted); font-size: 12px; line-height: 1.55; }
  .smt-study-card ul { margin: 8px 0 0; padding-left: 18px; }
  .smt-transcript {
    border-top: 1px solid var(--smt-border);
    padding: 8px 10px;
  }
  .smt-transcript summary { color: #145b43; font-size: 11px; font-weight: 800; cursor: pointer; }
  .smt-transcript p { max-height: 180px; overflow: auto; color: var(--smt-muted); font-size: 11px; line-height: 1.55; white-space: pre-wrap; }
  html.dark-theme .smt-learning-tabs button.active { background: #153628; color: #bce4d1; }

  /* Loading & empty states */
  .smt-loading {
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    padding: 60px 20px; gap: 12px; color: var(--smt-muted);
  }
  .smt-spinner {
    width: 32px; height: 32px;
    border: 3px solid var(--smt-border); border-top-color: var(--smt-primary);
    border-radius: 50%; animation: smtSpin 0.8s linear infinite;
  }
  @keyframes smtSpin { to { transform: rotate(360deg); } }
  .smt-empty-card {
    text-align: center; padding: 48px 24px;
    background: var(--smt-surface); border: 1px dashed var(--smt-border);
    border-radius: 16px; color: var(--smt-muted);
    display: flex; flex-direction: column; align-items: center; gap: 8px;
  }
  .smt-empty-card svg { color: var(--smt-primary); opacity: 0.6; }
  .smt-empty-card h4 { margin: 4px 0 0; color: var(--smt-text); font-size: 14px; font-weight: 700; }
  .smt-empty-card p { margin: 0; font-size: 12px; max-width: 340px; line-height: 1.5; }

  /* Responsive */
  @media (max-width: 640px) {
    .smt-wrap { padding: 12px 14px 14px; }
    .smt-video-grid { grid-template-columns: 1fr; }
    .smt-study-grid { grid-template-columns: 1fr; }
    .smt-subtopic { margin-left: 4px; }
    .smt-topic-progress { min-width: 76px; font-size: 10px; }
    .smt-topic-title h3 { font-size: 14px; }
    .smt-subject-pill { padding: 8px 12px; font-size: 12px; }
    .smt-row-main b { font-size: 12px; }
  }
`;