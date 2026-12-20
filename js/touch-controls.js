export class TouchControls {
  constructor() {
    this.input = {
      move: { x: 0, y: 0 },
      look: { x: 0, y: 0 },
      up: 0,
      boost: false,
    };
    this._lookTouchId = null;
    this._lastLookX = 0;
    this._lastLookY = 0;
    this._joyTouchId = null;
    this._joyCenter = { x: 0, y: 0 };
    this._joyMaxDist = 60;

    this._bindJoystick();
    this._bindLook();
    this._bindButtons();
    this._bindKeyboard();
  }

  consumeLook() {
    const l = { x: this.input.look.x, y: this.input.look.y };
    this.input.look.x = 0;
    this.input.look.y = 0;
    return l;
  }

  _bindJoystick() {
    const j = document.getElementById('joystick');
    const knob = document.getElementById('joystick-knob');
    const self = this;

    const setCenter = () => {
      const r = j.getBoundingClientRect();
      self._joyCenter.x = r.left + r.width / 2;
      self._joyCenter.y = r.top + r.height / 2;
      self._joyMaxDist = r.width * 0.40;
    };

    const update = (cx, cy) => {
      const dx = cx - self._joyCenter.x;
      const dy = cy - self._joyCenter.y;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(dist, self._joyMaxDist);
      const nx = dist > 0 ? (dx / dist) * clamped : 0;
      const ny = dist > 0 ? (dy / dist) * clamped : 0;
      knob.style.transform = `translate(calc(-50% + ${nx}px), calc(-50% + ${ny}px))`;
      self.input.move.x = nx / self._joyMaxDist;
      self.input.move.y = -ny / self._joyMaxDist;
    };

    const reset = () => {
      self._joyTouchId = null;
      self.input.move.x = 0;
      self.input.move.y = 0;
      knob.style.transform = 'translate(-50%, -50%)';
    };

    j.addEventListener('touchstart', (e) => {
      e.preventDefault();
      setCenter();
      const t = e.changedTouches[0];
      self._joyTouchId = t.identifier;
      update(t.clientX, t.clientY);
    }, { passive: false });

    j.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        if (t.identifier === self._joyTouchId) update(t.clientX, t.clientY);
      }
    }, { passive: false });

    j.addEventListener('touchend', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === self._joyTouchId) reset();
      }
    });
    j.addEventListener('touchcancel', reset);

    j.addEventListener('mousedown', (e) => {
      e.preventDefault();
      setCenter();
      self._joyMouseDown = true;
      update(e.clientX, e.clientY);
    });
    window.addEventListener('mousemove', (e) => {
      if (self._joyMouseDown) update(e.clientX, e.clientY);
    });
    window.addEventListener('mouseup', () => {
      if (self._joyMouseDown) { self._joyMouseDown = false; reset(); }
    });
  }

  _bindLook() {
    const self = this;

    const isInUI = (x, y) => {
      const el = document.elementFromPoint(x, y);
      if (!el) return false;
      return !!(el.closest('#joystick') || el.closest('#buttons'));
    };

    document.addEventListener('touchstart', (e) => {
      for (const t of e.changedTouches) {
        if (isInUI(t.clientX, t.clientY)) continue;
        if (self._lookTouchId === null) {
          self._lookTouchId = t.identifier;
          self._lastLookX = t.clientX;
          self._lastLookY = t.clientY;
        }
      }
    }, { passive: true });

    document.addEventListener('touchmove', (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === self._lookTouchId) {
          const dx = t.clientX - self._lastLookX;
          const dy = t.clientY - self._lastLookY;
          self._lastLookX = t.clientX;
          self._lastLookY = t.clientY;
          self.input.look.x += dx * 0.005;
          self.input.look.y += dy * 0.005;
        }
      }
    }, { passive: true });

    const clearTouch = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === self._lookTouchId) self._lookTouchId = null;
      }
    };
    document.addEventListener('touchend', clearTouch);
    document.addEventListener('touchcancel', clearTouch);

    let mouseDown = false, lastX = 0, lastY = 0;
    document.addEventListener('mousedown', (e) => {
      if (isInUI(e.clientX, e.clientY)) return;
      mouseDown = true; lastX = e.clientX; lastY = e.clientY;
    });
    document.addEventListener('mousemove', (e) => {
      if (!mouseDown) return;
      self.input.look.x += (e.clientX - lastX) * 0.005;
      self.input.look.y += (e.clientY - lastY) * 0.005;
      lastX = e.clientX; lastY = e.clientY;
    });
    document.addEventListener('mouseup', () => { mouseDown = false; });
  }

  _bindButtons() {
    const self = this;
    const bindHold = (id, onDown, onUp) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('touchstart', (e) => { e.preventDefault(); onDown(); }, { passive: false });
      el.addEventListener('touchend',   (e) => { e.preventDefault(); onUp(); },   { passive: false });
      el.addEventListener('touchcancel', onUp);
      el.addEventListener('mousedown', onDown);
      el.addEventListener('mouseup', onUp);
      el.addEventListener('mouseleave', onUp);
    };
    bindHold('btn-up',    () => { self.input.up =  1; }, () => { if (self.input.up === 1) self.input.up = 0; });
    bindHold('btn-down',  () => { self.input.up = -1; }, () => { if (self.input.up === -1) self.input.up = 0; });
    bindHold('btn-boost', () => { self.input.boost = true; }, () => { self.input.boost = false; });
  }

  _bindKeyboard() {
    window.addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (k === 'w') this.input.move.y = 1;
      if (k === 's') this.input.move.y = -1;
      if (k === 'a') this.input.move.x = -1;
      if (k === 'd') this.input.move.x = 1;
      if (k === ' ') this.input.up = 1;
      if (k === 'q' || k === 'control') this.input.up = -1;
      if (k === 'shift') this.input.boost = true;
    });
    window.addEventListener('keyup', (e) => {
      const k = e.key.toLowerCase();
      if (k === 'w' || k === 's') this.input.move.y = 0;
      if (k === 'a' || k === 'd') this.input.move.x = 0;
      if (k === ' ' || k === 'q' || k === 'control') this.input.up = 0;
      if (k === 'shift') this.input.boost = false;
    });
  }
}