import { useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { CornerUpLeft, MessageCircle, MessagesSquare, Paperclip, Send, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import { BACKEND_URL, secureFetch } from '../auth/authApi';
import SafeguardingPanel from './SafeguardingPanel';
import './CommunicationsWorkspace.css';

const requestJson = async (url, options) => {
  const response = await secureFetch(url, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || `Request failed (${response.status}).`);
  return data;
};

const attachmentTypes = 'application/pdf,image/png,image/jpeg,image/webp,text/plain,text/markdown';
const contextLabel = (item) => {
  const stream = item.classStreamId?.name || '';
  const className = item.classStreamId?.classId?.name || '';
  return `${item.subjectId?.name || 'Subject'}${className || stream ? ` · ${className} ${stream}` : ''}`.trim();
};

function AttachmentButtons({ attachments = [], onOpen }) {
  if (!attachments.length) return null;
  return (
    <div className="communication-attachments">
      {attachments.map((file) => (
        <button type="button" key={file.fileKey} onClick={() => onOpen(file)}>
          <Paperclip size={13} />{file.fileName}
        </button>
      ))}
    </div>
  );
}

export default function CommunicationsWorkspace({ role, currentUserId, canMonitor = false }) {
  const [mode, setMode] = useState('discussions');
  const [contexts, setContexts] = useState([]);
  const [contextId, setContextId] = useState('');
  const [scopes, setScopes] = useState([]);
  const [scopesContextId, setScopesContextId] = useState('');
  const [scopeKey, setScopeKey] = useState('');
  const [posts, setPosts] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [conversationId, setConversationId] = useState('');
  const [messages, setMessages] = useState([]);
  const [replyTarget, setReplyTarget] = useState(null);
  const [teachers, setTeachers] = useState([]);
  const [teachersContextId, setTeachersContextId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [postText, setPostText] = useState('');
  const [replyDrafts, setReplyDrafts] = useState({});
  const [messageText, setMessageText] = useState('');
  const [postFiles, setPostFiles] = useState([]);
  const [messageFiles, setMessageFiles] = useState([]);
  const [loading, setLoading] = useState(role !== 'sch-admin');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const postFileRef = useRef(null);
  const messageFileRef = useRef(null);
  const messagesEndRef = useRef(null);

  const selectedContext = contexts.find((item) => String(item._id) === contextId);
  const selectedScope = scopesContextId === contextId
    ? scopes.find((item) => `${item.scopeType}:${item.scopeId}` === scopeKey)
    : null;
  const selectedConversation = conversations.find((item) => String(item._id) === conversationId);
  const currentTeachers = teachersContextId === contextId ? teachers : [];
  const currentTeacherId = currentTeachers.some((teacher) => String(teacher._id) === teacherId)
    ? teacherId
    : '';

  useEffect(() => {
    if (role === 'sch-admin') return undefined;
    let active = true;
    const loadContexts = async () => {
      setLoading(true);
      setError('');
      try {
        const [contextData, conversationData] = await Promise.all([
          requestJson('/api/communications/contexts'),
          requestJson('/api/communications/chat/conversations'),
        ]);
        if (!active) return;
        const nextContexts = contextData.contexts || [];
        setContexts(nextContexts);
        setContextId((current) => current && nextContexts.some((item) => String(item._id) === current)
          ? current
          : String(nextContexts[0]?._id || ''));
        const nextConversations = conversationData.conversations || [];
        setConversations(nextConversations);
        setConversationId((current) => current && nextConversations.some((item) => String(item._id) === current)
          ? current
          : '');
      } catch (loadError) {
        if (active) setError(loadError.message || 'Unable to load communications.');
      } finally {
        if (active) setLoading(false);
      }
    };
    void loadContexts();
    return () => { active = false; };
  }, [role]);

  useEffect(() => {
    if (!contextId) return undefined;
    let active = true;
    requestJson(`/api/communications/discussions?classSubjectId=${encodeURIComponent(contextId)}`)
      .then((data) => {
        if (!active) return;
        const nextScopes = data.scopes || [];
        setScopes(nextScopes);
        setScopesContextId(contextId);
        setScopeKey((current) => current && nextScopes.some((item) => `${item.scopeType}:${item.scopeId}` === current)
          ? current
          : `${nextScopes[0]?.scopeType || ''}:${nextScopes[0]?.scopeId || ''}`);
      })
      .catch((loadError) => { if (active) setError(loadError.message); });
    return () => { active = false; };
  }, [contextId]);

  useEffect(() => {
    if (mode !== 'discussions' || !selectedContext || !selectedScope) return;
    let active = true;
    const params = new URLSearchParams({
      classSubjectId: contextId,
      scopeType: selectedScope.scopeType,
      scopeId: selectedScope.scopeId,
    });
    requestJson(`/api/communications/posts?${params}`)
      .then((data) => { if (active) setPosts(data.posts || []); })
      .catch((loadError) => { if (active) setError(loadError.message); });
    return () => { active = false; };
  }, [contextId, mode, selectedContext, selectedScope]);

  useEffect(() => {
    if (role !== 'student' || mode !== 'chat' || !contextId) return undefined;
    let active = true;
    requestJson(`/api/communications/chat/teachers?classSubjectId=${encodeURIComponent(contextId)}`)
      .then((data) => {
        if (!active) return;
        setTeachers(data.teachers || []);
        setTeachersContextId(contextId);
        setTeacherId((current) => current && data.teachers?.some((item) => String(item._id) === current)
          ? current
          : String(data.teachers?.[0]?._id || ''));
      })
      .catch((loadError) => { if (active) setError(loadError.message); });
    return () => { active = false; };
  }, [contextId, mode, role]);

  useEffect(() => {
    if (mode !== 'chat' || !conversationId) return undefined;
    let active = true;
    requestJson(`/api/communications/chat/conversations/${encodeURIComponent(conversationId)}/messages`)
      .then((data) => {
        if (active) setMessages((current) => {
          const byId = new Map((data.messages || []).map((item) => [String(item._id), item]));
          current.forEach((item) => byId.set(String(item._id), item));
          return [...byId.values()].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
        });
      })
      .catch((loadError) => { if (active) setError(loadError.message); });
    return () => { active = false; };
  }, [conversationId, mode]);

  useEffect(() => {
    if (mode !== 'chat' || !conversationId) return undefined;
    const token = localStorage.getItem('auth_token');
    const socket = io(BACKEND_URL, { auth: { token }, transports: ['websocket', 'polling'] });
    const joinRoom = () => {
      socket.emit('conversation:join', { conversationId }, (result) => {
        if (!result?.ok) setError(result?.message || 'Unable to join this conversation.');
      });
    };
    socket.on('connect', joinRoom);
    socket.on('chat:message', (message) => {
      if (String(message.conversationId) !== conversationId) return;
      setMessages((current) => current.some((item) => String(item._id) === String(message._id))
        ? current
        : [...current, message]);
    });
    socket.on('connect_error', (socketError) => setError(socketError.message || 'Live chat connection failed.'));
    if (socket.connected) joinRoom();
    return () => {
      socket.emit('conversation:leave', { conversationId });
      socket.disconnect();
    };
  }, [conversationId, mode]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  const contextOptions = useMemo(() => contexts.map((item) => ({
    id: String(item._id),
    label: contextLabel(item),
  })), [contexts]);

  const openAttachment = async (attachment) => {
    try {
      const response = await secureFetch(attachment.url);
      if (!response.ok) throw new Error('You no longer have permission to access this attachment.');
      const objectUrl = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = attachment.fileName || 'attachment';
      link.rel = 'noopener';
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
    } catch (openError) {
      setError(openError.message || 'Unable to open attachment.');
    }
  };

  const createPost = async (event) => {
    event.preventDefault();
    if (!selectedScope || sending) return;
    const formData = new FormData();
    formData.append('classSubjectId', contextId);
    formData.append('scopeType', selectedScope.scopeType);
    formData.append('scopeId', selectedScope.scopeId);
    formData.append('body', postText);
    postFiles.forEach((file) => formData.append('attachments', file));
    setSending(true);
    setError('');
    try {
      const data = await requestJson('/api/communications/posts', { method: 'POST', body: formData });
      setPosts((current) => [data.post, ...current]);
      setPostText('');
      setPostFiles([]);
      if (postFileRef.current) postFileRef.current.value = '';
    } catch (sendError) {
      setError(sendError.message);
    } finally {
      setSending(false);
    }
  };

  const createReply = async (event, postId) => {
    event.preventDefault();
    const body = String(replyDrafts[postId] || '').trim();
    if (!body) return;
    setSending(true);
    setError('');
    try {
      const data = await requestJson(`/api/communications/posts/${encodeURIComponent(postId)}/comments`, {
        method: 'POST',
        body: JSON.stringify({ body }),
      });
      setPosts((current) => current.map((post) => (
        String(post._id) === String(postId)
          ? { ...post, comments: [...(post.comments || []), data.comment] }
          : post
      )));
      setReplyDrafts((current) => ({ ...current, [postId]: '' }));
    } catch (replyError) {
      setError(replyError.message);
    } finally {
      setSending(false);
    }
  };

  const react = async (post, reaction) => {
    const nextReaction = post.reactions?.mine === reaction ? null : reaction;
    try {
      const data = await requestJson(`/api/communications/posts/${encodeURIComponent(post._id)}/reaction`, {
        method: 'PUT',
        body: JSON.stringify({ reaction: nextReaction }),
      });
      setPosts((current) => current.map((item) => (
        String(item._id) === String(post._id) ? { ...item, reactions: data.reactions } : item
      )));
    } catch (reactionError) {
      setError(reactionError.message);
    }
  };

  const startConversation = async () => {
    if (!contextId || !currentTeacherId) return;
    setError('');
    setMessages([]);
    setReplyTarget(null);
    try {
      const data = await requestJson('/api/communications/chat/conversations', {
        method: 'POST',
        body: JSON.stringify({ classSubjectId: contextId, instructorId: currentTeacherId }),
      });
      const conversation = data.conversation;
      setConversations((current) => [conversation, ...current.filter((item) => String(item._id) !== String(conversation._id))]);
      setConversationId(String(conversation._id));
    } catch (startError) {
      setError(startError.message);
    }
  };

  const sendMessage = async (event) => {
    event.preventDefault();
    if (!conversationId || sending) return;
    const formData = new FormData();
    formData.append('body', messageText);
    if (replyTarget) formData.append('replyToId', String(replyTarget._id));
    messageFiles.forEach((file) => formData.append('attachments', file));
    setSending(true);
    setError('');
    try {
      const data = await requestJson(`/api/communications/chat/conversations/${encodeURIComponent(conversationId)}/messages`, {
        method: 'POST',
        body: formData,
      });
      setMessages((current) => current.some((item) => String(item._id) === String(data.message._id))
        ? current
        : [...current, data.message]);
      setMessageText('');
      setReplyTarget(null);
      setMessageFiles([]);
      if (messageFileRef.current) messageFileRef.current.value = '';
    } catch (sendError) {
      setError(sendError.message);
    } finally {
      setSending(false);
    }
  };

  if (role === 'sch-admin') {
    return <SafeguardingPanel isAdmin />;
  }
  if (mode === 'safeguarding' && canMonitor) {
    return <SafeguardingPanel />;
  }

  return (
    <section className="communications-workspace">
      <header className="communications-heading">
        <div>
          <span className="communications-kicker">SCHOOL COMMUNITY</span>
          <h2>Discussions &amp; messages</h2>
          <p>Share course ideas or contact your teacher through school-monitored conversations.</p>
        </div>
        <div className="communications-mode-tabs" role="tablist" aria-label="Communication area">
          <button type="button" role="tab" aria-selected={mode === 'discussions'} className={mode === 'discussions' ? 'active' : ''} onClick={() => { setMessages([]); setMode('discussions'); }}>
            <MessagesSquare size={16} />Forums
          </button>
          <button type="button" role="tab" aria-selected={mode === 'chat'} className={mode === 'chat' ? 'active' : ''} onClick={() => { setMessages([]); setMode('chat'); }}>
            <MessageCircle size={16} />Messages
          </button>
          {canMonitor && (
            <button type="button" role="tab" aria-selected={mode === 'safeguarding'} className={mode === 'safeguarding' ? 'active' : ''} onClick={() => setMode('safeguarding')}>
              <MessageCircle size={16} />Safeguarding
            </button>
          )}
        </div>
      </header>
      {error && <div className="communications-error" role="alert">{error}<button type="button" onClick={() => setError('')}>Dismiss</button></div>}
      {loading ? <div className="communications-empty">Loading your class conversations…</div> : !contexts.length ? (
        <div className="communications-empty">No class subjects are assigned to your account yet.</div>
      ) : (
        <>
          <div className="communications-context-bar">
            <label>
              <span>Class subject</span>
              <select value={contextId} onChange={(event) => setContextId(event.target.value)}>
                {contextOptions.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
              </select>
            </label>
            {mode === 'discussions' && (
              <label>
                <span>Discussion</span>
                <select value={scopeKey} onChange={(event) => setScopeKey(event.target.value)}>
                  {scopes.map((item) => <option key={`${item.scopeType}:${item.scopeId}`} value={`${item.scopeType}:${item.scopeId}`}>{item.title}</option>)}
                </select>
              </label>
            )}
          </div>
          {mode === 'discussions' ? (
            <div className="communications-forum">
              <form className="communication-compose" onSubmit={createPost}>
                <label htmlFor="discussion-post">Start a discussion</label>
                <textarea id="discussion-post" value={postText} onChange={(event) => setPostText(event.target.value)} maxLength={5000} placeholder="Share a question, answer, or idea…" />
                <div className="communication-compose-footer">
                  <input ref={postFileRef} type="file" multiple accept={attachmentTypes} onChange={(event) => setPostFiles(Array.from(event.target.files || []))} />
                  <span>{postFiles.length ? `${postFiles.length} attachment(s) selected` : 'PDF, image, text or Markdown · max 5 MB each'}</span>
                  <button type="submit" disabled={sending || (!postText.trim() && !postFiles.length)}><Send size={14} />{sending ? 'Posting…' : 'Post'}</button>
                </div>
              </form>
              {!posts.length ? <div className="communications-empty">No posts yet. Start the first discussion.</div> : (
                <div className="communication-post-list">
                  {posts.map((post) => (
                    <article className="communication-post" key={post._id}>
                      <header>
                        <div className="communication-avatar">{post.authorId?.name?.slice(0, 1) || 'U'}</div>
                        <div><strong>{post.authorId?.name || 'Community member'}</strong><span>{post.authorId?.role || 'member'} · {new Date(post.createdAt).toLocaleString()}</span></div>
                      </header>
                      {post.body && <p className="communication-post-body">{post.body}</p>}
                      <AttachmentButtons attachments={post.attachments} onOpen={openAttachment} />
                      <div className="communication-actions">
                        <button type="button" aria-pressed={post.reactions?.mine === 'like'} onClick={() => void react(post, 'like')}><ThumbsUp size={14} />{post.reactions?.likes || 0}</button>
                        <button type="button" aria-pressed={post.reactions?.mine === 'dislike'} onClick={() => void react(post, 'dislike')}><ThumbsDown size={14} />{post.reactions?.dislikes || 0}</button>
                      </div>
                      <div className="communication-comments">
                        {(post.comments || []).map((comment) => (
                          <div className="communication-comment" key={comment._id}>
                            <strong>{comment.authorId?.name || 'Community member'}</strong><span>{comment.body}</span>
                            <AttachmentButtons attachments={comment.attachments} onOpen={openAttachment} />
                          </div>
                        ))}
                        <form onSubmit={(event) => void createReply(event, post._id)}>
                          <input value={replyDrafts[post._id] || ''} onChange={(event) => setReplyDrafts((current) => ({ ...current, [post._id]: event.target.value }))} maxLength={3000} placeholder="Write a reply…" />
                          <button type="submit" disabled={sending || !String(replyDrafts[post._id] || '').trim()}>Reply</button>
                        </form>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="communication-chat">
              <aside className="communication-chat-list">
                {role === 'student' && (
                  <div className="communication-start-chat">
                    <label htmlFor="chat-teacher">Choose teacher</label>
                    <select id="chat-teacher" value={currentTeacherId} onChange={(event) => setTeacherId(event.target.value)}>
                      {!currentTeachers.length && <option value="">No teachers assigned</option>}
                      {currentTeachers.map((teacher) => <option key={teacher._id} value={teacher._id}>{teacher.name}</option>)}
                    </select>
                    <button type="button" disabled={!currentTeacherId} onClick={() => void startConversation()}>Open conversation</button>
                  </div>
                )}
                <strong>{role === 'student' ? 'Your teachers' : 'Student conversations'}</strong>
                {conversations.map((conversation) => {
                  const person = role === 'student' ? conversation.instructorId : conversation.studentId;
                  return (
                    <button type="button" key={conversation._id} className={conversationId === String(conversation._id) ? 'selected' : ''} onClick={() => { setMessages([]); setReplyTarget(null); setConversationId(String(conversation._id)); }}>
                      <span>{person?.name || 'User'}</span>
                      <small>{conversation.classSubjectId?.subjectId?.name || 'Subject'} · {conversation.isClosed ? 'Closed' : 'Open'}</small>
                    </button>
                  );
                })}
                {!conversations.length && <p>No conversations yet.</p>}
              </aside>
              <div className="communication-chat-main">
                {!selectedConversation ? <div className="communications-empty">Select a conversation to view messages.</div> : (
                  <>
                    <div className="communication-message-list">
                      {messages.map((message) => (
                        <article key={message._id} className={`communication-message ${String(message.senderId?._id) === String(currentUserId || '') ? 'mine' : ''}`}>
                          {message.replyTo && (
                            <div className="communication-message-quote">
                              <strong>{message.replyTo.senderId?.name || 'Previous message'}</strong>
                              <span>{message.replyTo.body || 'Attachment'}</span>
                            </div>
                          )}
                          <strong>{message.senderId?.name || 'User'}</strong>
                          {message.body && <p>{message.body}</p>}
                          <AttachmentButtons attachments={message.attachments} onOpen={openAttachment} />
                          <button
                            className="communication-message-reply"
                            type="button"
                            onClick={() => setReplyTarget(message)}
                            aria-label={`Reply to ${message.senderId?.name || 'message'}`}
                          >
                            <CornerUpLeft size={13} />Reply
                          </button>
                          <time>{new Date(message.createdAt).toLocaleString()}</time>
                        </article>
                      ))}
                      {!messages.length && <div className="communications-empty">No messages yet. Send the first message.</div>}
                      <div ref={messagesEndRef} />
                    </div>
                    {!selectedConversation.isClosed && (
                      <form className="communication-message-compose" onSubmit={sendMessage}>
                        {replyTarget && (
                          <div className="communication-replying-to">
                            <span>
                              Replying to <strong>{replyTarget.senderId?.name || 'message'}</strong>
                              <small>{replyTarget.body || 'Attachment'}</small>
                            </span>
                            <button type="button" onClick={() => setReplyTarget(null)} aria-label="Cancel reply"><X size={15} /></button>
                          </div>
                        )}
                        <textarea aria-label="Message" value={messageText} onChange={(event) => setMessageText(event.target.value)} maxLength={5000} placeholder="Write a message…" />
                        <input ref={messageFileRef} type="file" multiple accept={attachmentTypes} onChange={(event) => setMessageFiles(Array.from(event.target.files || []))} />
                        <button type="submit" disabled={sending || (!messageText.trim() && !messageFiles.length)}><Send size={15} />Send</button>
                      </form>
                    )}
                    <small className="communication-monitor-note">Conversations are retained for safeguarding and may be reviewed by authorized school staff.</small>
                  </>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
