export interface RawGamepadButton {
  pressed: boolean;
  value?: number;
}

export interface RawGamepadLike {
  id?: string;
  connected?: boolean;
  axes?: readonly number[];
  buttons?: readonly RawGamepadButton[];
}

export interface NormalizedGamepadState {
  id: string;
  moveX: number;
  moveY: number;
  dpadUp: boolean;
  dpadDown: boolean;
  dpadLeft: boolean;
  dpadRight: boolean;
  cross: boolean;
  circle: boolean;
  square: boolean;
  triangle: boolean;
  l1: boolean;
  r1: boolean;
  r2: boolean;
  select: boolean;
  start: boolean;
}

export interface RepeatCursorState {
  dir: number;
  nextAtMs: number;
}

/**
 * Applies a smooth deadzone curve to a raw [-1, 1] analog stick axis.
 */
export function applyAnalogDeadzone(raw: number, deadzone = 0.22): number {
  if (!Number.isFinite(raw)) return 0;
  const clamped = Math.max(-1, Math.min(1, raw));
  const abs = Math.abs(clamped);
  if (abs <= deadzone) return 0;
  const scaled = (abs - deadzone) / (1 - deadzone);
  return Math.sign(clamped) * Math.min(1, scaled);
}

/**
 * Normalizes a DualShock 3 / DualSense / Xbox / Generic standard gamepad snapshot.
 */
export function normalizeGamepadInput(pad: RawGamepadLike): NormalizedGamepadState {
  const axes = pad.axes ?? [];
  const buttons = pad.buttons ?? [];
  const isPressed = (idx: number) => Boolean(buttons[idx]?.pressed || (buttons[idx]?.value ?? 0) > 0.5);

  const dpadUp = isPressed(12);
  const dpadDown = isPressed(13);
  const dpadLeft = isPressed(14);
  const dpadRight = isPressed(15);

  const stickX = applyAnalogDeadzone(axes[0] ?? 0);
  const stickY = applyAnalogDeadzone(axes[1] ?? 0);

  const moveX = dpadLeft ? -1 : dpadRight ? 1 : stickX;
  const moveY = dpadUp ? -1 : dpadDown ? 1 : stickY;

  return {
    id: pad.id?.trim() || 'DualShock / Gamepad',
    moveX,
    moveY,
    dpadUp,
    dpadDown,
    dpadLeft,
    dpadRight,
    cross: isPressed(0),
    circle: isPressed(1),
    square: isPressed(2),
    triangle: isPressed(3),
    l1: isPressed(4),
    r1: isPressed(5),
    r2: isPressed(7),
    select: isPressed(8),
    start: isPressed(9),
  };
}

/**
 * Smooth held-direction navigation cadence for D-pad and Analog Stick XMB browsing.
 */
export function stepGamepadRepeat(
  dir: number,
  prev: RepeatCursorState,
  nowMs: number,
  initialDelayMs = 240,
  repeatMs = 95
): { triggered: boolean; nextState: RepeatCursorState } {
  if (dir === 0) {
    return { triggered: false, nextState: { dir: 0, nextAtMs: 0 } };
  }
  if (prev.dir !== dir) {
    return {
      triggered: true,
      nextState: { dir, nextAtMs: nowMs + initialDelayMs },
    };
  }
  if (nowMs >= prev.nextAtMs) {
    return {
      triggered: true,
      nextState: { dir, nextAtMs: nowMs + repeatMs },
    };
  }
  return { triggered: false, nextState: prev };
}

/**
 * Polls the first active physical gamepad from the browser Gamepad API.
 */
export function pollConnectedGamepad(): NormalizedGamepadState | null {
  if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
    return null;
  }
  const pads = navigator.getGamepads();
  for (let i = 0; i < pads.length; i++) {
    const pad = pads[i];
    if (pad && pad.connected) {
      return normalizeGamepadInput(pad);
    }
  }
  return null;
}

export function formatGamepadShortName(rawId: string): string {
  const cleaned = rawId.replace(/\s*\(STANDARD GAMEPAD.*?\)/i, '').trim();
  if (/054c|sony|dualshock|dualsense|playstation/i.test(cleaned)) {
    return cleaned.slice(0, 32) || 'DualShock Controller';
  }
  return cleaned.slice(0, 32) || 'USB / Bluetooth Gamepad';
}
