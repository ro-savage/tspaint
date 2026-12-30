// Text data is immutable across history entries. The canvas is a render cache.
const fonts = [
  'Arial',
  'Georgia',
  'Verdana',
  'Courier New',
  'Impact',
  'Times New Roman',
  'Trebuchet MS',
  'Helvetica',
  'Tahoma',
  'Palatino',
]
let autoSelect = true,
  cornerRadius = 0,
  polygonSides = 6,
  separateShapes = true
const shapeTool = () => is('Triangle Square Circle Star Hexagon RectangleHorizontal ArrowUp')
function transformText(text, matrix) {
  const m = matrix.multiply(new DOMMatrix(text.matrix))
  return { ...text, matrix: [m.a, m.b, m.c, m.d, m.e, m.f] }
}
function validText(t) {
  return (
    t &&
    typeof t.words === 'string' &&
    fonts.includes(t.font) &&
    ['left', 'center', 'right'].includes(t.align) &&
    /^#[a-f0-9]{6}$/i.test(t.color) &&
    Number.isFinite(t.size) &&
    t.size >= 1 &&
    t.size <= 1600 &&
    Array.isArray(t.matrix) &&
    t.matrix.length === 6 &&
    t.matrix.every(Number.isFinite)
  )
}
function textImage(t, img = fresh()) {
  const c = ctx(img)
  c.clearRect(0, 0, img.width, img.height)
  c.save()
  c.setTransform(...t.matrix)
  c.font = (t.italic ? 'italic ' : '') + (t.bold ? 'bold ' : '') + t.size + 'px "' + t.font + '"'
  c.fillStyle = t.color
  c.textBaseline = 'top'
  const lines = t.words.split('\n')
  let wide = 0
  for (const line of lines) wide = Math.max(wide, c.measureText(line).width)
  c.textAlign = t.align
  const x = t.align === 'center' ? wide / 2 : t.align === 'right' ? wide : 0
  lines.forEach((line, i) => c.fillText(line, x, t.size * i * 1.2))
  c.restore()
  return img
}
function editText(index, x, y, col) {
  const old = index >= 0 ? d.layers[index] : null
  if (old && (old.lock || !old.visible || !old.text)) {
    say('Choose a visible, unlocked text layer.')
    return
  }
  const t = old?.text || {
    words: '',
    font,
    size: fontSize,
    color: col,
    bold,
    italic: false,
    align: 'left',
    matrix: [1, 0, 0, 1, x, y],
  }
  const img = fresh(),
    draft = { ...t }
  let saved = false
  function preview() {
    Object.assign(draft, {
      words: el('words').value,
      font: el('typeface').value,
      size: clamp(+el('pointSize').value, 1, 1600),
      color: el('textColor').value,
      align: el('alignment').value,
      bold: el('weight').checked,
      italic: el('italic').checked,
    })
    const layers = d.layers.slice()
    layers.splice(old ? index : d.a + 1, old ? 1 : 0, {
      ...(old || { visible: true, blend: 'source-over', opacity }),
      img: textImage(draft, img),
    })
    compose(screenCanvas, layers)
    $('form .primary').disabled = !draft.words.trim()
  }
  dialog.classList.add('preview')
  modal(
    old ? 'Edit text' : 'Add text layer',
    '<textarea id="words" autofocus placeholder="Enter text"></textarea>' +
      '<div class="typeOptions">' +
      select('typeface', fonts, t.font) +
      num('pointSize', t.size, 1600, 1, 'px') +
      '<input type="color" aria-label="Text color" id="textColor"></div><div class="typeOptions">' +
      '<label><input type="checkbox" id="weight">Bold</label><label><input type="checkbox" id="italic">Italic</label>' +
      select('alignment', { left: 'Left', center: 'Center', right: 'Right' }, t.align) +
      '</div>',
    () => {
      preview()
      if (!draft.words.trim()) return false
      saved = true
      font = draft.font
      fontSize = draft.size
      bold = draft.bold
      d.sel = null
      const name = draft.words.trim().split('\n')[0].slice(0, 48)
      if (old) {
        if (old.name === old.text.words.trim().split('\n')[0].slice(0, 48)) old.name = name
        old.text = draft
        old.img = img
        d.a = index
        commit('Edit text')
      } else insert({ ...layer(name, 1, 1), text: draft, img, opacity })
    },
    old ? 'Apply' : 'Add text',
  )
  el('words').value = t.words
  el('textColor').value = t.color
  el('weight').checked = t.bold
  el('italic').checked = t.italic
  form.oninput = preview
  dialog.addEventListener(
    'close',
    () => {
      form.oninput = null
      dialog.classList.remove('preview')
      if (!saved) render()
    },
    { once: true },
  )
  preview()
  el('words').focus()
}
function hitLayer(x, y, textOnly = false) {
  for (let i = d.layers.length - 1; i >= 0; i--) {
    const l = d.layers[i]
    if (l.lock || !l.visible || !l.opacity) continue
    if (textOnly && l.text) {
      const b = boundsOf(l.img)
      if (b && x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) return i
    }
    if (ctx(l.img).getImageData(x, y, 1, 1).data[3] > 0) return textOnly && !l.text ? -1 : i
  }
  return -1
}
function requireBitmap() {
  if (!active().text) return true
  say('Add a layer to paint over text, or use Layers → Rasterize text.')
  return false
}
function roundedPath(c, points, radius) {
  const last = points.at(-1),
    first = points[0]
  c.moveTo((last[0] + first[0]) / 2, (last[1] + first[1]) / 2)
  for (let i = 0; i < points.length; i++) {
    const [x, y] = points[i],
      prev = points[(i + points.length - 1) % points.length],
      next = points[(i + 1) % points.length]
    const toward = (p) => {
      const dx = p[0] - x,
        dy = p[1] - y,
        k = Math.min(0.5, radius / (Math.hypot(dx, dy) || 1))
      return [x + k * dx, y + k * dy]
    }
    c.lineTo(...toward(prev))
    c.quadraticCurveTo(x, y, ...toward(next))
  }
  c.closePath()
}
function shapePath(c, sx, sy, x, y) {
  const dx = x - sx,
    dy = y - sy
  let points
  if (tool === 'Square' || tool === 'RectangleHorizontal') {
    c.roundRect(sx, sy, dx, dy, cornerRadius)
    return
  }
  if (tool === 'Triangle')
    points = [
      [(sx + x) / 2, sy],
      [x, y],
      [sx, y],
    ]
  else if (tool === 'ArrowUp') {
    const len = Math.hypot(dx, dy) || 1,
      head = Math.min(len * 0.45, Math.max(16, size * 3)),
      shaft = head * 0.28
    points = [
      [0, -shaft],
      [len - head, -shaft],
      [len - head, -head * 0.7],
      [len, 0],
      [len - head, head * 0.7],
      [len - head, shaft],
      [0, shaft],
    ].map(([a, b]) => [sx + (a * dx - b * dy) / len, sy + (a * dy + b * dx) / len])
  } else {
    const star = tool === 'Star',
      count = star ? polygonSides * 2 : polygonSides
    points = Array.from({ length: count }, (_, i) => {
      const a = (i * Math.PI * 2) / count - Math.PI / 2,
        r = star && i % 2 ? 0.45 : 1
      return [sx + (dx * (1 + Math.cos(a) * r)) / 2, sy + (dy * (1 + Math.sin(a) * r)) / 2]
    })
  }
  roundedPath(c, points, cornerRadius)
}
