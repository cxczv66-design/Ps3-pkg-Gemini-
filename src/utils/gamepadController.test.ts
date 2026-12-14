import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAnalogDeadzone,
  formatGamepadShortName,
  normalizeGamepadInput,
  stepGamepadRepeat,
} from './gamepadController';

test('applyAnalogDeadzone eliminates stick drift and scales smoothly', () => {
  assert.equal(applyAnalogDeadzone(0.1), 0);
  assert.equal(applyAnalogDeadzone(-0.21), 0);
  assert.equal(applyAnalogDeadzone(1), 1);
  assert.equal(applyAnalogDeadzone(-1), -1);
  const mid = applyAnalogDeadzone(0.61, 0.22);
  assert.ok(mid > 0.45 && mid < 0.55);
});

test('normalizeGamepadInput reads DualShock D-pad, analog axes, and face buttons', () => {
  const buttons = Array.from({ length: 16 }, () => ({ pressed: false }));
  buttons[0] = { pressed: true }; // Cross
  buttons[5] = { pressed: true }; // R1
  buttons[12] = { pressed: true }; // D-pad Up
  const state = normalizeGamepadInput({
    id: 'Sony PLAYSTATION(R)3 Controller',
    axes: [0.8, 0.05],
    buttons,
  });

  assert.equal(state.cross, true);
  assert.equal(state.r1, true);
  assert.equal(state.dpadUp, true);
  assert.equal(state.moveY, -1);
  assert.ok(state.moveX > 0.7);
});

test('stepGamepadRepeat handles initial press, hold delay, and smooth repeat', () => {
  let state = { dir: 0, nextAtMs: 0 };
  const first = stepGamepadRepeat(1, state, 1000, 240, 95);
  assert.equal(first.triggered, true);
  state = first.nextState;

  const heldEarly = stepGamepadRepeat(1, state, 1150, 240, 95);
  assert.equal(heldEarly.triggered, false);

  const heldRepeat = stepGamepadRepeat(1, heldEarly.nextState, 1250, 240, 95);
  assert.equal(heldRepeat.triggered, true);

  const released = stepGamepadRepeat(0, heldRepeat.nextState, 1300, 240, 95);
  assert.equal(released.triggered, false);
  assert.equal(released.nextState.dir, 0);
});

test('formatGamepadShortName cleans vendor suffixes', () => {
  assert.equal(
    formatGamepadShortName('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c)'),
    'DualSense Wireless Controller'
  );
});
