async function removeBackground() {
  if (!canEdit()) return
  const original = active(),
    source = original.img,
    abort = new AbortController()
  let mask
  modal(
    'Remove background',
    '<div id="cutPreview" class="checker"></div><p id="cutStatus">Finding the subject on this device…</p><div id="cutOptions" hidden>' +
      slider('Threshold', 50, 99, 1) +
      slider('Softness', 65, 100, 1) +
      '<label>Keep background instead<input type="checkbox" id="inverseMask"></label></div>',
    () => {
      if (!mask) return false
      const result = layer(original.name + ' cutout', d.w, d.h)
      draw(result.img)
      result.blend = original.blend
      result.opacity = original.opacity
      original.visible = false
      d.sel = null
      insert(result)
    },
    'Create cutout',
  )
  const apply = $('form .primary'),
    status = el('cutStatus')
  apply.disabled = true
  const preview = canvas(
    Math.max(1, Math.round(source.width * Math.min(1, 960 / source.width, 640 / source.height))),
    Math.max(1, Math.round(source.height * Math.min(1, 960 / source.width, 640 / source.height))),
  )
  el('cutPreview').append(preview)
  ctx(preview).drawImage(source, 0, 0, preview.width, preview.height)
  function draw(out) {
    renderCutout(
      source,
      mask,
      +el('Threshold').value / 100,
      +el('Softness').value / 100,
      el('inverseMask').checked,
      out,
    )
  }
  dialog.addEventListener('close', () => abort.abort(), { once: true })
  try {
    mask = await foregroundMask(source, abort.signal)
    if (abort.signal.aborted || !dialog.open) return
    draw(preview)
    status.textContent =
      'Creates a new layer and hides the original. Adjust the edge or use the eraser afterward.'
    el('cutOptions').hidden = false
    el('cutOptions').oninput = () => queueMicrotask(() => draw(preview))
    document.querySelectorAll('#cutOptions input[type=range]').forEach(paintRange)
    apply.disabled = false
  } catch (e) {
    if (!abort.signal.aborted) status.textContent = e.message
  }
}
