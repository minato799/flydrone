import * as THREE from 'three';

export class DroneController {
  constructor(camera) {
    this.camera = camera;
    this.position = new THREE.Vector3(0, 200, 420);
    this.velocity = new THREE.Vector3();

    this.yaw = 0;
    this.gimbalPitch = -17 * Math.PI / 180;
    this.curPitch = 0;
    this.curRoll = 0;

    this.accel      = 22.0;
    this.vAccel     = 18.0;
    this.drag       = 1.6;
    this.vDrag      = 1.8;
    this.maxSpeed   = 14.0;
    this.maxVSpeed  = 8.0;
    this.maxPitch   = 18 * Math.PI / 180;
    this.maxRoll    = 24 * Math.PI / 180;
    this.turnBank   = 0.22;
    this.tiltResp   = 3.5;
    this.vibAmp     = 0.0;

    this.baseFov = 82;
    this.fovBoost = 4.0;
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
    this.camera.rotation.order = 'YXZ';

    this._fwd = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._lookSens = 0.6;
    this._elapsed = 0;
  }

  update(dt, input) {
    this._elapsed += dt;
    const lookSens = this._lookSens;

    this.yaw -= input.look.x * lookSens;
    this.gimbalPitch -= input.look.y * lookSens;
    const halfPi = Math.PI / 2 - 0.08;
    this.gimbalPitch = Math.max(-halfPi, Math.min(halfPi, this.gimbalPitch));

    const yawRad = this.yaw;
    this._fwd.set(-Math.sin(yawRad), 0, -Math.cos(yawRad));
    this._right.set(Math.cos(yawRad), 0, -Math.sin(yawRad));

    const boost = input.boost ? 1.55 : 1.0;
    const fx = this._fwd.x * input.move.y + this._right.x * input.move.x;
    const fz = this._fwd.z * input.move.y + this._right.z * input.move.x;

    this.velocity.x += fx * this.accel * boost * dt;
    this.velocity.z += fz * this.accel * boost * dt;
    this.velocity.y += input.up * this.vAccel * boost * dt;

    const hDamp = Math.exp(-this.drag * dt);
    const vDamp = Math.exp(-this.vDrag * dt);
    this.velocity.x *= hDamp;
    this.velocity.z *= hDamp;
    this.velocity.y *= vDamp;

    const hSpd = Math.hypot(this.velocity.x, this.velocity.z);
    const maxH = this.maxSpeed * (boost > 1 ? 1.35 : 1.0);
    if (hSpd > maxH) {
      const s = maxH / hSpd;
      this.velocity.x *= s;
      this.velocity.z *= s;
    }
    const maxV = this.maxVSpeed * (boost > 1 ? 1.25 : 1.0);
    this.velocity.y = Math.max(-maxV, Math.min(maxV, this.velocity.y));

    this.position.addScaledVector(this.velocity, dt);

    if (this.position.y < 1.0) {
      this.position.y = 1.0;
      if (this.velocity.y < 0) this.velocity.y = 0;
    }

    const localFwd = this.velocity.dot(this._fwd);
    const localRight = this.velocity.dot(this._right);
    const normMax = Math.max(this.maxSpeed, 1);
    const targetPitch = (input.move.y * 0.55 + (localFwd / normMax) * 0.65) * this.maxPitch;
    const targetRoll  = (input.move.x * 0.55 + (localRight / normMax) * 0.65) * this.maxRoll;
    const tiltBlend = 1 - Math.exp(-this.tiltResp * dt);
    this.curPitch += (targetPitch - this.curPitch) * tiltBlend;
    this.curRoll  += (targetRoll  - this.curRoll)  * tiltBlend;

    this.camera.position.copy(this.position);
    this.camera.rotation.y = this.yaw;
    this.camera.rotation.x = this.gimbalPitch - this.curPitch;
    this.camera.rotation.z = -this.curRoll;

    const spdNorm = Math.min(this.velocity.length() / 68.0, 1.0);
    const targetFov = this.baseFov + spdNorm * this.fovBoost;
    this.camera.fov += (targetFov - this.camera.fov) * (1 - Math.exp(-7 * dt));
    this.camera.updateProjectionMatrix();
  }
}