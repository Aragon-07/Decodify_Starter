import { describe, expect, it } from 'vitest';
import { DashController } from '@/utils/dash';

describe('DashController', () => {
  const DURATION = 140;
  const COOLDOWN = 400;

  it('starts ready and executes a fixed-duration burst', () => {
    const dash = new DashController();
    expect(dash.canDash(true)).toBe(true);
    expect(dash.canDash(false)).toBe(true);

    expect(dash.tryStart(1, true, DURATION, COOLDOWN)).toBe(true);
    expect(dash.isDashing).toBe(true);
    expect(dash.direction).toBe(1);
    expect(dash.canDash(true)).toBe(false);

    // Mid-dash
    expect(dash.step(70, true)).toEqual({ ended: false });
    expect(dash.isDashing).toBe(true);

    // Finish dash
    expect(dash.step(70, true)).toEqual({ ended: true });
    expect(dash.isDashing).toBe(false);
  });

  it('allows only one mid-air dash until touching ground (after cooldown)', () => {
    const dash = new DashController();

    // Dash in mid-air
    expect(dash.tryStart(-1, false, DURATION, COOLDOWN)).toBe(true);
    expect(dash.step(DURATION, false)).toEqual({ ended: true });

    // Cooldown expires while still airborne -> still cannot dash again in mid-air
    dash.step(COOLDOWN, false);
    expect(dash.hasAirCharge).toBe(false);
    expect(dash.canDash(false)).toBe(false);
    expect(dash.tryStart(1, false, DURATION, COOLDOWN)).toBe(false);
    expect(dash.getHudState(false, COOLDOWN)).toEqual({
      ready: false,
      dashing: false,
      charge: 0,
    });

    // Touching ground restores air charge and allows dashing again
    dash.step(16, true);
    expect(dash.hasAirCharge).toBe(true);
    expect(dash.canDash(true)).toBe(true);
    expect(dash.canDash(false)).toBe(true);
  });

  it('enforces cooldown on the ground after dash finishes', () => {
    const dash = new DashController();

    expect(dash.tryStart(1, true, DURATION, COOLDOWN)).toBe(true);
    dash.step(DURATION, true);

    // Halfway through cooldown on ground
    dash.step(COOLDOWN / 2, true);
    expect(dash.canDash(true)).toBe(false);
    const mid = dash.getHudState(true, COOLDOWN);
    expect(mid.ready).toBe(false);
    expect(mid.dashing).toBe(false);
    expect(mid.charge).toBeCloseTo(0.5, 2);

    // Cooldown complete
    dash.step(COOLDOWN / 2, true);
    expect(dash.canDash(true)).toBe(true);
    expect(dash.getHudState(true, COOLDOWN)).toEqual({
      ready: true,
      dashing: false,
      charge: 1,
    });
  });

  it('immediately refreshes mid-air charge and clears cooldown on reset()', () => {
    const dash = new DashController();

    expect(dash.tryStart(1, false, DURATION, COOLDOWN)).toBe(true);
    dash.step(DURATION, false);
    expect(dash.canDash(false)).toBe(false);
    expect(dash.cooldownRemaining).toBe(COOLDOWN);

    // Touching a Dash Reset Node in mid-air
    dash.reset();
    expect(dash.hasAirCharge).toBe(true);
    expect(dash.cooldownRemaining).toBe(0);
    expect(dash.canDash(false)).toBe(true);
    expect(dash.tryStart(-1, false, DURATION, COOLDOWN)).toBe(true);
  });

  it('cancels an active dash cleanly (e.g. on wall hit or hurt)', () => {
    const dash = new DashController();

    expect(dash.tryStart(1, false, DURATION, COOLDOWN)).toBe(true);
    expect(dash.isDashing).toBe(true);

    dash.cancel();
    expect(dash.isDashing).toBe(false);
    // Cooldown and air-charge consumption remain intact after cancel
    expect(dash.canDash(false)).toBe(false);
  });
});
