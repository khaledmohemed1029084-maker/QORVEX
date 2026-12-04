import { useEffect, useState } from 'react';
import { api, formatDate } from '../api.js';

const STATUS_COLUMNS = [
  ['todo', 'work.todo'],
  ['doing', 'work.doing'],
  ['blocked', 'work.blocked'],
  ['done', 'work.done'],
];

export default function Workspace({ t, toast }) {
  const [projects, setProjects] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [notes, setNotes] = useState([]);
  const [projectForm, setProjectForm] = useState({ name: '', description: '', deadline: '' });
  const [taskForm, setTaskForm] = useState({ title: '', projectId: '', priority: 'medium', dueDate: '' });
  const [noteForm, setNoteForm] = useState({ title: '', body: '', tags: '' });
  const [show, setShow] = useState({ project: false, task: false, note: false });

  const load = async () => {
    try {
      const [projectData, taskData, noteData] = await Promise.all([api.projects(), api.tasks(), api.notes()]);
      setProjects(projectData.projects || []);
      setTasks(taskData.tasks || []);
      setNotes(noteData.notes || []);
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const createProject = async (event) => {
    event.preventDefault();
    if (!projectForm.name.trim()) return;
    try {
      const data = await api.createProject({
        name: projectForm.name.trim(),
        description: projectForm.description,
        deadline: projectForm.deadline || null,
      });
      setProjects((current) => [{ ...data.project, taskCount: 0, doneCount: 0 }, ...current]);
      setProjectForm({ name: '', description: '', deadline: '' });
      setShow((current) => ({ ...current, project: false }));
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  const createTask = async (event) => {
    event.preventDefault();
    if (!taskForm.title.trim()) return;
    try {
      const data = await api.createTask({
        title: taskForm.title.trim(),
        projectId: taskForm.projectId || null,
        priority: taskForm.priority,
        dueDate: taskForm.dueDate || null,
      });
      setTasks((current) => [data.task, ...current]);
      setTaskForm({ title: '', projectId: '', priority: 'medium', dueDate: '' });
      setShow((current) => ({ ...current, task: false }));
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  const createNote = async (event) => {
    event.preventDefault();
    if (!noteForm.title.trim()) return;
    try {
      const tags = noteForm.tags.split(',').map((tag) => tag.trim()).filter(Boolean);
      const data = await api.createNote({ title: noteForm.title.trim(), body: noteForm.body, tags });
      setNotes((current) => [data.note, ...current]);
      setNoteForm({ title: '', body: '', tags: '' });
      setShow((current) => ({ ...current, note: false }));
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  const moveTask = async (task, status) => {
    try {
      const data = await api.updateTask(task.id, { status });
      setTasks((current) => current.map((item) => (item.id === task.id ? data.task : item)));
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  const removeTask = async (id) => {
    try {
      await api.deleteTask(id);
      setTasks((current) => current.filter((task) => task.id !== id));
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  const removeProject = async (id) => {
    if (!window.confirm(t('common.delete') + '?')) return;
    try {
      await api.deleteProject(id);
      setProjects((current) => current.filter((project) => project.id !== id));
      load();
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  const removeNote = async (id) => {
    try {
      await api.deleteNote(id);
      setNotes((current) => current.filter((note) => note.id !== id));
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{t('work.title')}</h1>
          <p className="muted">{t('work.subtitle')}</p>
        </div>
        <div className="row">
          <button type="button" className="btn sm" onClick={() => setShow((current) => ({ ...current, project: !current.project }))}>
            + {t('work.newProject')}
          </button>
          <button type="button" className="btn sm" onClick={() => setShow((current) => ({ ...current, task: !current.task }))}>
            + {t('work.newTask')}
          </button>
          <button type="button" className="btn sm" onClick={() => setShow((current) => ({ ...current, note: !current.note }))}>
            + {t('work.newNote')}
          </button>
        </div>
      </div>

      {show.project && (
        <form className="card" onSubmit={createProject} style={{ marginBottom: 16 }}>
          <div className="field">
            <label htmlFor="project-name">{t('work.newProject')}</label>
            <input id="project-name" type="text" value={projectForm.name} onChange={(event) => setProjectForm({ ...projectForm, name: event.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="project-desc">{t('work.description')}</label>
            <textarea id="project-desc" value={projectForm.description} onChange={(event) => setProjectForm({ ...projectForm, description: event.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="project-deadline">{t('work.deadline')}</label>
            <input id="project-deadline" type="date" value={projectForm.deadline} onChange={(event) => setProjectForm({ ...projectForm, deadline: event.target.value })} />
          </div>
          <button type="submit" className="btn primary" disabled={!projectForm.name.trim()}>{t('common.create')}</button>
        </form>
      )}

      {show.task && (
        <form className="card" onSubmit={createTask} style={{ marginBottom: 16 }}>
          <div className="field">
            <label htmlFor="task-title">{t('work.newTask')}</label>
            <input id="task-title" type="text" value={taskForm.title} onChange={(event) => setTaskForm({ ...taskForm, title: event.target.value })} />
          </div>
          <div className="row">
            <div className="field" style={{ flex: 1 }}>
              <label htmlFor="task-project">{t('work.projects')}</label>
              <select id="task-project" value={taskForm.projectId} onChange={(event) => setTaskForm({ ...taskForm, projectId: event.target.value })}>
                <option value="">—</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>{project.name}</option>
                ))}
              </select>
            </div>
            <div className="field" style={{ flex: 1 }}>
              <label htmlFor="task-priority">{t('work.priority')}</label>
              <select id="task-priority" value={taskForm.priority} onChange={(event) => setTaskForm({ ...taskForm, priority: event.target.value })}>
                {['low', 'medium', 'high', 'urgent'].map((priority) => (
                  <option key={priority} value={priority}>{priority}</option>
                ))}
              </select>
            </div>
            <div className="field" style={{ flex: 1 }}>
              <label htmlFor="task-due">{t('work.due')}</label>
              <input id="task-due" type="date" value={taskForm.dueDate} onChange={(event) => setTaskForm({ ...taskForm, dueDate: event.target.value })} />
            </div>
          </div>
          <button type="submit" className="btn primary" disabled={!taskForm.title.trim()}>{t('common.create')}</button>
        </form>
      )}

      {show.note && (
        <form className="card" onSubmit={createNote} style={{ marginBottom: 16 }}>
          <div className="field">
            <label htmlFor="note-title">{t('work.newNote')}</label>
            <input id="note-title" type="text" value={noteForm.title} onChange={(event) => setNoteForm({ ...noteForm, title: event.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="note-body">{t('work.body')}</label>
            <textarea id="note-body" value={noteForm.body} onChange={(event) => setNoteForm({ ...noteForm, body: event.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="note-tags">{t('work.tags')}</label>
            <input id="note-tags" type="text" placeholder="tag, tag" value={noteForm.tags} onChange={(event) => setNoteForm({ ...noteForm, tags: event.target.value })} />
          </div>
          <button type="submit" className="btn primary" disabled={!noteForm.title.trim()}>{t('common.create')}</button>
        </form>
      )}

      <section className="card" style={{ marginBottom: 16 }}>
        <h2 style={{ marginBottom: 12 }}>{t('work.projects')}</h2>
        {projects.length === 0 && <div className="faint">{t('common.empty')}</div>}
        <div className="grid cols-3">
          {projects.map((project) => (
            <div key={project.id} className="card" style={{ background: 'rgba(124,108,255,0.07)' }}>
              <div className="row between">
                <strong>{project.name}</strong>
                <button type="button" className="btn ghost sm" onClick={() => removeProject(project.id)}>×</button>
              </div>
              {project.description && <div className="faint" style={{ marginTop: 6 }}>{project.description}</div>}
              <div className="row between" style={{ marginTop: 10 }}>
                <span className="pill">{project.doneCount}/{project.taskCount} {t('work.tasks').toLowerCase()}</span>
                <span className="faint">{project.deadline || '—'}</span>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="card" style={{ marginBottom: 16 }}>
        <h2 style={{ marginBottom: 12 }}>{t('work.tasks')}</h2>
        <div className="grid cols-4">
          {STATUS_COLUMNS.map(([status, labelKey]) => (
            <div key={status}>
              <div className="faint" style={{ marginBottom: 8, textTransform: 'uppercase', fontSize: '0.7rem', letterSpacing: '0.08em' }}>
                {t(labelKey)}
              </div>
              <div className="stack">
                {tasks.filter((task) => task.status === status).map((task) => (
                  <div key={task.id} className="card" style={{ padding: 12 }}>
                    <div>{task.title}</div>
                    <div className="faint" style={{ marginTop: 6, fontSize: '0.74rem' }}>
                      {task.priority} · {task.dueDate || '—'}
                    </div>
                    <div className="row" style={{ marginTop: 8, gap: 4 }}>
                      {status !== 'done' && (
                        <button type="button" className="btn ghost sm" onClick={() => moveTask(task, status === 'todo' ? 'doing' : 'done')}>
                          →
                        </button>
                      )}
                      <button type="button" className="btn ghost sm" onClick={() => removeTask(task.id)}>×</button>
                    </div>
                  </div>
                ))}
                {tasks.filter((task) => task.status === status).length === 0 && <div className="faint" style={{ fontSize: '0.78rem' }}>—</div>}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="card">
        <h2 style={{ marginBottom: 12 }}>{t('work.notes')}</h2>
        {notes.length === 0 && <div className="faint">{t('common.empty')}</div>}
        <div className="list">
          {notes.map((note) => (
            <div key={note.id} className="list-item">
              <div style={{ minWidth: 0 }}>
                <div>{note.title}</div>
                <div className="faint">{String(note.body || '').slice(0, 180)}</div>
                <div className="row" style={{ marginTop: 6 }}>
                  {(note.tags || []).map((tag) => (
                    <span key={tag} className="pill accent">{tag}</span>
                  ))}
                  <span className="faint">{formatDate(note.createdAt)}</span>
                </div>
              </div>
              <button type="button" className="btn ghost sm" onClick={() => removeNote(note.id)}>×</button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
