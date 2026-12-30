'use strict'
const $ = (s) => document.querySelector(s),
  el = (id) => document.getElementById(id)
const screenCanvas = el('screen'),
  overlay = el('overlay'),
  stage = el('stage'),
  paper = el('paper'),
  menu = el('menu'),
  dialog = $('dialog'),
  form = $('form')
const clamp = (x, a, b) => Math.max(a, Math.min(b, x)),
  esc = (s) => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;')
const icon = (key, size = 18) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[
    key
  ]
    .map(
      ([tag, attrs]) =>
        '<' +
        tag +
        ' ' +
        Object.entries(attrs)
          .map(([a, b]) => a + '="' + b + '"')
          .join(' ') +
        '/>',
    )
    .join('')}</svg>`
const btn = (id, key, title, text = '', cls = '', disabled = false) =>
  `<button type="button" data-id="${esc(id)}" title="${esc(title)}" aria-label="${esc(title)}" class="${cls}" ${disabled ? 'disabled' : ''}>${key ? icon(key) : ''}${text}</button>`
const sep = '<div class="sep"></div>',
  grow = '<div class="grow"></div>'
let timer
function say(t) {
  el('toast').textContent = t
  el('toast').hidden = false
  clearTimeout(timer)
  timer = setTimeout(() => (el('toast').hidden = true), 3000)
}
function canvas(w, h) {
  let a = document.createElement('canvas')
  a.width = w
  a.height = h
  return a
}
const ctx = (a) => a.getContext('2d'),
  copy = (a) => {
    let b = canvas(a.width, a.height)
    ctx(b).drawImage(a, 0, 0)
    return b
  }
const layer = (name, w, h) => ({
  name,
  img: canvas(w, h),
  visible: true,
  opacity: 100,
  blend: 'source-over',
  lock: false,
})
function documentOf(w, h, name) {
  return {
    w,
    h,
    name,
    layers: [],
    a: 0,
    history: [],
    idx: -1,
    z: 1,
    x: 0,
    y: 0,
    fit: true,
    sel: null,
    guides: [],
  }
}
let docs = [],
  d,
  tool = 'Brush',
  size = 28,
  opacity = 100,
  hardness = 100,
  mode = 'source-over',
  tolerance = 25,
  shape = 'Outline',
  gradient = 'Linear',
  font = 'Arial',
  fontSize = 72,
  bold = false,
  curve = 40
let drag = null,
  space = false,
  source = null,
  clipboard = null,
  showHistory = false,
  importing = false,
  grid = false
const active = () => d.layers[d.a],
  fresh = () => canvas(d.w, d.h),
  canEdit = () => {
    if (active().lock || !active().visible) {
      say('Unlock and show this layer to edit it')
      return false
    }
    return true
  }
const tools = [
  ['Move', 'Move pixels', 'V'],
  ['SquareDashed', 'Rectangle select', 'M'],
  ['CircleDashed', 'Ellipse select', 'O'],
  ['Lasso', 'Lasso select', 'L'],
  ['WandSparkles', 'Magic wand', 'W'],
  ['Crop', 'Crop', 'C'],
  null,
  ['Brush', 'Paintbrush', 'B'],
  ['Pencil', 'Pencil', 'P'],
  ['Eraser', 'Eraser', 'E'],
  ['PaintBucket', 'Paint bucket', 'F'],
  ['Blend', 'Gradient', 'G'],
  ['Pipette', 'Color picker', 'I'],
  ['Stamp', 'Clone stamp', 'S'],
  ['Replace', 'Recolor', 'R'],
  null,
  ['Type', 'Text', 'T'],
  ['Slash', 'Line', 'U'],
  ['Square', 'Rectangle', 'Q'],
  ['Circle', 'Ellipse', 'A'],
  ['Triangle', 'Triangle', 'Y'],
  ['Spline', 'Curve', 'K'],
  ['ArrowUp', 'Arrow', 'J'],
  ['Star', 'Star', 'N'],
  ['Hexagon', 'Polygon', '6'],
  ['RectangleHorizontal', 'Rounded rectangle', '8'],
  null,
  ['Hand', 'Pan', 'H'],
  ['ZoomIn', 'Zoom', 'Z'],
]
const info = () => tools.find((t) => t?.[0] === tool),
  is = (list) => list.split(' ').includes(tool)
const blends = {
  'source-over': 'Normal',
  multiply: 'Multiply',
  screen: 'Screen',
  overlay: 'Overlay',
  darken: 'Darken',
  lighten: 'Lighten',
  'color-dodge': 'Color dodge',
  'color-burn': 'Color burn',
  'hard-light': 'Hard light',
  'soft-light': 'Soft light',
  difference: 'Difference',
  exclusion: 'Exclusion',
  hue: 'Hue',
  saturation: 'Saturation',
  color: 'Color',
  luminosity: 'Luminosity',
  lighter: 'Add',
}
function compose(out, layers = d.layers) {
  let c = ctx(out)
  c.save()
  c.clearRect(0, 0, out.width, out.height)
  for (let l of layers)
    if (l.visible) {
      c.globalAlpha = l.opacity / 100
      c.globalCompositeOperation = l.blend
      c.drawImage(l.img, 0, 0)
    }
  c.restore()
  return out
}
function render() {
  compose(screenCanvas)
  outline()
}
function outline() {
  let c = ctx(overlay)
  c.clearRect(0, 0, d.w, d.h)
  if (!d.sel) return
  let { edge, x, y, w, h } = d.sel
  if (tool === 'Crop') {
    c.fillStyle = '#0007'
    c.beginPath()
    c.rect(0, 0, d.w, d.h)
    c.rect(x, y, w, h)
    c.fill('evenodd')
  }
  c.drawImage(edge, d.sel.dx || 0, d.sel.dy || 0)
}
function snapshots() {
  return d.layers.map((l) => ({ ...l }))
}
function commit(name) {
  if (d.idx >= 0) d.dirty = true
  d.history.splice(++d.idx)
  d.history.push({ name, w: d.w, h: d.h, layers: snapshots(), a: d.a, sel: d.sel, guides: d.guides })
  // History shares unchanged canvases. Retain a bounded number of unique bitmap pixels.
  let seen = new Set(),
    pixels = 0
  for (let i = d.idx; i >= 0; i--) {
    let h = d.history[i]
    for (let img of [...h.layers.map((l) => l.img), h.sel?.mask, h.sel?.edge])
      if (img && !seen.has(img)) {
        seen.add(img)
        pixels += img.width * img.height
      }
    if ((pixels > 48e6 || d.idx - i >= 50) && i < d.idx - 1) {
      d.history.splice(0, i + 1)
      d.idx -= i + 1
      break
    }
  }
  refresh()
}
function restore(i) {
  let h = d.history[i]
  if (!h) return
  if (h.w !== d.w || h.h !== d.h) d.fit = true
  Object.assign(d, {
    dirty: true,
    w: h.w,
    h: h.h,
    a: h.a,
    layers: h.layers.map((l) => ({ ...l })),
    sel: h.sel,
    guides: h.guides,
    idx: i,
  })
  refresh()
}
function openDoc(doc) {
  finishTransform(true)
  docs.push(doc)
  d = doc
  source = null
  commit('Open ' + d.name)
}
function refresh() {
  if (screenCanvas.width !== d.w || screenCanvas.height !== d.h)
    for (let a of [screenCanvas, overlay]) {
      a.width = d.w
      a.height = d.h
    }
  render()
  tabs()
  bar()
  panels()
  layout()
  document.title = d.name + ' — tspaint.net'
}
function thumb(img) {
  let scale = Math.min(100 / img.width, 160 / img.height),
    a = canvas(Math.max(1, Math.round(img.width * scale)), Math.max(1, Math.round(img.height * scale)))
  ctx(a).drawImage(img, 0, 0, a.width, a.height)
  return a
}
function tabs() {
  d.preview = thumb(screenCanvas)
  let t = el('tabs')
  t.innerHTML =
    docs
      .map(
        (doc, i) =>
          `<div data-id="tab${i}" class="${doc === d ? 'current' : ''}">${esc(doc.name)}${btn('close' + i, 'X', 'Close document')}</div>`,
      )
      .join('') + btn('New', 'Plus', 'New image')
  docs.forEach((doc, i) => t.children[i].prepend(doc.preview))
  $('.current').scrollIntoView({ block: 'nearest', inline: 'nearest' })
}
function layout() {
  if (!d) return
  let W = stage.clientWidth,
    H = stage.clientHeight
  if (d.fit) {
    d.z = Math.max(
      0.01,
      Math.min(1, (W - Math.min(100, W * 0.12)) / d.w, (H - Math.min(96, H * 0.14)) / d.h),
    )
    d.x = d.y = 0
  }
  let w = d.w * d.z,
    h = d.h * d.z
  Object.assign(paper.style, {
    width: w + 'px',
    height: h + 'px',
    left: Math.round((W - w) / 2 + d.x) + 'px',
    top: Math.round((H - h) / 2 + d.y) + 'px',
    imageRendering: d.z >= 3 ? 'pixelated' : 'auto',
  })
  drawRulers()
  el('grid').style.background = grid
    ? 'linear-gradient(#8886 1px,transparent 1px),linear-gradient(90deg,#8886 1px,transparent 1px)'
    : ''
  el('grid').style.backgroundSize =
    (d.z >= 8 ? d.z : d.z * 50) + 'px ' + (d.z >= 8 ? d.z : d.z * 50) + 'px'
  if (!el('zoom'))
    $('footer').innerHTML =
      icon('Scan', 16) +
      '<span id="dim"></span>' +
      sep +
      '<span id="pos" class="optional"></span>' +
      grow +
      '<span id="hint" class="optional"></span>' +
      grow +
      btn('Zoom out', 'Minus', 'Zoom out') +
      '<input aria-label="Zoom" type="range" id="zoom" min="-70" max="50">' +
      btn('Zoom in', 'Plus', 'Zoom in') +
      btn('Actual size', null, 'Actual size', '<span id="pct"></span>') +
      sep +
      btn('Fit', 'Maximize', 'Fit to window')
  el('dim').textContent = d.w + ' × ' + d.h + ' px'
  el('pct').textContent = Math.round(d.z * 100) + '%'
  el('zoom').value = Math.log2(d.z) * 10
  paintRange(el('zoom'))
  if (transformSession) {
    positionTransform()
    el('hint').textContent = 'Drag corners to scale • Ctrl, ⌘ or Alt-drag to rotate • Shift snaps to 15°'
    return
  }
  el('hint').textContent =
    {
      Stamp: 'Alt-click to set the clone source',
      Replace: 'Brush to replace the secondary color',
      Move: 'Shift-drag to copy • Alt-drag to move selection outline',
      Crop: 'Drag a rectangle, then press Enter',
      ZoomIn: 'Click to zoom in • Right-click to zoom out',
      Type: 'Click to add or edit text • Shift-click for new text',
    }[tool] || ''
}
function zoom(z, x = 0, y = 0) {
  let r = clamp(z, 0.01, 32) / d.z
  d.x = x + (d.x - x) * r
  d.y = y + (d.y - y) * r
  d.z *= r
  d.fit = false
  layout()
}
new ResizeObserver(layout).observe(stage)
function paintRange(a) {
  a.style.setProperty('--v', ((a.value - a.min) / (a.max - a.min)) * 100 + '%')
}
const options = (values, value) =>
  Object.entries(values)
    .map(([k, v]) => `<option value="${k}" ${k == value ? 'selected' : ''}>${v}</option>`)
    .join('')
function select(id, values, value) {
  return `<select aria-label="${id}" id="${id}">${options(Array.isArray(values) ? Object.fromEntries(values.map((v) => [v, v])) : values, value)}</select>`
}
function num(id, value, max = 100, min = 0, unit = '%') {
  return `<span class="field"><input aria-label="${id}" type="number" id="${id}" min="${min}" max="${max}" value="${value}">${unit}</span>`
}
function slider(name, v, max = 100, min = 0, unit = '%') {
  return `<label>${name}<input type="range" aria-label="${name} slider" id="r${name}" min="${min}" max="${max}" value="${v}">${num(name, v, max, min, unit)}</label>`
}
function bar() {
  if (transformSession) return transformBar()
  let s =
    btn('Undo', 'Undo2', 'Undo (Ctrl+Z)', '', '', !d.idx) +
    btn('Redo', 'Redo2', 'Redo (Ctrl+Shift+Z)', '', '', d.idx === d.history.length - 1) +
    sep +
    btn('Tools', tool, 'Choose tool', info()[1] + icon('ChevronDown', 14)) +
    sep
  if (
    is(
      'Brush Eraser Stamp Replace Slash Square Circle Triangle ArrowUp Star Hexagon RectangleHorizontal Spline',
    )
  )
    s += slider('Size', size, 500, 1, 'px')
  if (is('Brush Eraser Stamp')) s += slider('Hardness', hardness)
  if (is('Type'))
    s +=
      select('Font', fonts, font) +
      num('FontSize', fontSize, 1600, 1, 'px') +
      btn('Bold', null, 'Bold', '<b>B</b>', bold ? 'active' : '')
  if (is('Square Circle Triangle ArrowUp Star Hexagon RectangleHorizontal'))
    s += select('Style', ['Outline', 'Fill', 'Fill and outline'], shape)
  if (is('Square Triangle ArrowUp Star Hexagon RectangleHorizontal'))
    s += '<label>Roundness ' + num('Roundness', cornerRadius, 1000, 0, 'px') + '</label>'
  if (shapeTool())
    s +=
      '<label class="checks"><input type="checkbox" id="separateShapes" ' +
      (separateShapes ? 'checked' : '') +
      '>New layer</label>'
  if (is('Star Hexagon'))
    s +=
      '<label>' +
      (tool === 'Star' ? 'Points' : 'Sides') +
      num('Sides', polygonSides, 32, 3, '') +
      '</label>'
  if (is('Spline')) s += slider('Bend', curve, 200, -200)
  if (is('Blend')) s += select('Gradient', ['Linear', 'Radial', 'Reflected'], gradient)
  if (is('PaintBucket WandSparkles Replace')) s += slider('Tolerance', tolerance)
  if (
    is(
      'Brush Pencil Eraser Stamp PaintBucket Blend Slash Square Circle Triangle ArrowUp Star Hexagon RectangleHorizontal Type Replace Spline',
    )
  )
    s += slider('Opacity', opacity)
  if (is('Brush Pencil Blend')) s += sep + ' Mode ' + select('Mode', blends, mode)
  if (is('Crop')) s += btn('Crop to selection', 'Check', 'Apply crop', 'Apply', 'primary', !d.sel)
  if (is('Move'))
    s +=
      '<label class="checks"><input id="autoSelect" type="checkbox" ' +
      (autoSelect ? 'checked' : '') +
      '>Auto-select layer</label>'
  if (is('Move Type') && active().text) s += btn('Edit text', 'Type', 'Edit text', 'Edit text')
  if (is('Move')) s += btn('Transform', 'Scaling', shortcut(keys.Transform), 'Transform')
  if (is('SquareDashed CircleDashed Lasso Move WandSparkles Crop'))
    s += btn('Deselect', 'X', 'Deselect', 'Deselect', '', !d.sel)
  if (is('Move')) s += btn('Remove background', 'WandSparkles', 'Remove background', 'Remove background')
  if (is('Hand ZoomIn'))
    s += btn('Fit', 'Maximize', 'Fit to window', 'Fit') + btn('Actual size', null, 'Actual size', '100%')
  if (is('Pipette')) s += 'Sample visible colors'
  el('bar').innerHTML = s
  document.querySelectorAll('#bar input[type=range]').forEach(paintRange)
  el('tools').innerHTML =
    tools
      .map((t) =>
        t ? btn(t[0], t[0], t[1] + ' (' + t[2] + ')', '', t[0] === tool ? 'active' : '') : '<hr>',
      )
      .join('') + '<hr>'
  stage.style.cursor =
    is('Hand') || space
      ? 'grab'
      : is('Move')
        ? 'move'
        : is('ZoomIn')
          ? 'zoom-in'
          : is('Type')
            ? 'text'
            : 'crosshair'
}
// Committed layer bitmaps are immutable. Duplicates share pixels but need separate DOM nodes.
const thumbnails = new WeakMap()
function layerThumb(img) {
  if (!thumbnails.has(img)) thumbnails.set(img, thumb(img))
  return copy(thumbnails.get(img))
}
function panels() {
  el('panels').innerHTML =
    btn('Layers', 'Layers', 'Layers', 'Layers', !showHistory ? 'chosen' : '') +
    btn('History', 'History', 'History', 'History', showHistory ? 'chosen' : '')
  let list = el('list'),
    l = active(),
    actions = el('layerbar')
  el('props').hidden = actions.hidden = showHistory
  if (showHistory) {
    list.innerHTML = d.history
      .map((h, i) => btn('hist' + i, null, h.name, esc(h.name), i === d.idx ? 'selected' : ''))
      .join('')
    list.children[d.idx].scrollIntoView({ block: 'nearest' })
    return
  }
  el('props').innerHTML =
    select('BlendMode', blends, l.blend) +
    '<label>Opacity ' +
    num('LayerOpacity', l.opacity) +
    '</label>'
  list.innerHTML = ''
  d.layers.forEach((l, i) => {
    let a = document.createElement('div')
    a.className = 'layer' + (d.a === i ? ' selected' : '')
    a.dataset.id = 'layer' + i
    a.draggable = true
    a.innerHTML =
      btn('vis' + i, l.visible ? 'Eye' : 'EyeOff', l.visible ? 'Hide layer' : 'Show layer') +
      '<span title="Double-click to rename">' +
      esc(l.name) +
      '</span>' +
      btn(
        'lock' + i,
        l.lock ? 'Lock' : 'LockOpen',
        l.lock ? 'Unlock layer' : 'Lock layer',
        '',
        l.lock ? '' : 'unlock',
      )
    a.children[1].before(layerThumb(l.img))
    a.querySelector('canvas').className = 'checker'
    if (l.text) {
      a.querySelector('canvas').replaceWith(
        Object.assign(document.createElement('button'), {
          className: 'typeBadge',
          innerHTML: icon('Type'),
          title: 'Edit text',
        }),
      )
      a.querySelector('.typeBadge').dataset.id = 'editType' + i
    }
    a.ondblclick = () => command(l.text ? 'Edit text' : 'Rename layer')
    a.ondragstart = (e) => e.dataTransfer.setData('text/plain', i)
    a.ondragover = (e) => e.preventDefault()
    a.ondrop = (e) => {
      if (e.dataTransfer.files.length) return
      e.preventDefault()
      let j = Number(e.dataTransfer.getData('text/plain'))
      if (d.layers[j]) reorder(j, i)
    }
    list.prepend(a)
  })
  actions.innerHTML = [
    ['Add layer', 'Plus'],
    ['Duplicate layer', 'Copy'],
    ['Merge down', 'Merge', !d.a],
    ['Move up', 'ArrowUp', d.a === d.layers.length - 1],
    ['Move down', 'ArrowDown', !d.a],
    ['Delete layer', 'Trash2', d.layers.length === 1],
  ]
    .map(([n, k, f]) => btn(n, k, n, '', '', f))
    .join('')
}
function reorder(i, j) {
  finishTransform(true)
  if (j < 0 || j >= d.layers.length || i === j) return
  d.layers.splice(j, 0, d.layers.splice(i, 1)[0])
  d.a = j
  commit('Reorder layers')
}
function insert(l) {
  d.layers.splice(++d.a, 0, l)
  showHistory = false
  commit('Add ' + l.name)
  $('.selected').scrollIntoView({ block: 'nearest' })
}
let fg = '#36dbb4',
  bg = '#ffffff',
  hue = 165,
  sat = 0.75,
  val = 0.86
const rgbOf = (color) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)),
  hexOf = (a) =>
    '#' +
    Array.from(a)
      .slice(0, 3)
      .map((x) => Math.round(x).toString(16).padStart(2, '0'))
      .join('')
function color(hex) {
  if (hex) {
    let [r, g, b] = rgbOf(hex).map((x) => x / 255),
      v = Math.max(r, g, b),
      delta = v - Math.min(r, g, b)
    if (delta)
      hue =
        ((v === r ? (g - b) / delta : v === g ? 2 + (b - r) / delta : 4 + (r - g) / delta) * 60 + 360) %
        360
    sat = v ? delta / v : 0
    val = v
    fg = hex
  } else
    fg = hexOf(
      [5, 3, 1].map((n) => {
        let k = (n + hue / 60) % 6
        return 255 * val * (1 - sat * Math.max(0, Math.min(k, 4 - k, 1)))
      }),
    )
  $('#sv i').style.cssText = 'left:' + sat * 100 + '%;top:' + (1 - val) * 100 + '%'
  el('sv').style.backgroundColor = 'hsl(' + hue + ' 100% 50%)'
  $('#hue i').style.left = hue / 3.6 + '%'
  el('native').value = fg
  el('hex').value = fg.slice(1).toUpperCase()
  el('rgb').textContent = rgbOf(fg).join(', ')
  el('inks').innerHTML =
    `<button class="ink" data-id="Secondary" title="Secondary color" style="background:${bg};left:22px;top:22px"></button><button class="ink" data-id="Primary" title="Primary color" style="background:${fg};left:4px;top:4px"></button>` +
    btn('Swap', 'ArrowLeftRight', 'Swap colors (X)') +
    btn('Reset', null, 'Default colors (D)', '◩')
  el('inks').children[2].style.right = '0'
  el('inks').lastChild.style.cssText = 'bottom:0;left:4px'
}
for (let id of ['sv', 'hue']) {
  let a = el(id)
  a.onpointerdown = (e) => {
    a.setPointerCapture(e.pointerId)
    a.onpointermove(e)
  }
  a.onpointermove = (e) => {
    if (!a.hasPointerCapture(e.pointerId)) return
    let r = a.getBoundingClientRect(),
      x = clamp((e.clientX - r.left) / r.width, 0, 1)
    if (id === 'sv') {
      sat = x
      val = clamp((r.bottom - e.clientY) / r.height, 0, 1)
    } else hue = x * 360
    color()
  }
}
el('swatches').innerHTML =
  'ffffff c6cbd3 858b96 484e59 12151a f4505c ff8948 ffc84a aadd55 50cd85 28d6bb 42c7ec 498bf9 605eee 9e68ee de6cd6 fa76a9 f2b997 a66b55 634536'
    .split(' ')
    .map(
      (k) =>
        '<button aria-label="#' + k + '" data-id="#' + k + '" style="background:#' + k + '"></button>',
    )
    .join('')
el('pick').innerHTML = btn('Pipette', 'Pipette', 'Color picker')
document.oninput = (e) => {
  let a = e.target,
    k = a.id,
    v = a.value
  if (k === 'native') color(v)
  if (a.type === 'range') {
    paintRange(a)
    if (k === 'zoom') {
      zoom(2 ** (+v / 10))
      return
    }
    if (k.startsWith('r')) {
      k = k.slice(1)
      el(k).value = v
    }
  }
  if (a.type === 'number' && v === '') return
  if (a.type === 'number') {
    v = clamp(+v, +a.min, +a.max)
    if (el('r' + k)) {
      el('r' + k).value = v
      paintRange(el('r' + k))
    }
  }
  switch (k) {
    case 'Roundness':
      cornerRadius = +v
      break
    case 'separateShapes':
      separateShapes = a.checked
      break
    case 'Sides':
      polygonSides = Math.round(+v)
      break
    case 'autoSelect':
      autoSelect = a.checked
      break
    case 'Size':
      size = +v
      break
    case 'Opacity':
      opacity = +v
      break
    case 'Hardness':
      hardness = +v
      break
    case 'Tolerance':
      tolerance = +v
      break
    case 'Mode':
      mode = v
      break
    case 'Style':
      shape = v
      break
    case 'Bend':
      curve = +v
      break
    case 'Font':
      font = v
      break
    case 'FontSize':
      fontSize = +v
      break
    case 'Gradient':
      gradient = v
      break
    case 'LayerOpacity':
      active().opacity = +v
      render()
      break
    case 'BlendMode':
      active().blend = v
      commit('Layer blend mode')
      break
  }
}
document.onchange = (e) => {
  let a = e.target
  if (a.type === 'number') a.value = clamp(+a.value, +a.min, +a.max)
  if (a.id === 'LayerOpacity') commit('Layer opacity')
  if (a.id === 'hex') color(/^[a-f0-9]{6}$/i.test(a.value) ? '#' + a.value : fg)
}
function masked(img, sel = d.sel, op = 'destination-in') {
  if (sel) {
    let c = ctx(img)
    c.save()
    c.globalCompositeOperation = op
    c.drawImage(sel.mask, 0, 0)
    c.restore()
  }
  return img
}
function combineSelection(mask, add, subtract) {
  if (!d.sel || (!add && !subtract)) return selection(mask)
  let a = copy(d.sel.mask),
    c = ctx(a)
  if (subtract) c.globalCompositeOperation = 'destination-out'
  c.drawImage(mask, 0, 0)
  return selection(a)
}
function selection(mask) {
  let w = d.w,
    h = d.h,
    a = ctx(mask).getImageData(0, 0, w, h).data,
    edge = fresh(),
    c = ctx(edge),
    im = c.createImageData(w, h),
    b = im.data,
    left = w,
    top = h,
    right = -1,
    bottom = -1
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let i = (y * w + x) * 4 + 3
      if (!a[i]) continue
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
      if (
        !x ||
        !y ||
        x === w - 1 ||
        y === h - 1 ||
        !a[i - 4] ||
        !a[i + 4] ||
        !a[i - w * 4] ||
        !a[i + w * 4]
      ) {
        let k = (x + y) % 14 < 7 ? 255 : 0
        b[i] = 255
        b[i - 1] = b[i - 2] = b[i - 3] = k
      }
    }
  c.putImageData(im, 0, 0)
  return right < 0 ? null : { mask, edge, x: left, y: top, w: right - left + 1, h: bottom - top + 1 }
}
function flood(x, y, col, all) {
  let w = d.w,
    h = d.h,
    img = fresh(),
    c = ctx(img),
    out = c.createImageData(w, h),
    b = out.data,
    a = ctx(active().img).getImageData(0, 0, w, h).data,
    i = (y * w + x) * 4,
    t = tolerance * 2.55,
    stack = all ? null : new Int32Array(w * h),
    n = 0
  function visit(p) {
    let j = p * 4
    if (
      b[j + 3] ||
      Math.abs(a[j] - a[i]) > t ||
      Math.abs(a[j + 1] - a[i + 1]) > t ||
      Math.abs(a[j + 2] - a[i + 2]) > t ||
      Math.abs(a[j + 3] - a[i + 3]) > t
    )
      return
    b[j] = col[0]
    b[j + 1] = col[1]
    b[j + 2] = col[2]
    b[j + 3] = 255
    if (stack) stack[n++] = p
  }
  if (all) for (let j = 0; j < w * h; j++) visit(j)
  else {
    visit(i / 4)
    while (n) {
      let p = stack[--n]
      if (p % w) visit(p - 1)
      if (p % w < w - 1) visit(p + 1)
      if (p >= w) visit(p - w)
      if (p < w * (h - 1)) visit(p + w)
    }
  }
  c.putImageData(out, 0, 0)
  return img
}
function paint(base, ink, op = 'source-over', alpha = opacity / 100, out = fresh()) {
  let c = ctx(out)
  c.clearRect(0, 0, out.width, out.height)
  c.drawImage(base, 0, 0)
  c.save()
  c.globalCompositeOperation = op
  c.globalAlpha = alpha
  c.drawImage(masked(ink), 0, 0)
  c.restore()
  active().img = out
}
function point(e) {
  let r = paper.getBoundingClientRect()
  return [Math.floor((e.clientX - r.left) / d.z), Math.floor((e.clientY - r.top) / d.z)]
}
function offset(a, x, y) {
  let b = fresh()
  ctx(b).drawImage(a, x, y)
  return b
}
function stroke(x, y) {
  let g = drag,
    c = ctx(g.ink),
    dx = x - g.lastX,
    dy = y - g.lastY,
    n = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (tool === 'Pencil' ? 1 : Math.max(1, size * 0.09))))
  for (let i = 1; i <= n; i++) {
    let u = g.lastX + (dx * i) / n,
      v = g.lastY + (dy * i) / n
    if (tool === 'Pencil') {
      c.fillStyle = g.col
      c.fillRect(Math.round(u), Math.round(v), 1, 1)
    } else c.drawImage(g.tip, u - g.tip.width / 2, v - g.tip.height / 2)
  }
  // Repaint only the changed rectangle from the pre-stroke bitmap. This also
  // prevents repeated passes within one stroke from accumulating opacity.
  let padding = tool === 'Pencil' ? 2 : Math.ceil(size / 2) + 3
  let X = Math.max(0, Math.min(x, g.lastX) - padding),
    Y = Math.max(0, Math.min(y, g.lastY) - padding)
  let w = Math.min(d.w, Math.max(x, g.lastX) + padding) - X,
    h = Math.min(d.h, Math.max(y, g.lastY) + padding) - Y
  g.lastX = x
  g.lastY = y
  if (w <= 0 || h <= 0) return
  // Most strokes can composite the dirty region directly from the shared ink.
  let ink = g.ink
  if (d.sel || tool === 'Stamp' || tool === 'Replace') {
    if (!g.patch || g.patch.width < w || g.patch.height < h) g.patch = canvas(w, h)
    ink = g.patch
    const patch = ctx(ink)
    patch.globalCompositeOperation = 'copy'
    patch.drawImage(g.ink, -X, -Y)
    if (tool === 'Stamp') {
      patch.globalCompositeOperation = 'source-in'
      patch.drawImage(source.img, g.sx - source.x - X, g.sy - source.y - Y)
    }
    if (tool === 'Replace') {
      let a = ctx(g.base).getImageData(X, Y, w, h).data,
        b = patch.getImageData(0, 0, w, h),
        [r, green, blue] = rgbOf(g.col === fg ? bg : fg)
      for (let j = 0; j < a.length; j += 4)
        if (
          Math.max(Math.abs(a[j] - r), Math.abs(a[j + 1] - green), Math.abs(a[j + 2] - blue)) >
            tolerance * 2.55 ||
          !a[j + 3]
        )
          b.data[j + 3] = 0
      patch.putImageData(b, 0, 0)
    }
    if (d.sel) {
      patch.globalCompositeOperation = 'destination-in'
      patch.drawImage(d.sel.mask, -X, -Y)
    }
  }
  let out = ctx(g.out)
  out.save()
  out.clearRect(X, Y, w, h)
  out.drawImage(g.base, X, Y, w, h, X, Y, w, h)
  out.globalAlpha = opacity / 100
  out.globalCompositeOperation =
    tool === 'Eraser' ? 'destination-out' : is('Brush Pencil') ? mode : 'source-over'
  if (ink === g.ink) out.drawImage(ink, X, Y, w, h, X, Y, w, h)
  else out.drawImage(ink, 0, 0, w, h, X, Y, w, h)
  out.restore()
  active().img = g.out
  let display = ctx(screenCanvas)
  display.save()
  display.beginPath()
  display.rect(X, Y, w, h)
  display.clip()
  compose(screenCanvas)
  display.restore()
}
function draw(e) {
  let [x, y] = point(e),
    g = drag,
    { sx, sy, col, ink, base } = g,
    dx = x - sx,
    dy = y - sy
  if (g.pan) {
    d.fit = false
    d.x = g.x + e.clientX - g.cx
    d.y = g.y + e.clientY - g.cy
    layout()
    return
  }
  if (is('Brush Eraser Pencil Replace Stamp')) return stroke(x, y)
  else if (tool === 'Move') {
    if (!e.ctrlKey && !e.metaKey && (dx || dy)) [dx, dy] = snapBox(g.bounds, dx, dy, g.targets)
    else clearSnaps()
    g.dx = dx
    g.dy = dy
    if (!g.subtract) {
      const c = ctx(ink)
      c.clearRect(0, 0, d.w, d.h)
      if (g.back) c.drawImage(g.back, 0, 0)
      c.drawImage(g.part, dx, dy)
      active().img = ink
    }
    if (g.sel)
      d.sel = {
        ...g.sel,
        x: g.sel.x + dx,
        y: g.sel.y + dy,
        dx,
        dy,
      }
  } else {
    if (g.targets && !e.ctrlKey && !e.metaKey) {
      ;[x, y] = snapPoint(x, y, g.targets)
      dx = x - sx
      dy = y - sy
    }
    let c = ctx(ink)
    c.clearRect(0, 0, d.w, d.h)
    c.fillStyle = c.strokeStyle = col
    c.lineWidth = size
    c.lineCap = c.lineJoin = 'round'
    if (e.shiftKey && !is('Lasso Slash Spline Blend ArrowUp')) {
      let r = Math.max(Math.abs(dx), Math.abs(dy))
      dx = dx < 0 ? -r : r
      dy = dy < 0 ? -r : r
      x = sx + dx
      y = sy + dy
    }
    if (e.shiftKey && is('Slash Spline Blend ArrowUp')) {
      let a = (Math.round((Math.atan2(dy, dx) * 4) / Math.PI) * Math.PI) / 4,
        r = Math.hypot(dx, dy)
      x = sx + r * Math.cos(a)
      y = sy + r * Math.sin(a)
    }
    c.beginPath()
    if (is('Circle CircleDashed'))
      c.ellipse((sx + x) / 2, (sy + y) / 2, Math.abs(dx) / 2, Math.abs(dy) / 2, 0, 0, 7)
    else if (is('Slash Spline')) {
      c.moveTo(sx, sy)
      if (tool === 'Slash') c.lineTo(x, y)
      else c.quadraticCurveTo((sx + x) / 2 + (dy * curve) / 100, (sy + y) / 2 - (dx * curve) / 100, x, y)
    } else if (is('Triangle Square ArrowUp Star Hexagon RectangleHorizontal')) {
      shapePath(c, sx, sy, x, y)
    } else if (tool === 'Lasso') {
      g.path.push([x, y])
      for (let p of g.path) c.lineTo(...p)
      c.closePath()
    } else c.rect(sx, sy, dx, dy)
    if (is('SquareDashed CircleDashed Lasso Crop')) {
      c.fill()
      let o = ctx(overlay)
      o.clearRect(0, 0, d.w, d.h)
      o.save()
      o.fillStyle = '#56e9c435'
      o.strokeStyle = '#fff'
      o.lineWidth = 1.5 / d.z
      o.setLineDash([5 / d.z, 4 / d.z])
      o.drawImage(ink, 0, 0)
      o.globalCompositeOperation = 'source-in'
      o.fillRect(0, 0, d.w, d.h)
      o.restore()
      o.save()
      o.strokeStyle = 'white'
      o.lineWidth = 1 / d.z
      o.setLineDash([5 / d.z, 4 / d.z])
      if (tool === 'CircleDashed') {
        o.beginPath()
        o.ellipse((sx + x) / 2, (sy + y) / 2, Math.abs(dx) / 2, Math.abs(dy) / 2, 0, 0, 7)
        o.stroke()
      } else if (tool !== 'Lasso') o.strokeRect(sx, sy, dx, dy)
      o.restore()
      return
    }
    if (tool === 'Blend') {
      let r = Math.hypot(dx, dy) || 1,
        b =
          gradient === 'Radial'
            ? c.createRadialGradient(sx, sy, 0, sx, sy, r)
            : c.createLinearGradient(
                gradient === 'Reflected' ? sx - dx : sx,
                gradient === 'Reflected' ? sy - dy : sy,
                x,
                y,
              )
      if (gradient === 'Reflected') b.addColorStop(0, col === fg ? bg : fg)
      b.addColorStop(gradient === 'Reflected' ? 0.5 : 0, col)
      b.addColorStop(1, col === fg ? bg : fg)
      c.fillStyle = b
      c.fillRect(0, 0, d.w, d.h)
    } else if (is('Slash Spline') || shape === 'Outline') c.stroke()
    else {
      c.fill()
      if (shape !== 'Fill') {
        c.strokeStyle = bg
        c.stroke()
      }
    }
    if (g.shapeLayer) {
      masked(ink)
      const layers = d.layers.slice()
      layers.splice(d.a + 1, 0, g.shapeLayer)
      compose(screenCanvas, layers)
      return
    }
    paint(base, ink, tool === 'Blend' ? mode : 'source-over', opacity / 100, (g.out ??= fresh()))
  }
  render()
}
stage.ondblclick = (e) => {
  if (tool !== 'Move' || transformSession || d.sel || dialog.open) return
  const [x, y] = point(e)
  if (x >= 0 && x < d.w && y >= 0 && y < d.h) {
    const index = hitLayer(x, y, true)
    if (index >= 0) editText(index)
  }
}
stage.oncontextmenu = (e) => e.preventDefault()
stage.onpointerdown = (e) => {
  if (transformSession) return transformDown(e)
  if (drag || guideDrag) return
  document.activeElement.blur()
  let targets
  let [x, y] = point(e),
    pan = space || tool === 'Hand' || e.button === 1,
    col = e.button === 2 ? bg : fg
  if (!pan) {
    if (tool === 'ZoomIn') {
      wheelZoom(e, e.button === 2 ? 0.8 : 1.25)
      return
    }
    if (x < 0 || y < 0 || x >= d.w || y >= d.h) return
    if (
      tool === 'Pipette' ||
      (e.altKey && !is('Stamp SquareDashed CircleDashed Lasso WandSparkles Move'))
    ) {
      let k = hexOf(ctx(screenCanvas).getImageData(x, y, 1, 1).data)
      if (e.button === 2) {
        bg = k
        color(fg)
      } else color(k)
      return
    }
    if (tool === 'WandSparkles') {
      d.sel = combineSelection(flood(x, y, [0, 0, 0], e.shiftKey), e.ctrlKey || e.metaKey, e.altKey)
      commit('Magic wand')
      return
    }
    if (tool === 'Move' && autoSelect && !d.sel) {
      const i = hitLayer(x, y)
      if (i < 0) return
      if (i !== d.a) {
        d.a = i
        panels()
        bar()
        $('.layer.selected')?.scrollIntoView({ block: 'nearest' })
      }
    }
    if (tool === 'Type') {
      const index = e.shiftKey ? -1 : hitLayer(x, y, true)
      if (index < 0 && snapping) [x, y] = snapPoint(x, y, snapTargets(-1))
      clearSnaps()
      editText(index, x, y, col)
      return
    }
    if (!is('SquareDashed CircleDashed Lasso Crop') && !(separateShapes && shapeTool()) && !canEdit())
      return
    if (
      !is('SquareDashed CircleDashed Lasso Crop') &&
      !(separateShapes && shapeTool()) &&
      !(tool === 'Move' && !d.sel && !e.shiftKey) &&
      !requireBitmap()
    )
      return
    if (
      snapping &&
      is('Square Circle Triangle Star ArrowUp Hexagon RectangleHorizontal Slash Spline') &&
      !e.ctrlKey &&
      !e.metaKey
    ) {
      targets = snapTargets(-1)
      ;[x, y] = snapPoint(x, y, targets)
    }
    if (tool === 'PaintBucket') {
      paint(active().img, flood(x, y, rgbOf(col), e.shiftKey))
      commit('Paint bucket')
      return
    }
    if (tool === 'Stamp') {
      if (e.altKey || e.ctrlKey) {
        source = { x, y, img: active().img }
        say('Clone source set')
        return
      }
      if (!source) {
        say('Alt-click to choose a source first')
        return
      }
    }
  }
  stage.setPointerCapture(e.pointerId)
  let base = active().img
  drag = {
    targets,
    add: e.ctrlKey || e.metaKey,
    subtract: e.altKey,
    pan,
    cx: e.clientX,
    cy: e.clientY,
    x: d.x,
    y: d.y,
    sx: x,
    sy: y,
    lastX: x,
    lastY: y,
    col,
    base,
    ink: pan ? null : fresh(),
    path: [[x, y]],
    sel: d.sel,
  }
  if (pan) return
  if (shapeTool() && separateShapes)
    drag.shapeLayer = { ...layer(info()[1], 1, 1), img: drag.ink, opacity }
  if (is('Brush Eraser Pencil Replace Stamp')) drag.out = copy(base)
  if (tool === 'Move') {
    drag.subtract = drag.subtract && !!d.sel
    if (snapping) {
      drag.targets = snapTargets()
      drag.bounds = d.sel || boundsOf(base)
    }
    drag.part = d.sel && !drag.subtract ? masked(copy(base)) : base
    drag.back =
      e.shiftKey || e.altKey ? base : d.sel ? masked(copy(base), d.sel, 'destination-out') : null
  }
  if (is('Brush Stamp Replace Eraser')) {
    let a = (drag.tip = canvas(size + 2, size + 2)),
      c = ctx(a),
      r = size / 2,
      m = r + 1
    c.fillStyle = col
    if (hardness < 100) {
      let b = c.createRadialGradient(m, m, (r * hardness) / 100, m, m, r)
      b.addColorStop(0, col)
      b.addColorStop(1, col + '00')
      c.fillStyle = b
    }
    c.beginPath()
    c.arc(m, m, r, 0, 7)
    c.fill()
  }
  draw(e)
}
stage.onpointermove = (e) => {
  if (transformSession) return transformMove(e)
  let [x, y] = point(e),
    r = stage.getBoundingClientRect()
  el('pos').textContent =
    drag && is('SquareDashed CircleDashed Crop')
      ? Math.abs(x - drag.sx) + ' × ' + Math.abs(y - drag.sy) + ' px'
      : x >= 0 && y >= 0 && x < d.w && y < d.h
        ? x + ', ' + y + ' px'
        : ''
  Object.assign(el('ring').style, {
    display: is('Brush Eraser Replace Stamp') && !space ? 'block' : 'none',
    left: e.clientX - r.left + 'px',
    top: e.clientY - r.top + 'px',
    width: size * d.z + 'px',
    height: size * d.z + 'px',
  })
  if (drag) draw(e)
}
stage.onpointerleave = () => {
  el('ring').style.display = 'none'
  el('pos').textContent = ''
}
stage.onpointerup = (e) => {
  if (transformSession) return transformUp(e)
  if (!drag) return
  let g = drag
  drag = null
  if (g.pan) return
  clearSnaps()
  if (g.shapeLayer) {
    if (boundsOf(g.ink)) insert(g.shapeLayer)
    else render()
    return
  }
  if (tool === 'Move') {
    if (!g.dx && !g.dy && !e.shiftKey) {
      active().img = g.base
      d.sel = g.sel
      render()
      return
    }
    if (active().text) {
      active().text = transformText(active().text, new DOMMatrix().translate(g.dx, g.dy))
      active().img = textImage(active().text)
    }
  }
  if (is('SquareDashed CircleDashed Lasso Crop'))
    d.sel = combineSelection(g.ink, g.add && tool !== 'Crop', g.subtract && tool !== 'Crop')
  if (tool === 'Move' && d.sel) d.sel = selection(offset(g.sel.mask, d.sel.dx, d.sel.dy))
  commit(info()[1])
}
function cancelDrag() {
  clearSnaps()
  cancelGuide()
  if (transformSession?.gesture) {
    transformSession.pose = transformSession.gesture.start
    transformSession.gesture = null
    queueTransform()
  }
  if (drag) {
    active().img = drag.base
    d.sel = drag.sel
    drag = null
    render()
  }
}
stage.onpointercancel = cancelDrag
function wheelZoom(e, r) {
  let b = stage.getBoundingClientRect()
  zoom(d.z * r, e.clientX - b.left - b.width / 2, e.clientY - b.top - b.height / 2)
}
stage.onwheel = (e) => {
  e.preventDefault()
  if (!guideDrag && !drag && !transformSession?.gesture) wheelZoom(e, Math.exp(-e.deltaY * 0.002))
}
function modal(title, body, ok, label = 'Apply') {
  form.innerHTML =
    '<h2>' +
    esc(title) +
    '</h2>' +
    body +
    '<div class="row" style="gap:9px">' +
    grow +
    '<button type="button" id="cancel">Cancel</button><button class="primary">' +
    label +
    '</button></div>'
  el('cancel').onclick = () => dialog.close()
  form.onsubmit = (e) => {
    e.preventDefault()
    if (ok() !== false) dialog.close()
  }
  dialog.showModal()
}
function blank(w = 1200, h = 800, fill = '#ffffff', name = 'Untitled') {
  let doc = documentOf(w, h, name),
    l = layer('Background', w, h)
  if (fill) {
    ctx(l.img).fillStyle = fill
    ctx(l.img).fillRect(0, 0, w, h)
  }
  doc.layers = [l]
  openDoc(doc)
}
function valid(w, h) {
  if (
    !Number.isInteger(w) ||
    !Number.isInteger(h) ||
    w < 1 ||
    h < 1 ||
    w > 16384 ||
    h > 16384 ||
    w * h > 4e7
  )
    throw Error('Use dimensions up to 16,384 px and 40 megapixels.')
}
function changeSize(w, h, fn, name) {
  const matrix = new DOMMatrix()
  // All document-wide geometry operations use one affine map for text and guides.
  if (name === 'Resize') matrix.scaleSelf(w / d.w, h / d.h)
  else if (name === 'Canvas size') {
    const k = [0.5, 0, 1][el('Anchor').selectedIndex]
    matrix.translateSelf(Math.round((w - d.w) * k), Math.round((h - d.h) * k))
  } else if (name === 'Crop to selection') matrix.translateSelf(-d.sel.x, -d.sel.y)
  else
    matrix
      .translateSelf(w / 2, h / 2)
      .rotateSelf(name === 'Rotate left' ? -90 : name === 'Rotate right' ? 90 : 180)
      .translateSelf(-d.w / 2, -d.h / 2)
  mapGuides(matrix, w, h)
  d.layers = d.layers.map((l) => {
    let a = canvas(w, h)
    if (l.text) {
      const text = transformText(l.text, matrix)
      return { ...l, text, img: textImage(text, a) }
    }
    fn(ctx(a), l.img)
    return { ...l, img: a }
  })
  d.w = w
  d.h = h
  d.fit = true
  d.sel = null
  commit(name)
}
function dimensions(name) {
  let add = name === 'New',
    w = add ? 1200 : d.w,
    h = add ? 800 : d.h
  modal(
    name,
    (add ? '<label>Name<input id="filename" value="Untitled"></label>' : '') +
      '<label>Width ' +
      num('width', w, 16384, 1, 'px') +
      '</label><label>Height ' +
      num('height', h, 16384, 1, 'px') +
      '</label>' +
      (add
        ? '<label>Background ' +
          select('Background', ['White', 'Transparent', 'Primary color'], 'White') +
          '</label>'
        : name === 'Resize'
          ? '<label>Keep aspect ratio<input id="ratio" type="checkbox" checked></label>'
          : '<label>Anchor ' +
            select('Anchor', ['Center', 'Top left', 'Bottom right'], 'Center') +
            '</label>') +
      '<div id="error"></div>',
    () => {
      let W = +el('width').value,
        H = +el('height').value
      try {
        valid(W, H)
      } catch (e) {
        el('error').textContent = e.message
        return false
      }
      if (add)
        blank(
          W,
          H,
          ['white', null, fg][el('Background').selectedIndex],
          el('filename').value || 'Untitled',
        )
      else
        changeSize(
          W,
          H,
          (c, a) => {
            c.imageSmoothingQuality = 'high'
            if (name === 'Resize') c.drawImage(a, 0, 0, W, H)
            else {
              let k = [0.5, 0, 1][el('Anchor').selectedIndex]
              c.drawImage(a, Math.round((W - w) * k), Math.round((H - h) * k))
            }
          },
          name,
        )
    },
    add ? 'Create' : 'Apply',
  )
  if (el('ratio'))
    for (let id of ['width', 'height'])
      el(id).oninput = () => {
        if (el('ratio').checked) {
          let a = id === 'width'
          el(a ? 'height' : 'width').value = Math.round(el(id).value * (a ? h / w : w / h))
        }
      }
}
function download(blob, name) {
  let a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
const blobOf = (a, type = 'image/png', q) =>
  new Promise((resolve, reject) =>
    a.toBlob((b) => (b ? resolve(b) : reject(Error('Unable to encode this image'))), type, q),
  )
async function optimize(blob) {
  let data = new Uint8Array(await blob.arrayBuffer()),
    v = new DataView(data.buffer),
    parts = [],
    len = 0
  for (let i = 8; i < data.length;) {
    let n = v.getUint32(i)
    if (v.getUint32(i + 4) === 0x49444154) {
      parts.push(data.subarray(i + 8, i + 8 + n))
      len += n
    }
    i += 12 + n
  }
  let raw = new Uint8Array(len),
    off = 0
  for (let a of parts) {
    raw.set(a, off)
    off += a.length
  }
  // Use fflate's workers so the user can continue interacting during compression.
  const run = (fn, data) =>
    new Promise((resolve, reject) =>
      fn(data, { level: 9, consume: true }, (err, result) => (err ? reject(err) : resolve(result))),
    )
  const zip = await run(fflate.zlib, await run(fflate.unzlib, raw))
  if (zip.length >= len) return blob
  let chunk = new Uint8Array(zip.length + 12),
    view = new DataView(chunk.buffer)
  view.setUint32(0, zip.length)
  view.setUint32(4, 0x49444154)
  chunk.set(zip, 8)
  let crc = -1
  for (let i = 4; i < chunk.length - 4; i++) {
    crc ^= chunk[i]
    for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  view.setUint32(chunk.length - 4, ~crc)
  let output = [data.slice(0, 8)],
    added = false
  for (let i = 8; i < data.length;) {
    let n = v.getUint32(i)
    if (v.getUint32(i + 4) !== 0x49444154) output.push(data.slice(i, i + n + 12))
    else if (!added) {
      output.push(chunk)
      added = true
    }
    i += 12 + n
  }
  return new Blob(output, { type: 'image/png' })
}
function exporting() {
  let blob,
    version = 0,
    lossless,
    task,
    delay,
    previewURL
  const bytes = (size) =>
    size < 1024
      ? size + ' B'
      : size < 1048576
        ? (size / 1024).toFixed(1) + ' KB'
        : (size / 1048576).toFixed(2) + ' MB'
  modal(
    'Export image',
    '<label>File name<input required id="filename"></label><label>Format ' +
      select(
        'Format',
        { small: 'PNG · smaller (lossy)', png: 'PNG · lossless', jpg: 'JPG', webp: 'WebP' },
        'small',
      ) +
      '</label><label id="paletteSize">Colors ' +
      select(
        'Colors',
        { 256: '256 · best quality', 128: '128 · balanced', 64: '64 · compact', 32: '32', 16: '16' },
        256,
      ) +
      '</label>' +
      '<div id="quality">' +
      slider('Quality', 90, 100, 1) +
      '</div>' +
      '<div id="comparison" class="checker"><img id="result" alt="Export preview"><button type="button" id="zoomPreview" title="Toggle actual pixels">100%</button></div>' +
      '<div id="estimate" aria-live="polite"></div><button type="button" id="original">Hold to compare with original</button>',
    () => {
      if (!blob) return false
      const ext = el('Format').value
      download(blob, el('filename').value + '.' + (ext === 'small' ? 'png' : ext))
    },
    'Export',
  )
  el('filename').value = d.name.replace(/\.(png|jpe?g|webp|gif|bmp)$/i, '')
  const preview = el('result'),
    compare = el('original'),
    estimate = el('estimate')
  const frame = el('comparison'),
    zoomButton = el('zoomPreview')
  const original = canvas(1, 1)
  frame.prepend(original)
  let actual = false
  function showOriginal(show) {
    if (show) {
      const w = frame.clientWidth,
        h = frame.clientHeight
      const scale = actual ? 1 : Math.min(w / d.w, h / d.h)
      original.width = w
      original.height = h
      const c = ctx(original)
      c.imageSmoothingQuality = 'high'
      c.drawImage(
        screenCanvas,
        Math.floor((w - d.w * scale) / 2),
        Math.floor((h - d.h * scale) / 2),
        d.w * scale,
        d.h * scale,
      )
    }
    original.hidden = !show
    preview.hidden = show
  }
  showOriginal(false)
  zoomButton.onclick = () => {
    actual = !actual
    preview.style.objectFit = actual ? 'none' : 'contain'
    zoomButton.textContent = actual ? 'Fit' : '100%'
  }
  compare.onpointerdown = (e) => {
    compare.setPointerCapture(e.pointerId)
    showOriginal(true)
  }
  compare.onlostpointercapture = () => showOriginal(false)
  compare.onkeydown = (e) => {
    if (e.key === ' ') showOriginal(true)
  }
  compare.onkeyup = compare.onblur = () => showOriginal(false)
  function queue(ms = 0) {
    const seq = ++version,
      format = el('Format').value
    clearTimeout(delay)
    task?.abort()
    task = new AbortController()
    blob = null
    compare.disabled = true
    el('paletteSize').hidden = format !== 'small'
    el('quality').hidden = format === 'png' || format === 'small'
    estimate.textContent = 'Compressing…'
    $('form .primary').disabled = true
    delay = setTimeout(() => encode(seq, format, task.signal), ms)
  }
  async function encode(seq, k, signal) {
    try {
      let b,
        note = ''
      if (k === 'small' || k === 'png') {
        lossless ??= blobOf(screenCanvas).then((b) =>
          d.w * d.h < 12e6 ? optimize(b).catch(() => b) : b,
        )
        if (k === 'small') {
          const [full, small] = await Promise.all([
            lossless,
            smallerPNG(screenCanvas, +el('Colors').value, signal),
          ])
          b = small.size < full.size ? small : full
          note =
            b === full
              ? 'Lossless was smaller or equal, so the original pixels are preserved.'
              : Math.round(100 * (1 - b.size / full.size)) +
                '% smaller than lossless (' +
                bytes(full.size) +
                '). Gradients may show bands.'
        } else b = await lossless
      } else {
        let a = screenCanvas
        if (k === 'jpg') {
          a = fresh()
          ctx(a).fillStyle = 'white'
          ctx(a).fillRect(0, 0, d.w, d.h)
          ctx(a).drawImage(screenCanvas, 0, 0)
          note = 'Transparency is filled with white.'
        }
        b = await blobOf(a, k === 'jpg' ? 'image/jpeg' : 'image/webp', +el('Quality').value / 100)
        if (k === 'webp' && b.type !== 'image/webp') throw Error('WebP unavailable in this browser.')
      }
      if (seq !== version) return
      if (previewURL) URL.revokeObjectURL(previewURL)
      preview.src = previewURL = URL.createObjectURL(b)
      await preview.decode()
      if (seq !== version) return
      blob = b
      estimate.textContent = d.w + ' × ' + d.h + ' px · ' + bytes(b.size) + (note ? ' — ' + note : '')
      compare.disabled = false
      $('form .primary').disabled = false
    } catch (e) {
      if (seq === version) estimate.textContent = e.message + ' Try lossless PNG.'
    }
  }
  form.oninput = (e) => {
    if (e.target.id === 'rQuality' || e.target.id === 'Quality') queue(100)
  }
  form.onchange = (e) => {
    if (['Format', 'Colors', 'Quality'].includes(e.target.id)) queue()
  }
  paintRange(el('rQuality'))
  queue()
  dialog.addEventListener(
    'close',
    () => {
      version++
      clearTimeout(delay)
      task?.abort()
      if (previewURL) URL.revokeObjectURL(previewURL)
      preview.removeAttribute('src')
      form.onchange = form.oninput = null
    },
    { once: true },
  )
}
function project() {
  let doc = {
    name: d.name,
    w: d.w,
    h: d.h,
    a: d.a,
    guides: d.guides,
    layers: d.layers.map((l) => ({ ...l, img: l.img.toDataURL() })),
  }
  download(new Blob([JSON.stringify(doc)], { type: 'application/json' }), d.name + '.tspaint')
  d.dirty = false
}
async function decode(blob) {
  let url = URL.createObjectURL(blob),
    a = new Image()
  try {
    a.src = url
    await a.decode()
    valid(a.naturalWidth, a.naturalHeight)
    let b = canvas(a.naturalWidth, a.naturalHeight)
    ctx(b).drawImage(a, 0, 0)
    return b
  } finally {
    URL.revokeObjectURL(url)
  }
}
function place(img, name) {
  finishTransform(true)
  d.sel = null
  let l = layer(name, d.w, d.h),
    s = Math.min(1, d.w / img.width, d.h / img.height)
  ctx(l.img).drawImage(
    img,
    Math.round((d.w - img.width * s) / 2),
    Math.round((d.h - img.height * s) / 2),
    img.width * s,
    img.height * s,
  )
  insert(l)
  choose('Move')
}
async function loadFiles(files, asLayer) {
  for (let file of files)
    try {
      if (file.name?.endsWith('.tspaint')) {
        let p = JSON.parse(await file.text())
        valid(p.w, p.h)
        let doc = documentOf(p.w, p.h, String(p.name))
        if (Array.isArray(p.guides))
          doc.guides = p.guides.filter(
            (g) =>
              g &&
              ['x', 'y'].includes(g.axis) &&
              Number.isFinite(g.value) &&
              g.value >= 0 &&
              g.value <= (g.axis === 'x' ? p.w : p.h),
          )
        for (let l of p.layers) {
          if (!/^data:image\/png;base64,/.test(l.img)) throw Error('Invalid layer')
          let im = new Image()
          im.src = l.img
          await im.decode()
          let a = layer(String(l.name), p.w, p.h)
          if (validText(l.text)) {
            a.text = l.text
            textImage(l.text, a.img)
          } else ctx(a.img).drawImage(im, 0, 0)
          doc.layers.push({
            ...a,
            visible: !!l.visible,
            lock: !!l.lock,
            opacity: clamp(+l.opacity || 0, 0, 100),
            blend: Object.hasOwn(blends, l.blend) ? l.blend : 'source-over',
          })
        }
        if (!doc.layers.length) throw Error('Empty project')
        doc.a = clamp(p.a | 0, 0, doc.layers.length - 1)
        openDoc(doc)
        continue
      }
      let img = await decode(file),
        name = file.name || 'Pasted image'
      if (asLayer) place(img, name)
      else {
        let doc = documentOf(img.width, img.height, name)
        doc.layers = [{ ...layer('Background', 1, 1), img }]
        openDoc(doc)
      }
    } catch (e) {
      say('Could not open image. ' + e.message)
    }
}
el('files').onchange = (e) => {
  loadFiles([...e.target.files], importing)
  e.target.value = ''
}
document.ondragover = (e) => e.preventDefault()
document.ondrop = (e) => {
  e.preventDefault()
  if (!dialog.open) loadFiles(e.dataTransfer.files, e.shiftKey)
}
const typing = () => dialog.open || ['text', 'number', 'textarea'].includes(document.activeElement.type)
document.onpaste = (e) => {
  if (dialog.open || ['text', 'number'].includes(document.activeElement.type)) return
  e.preventDefault()
  let f = [...e.clipboardData.files].filter((a) => a.type.startsWith('image/'))
  if (f.length) loadFiles(f, true)
  else if (clipboard) place(clipboard, 'Pasted layer')
}
function erase() {
  if (!canEdit() || !requireBitmap()) return
  active().img = d.sel ? masked(copy(active().img), d.sel, 'destination-out') : fresh()
  commit('Delete pixels')
}
async function copyPixels(cut, merged = false) {
  let a = masked(copy(merged ? screenCanvas : active().img)),
    s = d.sel
  if (s) {
    let b = canvas(s.w, s.h)
    ctx(b).drawImage(a, -s.x, -s.y)
    a = b
  }
  clipboard = a
  if (cut) erase()
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blobOf(a) })])
    say('Copied to clipboard')
  } catch {
    say('Copied within tspaint.net')
  }
}
async function paste() {
  try {
    for (let item of await navigator.clipboard.read()) {
      let k = item.types.find((t) => t.startsWith('image/'))
      if (k) {
        place(await decode(await item.getType(k)), 'Pasted layer')
        return
      }
    }
  } catch {}
  if (clipboard) place(clipboard, 'Pasted layer')
  else say('Paste an image with Ctrl+V or ⌘V')
}
const adjustments = [
  'Brightness / Contrast',
  'Hue / Saturation',
  'Levels',
  'Curves',
  'Auto level',
  'Black and white',
  'Invert colors',
  'Sepia',
  'Posterize',
  'Threshold',
]
const effects = [
  'Gaussian blur',
  'Motion blur',
  'Sharpen',
  'Pixelate',
  'Add noise',
  'Emboss',
  'Edge detect',
  'Vignette',
  'Glow',
  'Oil painting',
  'Twist',
  'Bulge',
]
function effect(name) {
  if (!canEdit()) return
  let base = active().img,
    w = d.w,
    h = d.h
  let controls =
    {
      'Brightness / Contrast': [
        ['Brightness', 0, 100, -100],
        ['Contrast', 0, 100, -100],
      ],
      'Hue / Saturation': [
        ['Hue', 0, 180, -180],
        ['Saturation', 0, 200, -100],
      ],
      Levels: [
        ['Black', 0, 254],
        ['White', 255, 255, 1],
        ['Gamma', 100, 300, 10],
      ],
      Curves: [
        ['Shadows', 64, 255],
        ['Midtones', 128, 255],
        ['Highlights', 192, 255],
      ],
      Posterize: [['Levels', 5, 32, 2]],
      Threshold: [['Threshold', 128, 255]],
      'Gaussian blur': [['Radius', 4, 50]],
      'Motion blur': [['Distance', 12, 80, 1]],
      Pixelate: [['Block', 10, 100, 1]],
      'Oil painting': [['Radius', 3, 12, 1]],
    }[name] ||
    (['Auto level', 'Black and white', 'Invert colors', 'Sepia'].includes(name)
      ? []
      : [['Amount', 40, 100]])
  function preview() {
    let [u, v, t] = controls.map(([id]) => +el(id).value),
      a = fresh(),
      c = ctx(a)
    let filter = {
      'Brightness / Contrast': 'brightness(' + (100 + u) + '%) contrast(' + (100 + v) + '%)',
      'Hue / Saturation': 'hue-rotate(' + u + 'deg) saturate(' + (100 + v) + '%)',
      'Black and white': 'grayscale(1)',
      Sepia: 'sepia(1)',
      'Gaussian blur': 'blur(' + u + 'px)',
      Glow: 'blur(' + u / 4 + 'px)',
    }
    if (filter[name]) {
      if (name === 'Glow') {
        c.drawImage(base, 0, 0)
        c.globalCompositeOperation = 'screen'
      }
      if (!('filter' in c)) {
        say('This filter requires a browser with Canvas filters')
        return
      }
      c.filter = filter[name]
      c.drawImage(base, 0, 0)
    } else if (name === 'Pixelate') {
      let b = canvas(Math.ceil(w / u), Math.ceil(h / u))
      ctx(b).drawImage(base, 0, 0, b.width, b.height)
      c.imageSmoothingEnabled = false
      c.drawImage(b, 0, 0, w, h)
    } else if (name === 'Motion blur') {
      for (let i = 0; i <= u; i++) {
        c.globalAlpha = 1 / (i + 1)
        c.drawImage(base, i - u / 2, 0)
      }
    } else if (
      ['Invert colors', 'Levels', 'Curves', 'Auto level', 'Posterize', 'Threshold'].includes(name)
    ) {
      // A single lookup per channel replaces millions of pow/interpolation calls.
      const im = ctx(base).getImageData(0, 0, w, h),
        p = im.data
      if (name === 'Threshold') {
        for (let i = 0; i < p.length; i += 4) {
          const value = p[i] * 0.299 + p[i + 1] * 0.587 + p[i + 2] * 0.114 >= u ? 255 : 0
          p[i] = p[i + 1] = p[i + 2] = value
        }
      } else {
        const min = [255, 255, 255],
          max = [0, 0, 0]
        if (name === 'Auto level')
          for (let i = 0; i < p.length; i += 4)
            if (p[i + 3])
              for (let j = 0; j < 3; j++) {
                min[j] = Math.min(min[j], p[i + j])
                max[j] = Math.max(max[j], p[i + j])
              }
        const b = new Uint8ClampedArray(768),
          curvePoints = [0, u, v, t, 255]
        for (let j = 0; j < 3; j++)
          for (let m = 0; m < 256; m++) {
            const a = j * 256 + m
            b[a] = m
            switch (name) {
              case 'Invert colors':
                b[a] = 255 - m
                break
              case 'Levels':
                b[a] = 255 * Math.pow(clamp((m - u) / Math.max(1, v - u), 0, 1), 100 / t)
                break
              case 'Curves': {
                let f = m / 64,
                  z = Math.floor(f)
                b[a] = curvePoints[z] + (curvePoints[z + 1] - curvePoints[z]) * (f - z)
                break
              }
              case 'Auto level':
                if (max[j] > min[j]) b[a] = ((m - min[j]) * 255) / (max[j] - min[j])
                break
              case 'Posterize':
                b[a] = (Math.round((m * (u - 1)) / 255) * 255) / (u - 1)
                break
            }
          }
        for (let i = 0; i < p.length; i += 4) {
          p[i] = b[p[i]]
          p[i + 1] = b[256 + p[i + 1]]
          p[i + 2] = b[512 + p[i + 2]]
        }
      }
      c.putImageData(im, 0, 0)
    } else {
      const im = ctx(base).getImageData(0, 0, w, h),
        b = im.data,
        p = b.slice()
      const radial = ['Twist', 'Bulge', 'Vignette'].includes(name)
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          let i = (y * w + x) * 4,
            X = x - w / 2,
            Y = y - h / 2,
            r = radial ? (Math.hypot(X, Y) / Math.min(w, h)) * 2 : 0,
            k = u / 100
          if (name === 'Twist' || name === 'Bulge') {
            let z = Math.max(0, 1 - r) * k,
              angle = name === 'Twist' ? z * z * 8 : 0,
              f = name === 'Bulge' ? 1 - z : 1
            let j =
              (clamp(Math.round(h / 2 + f * (Y * Math.cos(angle) + X * Math.sin(angle))), 0, h - 1) * w +
                clamp(Math.round(w / 2 + f * (X * Math.cos(angle) - Y * Math.sin(angle))), 0, w - 1)) *
              4
            for (let a = 0; a < 4; a++) b[i + a] = p[j + a]
            continue
          }
          if (name === 'Oil painting') {
            let best = Infinity,
              avg
            for (let dx of [-u, 0])
              for (let dy of [-u, 0]) {
                let sums = [0, 0, 0],
                  l = 0,
                  sq = 0,
                  n = 0
                for (let a = 0; a <= u; a += Math.ceil(u / 3))
                  for (let z = 0; z <= u; z += Math.ceil(u / 3)) {
                    let j = 4 * (clamp(y + dy + a, 0, h - 1) * w + clamp(x + dx + z, 0, w - 1)),
                      val = p[j] + p[j + 1] + p[j + 2]
                    l += val
                    sq += val * val
                    n++
                    for (let m = 0; m < 3; m++) sums[m] += p[j + m]
                  }
                let score = sq - (l * l) / n
                if (score < best) {
                  best = score
                  avg = sums.map((m) => m / n)
                }
              }
            b.set(avg, i)
            continue
          }
          let noise = name === 'Add noise' ? (Math.random() - 0.5) * u * 2 : 0
          for (let j = 0; j < 3; j++) {
            let a = i + j,
              m = p[a],
              left = p[x ? a - 4 : a],
              right = p[x < w - 1 ? a + 4 : a],
              top = p[y ? a - 4 * w : a],
              bottom = p[y < h - 1 ? a + 4 * w : a]
            switch (name) {
              case 'Sharpen':
                b[a] = m + k * (4 * m - left - right - top - bottom) * 3
                break
              case 'Add noise':
                b[a] = m + noise
                break
              case 'Emboss':
                b[a] = 128 + k * 4 * (right + bottom - left - top)
                break
              case 'Edge detect':
                b[a] = k * 5 * Math.hypot(right - left, bottom - top)
                break
              case 'Vignette':
                b[a] = m * (1 - clamp(r * r * k * 0.65, 0, 1))
                break
            }
          }
        }
      c.putImageData(im, 0, 0)
    }
    if (d.sel) {
      let b = masked(copy(base), d.sel, 'destination-out')
      ctx(b).drawImage(masked(a), 0, 0)
      a = b
    }
    active().img = a
    render()
  }
  if (!controls.length) {
    preview()
    commit(name)
    return
  }
  let applied = false,
    pending,
    edited = active()
  modal(
    name,
    controls.map(([id, value, max, min = 0]) => slider(id, value, max, min, '')).join(''),
    () => {
      if (pending) {
        clearTimeout(pending)
        preview()
      }
      applied = true
      commit(name)
    },
  )
  dialog.classList.add('preview')
  form.querySelectorAll('input[type=range]').forEach(paintRange)
  form.oninput = () => {
    clearTimeout(pending)
    pending = setTimeout(() => {
      pending = null
      preview()
    }, 100)
  }
  dialog.addEventListener(
    'close',
    () => {
      dialog.classList.remove('preview')
      clearTimeout(pending)
      form.oninput = null
      if (!applied) {
        edited.img = base
        render()
      }
    },
    { once: true },
  )
  preview()
}
const menus = {
  File: ['New', 'Open', 'Import as layer', 'Open sample', '-', 'Save project', 'Export', '-', 'Close'],
  Edit: [
    'Undo',
    'Redo',
    '-',
    'Cut',
    'Copy',
    'Copy merged',
    'Paste',
    'Delete pixels',
    '-',
    'Select all',
    'Deselect',
    'Invert selection',
  ],
  View: [
    'Rulers',
    'Show guides',
    'Add guide',
    'Clear guides',
    'Snapping',
    '-',
    'Zoom in',
    'Zoom out',
    'Actual size',
    'Fit',
    'Grid',
    'Toggle panels',
  ],
  Image: [
    'Remove background',
    'Crop to selection',
    'Resize',
    'Canvas size',
    '-',
    'Rotate right',
    'Rotate left',
    'Rotate 180°',
    'Flip horizontal',
    'Flip vertical',
    '-',
    'Flatten',
  ],
  Layers: [
    'Add layer',
    'Edit text',
    'Rasterize text',
    'Import as layer',
    'Duplicate layer',
    'Rename layer',
    'Delete layer',
    '-',
    'Move up',
    'Move down',
    'Merge down',
    'Transform',
    'Flip layer horizontally',
    'Flip layer vertically',
  ],
  Adjustments: adjustments,
  Effects: effects,
  Help: ['Quick guide', 'Keyboard shortcuts', 'GitHub'],
  About: ['About TSPaint', 'GitHub Repo'],
}
const keys = {
  Rulers: 'Shift+R',
  Snapping: 'Shift+S',
  Transform: 'Ctrl+T or Shift+T',
  'Keyboard shortcuts': '?',
  'Copy merged': 'Ctrl+Shift+C',
  'Zoom in': 'Ctrl+=',
  'Zoom out': 'Ctrl+-',
  New: 'Ctrl+Alt+N',
  Open: 'Ctrl+O',
  Export: 'Ctrl+Shift+S',
  'Save project': 'Ctrl+S',
  Undo: 'Ctrl+Z',
  Redo: 'Ctrl+Shift+Z',
  Cut: 'Ctrl+X',
  Copy: 'Ctrl+C',
  Paste: 'Ctrl+V',
  'Select all': 'Ctrl+A',
  Deselect: 'Ctrl+D',
  'Delete pixels': 'Del',
  'Add layer': 'Ctrl+Shift+N',
  Fit: 'Ctrl+0',
  'Actual size': 'Ctrl+1',
}
const repoURL = 'https://github.com/ro-savage/tspaint'
const isMac = /Mac|iPhone|iPad/.test(navigator.platform)
const shortcut = (k) => (isMac ? k.replaceAll('Ctrl', '⌘').replaceAll('Alt', 'Option') : k)
function shortcutGuide() {
  const groups = {
    'Edit & transform': [
      'Transform',
      'Undo',
      'Redo',
      'Cut',
      'Copy',
      'Copy merged',
      'Paste',
      'Delete pixels',
      'Select all',
      'Deselect',
      ['Cancel operation', 'Esc'],
    ],
    'Files & layers': [
      'New',
      'Open',
      'Save project',
      'Export',
      'Add layer',
      ['Toggle side panel', 'Tab'],
      ['Show this guide', '?'],
    ],
    View: [
      'Rulers',
      'Snapping',
      'Fit',
      'Actual size',
      'Zoom in',
      'Zoom out',
      ['Pan temporarily', 'Space + drag'],
      ['Zoom at cursor', 'Scroll'],
    ],
    Drawing: [
      ['Brush size', '[ or ]'],
      ['Swap colors', 'X'],
      ['Reset colors', 'D'],
      ['Use secondary color', 'Right-click'],
      ['Constrain shape or line', 'Shift + drag'],
      ['Set clone source', 'Alt + click'],
      ['Apply crop', 'Enter'],
    ],
    'Selections & movement': [
      ['Add to selection', 'Ctrl + drag'],
      ['Subtract from selection', 'Alt + drag'],
      ['Move outline with Move', 'Alt + drag'],
      ['Copy pixels with Move', 'Shift + drag'],
      ['Nudge 1 px with Move', 'Arrows'],
      ['Nudge 10 px', 'Shift + arrows'],
      ['Match all with Wand or Bucket', 'Shift + click'],
    ],
    'Free Transform': [
      ['Resize proportionally', 'Drag corner'],
      ['Stretch freely', 'Shift + corner'],
      ['Stretch one axis', 'Drag side'],
      ['Rotate', 'Ctrl or Alt + drag'],
      ['Snap rotation', 'Shift + rotate'],
      ['Apply / cancel', 'Enter / Esc'],
    ],
    Tools: tools.filter(Boolean).map(([, name, key]) => [name, key]),
  }
  const sections = Object.entries(groups)
    .map(
      ([label, items]) =>
        '<section><h3>' +
        label +
        '</h3>' +
        items
          .map((item) => {
            const [name, key] = typeof item === 'string' ? [item, keys[item]] : item
            return (
              '<div class="binding"><span>' +
              (name === 'Transform' ? 'Free Transform' : name) +
              '</span><kbd>' +
              shortcut(key) +
              '</kbd></div>'
            )
          })
          .join('') +
        '</section>',
    )
    .join('')
  modal(
    'Keyboard shortcuts',
    '<input type="search" autofocus id="searchKeys" placeholder="Search actions or keys" aria-label="Search shortcuts"><p>Use <b>Shift+T</b> for Free Transform if ' +
      shortcut('Ctrl+T') +
      ' opens a browser tab. Press T alone for text.</p><div id="bindings">' +
      sections +
      '</div><p id="noKeys" hidden>No matching shortcuts.</p>',
    () => {},
    'Done',
  )
  el('cancel').hidden = true
  el('searchKeys').oninput = (e) => {
    const query = shortcut(e.target.value.trim().replace(/ctrl|cmd|command/gi, 'Ctrl'))
      .toLowerCase()
      .replaceAll(' ', '')
    for (const row of form.querySelectorAll('.binding'))
      row.hidden = !row.textContent.toLowerCase().replaceAll(' ', '').includes(query)
    for (const group of form.querySelectorAll('section'))
      group.hidden = !group.querySelector('.binding:not([hidden])')
    el('noKeys').hidden = !!form.querySelector('.binding:not([hidden])')
    el('bindings').scrollTop = 0
  }
}
$('nav').innerHTML =
  btn('menuMain', 'Menu', 'Main menu', '', 'mobilebutton') +
  Object.keys(menus)
    .map((k) => btn('menu' + k, null, k, k))
    .join('')
el('actions').innerHTML =
  btn('New', 'FilePlus', 'New image', 'New') +
  btn('Open', 'FolderOpen', 'Open image', 'Open') +
  btn('Export', 'Download', 'Export image', 'Export', 'primary') +
  btn('Toggle panels', 'PanelRight', 'Toggle panels', '', 'mobilebutton')
function popup(k, a) {
  let r = (a.closest('#menu') ? $('nav') : a).getBoundingClientRect()
  menu.hidden = false
  menu.innerHTML =
    k === 'Main'
      ? Object.keys(menus)
          .map((id) => btn('menu' + id, null, id, id + grow + icon('ChevronRight', 14)))
          .join('')
      : k === 'Tools'
        ? tools
            .filter(Boolean)
            .map(([id, n, key]) => btn(id, id, n, n + '<small>' + key + '</small>'))
            .join('')
        : menus[k]
            .map((n) =>
              n === '-'
                ? '<hr>'
                : btn(
                    n,
                    { Rulers: rulers, 'Show guides': showGuides, Snapping: snapping, Grid: grid }[n]
                      ? 'Check'
                      : null,
                    n,
                    n + '<small>' + shortcut(keys[n] || '') + '</small>',
                  ),
            )
            .join('')
  menu.style.left = Math.max(0, Math.min(innerWidth - menu.offsetWidth, r.left)) + 'px'
  menu.style.top = Math.min(innerHeight - menu.offsetHeight, r.bottom + 4) + 'px'
}
function choose(k) {
  tool = k
  if (k === 'RectangleHorizontal') cornerRadius = 24
  if (k === 'Square') cornerRadius = 0
  if (k === 'Star') polygonSides = 5
  if (k === 'Hexagon') polygonSides = 6
  bar()
  outline()
  layout()
  if (innerWidth <= 900) $('aside').classList.remove('mobile')
}
document.onpointerdown = (e) => {
  if (!e.target.closest('#menu,nav,#bar')) menu.hidden = true
}
document.onclick = (e) => {
  let a = e.target.closest('[data-id]')
  if (!a || drag || guideDrag || transformSession?.gesture) return
  let k = a.dataset.id
  if (k.startsWith('menu') || k === 'Tools') {
    if (!menu.hidden && menu.dataset.key === k) menu.hidden = true
    else {
      popup(k.replace('menu', ''), a)
      menu.dataset.key = k
    }
    return
  }
  menu.hidden = true
  command(k)
}
$('nav').onpointerover = (e) => {
  if (innerWidth > 900 && !menu.hidden && e.target.dataset.id) {
    menu.dataset.key = e.target.dataset.id
    popup(menu.dataset.key.slice(4), e.target)
  }
}
function command(k) {
  if (k === 'Transform') return beginTransform()
  if (transformSession) {
    if (k === 'Reset transform') {
      transformSession.pose = { ...transformSession.initial }
      positionTransform()
      return queueTransform()
    }
    if (k === 'Cancel transform' || k === 'Undo') return finishTransform(false)
    if (!['Zoom in', 'Zoom out', 'Fit', 'Actual size', 'Grid', 'Toggle panels'].includes(k)) {
      finishTransform(true)
      if (k === 'Apply transform') return
    }
  }
  if (tools.some((t) => t?.[0] === k)) {
    choose(k)
    return
  }
  if (k.startsWith('#')) {
    color(k)
    return
  }
  let l = active(),
    s = d.sel,
    w = d.w,
    h = d.h,
    m = k.match(/^(tab|close|layer|vis|lock|hist)(\d+)$/)
  if (/^editType[0-9]+$/.test(k)) return editText(+k.slice(8))
  if (m) {
    let i = +m[2]
    switch (m[1]) {
      case 'tab':
        d = docs[i]
        source = null
        refresh()
        break
      case 'close':
        modal(
          'Close ' + docs[i].name + '?',
          '<p>Unsaved changes will be lost. Save a project first to keep editable layers.</p>',
          () => {
            let current = d === docs[i]
            docs.splice(i, 1)
            if (!docs.length) blank()
            else {
              if (current) d = docs[Math.min(i, docs.length - 1)]
              refresh()
            }
          },
          'Close',
        )
        break
      case 'layer':
        if (d.a === i) break
        d.a = i
        panels()
        bar()
        break
      case 'vis':
        d.layers[i].visible = !d.layers[i].visible
        commit('Layer visibility')
        break
      case 'lock':
        d.layers[i].lock = !d.layers[i].lock
        commit('Layer lock')
        break
      case 'hist':
        restore(i)
        break
    }
    return
  }
  if ([...effects, ...adjustments].includes(k)) {
    if (canEdit() && requireBitmap()) effect(k)
    return
  }
  switch (k) {
    case 'New':
    case 'Resize':
    case 'Canvas size':
      dimensions(k)
      break
    case 'Open':
    case 'Import as layer':
      importing = k !== 'Open'
      el('files').click()
      break
    case 'Remove background':
      return removeBackground()
    case 'Edit text':
      if (l.text) editText(d.a)
      else say('Select a text layer to edit.')
      break
    case 'Rasterize text':
      if (l.text && canEdit()) {
        delete l.text
        commit(k)
      } else if (!l.text) say('Select a text layer first.')
      break
    case 'Rulers':
      rulers = !rulers
      layout()
      break
    case 'Snapping':
      snapping = !snapping
      say(snapping ? 'Snapping on' : 'Snapping off')
      break
    case 'Show guides':
      showGuides = !showGuides
      guideNodes()
      break
    case 'Clear guides':
      d.guides = []
      commit(k)
      break
    case 'Add guide':
      addGuide()
      break
    case 'Open sample':
      openDoc(landscape())
      break
    case 'Save project':
      project()
      break
    case 'Export':
      exporting()
      break
    case 'Close':
      command('close' + docs.indexOf(d))
      break
    case 'Undo':
      restore(d.idx - 1)
      break
    case 'Redo':
      restore(d.idx + 1)
      break
    case 'Copy':
    case 'Cut':
    case 'Copy merged':
      copyPixels(k === 'Cut', k === 'Copy merged')
      break
    case 'Paste':
      paste()
      break
    case 'Delete pixels':
      erase()
      break
    case 'Deselect':
      if (s) {
        d.sel = null
        commit(k)
      }
      break
    case 'Select all':
    case 'Invert selection': {
      let a = fresh()
      ctx(a).fillRect(0, 0, w, h)
      if (k === 'Invert selection') masked(a, s, 'destination-out')
      d.sel = selection(a)
      commit(k)
      break
    }
    case 'Fit':
      d.fit = true
      layout()
      break
    case 'Actual size':
      d.x = d.y = 0
      zoom(1)
      break
    case 'Zoom in':
      zoom(d.z * 1.25)
      break
    case 'Zoom out':
      zoom(d.z * 0.8)
      break
    case 'Grid':
      grid = !grid
      layout()
      break
    case 'Toggle panels':
      if (innerWidth <= 900) $('aside').classList.toggle('mobile')
      else $('aside').hidden = !$('aside').hidden
      break
    case 'Crop to selection':
      if (!s) {
        choose('Crop')
        say('Drag a selection to crop')
        return
      }
      changeSize(s.w, s.h, (c, a) => c.drawImage(a, -s.x, -s.y), k)
      break
    case 'Rotate right':
    case 'Rotate left':
    case 'Rotate 180°': {
      let half = k === 'Rotate 180°'
      changeSize(
        half ? w : h,
        half ? h : w,
        (c, a) => {
          c.translate(c.canvas.width / 2, c.canvas.height / 2)
          c.rotate(half ? Math.PI : k === 'Rotate left' ? -Math.PI / 2 : Math.PI / 2)
          c.drawImage(a, -w / 2, -h / 2)
        },
        k,
      )
      break
    }
    case 'Flip horizontal':
    case 'Flip vertical':
    case 'Flip layer horizontally':
    case 'Flip layer vertically': {
      let horizontal = k.includes('horizontal'),
        single = k.includes('layer')
      if (single && !canEdit()) return
      const matrix = new DOMMatrix()
        .translate(horizontal ? w : 0, horizontal ? 0 : h)
        .scale(horizontal ? -1 : 1, horizontal ? 1 : -1)
      if (!single) mapGuides(matrix, w, h)
      for (let a of single ? [l] : d.layers) {
        if (a.text) {
          a.text = transformText(a.text, matrix)
          a.img = textImage(a.text)
          continue
        }
        let b = fresh(),
          c = ctx(b)
        c.translate(horizontal ? w : 0, horizontal ? 0 : h)
        c.scale(horizontal ? -1 : 1, horizontal ? 1 : -1)
        c.drawImage(a.img, 0, 0)
        a.img = b
      }
      commit(k)
      break
    }
    case 'Flatten':
      d.layers = [{ ...layer('Background', 1, 1), img: copy(screenCanvas) }]
      d.a = 0
      commit(k)
      break
    case 'Layers':
    case 'History':
      showHistory = k === 'History'
      panels()
      break
    case 'Add layer':
      insert(layer('Layer ' + (d.layers.length + 1), w, h))
      break
    case 'Duplicate layer':
      insert({ ...l, name: l.name + ' copy', lock: false })
      break
    case 'Rename layer':
      modal(k, '<input id="rename" required autofocus>', () => {
        l.name = el('rename').value
        commit(k)
      })
      el('rename').value = l.name
      el('rename').select()
      break
    case 'Delete layer':
      if (d.layers.length > 1 && !l.lock) {
        d.layers.splice(d.a, 1)
        d.a = Math.min(d.a, d.layers.length - 1)
        commit(k)
      } else say('Keep one layer and unlock before deleting')
      break
    case 'Merge down':
      if (!d.a || l.lock || d.layers[d.a - 1].lock) {
        say('Select two unlocked adjacent layers with the upper one active')
        return
      }
      d.layers.splice(d.a - 1, 2, {
        ...layer(d.layers[d.a - 1].name, 1, 1),
        img: compose(fresh(), d.layers.slice(d.a - 1, d.a + 1)),
      })
      d.a--
      commit(k)
      break
    case 'Move up':
    case 'Move down':
      reorder(d.a, d.a + (k === 'Move up' ? 1 : -1))
      break
    case 'Swap': {
      let old = fg
      color(bg)
      bg = old
      color(fg)
      break
    }
    case 'Reset':
      bg = '#ffffff'
      color('#000000')
      break
    case 'Primary':
      el('native').click()
      break
    case 'Secondary': {
      let a = document.createElement('input')
      a.type = 'color'
      a.value = bg
      a.onchange = () => {
        bg = a.value
        color(fg)
      }
      a.click()
      break
    }
    case 'Bold':
      bold = !bold
      bar()
      break
    case 'GitHub':
    case 'GitHub Repo':
      window.open(repoURL, '_blank', 'noopener,noreferrer')
      break
    case 'About TSPaint':
      modal(
        k,
        '<p>TSPaint is a free, open-source image editor with no ads.</p><p>All editing happens in your browser. We never send your images, edits, clipboard contents, or project data to our servers.</p><p>No account, analytics, or tracking. Save a project to keep your layers.</p><a href="' +
          repoURL +
          '" target="_blank" rel="noopener noreferrer">View the source on GitHub ↗</a>',
        () => {},
        'Done',
      )
      el('cancel').hidden = true
      break
    case 'Keyboard shortcuts':
      shortcutGuide()
      break
    case 'Quick guide':
      modal(
        k,
        '<p>Use Layers → Transform to resize with the corners or sides. Drag inside to move. Rotate with the round handle or drag outside the box. Press Enter to apply or Esc to cancel.</p><p>Use File → New for a blank canvas. Drop an image to open it, or Shift-drop and paste to add layers.</p><p>Right-click to paint with the secondary color. Shift constrains shapes and lines, or fills all matching colors with Bucket and Wand. Ctrl-drag adds to a selection and Alt-drag subtracts. Alt-click sets a clone source.</p><p>Double-click a layer to rename it. Drag layers to reorder. Save a .tspaint project to keep layers before closing this tab. Export creates a flat image.</p><p>Use T to add or edit text. Drag from rulers to create guides. Shift+S toggles snapping. Image → Remove background keeps an original layer.</p><p>Everything runs locally in your browser.</p>',
        () => {},
        'Done',
      )
      break
  }
}
document.onkeydown = (e) => {
  if (dialog.open) return
  if (transformSession) {
    menu.hidden = true
    return transformKey(e)
  }
  if (e.key === 'Escape') {
    menu.hidden = true
    cancelDrag()
    document.activeElement.blur()
    return
  }
  if (typing()) {
    if (e.key === 'Enter') document.activeElement.blur()
    return
  }
  if (drag || guideDrag) return
  let k = e.key.toLowerCase(),
    cmd = e.ctrlKey || e.metaKey
  if (k === ' ') {
    space = true
    stage.style.cursor = 'grab'
    e.preventDefault()
    return
  }
  let action = cmd
    ? {
        t: !e.shiftKey && !e.altKey ? 'Transform' : null,
        z: e.shiftKey ? 'Redo' : 'Undo',
        y: 'Redo',
        s: e.shiftKey ? 'Export' : 'Save project',
        o: 'Open',
        n: e.shiftKey ? 'Add layer' : e.altKey ? 'New' : null,
        c: e.shiftKey ? 'Copy merged' : 'Copy',
        x: 'Cut',
        a: 'Select all',
        d: 'Deselect',
        0: 'Fit',
        1: 'Actual size',
        '+': 'Zoom in',
        '=': 'Zoom in',
        '-': 'Zoom out',
      }[k]
    : {
        r: e.shiftKey ? 'Rulers' : 'Replace',
        s: e.shiftKey ? 'Snapping' : 'Stamp',
        t: e.shiftKey ? 'Transform' : 'Type',
        '?': 'Keyboard shortcuts',
        delete: 'Delete pixels',
        backspace: 'Delete pixels',
        enter: tool === 'Crop' ? 'Crop to selection' : null,
        x: 'Swap',
        d: 'Reset',
        tab: 'Toggle panels',
      }[k] || tools.find((t) => t?.[2] === k.toUpperCase())?.[0]
  if (action) {
    e.preventDefault()
    menu.hidden = true
    command(action)
  }
  if (tool === 'Move' && k.startsWith('arrow') && canEdit()) {
    e.preventDefault()
    let step = e.shiftKey ? 10 : 1,
      x = k === 'arrowleft' ? -step : k === 'arrowright' ? step : 0,
      y = k === 'arrowup' ? -step : k === 'arrowdown' ? step : 0
    let a = active().img
    if (active().text) {
      if (d.sel) return say('Deselect to move the entire text layer.')
      active().text = transformText(active().text, new DOMMatrix().translate(x, y))
      active().img = textImage(active().text)
    } else if (d.sel) {
      let b = masked(copy(a), d.sel, 'destination-out')
      if (!e.altKey) {
        ctx(b).drawImage(masked(copy(a)), x, y)
        active().img = b
      }
      d.sel = selection(offset(d.sel.mask, x, y))
    } else active().img = offset(a, x, y)
    commit('Nudge')
  }
  if (k === '[' || k === ']') {
    size = clamp(size + (k === '[' ? -1 : 1) * (size >= 20 ? 5 : 1), 1, 500)
    bar()
  }
}
window.onkeyup = (e) => {
  if (e.key === ' ' && space) {
    space = false
    if (!transformSession) bar()
  }
}
window.onblur = () => {
  space = false
  cancelDrag()
}
window.onbeforeunload = (e) => {
  if ((transformSession && changedTransform(transformSession)) || docs.some((doc) => doc.dirty)) {
    e.preventDefault()
    e.returnValue = true
  }
}
color(fg)
openDoc(landscape())
