import { useEffect, useState } from 'react';
import { api, formatDate } from '../api.js';

const STATUS_TONE = {
  completed: 'good',
  failed: 'bad',
  cancelled: 'warn',
  awaiting_approval: 'warn',
  running: 'accent',
};

export default function Omnia({ t, toast }) {
  const [goal, setGoal] = useState('');
  const [tasks, setTasks] = useState([]);
  const [activeId, setActiveId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const load = async () => {
    try {
      const data = await api.agentTasks();
      setTasks(data.tasks || []);
      if (!activeId && data.tasks?.length) setActiveId(data.tasks[0].id);
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const active = tasks.find((task) => task.id === activeId) || null;

  const replace = (task) => setTasks((current) => current.map((item) => (item.id === task.id ? task : item)));

  const plan = async (event) => {
    event.preventDefault();
    if (goal.trim().length < 6) return;
    setBusy(true);
    setError(null);
    try {
      const data = await api.planGoal({ goal: goal.trim() });
      setTasks((current) => [data.task, ...current]);
      setActiveId(data.task.id);
      setGoal('');
    } catch (failure) {
      setError(failure.message);
      toast(failure.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const run = async () => {
    if (!active) return;
    setBusy(true);
    setError(null);
    try {
      const data = await api.runAgent(active.id);
      replace(data.task);
    } catch (failure) {
      setError(failure.message);
      toast(failure.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const approve = async (stepId) => {
    if (!active) return;
    try {
      const data = await api.approveStep(active.id, stepId);
      replace(data.task);
      toast(`${t('omnia.approve')}: ${stepId}`);
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  const cancel = async () => {
    if (!active) return;
    try {
      const data = await api.cancelAgent(active.id);
      replace(data.task);
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  const remove = async (id) => {
    try {
      await api.deleteAgent(id);
      setTasks((current) => current.filter((task) => task.id !== id));
      if (activeId === id) setActiveId(null);
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{t('omnia.title')}</h1>
          <p className="muted">{t('omnia.subtitle')}</p>
        </div>
        <span className="pill accent">OMNIA</span>
      </div>

      <div className="notice" style={{ marginBottom: 16 }}>{t('omnia.limitation')}</div>
      {error && <div className="notice error" style={{ marginBottom: 16 }}>{error}</div>}

      <section className="card" style={{ marginBottom: 18 }}>
        <form onSubmit={plan}>
          <div className="field">
            <label htmlFor="omnia-goal">{t('omnia.goal')}</label>
            <textarea
              id="omnia-goal"
              value={goal}
              onChange={(event) => setGoal(event.target.value)}
              placeholder="Research quantum computing and save a brief to my vault"
            />
          </div>
          <button type="submit" className="btn primary" disabled={busy || goal.trim().length < 6}>
            {busy ? <span className="spinner" /> : t('omnia.plan')}
          </button>
        </form>
      </section>

      <div className="grid cols-2">
        <section className="card">
          <h2 style={{ marginBottom: 12 }}>{t('omnia.steps')}</h2>
          {tasks.length === 0 && <div className="faint">{t('omnia.noTasks')}</div>}
          <div className="list">
            {tasks.map((task) => (
              <div
                key={task.id}
                className={`list-item ${activeId === task.id ? 'selected' : ''}`}
                onClick={() => setActiveId(task.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(event) => event.key === 'Enter' && setActiveId(task.id)}
              >
                <div style={{ minWidth: 0 }}>
                  <div>{task.goal}</div>
                  <div className="faint">{formatDate(task.createdAt)} · {(task.intents || []).join(', ')}</div>
                </div>
                <span className={`pill ${STATUS_TONE[task.status] || ''}`}>{task.status}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          {!active && <div className="faint">{t('omnia.noTasks')}</div>}
          {active && (
            <div className="stack">
              <div className="row between">
                <h2 style={{ maxWidth: '70%' }}>{active.goal}</h2>
                <button type="button" className="btn ghost sm" onClick={() => remove(active.id)}>×</button>
              </div>

              <div className="row">
                <span className={`pill ${STATUS_TONE[active.status] || ''}`}>{active.status}</span>
                {(active.intents || []).map((intent) => (
                  <span key={intent} className="pill accent">{intent}</span>
                ))}
              </div>

              <div className="stack">
                {(active.steps || []).map((step, index) => (
                  <div key={step.id} className="card" style={{ padding: 12 }}>
                    <div className="row between">
                      <div>
                        <div>
                          {index + 1}. {step.title}
                        </div>
                        <div className="faint" style={{ fontSize: '0.78rem' }}>
                          {step.tool || 'internal'} · {step.status}
                        </div>
                      </div>
                      {step.requiresApproval && step.status !== 'approved' && step.status !== 'done' && (
                        <button type="button" className="btn sm" onClick={() => approve(step.id)}>
                          {t('omnia.approve')}
                        </button>
                      )}
                      <span className={`pill ${step.status === 'done' ? 'good' : step.status === 'failed' ? 'bad' : ''}`}>
                        {step.status}
                      </span>
                    </div>
                    {step.result && (
                      <div className="faint" style={{ marginTop: 8, fontSize: '0.8rem', whiteSpace: 'pre-wrap' }}>
                        {typeof step.result === 'string' ? step.result : JSON.stringify(step.result).slice(0, 600)}
                      </div>
                    )}
                  </div>
                ))}
              </div>

              <div className="row">
                <button type="button" className="btn primary" onClick={run} disabled={busy || ['completed', 'cancelled'].includes(active.status)}>
                  {busy ? <span className="spinner" /> : t('omnia.run')}
                </button>
                <button type="button" className="btn ghost" onClick={cancel} disabled={['completed', 'cancelled'].includes(active.status)}>
                  {t('omnia.cancel')}
                </button>
              </div>

              {active.log?.length > 0 && (
                <div>
                  <h3 style={{ marginBottom: 6 }}>{t('omnia.log')}</h3>
                  <div className="stack" style={{ gap: 6 }}>
                    {active.log.slice().reverse().map((entry, index) => (
                      <div key={index} className="faint" style={{ fontSize: '0.78rem' }}>
                        {formatDate(entry.at)} — {entry.message}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
