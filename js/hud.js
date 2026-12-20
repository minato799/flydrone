export class Hud {
  constructor() {
    this.timeEl = document.getElementById('hud-time');
    if (this.timeEl) {
      this._tick();
      setInterval(() => this._tick(), 1000);
    }
  }
  _tick() {
    if (!this.timeEl) return;
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    this.timeEl.textContent =
      `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ` +
      `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())} +0800`;
  }
}