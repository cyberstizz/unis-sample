// Unit tests for the header logo pulse.
//
// Rules (Nov 30 2026, the piano-intro fix):
//   • The logo pops on KICKS and SNARES only. Hi-hats never pop it.
//   • It reads bassReactor's counted drum hits (drumKick / drumSnare), which
//     only arrive once the drums are in, so a piano or vocal intro can't make
//     it jump. Raw detector hits (kickHit / snareHit / hatHit) alone do nothing.
//   • A kick pops to full size; a snare pops to LOGO_MOTION.snareShare of that.
//   • Drums landing together make one pop, not a bigger one.
import { describe, it, expect } from 'vitest';
import { stepLogoMotion, createLogoMotionState, logoStyle, LOGO_MOTION } from './logoMotion';

const idle = { kickHit: 0, snareHit: 0, hatHit: 0, drumKick: 0, drumSnare: 0, dt: 1 / 60 };
const scaleFor = (pulse) => `scale(${(1 + pulse * LOGO_MOTION.popScale).toFixed(4)})`;

describe('logo pulse', () => {
  it('rests with no transform when nothing is hitting', () => {
    const m = createLogoMotionState();
    for (let i = 0; i < 30; i++) stepLogoMotion(m, idle);
    expect(logoStyle(m)).toEqual({ transform: '', filter: '' });
  });

  it('pops to full size on a kick', () => {
    const m = stepLogoMotion(createLogoMotionState(), { ...idle, drumKick: 1 });
    expect(logoStyle(m).transform).toBe(scaleFor(1));
  });

  it('pops a little smaller on a snare', () => {
    const m = stepLogoMotion(createLogoMotionState(), { ...idle, drumSnare: 1 });
    expect(m.pulse).toBe(LOGO_MOTION.snareShare);
    expect(logoStyle(m).transform).toBe(scaleFor(LOGO_MOTION.snareShare));
  });

  it('never pops on a hi-hat', () => {
    const m = stepLogoMotion(createLogoMotionState(), { ...idle, hatHit: 1 });
    expect(logoStyle(m)).toEqual({ transform: '', filter: '' });
  });

  it('ignores raw hits before the drums are in (no jumping on a piano intro)', () => {
    const m = stepLogoMotion(createLogoMotionState(), { ...idle, kickHit: 1, snareHit: 1 });
    expect(m.pulse).toBe(0);
  });

  it('only ever grows then shrinks (no bounce, never below normal size)', () => {
    const m = stepLogoMotion(createLogoMotionState(), { ...idle, drumKick: 1 });
    let last = m.pulse;
    for (let i = 0; i < 40; i++) {
      stepLogoMotion(m, idle);
      expect(m.pulse).toBeLessThanOrEqual(last);
      expect(m.pulse).toBeGreaterThanOrEqual(0);
      last = m.pulse;
    }
  });

  it('is back at rest (under a pixel on the 92px logo) within ~0.5s', () => {
    const m = stepLogoMotion(createLogoMotionState(), { ...idle, drumKick: 1 });
    for (let i = 0; i < 30; i++) stepLogoMotion(m, idle);
    expect(m.pulse * LOGO_MOTION.popScale * 92).toBeLessThan(0.5);
  });

  it('drums landing together make one pop, not a bigger one', () => {
    const both = stepLogoMotion(createLogoMotionState(), { ...idle, drumKick: 1, drumSnare: 1 });
    expect(both.pulse).toBe(1);
  });

  it('a second hit right after the first does not pop again', () => {
    const m = stepLogoMotion(createLogoMotionState(), { ...idle, drumKick: 1 });
    stepLogoMotion(m, idle);                    // ~17 ms later the pop is easing back
    const easing = m.pulse;
    stepLogoMotion(m, { ...idle, drumKick: 1 }); // still inside minGapMs
    expect(m.pulse).toBeLessThan(easing);
  });
});
