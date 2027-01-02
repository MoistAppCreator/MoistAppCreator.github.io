// Loads the atlas, backgrounds and turns atlas entries into sprite frames the renderer can draw.
const BASE = new URL('../../assets/', import.meta.url).href;
export const assetUrl = p => BASE + p;
export async function loadAssets(renderer, onProgress = () => {}) {
  const atlas = await (await fetch(BASE + 'atlas.json')).json();
  const names = Object.keys(atlas.atlases).length ? [...new Set(Object.values(atlas.frames).map(f => f.atlas))] : [], bgs = Object.entries(atlas.backgrounds);
  let done = 0; const total = names.length + bgs.length, images = new Map();
  const get = async url => { const r = await fetch(url); if (!r.ok) throw new Error('Could not load ' + url); const b = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none' }); onProgress(++done / total); return b; };
  await Promise.all([...names.map(async n => images.set(n, [await get(BASE + n), false])), ...bgs.map(async ([n, b]) => images.set(n, [await get(BASE + b.file), true]))]);
  const frames = {};
  const upload = () => {
    for (const [n, [img, smooth]] of images) renderer.texture(n, img, smooth);
    for (const [n, f] of Object.entries(atlas.frames)) { const t = renderer.textures.get(f.atlas); frames[n] = Object.assign(frames[n] || {}, { tex: t, u: f.x / t.w, v: f.y / t.h, du: f.w / t.w, dv: f.h / t.h, w: f.w / f.ppu, h: f.h / f.ppu, px: f.px, py: f.py }); }
    for (const [n, b] of bgs) frames[n] = Object.assign(frames[n] || {}, { tex: renderer.textures.get(n), u: 0, v: 0, du: 1, dv: 1, w: b.w / b.ppu, h: b.h / b.ppu, px: b.px, py: b.py });
  };
  upload(); renderer.onrestore = upload;
  return frames;
}
