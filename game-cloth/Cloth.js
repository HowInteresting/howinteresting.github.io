window.requestAnimFrame =
  window.requestAnimationFrame ||
  window.webkitRequestAnimationFrame ||
  window.mozRequestAnimationFrame ||
  window.oRequestAnimationFrame ||
  window.msRequestAnimationFrame ||
  function (callback) {
    window.setTimeout(callback, 1e3 / 60)
  }

let accuracy = 5
let gravity = 400
let clothY = 28
let clothX = 54
let spacing = 8
let tearDist = 60
let friction = 0.99
let bounce = 0.5

let canvas = document.getElementById('canvas')
let ctx = canvas.getContext('2d')

canvas.width = window.innerWidth
canvas.height = window.innerHeight

ctx.strokeStyle = '#555'

let mouse = {
  cut: 8,
  influence: 26,
  down: false,
  button: 1,
  x: 0,
  y: 0,
  px: 0,
  py: 0
}

class Point {
  constructor (x, y) {
    this.x = x
    this.y = y
    this.px = x
    this.py = y
    this.vx = 0
    this.vy = 0
    this.pinX = null
    this.pinY = null

    this.constraints = []
  }

  update (delta) {
    if (this.pinX && this.pinY) return this

    if (mouse.down) {
      let dx = this.x - mouse.x
      let dy = this.y - mouse.y
      let dist = Math.sqrt(dx * dx + dy * dy)

      if (mouse.button === 1 && dist < mouse.influence) {
        this.px = this.x - (mouse.x - mouse.px)
        this.py = this.y - (mouse.y - mouse.py)
      } else if (dist < mouse.cut) {
        this.constraints = []
      }
    }

    this.addForce(0, gravity)

    let nx = this.x + (this.x - this.px) * friction + this.vx * delta
    let ny = this.y + (this.y - this.py) * friction + this.vy * delta

    this.px = this.x
    this.py = this.y

    this.x = nx
    this.y = ny

    this.vy = this.vx = 0

    if (this.x >= canvas.width) {
      this.px = canvas.width + (canvas.width - this.px) * bounce
      this.x = canvas.width
    } else if (this.x <= 0) {
      this.px *= -1 * bounce
      this.x = 0
    }

    if (this.y >= canvas.height) {
      this.py = canvas.height + (canvas.height - this.py) * bounce
      this.y = canvas.height
    } else if (this.y <= 0) {
      this.py *= -1 * bounce
      this.y = 0
    }

    return this
  }

  draw () {
    let i = this.constraints.length
    while (i--) this.constraints[i].draw()
  }

  resolve () {
    if (this.pinX && this.pinY) {
      this.x = this.pinX
      this.y = this.pinY
      return
    }

    this.constraints.forEach((constraint) => constraint.resolve())
  }

  attach (point) {
    this.constraints.push(new Constraint(this, point))
  }

  free (constraint) {
    this.constraints.splice(this.constraints.indexOf(constraint), 1)
  }

  addForce (x, y) {
    this.vx += x
    this.vy += y
  }

  pin (pinx, piny) {
    this.pinX = pinx
    this.pinY = piny
  }
}

class Constraint {
  constructor (p1, p2) {
    this.p1 = p1
    this.p2 = p2
    this.length = spacing
  }

  resolve () {
    let dx = this.p1.x - this.p2.x
    let dy = this.p1.y - this.p2.y
    let dist = Math.sqrt(dx * dx + dy * dy)

    if (dist < this.length) return

    let diff = (this.length - dist) / dist

    if (dist > tearDist) this.p1.free(this)

    let mul = diff * 0.5 * (1 - this.length / dist)

    let px = dx * mul
    let py = dy * mul

    !this.p1.pinX && (this.p1.x += px)
    !this.p1.pinY && (this.p1.y += py)
    !this.p2.pinX && (this.p2.x -= px)
    !this.p2.pinY && (this.p2.y -= py)

    return this
  }

  draw () {
    ctx.moveTo(this.p1.x, this.p1.y)
    ctx.lineTo(this.p2.x, this.p2.y)
  }
}

class Cloth {
  constructor () {
    this.points = []

    // 窄屏时自动减少列数，保证布料完整显示在屏幕内
    let cols = Math.max(6, Math.min(clothX, Math.floor((canvas.width - spacing * 2) / spacing)))
    let startX = canvas.width / 2 - cols * spacing / 2

    for (let y = 0; y <= clothY; y++) {
      for (let x = 0; x <= cols; x++) {
        let point = new Point(startX + x * spacing, 20 + y * spacing)
        y === 0 && point.pin(point.x, point.y)
        x !== 0 && point.attach(this.points[this.points.length - 1])
        y !== 0 && point.attach(this.points[x + (y - 1) * (cols + 1)])

        this.points.push(point)
      }
    }
  }

  update (delta) {
    let i = accuracy

    while (i--) {
      this.points.forEach((point) => {
        point.resolve()
      })
    }

    ctx.beginPath()
    this.points.forEach((point) => {
      point.update(delta * delta).draw()
    })
    ctx.stroke()
  }
}

const isTouchDevice = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window

if (isTouchDevice) {
  mouse.influence = 40
  mouse.cut = 12
  document.querySelector('.hint').textContent = '单指拖动布料，双指滑动切割'
}

function setMousePosition (clientX, clientY, reset) {
  let rect = canvas.getBoundingClientRect()
  mouse.px = mouse.x
  mouse.py = mouse.y
  mouse.x = clientX - rect.left
  mouse.y = clientY - rect.top

  if (reset) {
    mouse.px = mouse.x
    mouse.py = mouse.y
  }
}

function setMouse (e) {
  setMousePosition(e.clientX, e.clientY, false)
}

canvas.onmousedown = (e) => {
  mouse.button = e.which
  mouse.down = true
  setMousePosition(e.clientX, e.clientY, true)
}

canvas.onmousemove = setMouse

canvas.onmouseup = () => (mouse.down = false)

canvas.oncontextmenu = (e) => e.preventDefault()

// 移动端：单指拖动，双指滑动切割
function updateTouches (e, reset) {
  if (e.touches.length === 0) {
    mouse.down = false
    return
  }

  mouse.down = true

  if (e.touches.length >= 2) {
    mouse.button = 3
    let t1 = e.touches[0]
    let t2 = e.touches[1]
    setMousePosition((t1.clientX + t2.clientX) / 2, (t1.clientY + t2.clientY) / 2, reset)
  } else {
    mouse.button = 1
    setMousePosition(e.touches[0].clientX, e.touches[0].clientY, reset)
  }
}

canvas.addEventListener('touchstart', (e) => {
  e.preventDefault()
  updateTouches(e, true)
}, { passive: false })

canvas.addEventListener('touchmove', (e) => {
  e.preventDefault()
  updateTouches(e, false)
}, { passive: false })

canvas.addEventListener('touchend', (e) => {
  e.preventDefault()
  updateTouches(e, true)
}, { passive: false })

canvas.addEventListener('touchcancel', () => {
  mouse.down = false
}, { passive: false })

let cloth = new Cloth()

document.getElementById('reset').addEventListener('click', () => {
  mouse.down = false
  cloth = new Cloth()
})

window.addEventListener('resize', () => {
  canvas.width = window.innerWidth
  canvas.height = window.innerHeight
  mouse.down = false
  cloth = new Cloth()
})

;(function update (time) {
  ctx.clearRect(0, 0, canvas.width, canvas.height)

  cloth.update(0.016)

  window.requestAnimFrame(update)
})(0)
