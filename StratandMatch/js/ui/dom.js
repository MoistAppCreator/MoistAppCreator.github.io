export const el = (tag, props = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(props)) k === 'class' ? e.className = v : k === 'style' ? Object.assign(e.style, v) : k in e ? e[k] = v : e.setAttribute(k, v); e.append(...kids.filter(k => k != null)); return e; };
export const ui = n => new URL(`../../assets/ui/${n}.png`, import.meta.url).href;
