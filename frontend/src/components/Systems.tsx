import { useLayoutEffect, useRef } from 'react';
import { anchorId } from '../anchor';
import { useStore } from '../store';
import { EditButton } from './EditButton';

const pad = (n: number) => String(n).padStart(2, '0');

export function Systems() {
  const { blocks } = useStore();
  const b = blocks.systems ?? {};
  const ui = blocks.site?.ui ?? {};
  const items: { title: string; name: string; works: string[] }[] = b.items ?? [];
  const root = useRef<HTMLElement>(null);
  const sig = JSON.stringify([items.length, b.hint, b.hint_last]);

  // Механика листания перенесена из макета 1:1 (sticky + выезд карточек по скроллу).
  useLayoutEffect(() => {
    const systems = root.current!;
    const header = document.querySelector('.site-header') as HTMLElement;
    const pin = systems.querySelector('.systems-pin') as HTMLElement;
    const track = systems.querySelector('.systems-track') as HTMLElement;
    const cards = [...track.children] as HTMLElement[];
    if (!cards.length) return;
    const links = cards.map((card, order) => {
      card.style.setProperty('--card-column', String(order + 1));
      return card.querySelector('a') as HTMLAnchorElement;
    });
    const descriptions = cards.map(card => card.querySelector('.sys-name')!.textContent ?? '');
    const previous = systems.querySelector('#system-prev') as HTMLButtonElement;
    const next = systems.querySelector('#system-next') as HTMLButtonElement;
    const count = systems.querySelector('#system-count') as HTMLElement;
    const detail = systems.querySelector('#system-detail') as HTMLOutputElement;
    const hint = systems.querySelector('.systems-hint') as HTMLElement;
    const progress = systems.querySelector('.systems-progress') as HTMLElement;
    const bars = [...progress.children] as HTMLElement[];
    const pinControls = [systems.querySelector('.systems-controls') as HTMLElement, hint, detail, progress];
    const tallViewport = matchMedia('(min-height: 36rem)');
    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;inset:0 auto auto 0;width:0;height:100lvh;visibility:hidden;pointer-events:none';
    document.body.appendChild(probe);
    let scrollStep = 0;
    let currentCard = -1;
    let scrollFrame = 0;
    let shown = -1; // сглаженная позиция (px от начала секции), -1 — ещё не задана

    const n = cards.length;
    // Закрытые карточки одной ширины, последняя шире — в неё помещается текст и чипы.
    const weights = cards.map((_, i) => (n > 1 && i === n - 1 ? 4.5 : 1));
    // Запасной вариант без subgrid (старые браузеры): доля первой колонки внутри карточки.
    const narrowWeights = cards.map((_, i) => (n > 1 && i === n - 1 ? 1.6 : 1));
    const firstShare = (ws: number[], i: number) => `${(ws[i] / ws.slice(i).reduce((a, b) => a + b, 0)) * 100}%`;
    cards.forEach((card, i) => {
      card.style.setProperty('--card-first', firstShare(weights, i));
      card.style.setProperty('--card-first-narrow', firstShare(narrowWeights, i));
    });
    systems.style.setProperty('--pin-cols', weights.map(w => `${w}fr`).join(' '));
    // Узкий экран: все колонки одинаковой ширины, у закрытых карточек заголовки вертикальные.
    systems.style.setProperty('--pin-cols-narrow', n > 1 ? `repeat(${n - 1}, minmax(0, 1fr)) minmax(0, 1.6fr)` : '1fr');

    function setCurrentCard(position: number) {
      if (position === currentCard) return;
      links[currentCard]?.removeAttribute('aria-current');
      cards[currentCard]?.classList.remove('is-current');
      links[position]?.setAttribute('aria-current', 'true');
      cards[position]?.classList.add('is-current');
      currentCard = position;
      previous.disabled = position <= 0;
      next.disabled = position < 0 || position >= cards.length - 1;
      count.innerHTML = position < 0 ? '' : `<b>${pad(position + 1)}</b> / ${pad(cards.length)}`;
      detail.value = descriptions[position] ?? '';
      bars.forEach((bar, i) => { bar.classList.toggle('on', i < position); bar.classList.toggle('now', i === position); });
      hint.textContent = position === cards.length - 1 ? b.hint_last : b.hint;
    }

    // Внутри закреплённой зоны нативный свайп отключаем (иначе мобильный браузер пролистывает все
    // карточки сразу): шаг делает JS. Выход из зоны разрешён только в сторону соседнего блока.
    function updateTouch() {
      let value = '';
      if (scrollStep) {
        const t = header.getBoundingClientRect().bottom - systems.getBoundingClientRect().top;
        if (t >= -1 && t <= scrollStep * (cards.length - 1) + 1) {
          const last = cards.length - 1;
          value = currentCard <= 0 ? 'pan-down' : currentCard >= last ? 'pan-up' : 'none';
        }
      }
      pin.style.touchAction = value;
    }

    function renderScroll() {
      scrollFrame = 0;
      if (!scrollStep) { shown = -1; updateTouch(); return; }
      const headerBottom = header.getBoundingClientRect().bottom;
      const target = headerBottom - systems.getBoundingClientRect().top;
      // Плавное догоняние цели: гасит рывки колеса мыши и шаги скролла.
      if (shown < 0 || Math.abs(target - shown) > scrollStep * 3) shown = target;
      else shown += (target - shown) * 0.16;
      const settling = Math.abs(target - shown) > 0.4;
      if (!settling) shown = target;
      const fromStart = shown;
      const position = Math.max(0, Math.min(cards.length - 1, fromStart / scrollStep));
      cards.forEach((card, order) => {
        const remaining = Math.max(0, Math.min(1, order - position));
        const eased = remaining * remaining * (3 - 2 * remaining);
        const settled = fromStart >= order * scrollStep - 0.75;
        card.style.setProperty('--card-slide', `${eased * 100}%`);
        card.classList.toggle('is-settled', settled);
        card.classList.toggle('is-covered', order < cards.length - 1 && fromStart >= (order + 1) * scrollStep - 0.75);
        card.inert = order > 0 && !settled;
      });
      setCurrentCard(Math.min(cards.length - 1, Math.floor(position + 0.75 / scrollStep)));
      updateTouch();
      if (settling) scrollFrame = requestAnimationFrame(renderScroll);
    }

    function configure() {
      const canPin = tallViewport.matches && !reducedMotion.matches;
      systems.classList.toggle('is-pinned', canPin);
      pinControls.forEach(c => { c.hidden = !canPin; });
      progress.hidden = !canPin;
      (systems.querySelector('.systems-controls') as HTMLElement).hidden = !canPin;
      // Высота без учёта адресной строки телефона (lvh), чтобы режим не зависел от её показа/скрытия.
      const available = Math.max(innerHeight, probe.offsetHeight) - header.getBoundingClientRect().height;
      if (!canPin || pin.getBoundingClientRect().height > available + 2) {
        systems.classList.remove('is-pinned');
        systems.style.removeProperty('--systems-scroll-distance');
        pinControls.forEach(c => { c.hidden = true; });
        cards.forEach(card => { card.inert = false; });
        scrollStep = 0;
        setCurrentCard(-1);
      } else {
        scrollStep = Math.round(Math.min(430, Math.max(245, innerHeight * 0.41)));
        systems.style.setProperty('--systems-scroll-distance', `${scrollStep * (cards.length - 1)}px`);
      }
      renderScroll();
    }

    function scrollToCard(position: number, behavior: ScrollBehavior = 'smooth') {
      if (!scrollStep || position < 0 || position >= cards.length) return;
      const start = scrollY + systems.getBoundingClientRect().top - header.getBoundingClientRect().bottom;
      window.scrollTo({ top: start + position * scrollStep, behavior });
    }

    const onScroll = () => { if (!scrollFrame) scrollFrame = requestAnimationFrame(renderScroll); };
    const onPrev = () => scrollToCard(currentCard - 1);
    const onNext = () => scrollToCard(currentCard + 1);
    const onTrack = (event: MouseEvent) => {
      const position = links.indexOf((event.target as HTMLElement).closest('a') as HTMLAnchorElement);
      if (position < 0 || !scrollStep || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      scrollToCard(position);
    };
    const openLinkedCard = () => {
      const position = links.findIndex(l => l.hash === location.hash);
      if (position >= 0) requestAnimationFrame(() => scrollToCard(position, 'instant' as ScrollBehavior));
    };

    // Один жест колеса/свайпа = одна карточка (внутри закреплённой зоны обычная прокрутка гасится).
    let lockedUntil = 0;
    let lastWheel = 0;
    let lastDelta = 0;
    const inRange = () => {
      if (!scrollStep) return false;
      const t = header.getBoundingClientRect().bottom - systems.getBoundingClientRect().top;
      return t >= -1 && t <= scrollStep * (cards.length - 1) + 1;
    };
    let targetY = -1;
    const moving = () => targetY >= 0 && Math.abs(scrollY - targetY) > 2 && performance.now() < lockedUntil;
    const stepBy = (dir: number) => {
      const now = performance.now();
      if (moving()) return;
      lockedUntil = now + 900; // страховка: анимация не длиннее 900 мс
      const to = Math.max(0, Math.min(cards.length - 1, currentCard + dir));
      targetY = scrollY + systems.getBoundingClientRect().top - header.getBoundingClientRect().bottom + to * scrollStep;
      scrollToCard(to);
    };
    // Подход к секции: жест не должен пролететь карточки — останавливаем ровно на крайней (первой/последней).
    const snapTarget = (dir: number) => {
      if (!scrollStep) return null;
      const t = header.getBoundingClientRect().bottom - systems.getBoundingClientRect().top;
      const total = scrollStep * (cards.length - 1);
      const start = scrollY - t;
      if (dir > 0 && t < -1 && t >= -innerHeight * 0.9) return start;
      if (dir < 0 && t > total + 1 && t <= total + innerHeight * 0.9) return start + total;
      return null;
    };
    const snapTo = (y: number) => {
      lockedUntil = performance.now() + 900;
      targetY = y;
      scrollTo({ top: y, behavior: 'smooth' });
    };
    const canStep = (dir: number) => !(dir < 0 && currentCard <= 0) && !(dir > 0 && currentCard >= cards.length - 1);
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey) return;
      const dir = Math.sign(event.deltaY);
      if (!inRange()) {
        if (!dir) return;
        if (moving()) { event.preventDefault(); lastWheel = performance.now(); lastDelta = Math.abs(event.deltaY); return; }
        const y = snapTarget(dir);
        if (y !== null) { event.preventDefault(); lastWheel = performance.now(); lastDelta = Math.abs(event.deltaY); snapTo(y); }
        return;
      }
      if (!dir || !canStep(dir)) return;
      event.preventDefault();
      const now = performance.now();
      if (moving()) { lastWheel = now; lastDelta = Math.abs(event.deltaY); return; }
      const fresh = now - lastWheel > 120 || Math.abs(event.deltaY) > lastDelta * 1.5 + 2;
      lastWheel = now;
      lastDelta = Math.abs(event.deltaY);
      if (fresh && Math.abs(event.deltaY) > 2) stepBy(dir);
    };
    let touchY = 0;
    let touchDone = false;
    const onTouchStart = (event: TouchEvent) => { touchY = event.touches[0].clientY; touchDone = false; };
    const onTouchMove = (event: TouchEvent) => {
      const diff = touchY - event.touches[0].clientY;
      const dir = Math.sign(diff);
      if (!inRange()) {
        const y = dir && Math.abs(diff) > 24 && !touchDone && !moving() ? snapTarget(dir) : null;
        if (y !== null) { touchDone = true; snapTo(y); }
        if (moving() && event.cancelable) event.preventDefault();
        return;
      }
      if (!dir || !canStep(dir)) return;
      if (event.cancelable) event.preventDefault();
      if (!touchDone && Math.abs(diff) > 24) { touchDone = true; stepBy(dir); }
    };
    addEventListener('wheel', onWheel, { passive: false });
    addEventListener('touchstart', onTouchStart, { passive: true });
    addEventListener('touchmove', onTouchMove, { passive: false });
    addEventListener('scroll', onScroll, { passive: true });
    // На телефоне при скролле прячется/появляется адресная строка — это resize по высоте.
    // Не пересобираем режим из-за него, иначе слайдер мигает карточками.
    let lastW = innerWidth;
    let lastH = innerHeight;
    const onResize = () => {
      if (innerWidth === lastW && Math.abs(innerHeight - lastH) < 200) return;
      lastW = innerWidth; lastH = innerHeight;
      configure();
    };
    addEventListener('resize', onResize);
    tallViewport.addEventListener('change', configure);
    reducedMotion.addEventListener('change', configure);
    previous.addEventListener('click', onPrev);
    next.addEventListener('click', onNext);
    track.addEventListener('click', onTrack);
    addEventListener('pageshow', openLinkedCard);
    addEventListener('hashchange', openLinkedCard);
    addEventListener('load', configure);
    document.fonts?.ready.then(configure);
    configure();
    openLinkedCard();

    return () => {
      removeEventListener('wheel', onWheel);
      removeEventListener('touchstart', onTouchStart);
      removeEventListener('touchmove', onTouchMove);
      removeEventListener('scroll', onScroll);
      removeEventListener('resize', onResize);
      tallViewport.removeEventListener('change', configure);
      reducedMotion.removeEventListener('change', configure);
      previous.removeEventListener('click', onPrev);
      next.removeEventListener('click', onNext);
      track.removeEventListener('click', onTrack);
      removeEventListener('pageshow', openLinkedCard);
      removeEventListener('hashchange', openLinkedCard);
      removeEventListener('load', configure);
      probe.remove();
      cancelAnimationFrame(scrollFrame);
    };
  }, [sig]);

  return (
    <section className="systems" id={anchorId(b.anchor, 'systems')} aria-labelledby="systems-title" ref={root}>
      <div className="systems-pin">
        <EditButton slug="systems" />
        <div className="container">
          <div className="systems-heading">
            <div>
              <p className="eyebrow" style={{ color: 'var(--sky)' }}>{b.eyebrow}</p>
              <h2 className="h2" id="systems-title">{b.title}</h2>
            </div>
            <div className="systems-controls" role="group" aria-label={ui.systems_nav} hidden>
              <button type="button" id="system-prev" aria-label={ui.systems_prev}><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M17 10H4M9 4l-6 6 6 6" /></svg></button>
              <output className="systems-count" id="system-count" />
              <button type="button" id="system-next" aria-label={ui.systems_next}><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M3 10h13M11 4l6 6-6 6" /></svg></button>
            </div>
          </div>
          <div className="systems-progress" aria-hidden="true" hidden style={{ gridTemplateColumns: `repeat(${items.length || 1}, 1fr)` }}>
            {items.map((_, i) => <i key={i} />)}
          </div>
          <p className="systems-hint" hidden>{b.hint}</p>
          <div className="systems-viewport">
            <div className="systems-track">
              {items.map((it, i) => (
                <article className="system-card" id={`system-${i + 1}`} key={i}>
                  <div className="sys-head"><span className="sys-idx">{pad(i + 1)}</span><h3><a href={`#system-${i + 1}`}>{it.title.replace(/\s*\(/g, '\n(').replace(/, /g, ',\n')}</a></h3><p className="sys-name">{it.name}</p></div>
                  <div className="sys-body" aria-hidden="true"><p className="sys-name">{it.name}</p><ul className="sys-works">{(it.works ?? []).map((w, j) => <li key={j}>{w}</li>)}</ul></div>
                </article>
              ))}
            </div>
          </div>
          <output className="systems-detail" id="system-detail" hidden />
        </div>
      </div>
    </section>
  );
}
