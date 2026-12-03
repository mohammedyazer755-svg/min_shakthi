export interface ClothConfig {
  cols: number;
  rows: number;
  width: number;
  height: number;
  substeps?: number;
  constraintIterations?: number;
  damping?: number;
  gravity?: number;
}

interface Constraint {
  a: number;
  b: number;
  restLength: number;
  stiffness: number;
}

export interface GrabState {
  active: boolean;
  centerIndex: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  weights: Float32Array;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Position-Based / Verlet Silk Cloth Simulation
 *
 * - Top row (row === 0) is anchored to suspend the hero sheet.
 * - Combines structural, shear, and 2-hop bending constraints for realistic
 *   diagonal silk folds, curvature, and crease propagation without tearing.
 * - Includes gentle aerodynamic drape, cursor proximity wake, and bounded
 *   click-and-drag grab physics with smooth rest recovery.
 */
export class SilkClothSimulation {
  readonly cols: number;
  readonly rows: number;
  readonly width: number;
  readonly height: number;
  readonly vertexCount: number;

  readonly pos: Float32Array;
  readonly prevPos: Float32Array;
  readonly restPos: Float32Array;
  readonly pinned: Uint8Array;

  private readonly acc: Float32Array;
  private readonly constraints: Constraint[] = [];
  private readonly substeps: number;
  private readonly constraintIterations: number;
  private readonly damping: number;
  private readonly gravity: number;
  private time = 0;

  private grab: GrabState;

  constructor(config: ClothConfig) {
    this.cols = Math.max(8, config.cols);
    this.rows = Math.max(8, config.rows);
    this.width = config.width;
    this.height = config.height;
    this.substeps = config.substeps ?? 2;
    this.constraintIterations = config.constraintIterations ?? 5;
    this.damping = config.damping ?? 0.962;
    this.gravity = config.gravity ?? -0.22;

    this.vertexCount = (this.cols + 1) * (this.rows + 1);
    this.pos = new Float32Array(this.vertexCount * 3);
    this.prevPos = new Float32Array(this.vertexCount * 3);
    this.restPos = new Float32Array(this.vertexCount * 3);
    this.acc = new Float32Array(this.vertexCount * 3);
    this.pinned = new Uint8Array(this.vertexCount);

    this.grab = {
      active: false,
      centerIndex: -1,
      targetX: 0,
      targetY: 0,
      targetZ: 0,
      weights: new Float32Array(this.vertexCount),
    };

    this.initParticles();
    this.initConstraints();
  }

  private index(col: number, row: number): number {
    return row * (this.cols + 1) + col;
  }

  private initParticles(): void {
    const halfW = this.width * 0.5;
    const halfH = this.height * 0.5;

    for (let r = 0; r <= this.rows; r++) {
      const vNorm = r / this.rows; // 0 = top, 1 = bottom
      const drapeFactor = smoothstep(0.08, 0.55, vNorm);

      for (let c = 0; c <= this.cols; c++) {
        const uNorm = c / this.cols; // 0 = left, 1 = right
        const idx = this.index(c, r);
        const i3 = idx * 3;

        const x = (uNorm - 0.5) * this.width;
        const y = halfH - vNorm * this.height;

        // Subtle initial diagonal silk drape so resting state catches soft studio light
        const restingFold =
          drapeFactor *
          (Math.sin(uNorm * Math.PI * 2.3 + vNorm * 2.2) * 0.044 +
            Math.cos(uNorm * Math.PI * 3.7 - vNorm * 1.5) * 0.019);

        // Slight inward taper at bottom corners for natural hanging weight
        const hangY = y - drapeFactor * 0.008 * Math.sin(uNorm * Math.PI);

        this.restPos[i3] = x;
        this.restPos[i3 + 1] = y;
        this.restPos[i3 + 2] = restingFold;

        this.pos[i3] = x;
        this.pos[i3 + 1] = hangY;
        this.pos[i3 + 2] = restingFold;

        this.prevPos[i3] = x;
        this.prevPos[i3 + 1] = hangY;
        this.prevPos[i3 + 2] = restingFold;

        // Anchor the top suspension edge
        this.pinned[idx] = r === 0 ? 1 : 0;
      }
    }

    // Clamp restPos bounds for safety
    void halfW;
  }

  private addConstraint(a: number, b: number, stiffness: number): void {
    const a3 = a * 3;
    const b3 = b * 3;
    const dx = this.restPos[b3]! - this.restPos[a3]!;
    const dy = this.restPos[b3 + 1]! - this.restPos[a3 + 1]!;
    const dz = this.restPos[b3 + 2]! - this.restPos[a3 + 2]!;
    const restLength = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (restLength > 1e-6) {
      this.constraints.push({ a, b, restLength, stiffness });
    }
  }

  private initConstraints(): void {
    const structStiffness = 0.96;
    const shearStiffness = 0.78;
    const bendStiffness = 0.34;

    for (let r = 0; r <= this.rows; r++) {
      for (let c = 0; c <= this.cols; c++) {
        const current = this.index(c, r);

        // Structural constraints (horizontal & vertical)
        if (c < this.cols) {
          this.addConstraint(current, this.index(c + 1, r), structStiffness);
        }
        if (r < this.rows) {
          this.addConstraint(current, this.index(c, r + 1), structStiffness);
        }

        // Shear constraints (diagonals)
        if (c < this.cols && r < this.rows) {
          this.addConstraint(current, this.index(c + 1, r + 1), shearStiffness);
          this.addConstraint(this.index(c + 1, r), this.index(c, r + 1), shearStiffness);
        }

        // Bending constraints (2-hop structural)
        if (c + 2 <= this.cols) {
          this.addConstraint(current, this.index(c + 2, r), bendStiffness);
        }
        if (r + 2 <= this.rows) {
          this.addConstraint(current, this.index(c, r + 2), bendStiffness);
        }
      }
    }
  }

  /**
   * Gentle localized ripple when cursor glides across non-dragged silk.
   */
  applyHoverWake(u: number, v: number, velX: number, velY: number): void {
    if (this.grab.active) return;

    const clampedU = Math.max(0, Math.min(1, u));
    const clampedV = Math.max(0, Math.min(1, v));
    // Ignore the pinned navbar strip at the very top
    if (clampedV > 0.9) return;

    const hitX = (clampedU - 0.5) * this.width;
    const hitY = (clampedV - 0.5) * this.height;
    const radius = Math.min(this.width, this.height) * 0.16;
    const invTwoSigmaSq = 1 / (2 * (radius * 0.55) * (radius * 0.55));

    const speed = Math.min(0.65, Math.hypot(velX, velY));
    const pushZ = -0.022 - speed * 0.045;

    for (let r = 1; r <= this.rows; r++) {
      const drapeScale = smoothstep(0.08, 0.3, r / this.rows);
      if (drapeScale <= 0.001) continue;

      for (let c = 0; c <= this.cols; c++) {
        const idx = this.index(c, r);
        const i3 = idx * 3;
        const dx = this.pos[i3]! - hitX;
        const dy = this.pos[i3 + 1]! - hitY;
        const distSq = dx * dx + dy * dy;
        if (distSq > radius * radius) continue;

        const w = Math.exp(-distSq * invTwoSigmaSq) * drapeScale;
        this.acc[i3] = (this.acc[i3] ?? 0) + velX * 0.18 * w;
        this.acc[i3 + 1] = (this.acc[i3 + 1] ?? 0) + velY * 0.14 * w;
        this.acc[i3 + 2] = (this.acc[i3 + 2] ?? 0) + pushZ * w;
      }
    }
  }

  /**
   * Begins a fabric grab near UV coordinates (u in [0..1] left->right, v in [0..1] bottom->top).
   */
  startGrab(u: number, v: number): void {
    const col = Math.max(0, Math.min(this.cols, Math.round(u * this.cols)));
    const rowFromTop = Math.max(1, Math.min(this.rows, Math.round((1 - v) * this.rows)));
    const centerIdx = this.index(col, rowFromTop);

    const cx = this.pos[centerIdx * 3]!;
    const cy = this.pos[centerIdx * 3 + 1]!;
    const cz = this.pos[centerIdx * 3 + 2]!;

    const radius = Math.min(this.width, this.height) * 0.28;
    const invTwoSigmaSq = 1 / (2 * (radius * 0.48) * (radius * 0.48));
    this.grab.weights.fill(0);

    for (let r = 1; r <= this.rows; r++) {
      // Keep row 1 gently weighted so top navbar never rips away from pinned row 0
      const topGuard = smoothstep(0.03, 0.14, r / this.rows);
      for (let c = 0; c <= this.cols; c++) {
        const idx = this.index(c, r);
        const i3 = idx * 3;
        const dx = this.restPos[i3]! - this.restPos[centerIdx * 3]!;
        const dy = this.restPos[i3 + 1]! - this.restPos[centerIdx * 3 + 1]!;
        const d2 = dx * dx + dy * dy;
        if (d2 <= radius * radius) {
          this.grab.weights[idx] = Math.exp(-d2 * invTwoSigmaSq) * topGuard;
        }
      }
    }

    this.grab.active = true;
    this.grab.centerIndex = centerIdx;
    this.grab.targetX = cx;
    this.grab.targetY = cy;
    this.grab.targetZ = Math.max(cz, 0.08);
  }

  /**
   * Updates the dragged grab target in cloth world coordinates.
   */
  moveGrab(worldX: number, worldY: number): void {
    if (!this.grab.active || this.grab.centerIndex < 0) return;

    const c3 = this.grab.centerIndex * 3;
    const rx = this.restPos[c3]!;
    const ry = this.restPos[c3 + 1]!;

    let dx = worldX - rx;
    let dy = worldY - ry;
    const maxPull = Math.min(this.width, this.height) * 0.46;
    const dist = Math.hypot(dx, dy);
    if (dist > maxPull && dist > 1e-6) {
      const scale = maxPull / dist;
      dx *= scale;
      dy *= scale;
    }

    this.grab.targetX = rx + dx;
    // Prevent pulling above the anchored top bar
    this.grab.targetY = Math.min(this.height * 0.44, ry + dy);
    // Natural forward curl/lift when pulling across the fabric
    this.grab.targetZ = Math.min(0.34, 0.08 + Math.min(dist, maxPull) * 0.45);
  }

  endGrab(): void {
    this.grab.active = false;
    this.grab.centerIndex = -1;
  }

  isGrabbing(): boolean {
    return this.grab.active;
  }

  /**
   * Advances simulation by deltaSeconds (clamped for stability).
   */
  step(deltaSeconds: number): void {
    const dt = Math.min(Math.max(deltaSeconds, 1 / 240), 1 / 30);
    const subDt = dt / this.substeps;
    const dtSq = subDt * subDt;

    for (let s = 0; s < this.substeps; s++) {
      this.time += subDt;

      // 1. Apply ambient airflow, gravity, soft rest recovery, and Verlet integration
      for (let r = 0; r <= this.rows; r++) {
        const vNorm = r / this.rows;
        const drapeScale = smoothstep(0.06, 0.4, vNorm);

        for (let c = 0; c <= this.cols; c++) {
          const idx = this.index(c, r);
          if (this.pinned[idx]) continue;

          const i3 = idx * 3;
          const px = this.pos[i3]!;
          const py = this.pos[i3 + 1]!;
          const pz = this.pos[i3 + 2]!;

          const ox = this.prevPos[i3]!;
          const oy = this.prevPos[i3 + 1]!;
          const oz = this.prevPos[i3 + 2]!;

          const vx = (px - ox) * this.damping;
          const vy = (py - oy) * this.damping;
          const vz = (pz - oz) * this.damping;

          // Multi-harmonic gentle silk breeze
          const uNorm = c / this.cols;
          const windZ =
            drapeScale *
            (Math.sin(uNorm * 4.5 + this.time * 1.15 + vNorm * 2.2) * 0.045 +
              Math.cos(vNorm * 3.2 - this.time * 0.85) * 0.025);
          const windX =
            drapeScale * Math.sin(vNorm * 3.1 + this.time * 0.7) * 0.014;

          // Subtle restoring spring keeps resting folds elegant & prevents drift
          const grabWeight = this.grab.active ? this.grab.weights[idx]! : 0;
          const topTautness = 1 + (1 - smoothstep(0.0, 0.16, vNorm)) * 5.0;
          const restoreScale =
            (1 - grabWeight * 0.94) * (1 - smoothstep(0.12, 0.92, vNorm) * 0.3) * topTautness;
          const rx = this.restPos[i3]!;
          const ry = this.restPos[i3 + 1]!;
          const rz = this.restPos[i3 + 2]!;

          const fx = (this.acc[i3] ?? 0) + windX + (rx - px) * 7.5 * restoreScale;
          const fy = (this.acc[i3 + 1] ?? 0) + this.gravity + (ry - py) * 4.5 * restoreScale;
          const fz = (this.acc[i3 + 2] ?? 0) + windZ + (rz - pz) * 4.2 * restoreScale;

          this.prevPos[i3] = px;
          this.prevPos[i3 + 1] = py;
          this.prevPos[i3 + 2] = pz;

          let nx = px + vx + fx * dtSq;
          let ny = py + vy + fy * dtSq;
          let nz = pz + vz + fz * dtSq;

          // Apply active grab pull
          if (this.grab.active && grabWeight > 0.002) {
            const c3 = this.grab.centerIndex * 3;
            const offsetX = this.restPos[i3]! - this.restPos[c3]!;
            const offsetY = this.restPos[i3 + 1]! - this.restPos[c3 + 1]!;
            const goalX = this.grab.targetX + offsetX * 0.82;
            const goalY = this.grab.targetY + offsetY * 0.82;
            const goalZ = this.grab.targetZ;

            const pullStrength = 0.42 * grabWeight;
            nx += (goalX - nx) * pullStrength;
            ny += (goalY - ny) * pullStrength;
            nz += (goalZ - nz) * pullStrength;
          }

          // Soft studio backdrop Z-floor so fabric never passes behind wall
          if (nz < -0.28) nz = -0.28;
          if (nz > 0.48) nz = 0.48;

          this.pos[i3] = nx;
          this.pos[i3 + 1] = ny;
          this.pos[i3 + 2] = nz;
        }
      }

      // Clear transient external impulses
      this.acc.fill(0);

      // 2. Relax structural, shear, and bending constraints
      for (let iter = 0; iter < this.constraintIterations; iter++) {
        for (let k = 0; k < this.constraints.length; k++) {
          const con = this.constraints[k]!;
          const a = con.a;
          const b = con.b;
          const pinA = this.pinned[a] === 1;
          const pinB = this.pinned[b] === 1;
          if (pinA && pinB) continue;

          const a3 = a * 3;
          const b3 = b * 3;
          const dx = this.pos[b3]! - this.pos[a3]!;
          const dy = this.pos[b3 + 1]! - this.pos[a3 + 1]!;
          const dz = this.pos[b3 + 2]! - this.pos[a3 + 2]!;
          const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
          if (dist < 1e-6) continue;

          const diff = ((dist - con.restLength) / dist) * con.stiffness;

          if (pinA) {
            this.pos[b3] = this.pos[b3]! - dx * diff;
            this.pos[b3 + 1] = this.pos[b3 + 1]! - dy * diff;
            this.pos[b3 + 2] = this.pos[b3 + 2]! - dz * diff;
          } else if (pinB) {
            this.pos[a3] = this.pos[a3]! + dx * diff;
            this.pos[a3 + 1] = this.pos[a3 + 1]! + dy * diff;
            this.pos[a3 + 2] = this.pos[a3 + 2]! + dz * diff;
          } else {
            const half = diff * 0.5;
            this.pos[a3] = this.pos[a3]! + dx * half;
            this.pos[a3 + 1] = this.pos[a3 + 1]! + dy * half;
            this.pos[a3 + 2] = this.pos[a3 + 2]! + dz * half;

            this.pos[b3] = this.pos[b3]! - dx * half;
            this.pos[b3 + 1] = this.pos[b3 + 1]! - dy * half;
            this.pos[b3 + 2] = this.pos[b3 + 2]! - dz * half;
          }
        }
      }
    }
  }

  /**
   * Resets mesh immediately to calm resting drape (used for reduced motion or resize).
   */
  resetToRest(): void {
    this.endGrab();
    this.acc.fill(0);
    this.pos.set(this.restPos);
    this.prevPos.set(this.restPos);
  }
}
