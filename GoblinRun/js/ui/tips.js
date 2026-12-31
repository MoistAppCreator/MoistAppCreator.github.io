// Tooltips: hover or keyboard focus shows them, a tap toggles those on plain labels, a long press those on buttons that act.
export function createTips(root, resolve) {
  const tip = document.createElement('div'); tip.id = 'tip'; tip.hidden = true; tip.setAttribute('role', 'tooltip'); root.append(tip);
  let owner = null, press = 0, held = false;
  const target = e => e.target.closest?.('[data-tip]');
  function show(el, html = resolve(el.dataset.tip, el)) {
    if (!html) return hide();
    owner = el; tip.innerHTML = html; tip.hidden = false;
    const r = el.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, W = innerWidth, H = innerHeight;
    tip.style.left = Math.round(Math.max(8, Math.min(W - w - 8, r.left + r.width / 2 - w / 2))) + 'px';
    tip.style.top = Math.round(r.top - h - 8 > 4 ? r.top - h - 8 : Math.max(8, Math.min(H - h - 8, r.bottom + 8))) + 'px';
  }
  function hide() { tip.hidden = true; owner = null; }
  root.addEventListener('pointerover', e => { const t = target(e); if (t && e.pointerType === 'mouse' && t !== owner) show(t); });
  root.addEventListener('pointerout', e => { const t = target(e); if (t && e.pointerType === 'mouse' && !t.contains(e.relatedTarget)) hide(); });
  root.addEventListener('focusin', e => { const t = target(e); if (t && t.matches(':focus-visible')) show(t); else if (owner && !t) hide(); });
  root.addEventListener('focusout', () => hide());
  root.addEventListener('pointerdown', e => { held = false; clearTimeout(press); const t = target(e);
    if (t && t.dataset.do && e.pointerType !== 'mouse') press = setTimeout(() => { held = true; show(t); }, 450); });
  for (const ev of ['pointerup', 'pointercancel']) addEventListener(ev, () => clearTimeout(press));
  root.addEventListener('contextmenu', e => target(e) && e.preventDefault());
  return {
    show, hide, refresh() { if (owner && !owner.isConnected) hide(); },
    // Called for every click before it acts. True means the tip took it.
    click(el, pointer) {
      if (held) { held = false; return true; }
      const t = el?.closest('[data-tip]');
      if (!t || t.dataset.do) { if (pointer !== 'mouse' || !t) hide(); return false; }
      if (pointer !== 'mouse') owner === t ? hide() : show(t); else show(t);
      return true;
    },
  };
}
