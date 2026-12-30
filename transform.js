// Free Transform keeps document coordinates independent of the viewport. Only Apply
// replaces the layer, so repeated drags always sample the original pixels.
let transformSession = null
const handles = {
  nw: [-1, -1],
  n: [0, -1],
  ne: [1, -1],
  e: [1, 0],
  se: [1, 1],
  s: [0, 1],
  sw: [-1, 1],
  w: [-1, 0],
}
function contentBounds(img) {
  const { width: w, height: h } = img
  const pixels = ctx(img).getImageData(0, 0, w, h).data
  let left = w,
    top = h,
    right = -1,
    bottom = -1
  for (let y = 0; y < h; y++) {
    const row = y * w * 4 + 3
    let x = 0
    while (x < w && !pixels[row + 4 * x]) x++
    if (x === w) continue
    top = Math.min(top, y)
    bottom = y
    left = Math.min(left, x)
    x = w - 1
    while (!pixels[row + 4 * x]) x--
    right = Math.max(right, x)
    if (left === 0 && right === w - 1 && top === 0 && pixels[(h - 1) * w * 4 + 3])
      return { x: 0, y: 0, w, h }
  }
  return right < 0 ? null : { x: left, y: top, w: right - left + 1, h: bottom - top + 1 }
}
function beginTransform() {
  if (transformSession || !canEdit()) return
  if (d.sel && active().text) return say('Deselect to transform the entire text layer.')
  const base = active().img,
    bounds = d.sel || boundsOf(base)
  if (!bounds) {
    say('This layer is empty. Select a layer with artwork.')
    return
  }
  const { x, y, w, h } = bounds
  const initial = { x: x + w / 2, y: y + h / 2, w, h, angle: 0 }
  const box = document.createElement('div')
  box.id = 'transformBox'
  box.title = 'Drag to move • Ctrl, ⌘ or Alt-drag to rotate'
  for (const [key, [sx, sy]] of Object.entries(handles)) {
    const handle = document.createElement('div')
    handle.dataset.handle = key
    handle.style.left = (sx + 1) * 50 + '%'
    handle.style.top = (sy + 1) * 50 + '%'
    handle.title = sx && sy ? 'Resize • Hold Shift to stretch' : 'Stretch'
    box.append(handle)
  }
  const rotate = document.createElement('div')
  rotate.dataset.handle = 'rotate'
  rotate.title = 'Rotate • Hold Shift to snap to 15°'
  rotate.innerHTML = icon('RotateCw', 14)
  box.append(rotate)
  paper.append(box)
  transformSession = {
    initial,
    pose: { ...initial },
    box,
    part: d.sel ? masked(copy(base)) : base,
    back: d.sel ? masked(copy(base), d.sel, 'destination-out') : null,
    output: fresh(),
    gesture: null,
    frame: 0,
  }
  ctx(overlay).clearRect(0, 0, d.w, d.h)
  el('ring').style.display = 'none'
  el('props').inert = true
  $('aside').classList.remove('mobile')
  bar()
  layout()
}
function transformBar() {
  const a = el('bar')
  a.innerHTML =
    '<b class="transformLabel">' +
    icon('Scaling') +
    'Free Transform</b>' +
    sep +
    btn('Apply transform', 'Check', 'Apply transform (Enter)', 'Apply', 'primary') +
    btn('Cancel transform', 'X', 'Cancel transform (Esc)', 'Cancel') +
    sep +
    '<label>W ' +
    num('TransformWidth', 100, 100000, 0.01) +
    '</label>' +
    '<label>H ' +
    num('TransformHeight', 100, 100000, 0.01) +
    '</label>' +
    '<label>' +
    icon('RotateCw', 15) +
    num('Rotation', 0, 360, -360, '°') +
    '</label>' +
    '<label>X ' +
    num('OffsetX', 0, 100000, -100000, 'px') +
    '</label>' +
    '<label>Y ' +
    num('OffsetY', 0, 100000, -100000, 'px') +
    '</label>' +
    btn('Reset transform', 'Undo2', 'Reset transform', 'Reset')
  a.scrollLeft = 0
  for (const field of a.querySelectorAll('input')) {
    field.step = 'any'
    field.oninput = () => {
      if (!field.value || !field.validity.valid) return
      const { initial, pose } = transformSession
      const v = field.valueAsNumber
      switch (field.id) {
        case 'TransformWidth':
          pose.w = Math.max(1, (initial.w * v) / 100)
          break
        case 'TransformHeight':
          pose.h = Math.max(1, (initial.h * v) / 100)
          break
        case 'Rotation':
          pose.angle = (v * Math.PI) / 180
          break
        case 'OffsetX':
          pose.x = initial.x + v
          break
        case 'OffsetY':
          pose.y = initial.y + v
          break
      }
      queueTransform()
    }
    field.onblur = () => {
      if (transformSession) positionTransform()
    }
  }
  stage.style.cursor = 'crosshair'
  positionTransform()
}
function positionTransform() {
  const t = transformSession
  if (!t) return
  const { pose: p, initial, box } = t
  Object.assign(box.style, {
    left: p.x * d.z + 'px',
    top: p.y * d.z + 'px',
    width: p.w * d.z + 'px',
    height: p.h * d.z + 'px',
    transform: 'translate(-50%,-50%) rotate(' + p.angle + 'rad)',
  })
  const cursors = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize']
  for (const handle of box.children) {
    const direction = handles[handle.dataset.handle]
    if (!direction) continue
    const [x, y] = direction
    handle.style.cursor =
      cursors[((Math.round(((Math.atan2(y, x) + p.angle) * 4) / Math.PI) % 4) + 4) % 4]
    handle.hidden = (!x && p.w * d.z < 32) || (!y && p.h * d.z < 32)
  }
  const fields = {
    TransformWidth: (p.w / initial.w) * 100,
    TransformHeight: (p.h / initial.h) * 100,
    Rotation: (p.angle * 180) / Math.PI,
    OffsetX: p.x - initial.x,
    OffsetY: p.y - initial.y,
  }
  for (const [id, value] of Object.entries(fields)) {
    const f = el(id)
    if (f && document.activeElement !== f) f.value = +value.toFixed(2)
  }
}
function changedTransform(t) {
  return Object.keys(t.initial).some((k) => Math.abs(t.pose[k] - t.initial[k]) > 1e-8)
}
function paintTransform(t) {
  const { pose: p, initial, part, back, output } = t
  if (!changedTransform(t)) {
    compose(screenCanvas)
    return
  }
  const c = ctx(output)
  c.clearRect(0, 0, d.w, d.h)
  if (back) c.drawImage(back, 0, 0)
  c.save()
  c.translate(p.x, p.y)
  c.rotate(p.angle)
  c.scale(p.w / initial.w, p.h / initial.h)
  c.drawImage(part, -initial.x, -initial.y)
  c.restore()
  compose(
    screenCanvas,
    d.layers.map((l, i) => (i === d.a ? { ...l, img: output } : l)),
  )
}
function queueTransform() {
  const t = transformSession
  if (t.frame) return
  t.frame = requestAnimationFrame(() => {
    t.frame = 0
    positionTransform()
    paintTransform(t)
  })
}
function finishTransform(apply) {
  const t = transformSession
  if (!t) return
  clearSnaps()
  cancelAnimationFrame(t.frame)
  t.box.remove()
  el('props').inert = false
  transformSession = null
  if (apply && changedTransform(t)) {
    paintTransform(t)
    if (active().text) {
      const { initial: i, pose: p } = t
      const matrix = new DOMMatrix()
        .translate(p.x, p.y)
        .rotate((p.angle * 180) / Math.PI)
        .scale(p.w / i.w, p.h / i.h)
        .translate(-i.x, -i.y)
      active().text = transformText(active().text, matrix)
      active().img = textImage(active().text, t.output)
    } else active().img = t.output
    d.sel = null
    commit('Free Transform')
  } else {
    render()
    bar()
    layout()
  }
}
function transformDown(e) {
  const t = transformSession
  if (t.gesture) return
  document.activeElement.blur()
  const handle = e.target.closest('[data-handle]')?.dataset.handle
  const action =
    space || e.button === 1
      ? 'pan'
      : e.altKey || e.ctrlKey || e.metaKey || !t.box.contains(e.target)
        ? 'rotate'
        : handle || 'move'
  const r = paper.getBoundingClientRect()
  const cx = r.left + t.pose.x * d.z,
    cy = r.top + t.pose.y * d.z
  t.gesture = {
    id: e.pointerId,
    action,
    start: { ...t.pose },
    targets: snapping ? snapTargets() : null,
    x: e.clientX,
    y: e.clientY,
    cx,
    cy,
    panX: d.x,
    panY: d.y,
  }
  stage.setPointerCapture(e.pointerId)
  e.preventDefault()
}
function transformMove(e) {
  const t = transformSession,
    g = t.gesture
  if (!g || g.id !== e.pointerId) return
  const { start, action } = g
  const dx = (e.clientX - g.x) / d.z,
    dy = (e.clientY - g.y) / d.z
  const p = t.pose
  if (action === 'pan') {
    d.fit = false
    d.x = g.panX + dx * d.z
    d.y = g.panY + dy * d.z
    layout()
    return
  }
  if (action === 'move') {
    const c = Math.abs(Math.cos(start.angle)),
      s = Math.abs(Math.sin(start.angle))
    const w = start.w * c + start.h * s,
      h = start.h * c + start.w * s
    const [mx, my] = snapBox(
      { x: start.x - w / 2, y: start.y - h / 2, w, h },
      Math.round(dx),
      Math.round(dy),
      g.targets,
    )
    p.x = start.x + mx
    p.y = start.y + my
  } else if (action === 'rotate') {
    const initial = Math.atan2(g.y - g.cy, g.x - g.cx)
    const current = Math.atan2(e.clientY - g.cy, e.clientX - g.cx)
    const a = start.angle + current - initial
    const angle = e.shiftKey ? (Math.round((a * 12) / Math.PI) * Math.PI) / 12 : a
    p.angle = Math.atan2(Math.sin(angle), Math.cos(angle))
  } else {
    // Resolve the pointer onto the rotated box axes. Moving the center by
    // half the size delta keeps the opposite corner or edge stationary.
    const [sx, sy] = handles[action]
    const c = Math.cos(start.angle),
      s = Math.sin(start.angle)
    let w = start.w + sx * (c * dx + s * dy),
      h = start.h + sy * (-s * dx + c * dy)
    if (!start.angle && g.targets) {
      if (sx) w += sx * snapAxis('x', [start.x + (sx * start.w) / 2 + dx], g.targets)
      if (sy) h += sy * snapAxis('y', [start.y + (sy * start.h) / 2 + dy], g.targets)
    }
    if (sx && sy && !e.shiftKey) {
      const scale = Math.max(
        1 / start.w,
        1 / start.h,
        (start.w * w + start.h * h) / (start.w ** 2 + start.h ** 2),
      )
      p.w = start.w * scale
      p.h = start.h * scale
    } else {
      p.w = Math.max(1, w)
      p.h = Math.max(1, h)
    }
    const u = (sx * (p.w - start.w)) / 2,
      v = (sy * (p.h - start.h)) / 2
    p.x = start.x + c * u - s * v
    p.y = start.y + s * u + c * v
  }
  queueTransform()
}
function transformUp(e) {
  const t = transformSession
  if (t.gesture?.id !== e.pointerId) return
  transformMove(e)
  t.gesture = null
  clearSnaps()
}
function transformKey(e) {
  if (e.key === 'Escape' || e.key === 'Enter') {
    e.preventDefault()
    finishTransform(e.key === 'Enter')
    return
  }
  if (typing()) return
  if (e.key === ' ') {
    e.preventDefault()
    space = true
    return
  }
  if (e.key.startsWith('Arrow')) {
    e.preventDefault()
    const step = e.shiftKey ? 10 : 1
    const p = transformSession.pose
    if (e.key === 'ArrowLeft') p.x -= step
    if (e.key === 'ArrowRight') p.x += step
    if (e.key === 'ArrowUp') p.y -= step
    if (e.key === 'ArrowDown') p.y += step
    queueTransform()
  }
}
