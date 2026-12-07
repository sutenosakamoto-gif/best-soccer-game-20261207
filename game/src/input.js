// input.js — keyboard and mouse state for the human player. The rest of the
// game reads plain fields off this object once per frame: a movement vector,
// the mouse aim point over the pitch, whether a shot is being charged, and
// one-shot action flags that the match consumes and clears.

export class InputState {
  constructor(canvas) {
    this.canvas = canvas;
    this.keysDown = new Set();
    this.mouseX = 0;
    this.mouseY = 0;
    this.mouseInside = false;
    this.mouseHeld = false;
    this.chargeStartedAt = null; // performance.now() when the shot charge began

    // One-shot flags, set by events and cleared by whoever consumes them.
    this.wantPassToMate = false; // Space / J
    this.wantTackle = false; // X / L
    this.wantPause = false; // P / Esc
    this.wantMute = false; // M
    this.wantConfirm = false; // Enter / Space on menus
    this.passReleased = null; // aim point of a click-pass, or null
    this.shotReleased = null; // {x, y, chargeSeconds} of a charged shot, or null

    this.bindKeyboard();
    this.bindMouse();
  }

  bindKeyboard() {
    window.addEventListener('keydown', (event) => {
      const key = event.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
      if (event.repeat) return;
      this.keysDown.add(key);
      if (key === ' ' || key === 'j') { this.wantPassToMate = true; this.wantConfirm = true; }
      if (key === 'x' || key === 'l') this.wantTackle = true;
      if (key === 'p' || key === 'escape') this.wantPause = true;
      if (key === 'm') this.wantMute = true;
      if (key === 'enter') this.wantConfirm = true;
    });
    window.addEventListener('keyup', (event) => {
      this.keysDown.delete(event.key.toLowerCase());
    });
    window.addEventListener('blur', () => this.keysDown.clear());
  }

  bindMouse() {
    const rect = () => this.canvas.getBoundingClientRect();
    this.canvas.addEventListener('mousemove', (event) => {
      const r = rect();
      this.mouseX = ((event.clientX - r.left) / r.width) * this.canvas.width;
      this.mouseY = ((event.clientY - r.top) / r.height) * this.canvas.height;
      this.mouseInside = true;
    });
    this.canvas.addEventListener('mouseleave', () => { this.mouseInside = false; });
    this.canvas.addEventListener('mousedown', (event) => {
      if (event.button !== 0) return;
      this.mouseHeld = true;
      this.chargeStartedAt = performance.now();
    });
    window.addEventListener('mouseup', (event) => {
      if (event.button !== 0 || !this.mouseHeld) return;
      this.mouseHeld = false;
      const heldSeconds = this.chargeStartedAt === null ? 0 : (performance.now() - this.chargeStartedAt) / 1000;
      this.chargeStartedAt = null;
      // A quick click is a pass toward the cursor; a held click is a shot.
      if (heldSeconds < 0.22) {
        this.passReleased = { x: this.mouseX, y: this.mouseY };
      } else {
        this.shotReleased = { x: this.mouseX, y: this.mouseY, chargeSeconds: heldSeconds };
      }
    });
  }

  // Movement direction from WASD or the arrow keys, normalised.
  moveVector() {
    let x = 0;
    let y = 0;
    if (this.keysDown.has('a') || this.keysDown.has('arrowleft')) x -= 1;
    if (this.keysDown.has('d') || this.keysDown.has('arrowright')) x += 1;
    if (this.keysDown.has('w') || this.keysDown.has('arrowup')) y -= 1;
    if (this.keysDown.has('s') || this.keysDown.has('arrowdown')) y += 1;
    if (x !== 0 && y !== 0) { x *= Math.SQRT1_2; y *= Math.SQRT1_2; }
    return { x, y };
  }

  get sprintHeld() {
    return this.keysDown.has('shift');
  }

  // 0..1 while the mouse is held down to charge a shot.
  shotChargeFraction(chargeSecondsFull) {
    if (!this.mouseHeld || this.chargeStartedAt === null) return 0;
    const held = (performance.now() - this.chargeStartedAt) / 1000;
    return Math.min(1, held / chargeSecondsFull);
  }

  // Read-and-clear helpers for the one-shot values.
  takePassRelease() { const v = this.passReleased; this.passReleased = null; return v; }
  takeShotRelease() { const v = this.shotReleased; this.shotReleased = null; return v; }
  takeFlag(name) { const v = this[name]; this[name] = false; return v; }
}
