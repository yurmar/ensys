import { useState } from 'react';
import { api } from '../api';
import { useStore } from '../store';

type Req = Awaited<ReturnType<typeof api.requests>>['items'];

// Время в БД — московское (UTC+3, без перехода на летнее). Показываем в часовом поясе браузера: ДД.ММ.ГГГГ ЧЧ:ММ
const fmtDate = (v: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(v ?? '');
  if (!m) return v;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - 3, +m[5]));
  const p2 = (n: number) => String(n).padStart(2, '0');
  return `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
};

export function AdminBar() {
  const { admin, logout } = useStore();
  const [items, setItems] = useState<Req | null>(null);
  const [error, setError] = useState('');
  if (!admin) return null;

  async function open() {
    setError('');
    try { setItems((await api.requests()).items); } catch (e) { setError((e as Error).message); setItems([]); }
  }

  return (
    <>
      <div className="admin-bar" role="region" aria-label="Панель администратора">
        <span className="admin-bar-mode">Режим редактирования</span>
        <button type="button" onClick={open}>Заявки</button>
        <button type="button" onClick={() => void logout()}>Выйти</button>
      </div>
      {items && (
        <div className="modal-backdrop">
          <div className="modal" role="dialog" aria-modal="true" aria-labelledby="req-title">
            <div className="modal-head">
              <div><p className="eyebrow">Форма на сайте</p><h2 id="req-title">Заявки</h2></div>
              <button type="button" className="modal-x" onClick={() => setItems(null)} aria-label="Закрыть">×</button>
            </div>
            <div className="modal-body">
              {error && <p className="modal-error">{error}</p>}
              {!error && items.length === 0 && <p>Заявок пока нет.</p>}
              {items.map(r => (
                <article className="req" key={r.id}>
                  <div className="req-top"><b>{r.name}</b><span className="idx">{fmtDate(r.created_at)}</span></div>
                  <p><a href={`tel:${r.phone}`}>{r.phone}</a>{r.company ? ` · ${r.company}` : ''}</p>
                  <p className="req-msg">{r.message}</p>
                </article>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
