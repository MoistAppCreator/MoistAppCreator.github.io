// Every visual option that can be chosen in the picker. Index 0 is always "off".
export const FX_MODES = {
  ao: [
    { name: 'Off', note: 'No contact shading.' },
    { name: 'Soft contact', note: 'A gentle dark pool where a sprite meets the ground.' },
    { name: 'Tight contact', note: 'A narrow, dark edge that separates sprites from the background.' },
    { name: 'Wide halo', note: 'Large soft shading, strongest where many units crowd together.' },
    { name: 'Cast shadow', note: 'The shape of each sprite falls away from the light on the ground.' },
    { name: 'Layered', note: 'Tight edge, soft pool and cast shadow together.' },
  ],
  light: [
    { name: 'Off', note: 'Flat original lighting.' },
    { name: 'Warm points', note: 'Daylight. Shots, explosions and fire units light what is near them.' },
    { name: 'Dusk', note: 'Darker scene, so every light stands out.' },
    { name: 'Pixel bands', note: 'Light falls off in hard steps to match the pixel art.' },
    { name: 'Rim light', note: 'Sprites catch light on the side that faces it.' },
    { name: 'Firelight', note: 'Dusk with rim light, and lights that flicker.' },
  ],
  grade: [
    { name: 'Off', note: 'Original colours.' },
    { name: 'Tint', note: 'A light wash of the team colour.' },
    { name: 'Split tone', note: 'Team colour in the shadows, a matching warm or cool tone in the highlights.' },
    { name: 'Bold', note: 'Strong contrast and a clear team mood.' },
    { name: 'Edge glow', note: 'Natural colours in the middle, team colour towards the screen edges.' },
    { name: 'Colour focus', note: 'Team hues stay vivid, other hues are toned down.' },
  ],
  trail: [
    { name: 'Off', note: 'No trails.' },
    { name: 'Ribbon', note: 'A smooth band that narrows and fades.' },
    { name: 'Afterimage', note: 'Fading copies of the sprite itself.' },
    { name: 'Embers', note: 'Small sparks that drift and fall.' },
    { name: 'Pixel steps', note: 'Square blocks that shrink in steps.' },
    { name: 'Smoke', note: 'Soft puffs that grow and rise.' },
  ],
  charge: [
    { name: 'Off', note: 'No attack warning.' },
    { name: 'Ramp', note: 'The border brightens steadily until the strike.' },
    { name: 'Clock sweep', note: 'The border fills clockwise. A full ring means attack.' },
    { name: 'Rising fill', note: 'The border fills from the feet to the head.' },
    { name: 'Quickening pulse', note: 'The border blinks faster and faster.' },
    { name: 'Heat up', note: 'The border grows thicker and shifts from team colour to white.' },
  ],
};
// Team palettes, used by grading, borders and lights. Colours are linear-ish 0..1.
export const TEAMS = {
  fire:  { main: [1.00, 0.42, 0.12], shadow: [0.34, 0.08, 0.16], high: [1.00, 0.86, 0.62] },
  stone: { main: [0.56, 0.70, 0.92], shadow: [0.13, 0.17, 0.30], high: [0.94, 0.95, 0.90] },
  tree:  { main: [0.48, 0.90, 0.34], shadow: [0.06, 0.22, 0.17], high: [0.98, 0.97, 0.72] },
  none:  { main: [1, 1, 1], shadow: [0.2, 0.2, 0.2], high: [1, 1, 1] },
  enemy: { main: [0.95, 0.20, 0.28], shadow: [0.2, 0.05, 0.08], high: [1, 0.8, 0.8] },
};
