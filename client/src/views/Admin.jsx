import { useEffect, useState } from 'react';
import { api, formatDate } from '../api.js';

export default function Admin({ t, toast }) {
  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [events, setEvents] = useState([]);
  const [error, setError] = useState(null);

  const load = async () => {
    try {
      const [overviewData, usersData, auditData] = await Promise.all([api.adminOverview(), api.adminUsers(), api.adminAudit()]);
      setOverview(overviewData);
      setUsers(usersData.users || []);
      setEvents(auditData.events || []);
    } catch (failure) {
      setError(failure.status === 403 ? t('admin.noAccess') : failure.message);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const patchUser = async (id, body) => {
    try {
      const data = await api.adminUpdateUser(id, body);
      setUsers((current) => current.map((user) => (user.id === id ? { ...user, ...(data.user || {}) } : user)));
      load();
    } catch (failure) {
      toast(failure.message, 'error');
    }
  };

  if (error) {
    return (
      <div>
        <div className="page-head">
          <h1>{t('admin.title')}</h1>
        </div>
        <div className="notice error">{error}</div>
      </div>
    );
  }

  const counts = overview?.counts || {};
  const integrations = overview?.integrations || overview?.capabilities || null;

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{t('admin.title')}</h1>
          <p className="muted">{t('admin.subtitle')}</p>
        </div>
      </div>

      <section className="card" style={{ marginBottom: 18 }}>
        <h2 style={{ marginBottom: 12 }}>{t('admin.counts')}</h2>
        <div className="grid cols-4">
          {Object.entries(counts).map(([key, value]) => (
            <div key={key} className="card stat">
              <span className="value">{typeof value === 'number' ? value : String(value)}</span>
              <span className="label">{key}</span>
            </div>
          ))}
          {Object.keys(counts).length === 0 && <div className="faint">{t('common.empty')}</div>}
        </div>
      </section>

      {integrations && (
        <section className="card" style={{ marginBottom: 18 }}>
          <h2 style={{ marginBottom: 12 }}>Integration health</h2>
          <div className="grid cols-3">
            {Object.entries(integrations).map(([key, value]) => (
              <div key={key} className="card" style={{ padding: 12 }}>
                <div className="row between">
                  <strong>{key}</strong>
                  <span className={`pill ${value?.configured ? 'good' : 'warn'}`}>
                    {value?.configured ? t('common.configured') : t('common.notConfigured')}
                  </span>
                </div>
                {value?.provider && <div className="faint" style={{ fontSize: '0.78rem', marginTop: 4 }}>{value.provider}</div>}
              </div>
            ))}
          </div>
        </section>
      )}

      <section className="card" style={{ marginBottom: 18 }}>
        <h2 style={{ marginBottom: 12 }}>{t('admin.users')}</h2>
        <table>
          <thead>
            <tr>
              <th>{t('name')}</th>
              <th>{t('email')}</th>
              <th>{t('admin.role')}</th>
              <th>{t('common.status')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {users.map((user) => (
              <tr key={user.id}>
                <td>{user.name || '—'}</td>
                <td className="faint">{user.email}</td>
                <td>
                  <select value={user.role} onChange={(event) => patchUser(user.id, { role: event.target.value })}>
                    <option value="user">user</option>
                    <option value="admin">admin</option>
                  </select>
                </td>
                <td>
                  <span className={`pill ${user.disabled ? 'bad' : 'good'}`}>{user.disabled ? 'disabled' : 'active'}</span>
                </td>
                <td>
                  <button type="button" className="btn ghost sm" onClick={() => patchUser(user.id, { disabled: !user.disabled })}>
                    {user.disabled ? t('admin.enable') : t('admin.disable')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="card">
        <h2 style={{ marginBottom: 12 }}>{t('admin.audit')}</h2>
        <div className="list">
          {events.slice(0, 50).map((event) => (
            <div key={event.id} className="list-item">
              <div style={{ minWidth: 0 }}>
                <div>{event.action}</div>
                <div className="faint">{formatDate(event.createdAt)} · {event.actorEmail || event.userId || 'system'}</div>
              </div>
              {event.target && <span className="pill">{event.target}</span>}
            </div>
          ))}
          {events.length === 0 && <div className="faint">{t('common.empty')}</div>}
        </div>
      </section>
    </div>
  );
}
