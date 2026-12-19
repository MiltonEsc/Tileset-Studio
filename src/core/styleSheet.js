// Style sheet of a reference image: HOW it is drawn, never what it shows. GPT
// fills it once per reference, the user can correct it, and it then drives both
// the image prompt and the composer (pixel size, outline, corners, edges).
// No imports: the server shares this file.
export const STYLE_FIELDS = {
  pixels: [16, 32],
  outline: ['none', 'thin', 'thick'],
  corners: ['square', 'rounded'],
  edge: ['straight', 'rough'],
  colors: [3, 4, 5, 6, 8, 12, 16],
  shading: ['flat', 'cel', 'soft'],
  shapes: ['large', 'mixed', 'small'],
  saturation: ['muted', 'natural', 'vivid'],
  cover: ['thin', 'thick'],
  coverEdge: ['straight', 'wavy', 'dripping', 'tufted'],
}
export const STYLE_DEFAULT = { pixels: 32, outline: 'thin', corners: 'rounded', edge: 'rough', colors: 8, shading: 'cel',
  shapes: 'mixed', saturation: 'natural', cover: 'thin', coverEdge: 'tufted', notes: '' }
const NOTES = 400
const MEASURES = ['tileWidth', 'coverRows', 'cornerSteps', 'outlineWidth']

export const styleFormat = { type: 'json_schema', name: 'style_sheet', strict: true, schema: {
  type: 'object', additionalProperties: false, required: ['measured', ...Object.keys(STYLE_FIELDS), 'notes'],
  properties: {
    // Measuring first: asked directly, the model called a cover of 3/4 of a tile "thin".
    measured: { type: 'object', additionalProperties: false, required: MEASURES,
      properties: Object.fromEntries(MEASURES.map(k => [k, { type: 'integer', minimum: 0, maximum: 64 }])) },
    ...Object.fromEntries(Object.entries(STYLE_FIELDS).map(([k, list]) => [k, { type: typeof list[0] === 'number' ? 'integer' : 'string', enum: list }])),
    notes: { type: 'string', pattern: `^.{1,${NOTES}}$` },
  } } }

export const styleInstructions = [
  'You are an art director for pixel art platformer games. Look at the attached image and describe only its drawing STYLE, so that another artist can draw a completely different material in the same style.',
  'Judge the terrain tiles, not the background, the text or the layout of the picture.',
  'First fill measured for ONE top tile with a surface layer, counting in art pixels (the visible square blocks): tileWidth, the width of the tile; coverRows, the rows from the top of the layer to the tip of its longest drop; cornerSteps, how many blocks are missing at an outer corner; outlineWidth, the width of the dark contour (0 if there is none). The other fields must agree with these numbers.',
  'pixels: art pixels along one game tile. Count the visible square blocks across the width of one tile: 16 when there are about 20 or fewer, 32 when there are more.',
  'outline: the dark line around the silhouette of a piece. none, thin (hardly visible) or thick (an obvious dark contour).',
  'corners: look at the very corner pixels of a platform: rounded when even one or two are missing or stepped, square only when the corner is a perfect right angle. edge: rough when the sides of the ground are irregular, else straight.',
  'colors: how many different colours one single material uses, without its outline (not the whole picture).',
  'shading: flat (hardly any light), cel (two or three hard-edged tones per form) or soft (gradual ramps or dithering).',
  'shapes: size of the drawn forms (stones, cracks, waves). large when they span about half a tile or more and are few, small when many fit in a tile, else mixed.',
  'saturation: muted, natural or vivid. cover: measure the surface layer (grass, snow) from its top to the tip of its drops: thick when that is more than a third of a tile, else thin. coverEdge: the lower edge and top of that layer: straight, wavy, dripping (long drops hang from it) or tufted (blades stick out on top).',
  'notes: one or two sentences in English on what else makes the craft recognisable: how tones are stepped, how clusters are cut, contrast, how simple the forms are. Never mention materials, objects, colours by name, or anything the picture shows.',
].join(' ')

// A complete, valid sheet from whatever was saved or answered.
export function readStyle(raw) {
  const out = { ...STYLE_DEFAULT }
  for (const [k, list] of Object.entries(STYLE_FIELDS)) if (list.includes(raw?.[k])) out[k] = raw[k]
  if (typeof raw?.notes === 'string') out.notes = raw.notes.replace(/\s+/g, ' ').trim().slice(0, NOTES)
  return out
}

export function parseStyle(text) {
  const data = JSON.parse(text)
  if (!data || Object.entries(STYLE_FIELDS).some(([k, list]) => !list.includes(data[k]))) throw Error('Invalid style sheet')
  const style = readStyle(data), m = data.measured
  // The numbers win over the words when both are there.
  if (m?.tileWidth >= 8) {
    style.pixels = m.tileWidth <= 22 ? 16 : 32
    if (m.coverRows > 0) style.cover = m.coverRows / m.tileWidth > 0.36 ? 'thick' : 'thin'
    if (m.cornerSteps > 0) style.corners = 'rounded'
  }
  return style
}

export const styleInput = (prompt, image) => [{ role: 'user', content: [
  { type: 'input_text', text: prompt },
  { type: 'input_image', detail: 'high', image_url: 'data:image/png;base64,' + image }] }]

// A reference the model can look at: a PNG of at most 1024 px a side.
export function validReferencePng(png) {
  if (typeof png !== 'string' || png.length > 5700000 || !/^iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(png)) return false
  const bytes = Uint8Array.from(atob(png.slice(0, 64)), c => c.charCodeAt(0)), v = new DataView(bytes.buffer)
  return [v.getUint32(16), v.getUint32(20)].every(n => n >= 1 && n <= 1024)
}

// The part of the sheet that the composer draws itself.
export const composerLook = ({ outline, corners, edge, shading, colors, shapes, cover, coverEdge }) =>
  ({ version: 2, outline, corners, edge, shading, colors, shapes, cover, coverEdge })

// The sheet as drawing orders for the image model.
export function styleLines(style) {
  const n = style.pixels, px = (a, b) => `${Math.round(n * a)} to ${Math.round(n * b)} art pixels`
  return [
    `Palette: ${style.colors === 3 ? 'exactly 3' : `at most ${style.colors}`} solid colours per material, ${{ muted: 'muted and greyish', natural: 'of natural saturation', vivid: 'bright and highly saturated' }[style.saturation]}.`,
    { flat: 'Shading: flat colour planes with almost no light modelling.',
      cel: 'Shading: like a cartoon sticker. The ground is ONE flat base colour. Each shape on it is ONE flat lighter colour with ONE darker band along its lower edge. No rings, rims, veins, gradients or extra tones.',
      soft: 'Shading: gradual ramps of several close tones that model volume.' }[style.shading],
    { large: `Form: very few, big and simple shapes, each ${px(0.4, 0.9)} wide, with calm empty areas of base colour between them. No small details, cracks, specks or texture.`,
      mixed: `Form: large, medium and small shapes mixed, the largest ${px(0.4, 0.65)} wide.`,
      small: `Form: many small shapes, ${px(0.12, 0.3)} wide, evenly spread.` }[style.shapes],
    style.notes && `Craft notes from the art director: ${style.notes}`,
  ].filter(Boolean)
}
