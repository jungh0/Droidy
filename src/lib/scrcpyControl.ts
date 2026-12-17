// Binary encoders for scrcpy v3.1 control socket messages

export const TOUCH_ACTION_DOWN = 0;
export const TOUCH_ACTION_UP = 1;
export const TOUCH_ACTION_MOVE = 2;

const POINTER_ID_GENERIC_FINGER = BigInt("0xFFFFFFFFFFFFFFFF");

export function encodeTouchEvent(
  action: number,
  x: number,
  y: number,
  screenWidth: number,
  screenHeight: number,
  pressed: boolean
): Uint8Array {
  const buf = new ArrayBuffer(32);
  const view = new DataView(buf);
  view.setUint8(0, 2); // INJECT_TOUCH_EVENT
  view.setUint8(1, action);
  view.setBigUint64(2, POINTER_ID_GENERIC_FINGER, false);
  view.setInt32(10, Math.round(x), false);
  view.setInt32(14, Math.round(y), false);
  view.setUint16(18, screenWidth, false);
  view.setUint16(20, screenHeight, false);
  view.setUint16(22, pressed ? 0xffff : 0, false);
  view.setUint32(24, 0, false); // actionButton (0 for finger touch)
  view.setUint32(28, 0, false); // buttons (0 for finger touch)
  return new Uint8Array(buf);
}

export function encodeScrollEvent(
  x: number,
  y: number,
  screenWidth: number,
  screenHeight: number,
  deltaX: number,
  deltaY: number
): Uint8Array {
  const buf = new ArrayBuffer(21);
  const view = new DataView(buf);
  view.setUint8(0, 3); // INJECT_SCROLL_EVENT
  view.setInt32(1, Math.round(x), false);
  view.setInt32(5, Math.round(y), false);
  view.setUint16(9, screenWidth, false);
  view.setUint16(11, screenHeight, false);
  // scrcpy v3 fixed-point [-1.0, 1.0] -> i16
  const clamp = (v: number) => Math.max(-1, Math.min(1, v));
  const h = Math.round(clamp(deltaX) * 32767);
  const v = Math.round(clamp(deltaY) * 32767);
  view.setInt16(13, h, false);
  view.setInt16(15, v, false);
  view.setUint32(17, 0, false);
  return new Uint8Array(buf);
}

export function encodeKeycodeEvent(
  action: 0 | 1,
  androidKeycode: number,
  metaState = 0
): Uint8Array {
  const buf = new ArrayBuffer(14);
  const view = new DataView(buf);
  view.setUint8(0, 0); // INJECT_KEYCODE
  view.setUint8(1, action);
  view.setUint32(2, androidKeycode, false);
  view.setUint32(6, 0, false); // repeat
  view.setUint32(10, metaState, false);
  return new Uint8Array(buf);
}

export function encodeTextEvent(text: string): Uint8Array {
  const encoded = new TextEncoder().encode(text);
  const buf = new Uint8Array(5 + encoded.length);
  const view = new DataView(buf.buffer);
  view.setUint8(0, 1); // INJECT_TEXT
  view.setUint32(1, encoded.length, false);
  buf.set(encoded, 5);
  return buf;
}

const KEY_MAP: Record<string, number> = {
  Backspace: 67,
  Enter: 66,
  Escape: 111,
  Tab: 61,
  ArrowUp: 19,
  ArrowDown: 20,
  ArrowLeft: 21,
  ArrowRight: 22,
  Delete: 112,
  Home: 122,
  End: 123,
  PageUp: 92,
  PageDown: 93,
};

export function mapDomKeyToAndroidKeycode(key: string): number | null {
  return KEY_MAP[key] ?? null;
}
