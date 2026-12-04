import { useCallback, useEffect, useRef, useState } from 'react';
import { api, formatDate } from '../api.js';

export default function Chat({ t, toast, status }) {
  const [conversations, setConversations] = useState([]);
  const [models, setModels] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [model, setModel] = useState('');
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const threadRef = useRef(null);

  const llmConfigured = status?.llm?.configured;

  const loadList = useCallback(async () => {
    try {
      const data = await api.conversations();
      setConversations(data.conversations || []);
      setModels(data.models || []);
      if (!model && data.llm?.defaultModel) setModel(data.llm.defaultModel);
    } catch (failure) {
      toast(failure.message, 'error');
    }
  }, [toast, model]);

  useEffect(() => {
    loadList();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openConversation = async (id) => {
    setActiveId(id);
    setNotice(null);
    try {
      const data = await api.conversation(id);
      setMessages(data.messages || data.conversation?.messages || []);
      if (data.conversation?.model) setModel(data.conversation.model);
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  useEffect(() => {
    if (threadRef.current) threadRef.current.scrollTop = threadRef.current.scrollHeight;
  }, [messages, busy]);

  const startNew = () => {
    setActiveId(null);
    setMessages([]);
    setNotice(null);
  };

  const send = async (event) => {
    event?.preventDefault();
    const content = draft.trim();
    if (!content || busy) return;
    setBusy(true);
    setNotice(null);
    const optimistic = { id: `local_${Date.now()}`, role: 'user', content, createdAt: new Date().toISOString() };
    setMessages((current) => [...current, optimistic]);
    setDraft('');
    try {
      const data = await api.chat({ message: content, conversationId: activeId || undefined, model: model || undefined });
      setMessages((current) => [...current.filter((message) => message.id !== optimistic.id), data.userMessage, data.message]);
      setActiveId(data.conversation?.id || activeId);
      loadList();
    } catch (failure) {
      setMessages((current) => current.filter((message) => message.id !== optimistic.id));
      setDraft(content);
      setNotice({
        message: failure.message,
        code: failure.code,
        capability: failure.capability,
      });
      if (failure.code !== 'provider_not_configured') toast(failure.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const removeConversation = async (id, event) => {
    event?.stopPropagation();
    if (!window.confirm(t('chat.deleteConfirm'))) return;
    try {
      await api.deleteConversation(id);
      if (activeId === id) startNew();
      loadList();
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{t('chat.title')}</h1>
          <p className="muted">{t('chat.empty')}</p>
        </div>
        <button type="button" className="btn primary sm" onClick={startNew}>
          + {t('chat.newChat')}
        </button>
      </div>

      {!llmConfigured && (
        <div className="notice" style={{ marginBottom: 16 }}>
          <strong>{t('chat.noProvider')}.</strong> {t('chat.noProviderBody')}
        </div>
      )}

      {notice && (
        <div className="notice error" style={{ marginBottom: 16 }}>
          <div>{notice.message}</div>
          {notice.capability?.env && (
            <div className="faint" style={{ marginTop: 6 }}>
              Required environment variable: <code>{[].concat(notice.capability.env).join(', ')}</code>
            </div>
          )}
        </div>
      )}

      <div className="chat-layout">
        <aside className="card" style={{ padding: 12 }}>
          <div className="faint" style={{ padding: '4px 6px 8px' }}>{t('dash.recent')}</div>
          <div className="chat-list">
            {conversations.length === 0 && <div className="faint" style={{ padding: 8 }}>{t('common.empty')}</div>}
            {conversations.map((conversation) => (
              <div
                key={conversation.id}
                className={`nav-item ${activeId === conversation.id ? 'active' : ''}`}
                onClick={() => openConversation(conversation.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(event) => event.key === 'Enter' && openConversation(conversation.id)}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {conversation.title}
                  </div>
                  <div className="faint" style={{ fontSize: '0.72rem' }}>
                    {conversation.messageCount} · {formatDate(conversation.updatedAt || conversation.createdAt)}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={(event) => removeConversation(conversation.id, event)}
                  aria-label={t('common.delete')}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        </aside>

        <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="row between">
            <div className="row">
              <label className="faint" htmlFor="model">{t('chat.model')}</label>
              <select
                id="model"
                value={model}
                onChange={(event) => setModel(event.target.value)}
                style={{ width: 'auto', minWidth: 180 }}
              >
                {models.length === 0 && <option value="">{t('common.notConfigured')}</option>}
                {models.map((entry) => (
                  <option key={entry.id || entry} value={entry.id || entry}>
                    {entry.label || entry.id || entry}
                  </option>
                ))}
              </select>
            </div>
            {status?.llm?.provider && <span className="pill accent">{status.llm.provider}</span>}
          </div>

          <div className="chat-thread" ref={threadRef}>
            {messages.length === 0 && <div className="faint">{t('chat.empty')}</div>}
            {messages.map((message) => (
              <div key={message.id} className={`bubble ${message.role === 'user' ? 'user' : ''}`}>
                {message.content}
                {message.model && (
                  <div className="meta">
                    {message.provider ? `${message.provider} · ` : ''}
                    {message.model}
                  </div>
                )}
              </div>
            ))}
            {busy && (
              <div className="bubble">
                <span className="spinner" /> <span className="faint">{t('chat.thinking')}</span>
              </div>
            )}
          </div>

          <form className="composer" onSubmit={send}>
            <textarea
              value={draft}
              placeholder={t('chat.placeholder')}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) send(event);
              }}
            />
            <button type="submit" className="btn primary" disabled={busy || !draft.trim()}>
              {t('common.send')}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
