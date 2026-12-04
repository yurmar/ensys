import { useEffect, useRef, useState } from 'react';
import { anchorId } from '../anchor';
import { useStore } from '../store';
import { Arrow } from './Logo';
import { EditButton } from './EditButton';
import { HistoryModal } from './HistoryModal';

export function Hero() {
  const { blocks } = useStore();
  const h = blocks.hero ?? {};
  const ui = blocks.site?.ui ?? {};
  const video = useRef<HTMLVideoElement>(null);
  const hasVideo = !!(h.video_url || h.video_webm_url);
  const [paused, setPaused] = useState(false);
  const [history, setHistory] = useState(false);
  const [reduced, setReduced] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [shown, setShown] = useState(false); // видео показываем только когда оно реально пошло: до этого виден постер

  useEffect(() => {
    const mq = matchMedia('(prefers-reduced-motion: reduce)');
    const apply = () => {
      setReduced(mq.matches);
      const v = video.current;
      if (!v) return;
      if (mq.matches) v.pause(); else v.play().catch(() => setPaused(true));
    };
    apply();
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [h.video_url, h.video_webm_url]);

  return (
    <section className="hero on-dark" id={anchorId(h.anchor, 'team')} aria-labelledby="hero-title" style={h.poster_url && (reduced || !hasVideo) ? { backgroundImage: `url("${h.poster_url}")` } : undefined}>
      {(h.video_url || h.video_webm_url) && (
        <video ref={video} className={shown ? 'is-playing' : ''} autoPlay muted loop playsInline preload="auto" aria-hidden="true"
          onPlay={() => setPaused(false)} onPause={() => setPaused(true)} onPlaying={() => setShown(true)}>
          {h.video_webm_url && <source src={h.video_webm_url} type="video/webm" />}
          {h.video_url && <source src={h.video_url} type="video/mp4" />}
        </video>
      )}
      <EditButton slug="hero" variant="hero" />
      <div className="hero-body container">
        <p className="eyebrow">{h.eyebrow}</p>
        <h1 className="h1 hero-title" id="hero-title">{h.title} <span>{h.title_accent}</span></h1>
        <p className="lead">{h.lead}</p>
        <div className="hero-actions">
          <button type="button" className="btn btn-light" aria-haspopup="dialog" onClick={() => setHistory(true)}>{h.history_btn_label}<Arrow /></button>
        </div>
      </div>
      <div className="hero-facts">
        <ul className="container">
          {(h.facts ?? []).map((f: any, i: number) => (
            <li key={i}><span className="fact-value">{f.value}</span><span className="fact-label">{f.label}</span></li>
          ))}
        </ul>
      </div>
      {(h.video_url || h.video_webm_url) && !reduced && (
        <button type="button" className="video-toggle" onClick={() => { const v = video.current; if (!v) return; if (v.paused) v.play().catch(() => {}); else v.pause(); }}>
          {paused ? ui.video_play : ui.video_pause}
        </button>
      )}
      {history && <HistoryModal onClose={() => setHistory(false)} />}
    </section>
  );
}
