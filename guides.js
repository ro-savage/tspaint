// Guides live in image space. Rulers and alignment feedback never enter the bitmap.
let rulers = true,
  showGuides = true,
  snapping = true,
  guideDrag = null
const boundsCache = new WeakMap()
function boundsOf(img) {
  if (!boundsCache.has(img)) boundsCache.set(img, contentBounds(img))
  return boundsCache.get(img)
}
function guideNodes() {
  const root = el('guides')
  root.replaceChildren()
  if (!showGuides) return
  d.guides.forEach(({ axis, value }, i) => {
    const line = document.createElement('div')
    line.className = 'guide ' + axis
    line.style[axis === 'x' ? 'left' : 'top'] = value * d.z + 'px'
    line.title = value + ' px • Drag outside the image to remove'
    line.onpointerdown = (e) => startGuide(e, axis, i)
    root.append(line)
  })
}
function drawRulers() {
  guideNodes()
  for (const axis of ['x', 'y']) {
    const horizontal = axis === 'x',
      a = el(horizontal ? 'topRuler' : 'leftRuler')
    a.hidden = !rulers
    if (!rulers) continue
    const length = horizontal ? stage.clientWidth : stage.clientHeight
    const origin = parseFloat(horizontal ? paper.style.left : paper.style.top)
    const ratio = window.devicePixelRatio || 1
    a.width = Math.round((horizontal ? length : 19) * ratio)
    a.height = Math.round((horizontal ? 19 : length) * ratio)
    const c = ctx(a)
    c.scale(ratio, ratio)
    c.font = '10px system-ui'
    const raw = 60 / d.z,
      base = 10 ** Math.floor(Math.log10(raw)),
      step = Math.max(1, [1, 2, 5, 10].find((k) => k * base >= raw) * base)
    const minor = step >= 10 ? step / 10 : 1
    for (
      let value = Math.ceil(-origin / d.z / minor) * minor;
      value * d.z + origin <= length;
      value += minor
    ) {
      const px = Math.round(value * d.z + origin),
        major = value % step === 0,
        h = major ? 9 : 4
      if (px < 19) continue
      c.fillStyle = major ? '#818997' : '#545c66'
      if (horizontal) c.fillRect(px, 19 - h, 1, h)
      else c.fillRect(19 - h, px, h, 1)
      if (major) {
        c.fillStyle = '#bac3cf'
        if (horizontal) c.fillText(value, px + 3, 11)
        else {
          c.save()
          c.translate(11, px - 3)
          c.rotate(-Math.PI / 2)
          c.fillText(value, 0, 0)
          c.restore()
        }
      }
    }
    a.onpointerdown = (e) => startGuide(e, horizontal ? 'y' : 'x', -1)
  }
}
function startGuide(e, axis, index) {
  e.stopPropagation()
  if (drag || guideDrag || transformSession) return
  e.preventDefault()
  const target = e.currentTarget
  target.setPointerCapture(e.pointerId)
  const marker = document.createElement('div')
  marker.className = 'guide moving ' + axis
  el('guides').append(marker)
  guideDrag = { marker, target }
  const move = (e) => {
    e.stopPropagation()
    const r = paper.getBoundingClientRect()
    const value = Math.round((axis === 'x' ? e.clientX - r.left : e.clientY - r.top) / d.z)
    marker.style[axis === 'x' ? 'left' : 'top'] = value * d.z + 'px'
    el('pos').textContent = axis.toUpperCase() + ' ' + value + ' px'
    return value
  }
  target.onpointermove = move
  target.onpointerup = (e) => {
    const v = move(e)
    cancelGuide()
    const next = d.guides.filter((_, i) => i !== index)
    if (v >= 0 && v <= (axis === 'x' ? d.w : d.h)) {
      showGuides = true
      next.push({ axis, value: v })
    } else if (index < 0) return
    d.guides = next
    commit(index < 0 ? 'Add guide' : 'Change guide')
  }
  target.onpointercancel = (e) => {
    e.stopPropagation()
    cancelGuide()
  }
  move(e)
}
function cancelGuide() {
  if (!guideDrag) return
  const { target, marker } = guideDrag
  target.onpointerup = target.onpointermove = target.onpointercancel = null
  marker.remove()
  guideDrag = null
  el('pos').textContent = ''
}
function addGuide() {
  modal(
    'Add guide',
    '<label>Direction ' +
      select('axis', { x: 'Vertical', y: 'Horizontal' }, 'x') +
      '</label><label>Position ' +
      num('position', Math.round(d.w / 2), d.w, 0, 'px') +
      '</label>',
    () => {
      d.guides = [...d.guides, { axis: el('axis').value, value: +el('position').value }]
      showGuides = true
      commit('Add guide')
    },
    'Add',
  )
  el('axis').onchange = () => {
    const max = el('axis').value === 'x' ? d.w : d.h
    el('position').max = max
    el('position').value = Math.round(max / 2)
  }
}
function mapGuides(m, w, h) {
  d.guides = d.guides
    .map(({ axis, value }) => {
      const vertical = axis === 'x'
      const p = new DOMPoint(vertical ? value : 0, vertical ? 0 : value).matrixTransform(m)
      const xAxis = vertical ? Math.abs(m.a) > Math.abs(m.b) : Math.abs(m.c) > Math.abs(m.d)
      return { axis: xAxis ? 'x' : 'y', value: Math.round(xAxis ? p.x : p.y) }
    })
    .filter((g) => g.value >= 0 && g.value <= (g.axis === 'x' ? w : h))
}
function snapTargets(skip = d.a) {
  const targets = { x: [0, d.w / 2, d.w], y: [0, d.h / 2, d.h] }
  if (!snapping) return targets
  if (showGuides) for (const g of d.guides) targets[g.axis].unshift(g.value)
  for (const [i, l] of d.layers.entries()) {
    if (i === skip || !l.visible || !l.opacity) continue
    const b = boundsOf(l.img)
    if (!b) continue
    targets.x.push(b.x, b.x + b.w / 2, b.x + b.w)
    targets.y.push(b.y, b.y + b.h / 2, b.y + b.h)
  }
  return targets
}
function clearSnaps() {
  el('snapX').hidden = el('snapY').hidden = true
}
function snapAxis(axis, values, targets) {
  const line = el(axis === 'x' ? 'snapX' : 'snapY')
  line.hidden = true
  if (!snapping || !targets) return 0
  let best = Infinity,
    target
  for (const v of values)
    for (const t of targets[axis]) {
      const delta = t - v
      if (Math.abs(delta) < Math.abs(best)) {
        best = delta
        target = t
      }
    }
  if (Math.abs(best) * d.z > 5) return 0
  line.hidden = false
  line.style[axis === 'x' ? 'left' : 'top'] = target * d.z + 'px'
  return best
}
function snapBox(box, dx, dy, targets) {
  if (!box || !targets || (!dx && !dy)) return [dx, dy]
  const x = box.x + dx,
    y = box.y + dy
  return [
    dx + Math.round(snapAxis('x', [x, x + box.w / 2, x + box.w], targets)),
    dy + Math.round(snapAxis('y', [y, y + box.h / 2, y + box.h], targets)),
  ]
}
function snapPoint(x, y, targets) {
  return [x + Math.round(snapAxis('x', [x], targets)), y + Math.round(snapAxis('y', [y], targets))]
}
