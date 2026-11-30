import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../store';
import { EditButton } from './EditButton';

export function HistoryModal({ onClose }: { onClose: () => void }) {
  const { blocks, editing } = useStore();
  const editingRef = useRef(editing);
  editingRef.current = editing;
  const h = blocks.hero ?? {};
  const closeBtn = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeBtn.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !editingRef.current) close.current(); };
    addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; removeEventListener('keydown', onKey); opener?.focus(); };
  }, []);

  const paragraphs = String(h.history_text ?? '').split(/\n\s*\n/).filter(p => p.trim());

  // Портал: .hero создаёт свой слой (isolation), внутри него модалка оказалась бы под шапкой
  return createPortal(
    <div className="modal-backdrop history-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal history" role="dialog" aria-modal="true" aria-labelledby="history-title">
        <div className="history-head">
          <div>
            <p className="eyebrow">{h.history_eyebrow}</p>
            <h2 id="history-title">{h.history_title}</h2>
          </div>
          <span className="modal-head-tools">
            <EditButton slug="hero" variant="inline" />
            <button ref={closeBtn} type="button" className="modal-x" onClick={onClose} aria-label={h.history_close_label}>×</button>
          </span>
        </div>
        <div className="modal-body history-body">
          {paragraphs.map((p, i) => <p key={i}>{p}</p>)}
          {h.history_sign && <p className="history-sign">{h.history_sign}</p>}
        </div>
      </div>
    </div>,
    document.body,
  );
}
