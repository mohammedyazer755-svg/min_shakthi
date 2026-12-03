import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { SilkClothSimulation } from '../../apps/web/src/components/SilkHero/clothPhysics.js';

describe('Silk Cloth Verlet Simulation & Bundle Isolation', () => {
  it('anchors the top edge while allowing lower vertices to drape naturally', () => {
    const sim = new SilkClothSimulation({ cols: 16, rows: 12, width: 2.4, height: 2.0 });

    const topInitial = new Float32Array((sim.cols + 1) * 3);
    for (let c = 0; c <= sim.cols; c++) {
      topInitial[c * 3] = sim.pos[c * 3]!;
      topInitial[c * 3 + 1] = sim.pos[c * 3 + 1]!;
      topInitial[c * 3 + 2] = sim.pos[c * 3 + 2]!;
    }

    for (let i = 0; i < 60; i++) {
      sim.step(1 / 60);
    }

    // Top row remains strictly pinned
    for (let c = 0; c <= sim.cols; c++) {
      expect(sim.pos[c * 3]).toBeCloseTo(topInitial[c * 3]!, 6);
      expect(sim.pos[c * 3 + 1]).toBeCloseTo(topInitial[c * 3 + 1]!, 6);
      expect(sim.pos[c * 3 + 2]).toBeCloseTo(topInitial[c * 3 + 2]!, 6);
    }

    // Lower vertices stay finite and within physical bounds (no tearing or explosion)
    for (let i = 0; i < sim.pos.length; i++) {
      expect(Number.isFinite(sim.pos[i])).toBe(true);
    }
  });

  it('deforms neighbors smoothly during grab-and-drag and settles back after release', () => {
    const sim = new SilkClothSimulation({ cols: 20, rows: 14, width: 2.4, height: 2.0 });
    for (let i = 0; i < 20; i++) sim.step(1 / 60);

    const midRow = Math.floor(sim.rows * 0.65);
    const midCol = Math.floor(sim.cols * 0.65);
    const idx = midRow * (sim.cols + 1) + midCol;
    const beforeX = sim.pos[idx * 3]!;
    const beforeZ = sim.pos[idx * 3 + 2]!;

    sim.startGrab(0.65, 0.35);
    sim.moveGrab(beforeX - 0.35, sim.pos[idx * 3 + 1]! + 0.12);
    for (let i = 0; i < 24; i++) {
      sim.step(1 / 60);
    }

    expect(sim.isGrabbing()).toBe(true);
    // Fabric should move toward pointer and lift in +Z
    expect(sim.pos[idx * 3]!).toBeLessThan(beforeX - 0.08);
    expect(sim.pos[idx * 3 + 2]!).toBeGreaterThan(beforeZ + 0.03);

    sim.endGrab();
    expect(sim.isGrabbing()).toBe(false);

    // After release, sheet settles back smoothly toward resting position
    for (let i = 0; i < 180; i++) {
      sim.step(1 / 60);
    }
    expect(Math.abs(sim.pos[idx * 3]! - sim.restPos[idx * 3]!)).toBeLessThan(0.08);
  });

  it('verifies Three.js and SilkHero remain isolated from authenticated workspace modules', () => {
    const workspaceFiles = [
      'apps/web/src/components/AppShell.tsx',
      'apps/web/src/pages/Overview.tsx',
      'apps/web/src/pages/ChannelAnalytics.tsx',
      'apps/web/src/pages/OverallAnalytics.tsx',
      'apps/web/src/pages/History.tsx',
      'apps/web/src/pages/Reports.tsx',
      'apps/web/src/pages/Alerts.tsx',
      'apps/web/src/pages/Devices.tsx',
      'apps/web/src/pages/Settings.tsx',
    ];

    for (const relPath of workspaceFiles) {
      const content = fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
      expect(content).not.toContain('SilkHero');
      expect(content).not.toContain("from 'three'");
      expect(content).not.toContain('from "three"');
    }
  });
});
