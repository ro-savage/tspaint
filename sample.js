// A seeded landscape drawn at document resolution, with independent transparent planes.
function landscape() {
  const d = documentOf(1600, 1100, 'Alpine Glow'),
    W = d.w,
    H = d.h
  let c,
    seed = 771
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  function plane(name) {
    let l = layer(name, W, H)
    d.layers.push(l)
    c = l.img.getContext('2d')
  }
  function grad(a, b, ...colors) {
    let g = c.createLinearGradient(0, a, 0, b)
    colors.forEach((x, i) => g.addColorStop(i / (colors.length - 1), x))
    return g
  }
  function poly(color, p) {
    c.fillStyle = color
    c.beginPath()
    for (let [x, y] of p) c.lineTo(x, y)
    c.closePath()
    c.fill()
  }
  function oval(color, x, y, w, h) {
    c.fillStyle = color
    c.beginPath()
    c.ellipse(x, y, w, h, 0, 0, 7)
    c.fill()
  }
  function rough(p, n = 5, f = 0.09) {
    if (!n) return p
    let a = [p[0]]
    for (let i = 1; i < p.length; i++) {
      let [x, y] = p[i - 1],
        [u, v] = p[i],
        k = (rnd() - 0.5) * 2 * f
      a.push([(x + u) / 2 + k * (v - y), (y + v) / 2 - k * (u - x)], p[i])
    }
    return rough(a, n - 1, f)
  }
  function ridge(color, p, base = 1150, f = 0.09) {
    poly(color, [...rough(p, 6, f), [1700, base], [-100, base]])
  }
  function grain(amount) {
    let im = c.getImageData(0, 0, W, H),
      a = im.data
    for (let i = 0; i < a.length; i += 4) {
      let k = (rnd() + rnd() - 1) * amount
      a[i] += k
      a[i + 1] += k
      a[i + 2] += k
    }
    c.putImageData(im, 0, 0)
  }
  plane('Sky & Sun')
  c.fillStyle = grad(0, 680, '#f29a77', '#ffc38d', '#ffe3ae', '#fff1c7')
  c.fillRect(0, 0, W, H)
  oval(grad(115, 440, '#ffefd0', '#fffacd'), 610, 287, 157, 157)
  for (let [x, y, w] of [
    [90, 160, 330],
    [305, 224, 220],
    [1320, 123, 330],
    [1520, 207, 310],
    [585, 359, 325],
    [895, 252, 150],
    [60, 311, 180],
  ]) {
    for (let j = 0; j < 22; j++) {
      let k = rnd() - 0.5
      oval(
        '#ffedbb55',
        x + w * k * 1.45,
        y - 24 * rnd() * (1 - 1.7 * Math.abs(k)),
        w * rnd() * 0.47,
        1 + rnd() * 5,
      )
    }
  }
  grain(16)
  plane('Mountains')
  ridge('#ed9d79', [
    [-50, 400],
    [280, 320],
    [490, 468],
    [660, 420],
    [720, 447],
    [962, 328],
    [1650, 365],
  ])
  ridge('#cc7971', [
    [-50, 295],
    [157, 388],
    [299, 354],
    [623, 539],
    [820, 412],
    [988, 475],
    [1630, 390],
  ])
  ridge(grad(180, 680, '#343f62', '#675373', '#bb7272'), [
    [-70, 500],
    [430, 602],
    [736, 461],
    [849, 356],
    [907, 372],
    [1080, 176],
    [1135, 244],
    [1185, 238],
    [1318, 368],
    [1450, 311],
    [1670, 380],
  ])
  function face(color, p) {
    poly(color, rough(p, 4, 0.09))
  }
  face('#f99872', [
    [1080, 176],
    [904, 366],
    [837, 402],
    [770, 480],
    [629, 566],
    [863, 477],
    [929, 401],
    [964, 409],
    [1041, 307],
  ])
  face('#ffcf94', [
    [1080, 174],
    [945, 312],
    [897, 380],
    [972, 314],
    [944, 367],
    [1011, 291],
    [998, 333],
    [1050, 259],
    [1034, 303],
    [1078, 206],
    [1113, 239],
  ])
  face('#ffc58b', [
    [848, 355],
    [700, 486],
    [793, 434],
    [833, 399],
    [816, 433],
    [878, 375],
  ])
  face('#ea8c72', [
    [1186, 238],
    [1040, 412],
    [1122, 347],
    [1072, 433],
    [1182, 311],
    [1220, 303],
  ])
  face('#424262', [
    [1080, 184],
    [1070, 322],
    [991, 460],
    [1128, 282],
  ])
  for (let i = 0; i < 100; i++) {
    let x = 880 + rnd() * 200,
      y = 184 + (1080 - x) * 1.05 + rnd() * 72,
      s = rnd() * 50
    face('#ffcb9377', [
      [x, y],
      [x - s, y + s * 1.2],
      [x - 4, y + 13],
    ])
  }
  ridge('#655373', [
    [-50, 316],
    [175, 447],
    [248, 421],
    [516, 566],
    [730, 608],
    [935, 494],
    [1005, 518],
    [1305, 350],
    [1350, 368],
    [1470, 291],
    [1670, 390],
  ])
  ridge(grad(400, 710, '#293c57', '#805872'), [
    [-30, 376],
    [365, 551],
    [504, 534],
    [729, 645],
    [985, 599],
    [1130, 501],
    [1290, 478],
    [1670, 329],
  ])
  function pine(x, y, h, col) {
    c.fillStyle = col
    c.fillRect(x - h * 0.011, y - h, h * 0.022, h)
    let p = [[x, y - h]]
    for (let side of [1, -1]) {
      let q = []
      for (let j = 1; j <= 38; j++) {
        let t = j / 44,
          w = (0.015 + t * 0.16) * h * (0.45 + rnd() * 0.65),
          a = y - h + t * h
        q.push(
          [x + side * w * 0.33, a - h * 0.05],
          [x + side * w, a],
          [x + side * w * 0.78, a - h * 0.002],
          [x + side * w * (0.76 + rnd() * 0.45), a + h * 0.014],
          [x + side * w * 0.3, a + h * 0.009],
        )
      }
      p.push(...(side === 1 ? q : q.reverse()))
    }
    poly(col, p)
  }
  function forest(color, p, h, base) {
    let r = rough(p, 4, 0.035)
    poly(color, [...r, [1700, base], [-100, base]])
    for (let j = 1; j < r.length; j++) {
      let [x, y] = r[j - 1],
        [u, v] = r[j]
      for (let a = x; a < u; a += 2 + rnd() * h * 0.13)
        pine(a, y + ((v - y) * (a - x)) / (u - x) + 4, h * (0.22 + rnd()), color)
    }
  }
  forest(
    '#34455d',
    [
      [-10, 457],
      [289, 578],
      [408, 595],
      [595, 660],
      [839, 684],
      [1110, 626],
      [1326, 561],
      [1610, 474],
    ],
    28,
    1120,
  )
  forest(
    '#203a50',
    [
      [-20, 514],
      [300, 645],
      [490, 677],
      [608, 707],
      [880, 720],
      [1210, 647],
      [1630, 538],
    ],
    47,
    1120,
  )
  grain(15)
  plane('Lake')
  c.fillStyle = grad(692, 1100, '#ffd29b', '#ee967b', '#9a687d', '#31465d')
  c.fillRect(0, 692, W, 408)
  for (let i = 0; i < 2100; i++) {
    let y = rnd(),
      x = rnd() * W
    oval(
      rnd() > 0.5 ? '#383c6238' : '#ffe39c55',
      x,
      692 + y * 410,
      (5 + rnd() * 98) * (0.23 + y),
      0.35 + rnd() * 1.6,
    )
  }
  for (let i = 0; i < 550; i++) {
    let t = rnd(),
      x = 610 + (rnd() - 0.5) * (80 + 410 * t) * rnd()
    oval(t > 0.64 ? '#ffbd8388' : '#ffeaadcc', x, 692 + t * 410, 1 + rnd() * 43, 0.4 + rnd() * 2)
  }
  for (let side of [0, 1]) {
    c.save()
    if (side) {
      c.translate(W, 0)
      c.scale(-1, 1)
    }
    let w = side ? 804 : 469
    poly('#28394e', [
      [-10, 620],
      [w, 698],
      [w - 300, 713],
      [0, 732],
    ])
    for (let j = 0; j < 280; j++) {
      let x = rnd() * w
      pine(x, 699, (1 - x / w) * (82 + rnd() * 80) + 5, '#21354a')
      oval('#26334b99', x, 699 + (1 - x / w) * rnd() * 88, 80 * rnd(), rnd() * 2)
    }
    c.restore()
  }
  grain(17)
  plane('Foreground')
  for (let [x, y, s] of [
    [377, 270, 18],
    [435, 288, 12],
    [473, 235, 15],
    [520, 262, 9],
    [411, 211, 10],
    [315, 248, 9],
    [754, 324, 8],
  ]) {
    c.save()
    c.translate(x, y)
    c.rotate(rnd() * 0.55 - 0.32)
    c.scale(s, s)
    c.fillStyle = '#34293c'
    c.beginPath()
    c.moveTo(-1, -0.36)
    c.quadraticCurveTo(-0.4, -0.42, 0, 0)
    c.quadraticCurveTo(0.4, -0.5, 1, -0.46)
    c.quadraticCurveTo(0.38, -0.25, 0, 0.26)
    c.quadraticCurveTo(-0.48, -0.23, -1, -0.36)
    c.fill()
    c.restore()
  }
  forest(
    '#182b40',
    [
      [-10, 772],
      [230, 853],
      [420, 941],
      [853, 1000],
      [1030, 961],
      [1220, 848],
      [1610, 725],
    ],
    103,
    1200,
  )
  ridge(
    '#112235',
    [
      [-50, 761],
      [177, 872],
      [480, 1000],
      [711, 1065],
      [940, 1006],
      [1430, 815],
      [1620, 766],
    ],
    1190,
    0.06,
  )
  for (let [x, y, h] of [
    [20, 948, 745],
    [131, 953, 516],
    [233, 1020, 439],
    [342, 1020, 298],
    [412, 1120, 253],
    [548, 1150, 182],
    [986, 1140, 230],
    [1104, 1140, 318],
    [1200, 1060, 312],
    [1330, 1060, 549],
    [1443, 987, 412],
    [1563, 1000, 787],
  ])
    pine(x, y, h, '#101f32')
  grain(12)
  d.a = 3
  return d
}
