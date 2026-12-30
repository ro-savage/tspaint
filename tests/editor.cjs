const { mkdtempSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const { pathToFileURL } = require('node:url')
const tmp = mkdtempSync(join(tmpdir(), 'tspaint-'))
const { chromium } = require('playwright-core'),
  assert = require('node:assert/strict')
;(async () => {
  let b = await chromium.launch({ channel: 'chrome', headless: true })
  try {
    let p = await b.newPage({ viewport: { width: 1280, height: 800 } }),
      errors = []
    p.setDefaultTimeout(4000)
    p.on('pageerror', (e) => {
      errors.push(e.message)
      console.error(e)
    })
    p.on('console', (msg) => {
      if (msg.type() === 'error') console.log(msg.text())
    })
    let requests = []
    p.on('request', (r) => {
      if (/^https?:/.test(r.url())) requests.push(r.url())
    })
    await p.goto(pathToFileURL(resolve(process.argv[2] || 'index.html')).href)
    await p.screenshot({ path: join(tmp, 'desktop.png') })
    let click = (k) =>
        p
          .locator('[data-id="' + k + '"]:visible')
          .first()
          .click(),
      run = (code) => p.evaluate(code)
    let draw = async (x, y, u, v) => {
      let r = await p.locator('#paper').boundingBox()
      await p.mouse.move(r.x + x, r.y + y)
      await p.mouse.down()
      await p.mouse.move(r.x + u, r.y + v, { steps: 5 })
      await p.mouse.up()
    }
    let pixel = () => run('[...ctx(screenCanvas).getImageData(50,50,1,1).data]')
    let download = async (fn, name) => {
      let a = p.waitForEvent('download')
      await fn()
      let file = await a
      await file.saveAs(tmp + '/' + name)
      console.log(file.suggestedFilename())
    }
    let submit = () => p.click('dialog .primary')
    await p.keyboard.press('t')
    assert.equal(await run('tool'), 'Type')
    for (const shortcut of ['Control+t', 'Meta+t', 'Shift+t']) {
      await p.keyboard.press(shortcut)
      assert.equal(await p.textContent('dialog h2'), 'Free Transform')
      await p.fill('#Rotation', '45')
      await p.keyboard.press('Escape')
      await p.waitForFunction(() => !dialog.open && !dialog.classList.contains('preview'))
    }
    await p.keyboard.press('?')
    await p.fill('#searchKeys', 'transform')
    assert.equal(await p.locator('.binding:visible').count(), 1)
    await submit()
    await click('menuAbout')
    await click('About TSPaint')
    assert.equal(await p.locator('form a').getAttribute('href'), 'https://github.com/ro-savage/tspaint')
    await submit()
    await click('Brush')
    // Test alpha and odd row widths for both palette bit depths, plus full-color quantization.
    const results = await p.evaluate(async () => {
      let a = canvas(321, 100),
        c = ctx(a),
        results = []
      for (const limit of [16, 256]) {
        c.clearRect(0, 0, a.width, a.height)
        c.fillStyle = '#3f6699'
        c.fillRect(0, 0, 100, 100)
        c.fillStyle = 'rgba(20,200,70,.5)'
        c.fillRect(110, 0, 100, 100)
        const gradient = c.createLinearGradient(210, 0, 321, 100)
        gradient.addColorStop(0, 'red')
        gradient.addColorStop(1, 'blue')
        c.fillStyle = gradient
        c.fillRect(210, 0, 111, 100)
        const blob = await smallerPNG(a, limit, new AbortController().signal)
        const b = await decode(blob)
        const pixel = (x) => ctx(b).getImageData(x, 50, 1, 1).data[3]
        results.push([b.width, b.height, pixel(0), pixel(105), pixel(120), pixel(320)])
      }
      return results
    })
    for (let [w, h, opaque, clear, semi, last] of results) {
      assert.deepEqual([w, h, opaque, clear, last], [321, 100, 255, 0, 255])
      assert.ok(Math.abs(128 - semi) <= 1)
    }
    console.time('sample draw')
    await draw(120, 120, 555, 320)
    await click('Undo')
    console.timeEnd('sample draw')
    await click('Export')
    await p.waitForSelector('#original:enabled')
    assert.match(await p.textContent('#estimate'), /smaller than lossless/)
    await p.click('#zoomPreview')
    await p.hover('#original')
    await p.mouse.down()
    await p.waitForSelector('#comparison canvas:visible')
    await p.mouse.up()
    await p.waitForSelector('#result:visible')
    await download(submit, 'sample.png')
    await p.setInputFiles('#files', tmp + '/sample.png')
    await p.waitForFunction(() => d.name === 'sample.png')
    assert.equal(await run('d.w'), 1600)
    assert.equal(await run('d.layers.length'), 1)
    await click('New')
    await p.fill('#width', '240')
    await p.fill('#height', '160')
    await submit()
    assert.equal(await run('d.w'), 240)
    await click('Add layer')
    await draw(20, 50, 80, 50)
    assert.deepEqual(await pixel(), [54, 219, 180, 255])
    await click('Undo')
    assert.deepEqual(await pixel(), [255, 255, 255, 255])
    await click('Redo')
    await click('vis1')
    assert.deepEqual(await pixel(), [255, 255, 255, 255])
    await click('vis1')
    await click('SquareDashed')
    await draw(10, 10, 110, 90)
    // Exercise copy without changing the user's system clipboard.
    await run(`Object.defineProperty(navigator,'clipboard',{value:{
      write:async ([item])=>{window.copied=await item.getType('image/png')}
    }})`)
    await p.keyboard.press('Control+c')
    await p.waitForFunction(() => window.copied instanceof Blob)
    assert.equal(await run('clipboard.width'), 100)
    await click('Move')
    await draw(50, 50, 150, 50)
    assert.deepEqual(await pixel(), [255, 255, 255, 255])
    await click('Undo')
    await click('Deselect')
    await click('menuAdjustments')
    await click('Invert colors')
    assert.deepEqual(await pixel(), [201, 36, 75, 255])
    await click('menuEffects')
    await click('Gaussian blur')
    await p.click('#cancel')
    await p.waitForTimeout(80)
    await click('menuFile')
    await download(() => click('Save project'), 'test.tspaint')
    for (let ext of ['png', 'jpg']) {
      await click('Export')
      await p.selectOption('#Format', ext)
      await download(submit, 'test.' + ext)
      await p.setInputFiles('#files', tmp + '/test.' + ext)
      await p.waitForFunction((name) => d.name === name, 'test.' + ext)
      let actual = await pixel()
      let allowedError = ext === 'jpg' ? 5 : 0
      assert.ok(actual.every((v, i) => Math.abs(v - [201, 36, 75, 255][i]) <= allowedError))
      assert.equal(await run('d.w'), 240)
    }
    await p.setInputFiles('#files', tmp + '/test.tspaint')
    await p.waitForFunction(() => d.layers.length === 2)
    assert.equal(await run('d.layers.length'), 2)
    assert.deepEqual(await pixel(), [201, 36, 75, 255])
    await click('Crop')
    await draw(10, 10, 110, 90)
    await click('Crop to selection')
    assert.equal(await run('d.w'), 100)
    await click('menuImage')
    await click('Rotate right')
    assert.equal(await run('d.w'), 80)
    await click('Type')
    await draw(10, 10, 10, 10)
    await p.fill('#words', 'Hi')
    await submit()
    for (let t of [
      'Brush',
      'Eraser',
      'Pencil',
      'Slash',
      'Square',
      'Circle',
      'Triangle',
      'Spline',
      'Blend',
      'PaintBucket',
      'Replace',
      'Lasso',
      'WandSparkles',
      'CircleDashed',
    ]) {
      await click(t)
      await draw(5, 5, 55, 65)
    }
    await run('command("Deselect")')
    for (let name of await run('[...effects,...adjustments,"Transform"]')) {
      await run('command(' + JSON.stringify(name) + ')')
      if (await p.locator('dialog').isVisible()) await submit()
      await p.waitForTimeout(35)
    }
    console.log('History length', await run('d.history.length'))
    await run(
      `(async()=>{document.activeElement.blur();let a=new DataTransfer();a.items.add(new File([await blobOf(screenCanvas)],'clip.png',{type:'image/png'}));document.dispatchEvent(new ClipboardEvent('paste',{clipboardData:a}))})()`,
    )
    await p.waitForFunction(() => active().name === 'clip.png')
    assert.equal(await run('active().name'), 'clip.png')
    await p.keyboard.press('ArrowRight')
    await click('menuLayers')
    await click('Duplicate layer')
    await click('Merge down')
    await click('menuImage')
    await click('Resize')
    await p.fill('#width', '400')
    await submit()
    assert.equal(await run('d.h'), 500)
    await click('tab0')
    await p.setViewportSize({ width: 390, height: 820 })
    await p.waitForTimeout(300)
    await p.screenshot({ path: join(tmp, 'phone.png') })
    await click('menuMain')
    await click('menuFile')
    await click('New')
    assert.equal(await p.locator('dialog').isVisible(), true)
    console.log('Passed. Test output in', tmp)
    assert.deepEqual(errors, [])
    assert.deepEqual(requests, [])
  } finally {
    await b.close()
  }
})()
