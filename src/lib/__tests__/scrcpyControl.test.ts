import { describe, expect, it } from "vitest";
import {
  TOUCH_ACTION_DOWN,
  TOUCH_ACTION_MOVE,
  TOUCH_ACTION_UP,
  encodeKeycodeEvent,
  encodeScrollEvent,
  encodeTextEvent,
  encodeTouchEvent,
  mapDomKeyToAndroidKeycode,
} from "../scrcpyControl";

describe("scrcpyControl binary encoders", () => {
  it("encodes 32-byte INJECT_TOUCH_EVENT with GENERIC_FINGER pointer ID", () => {
    const pkt = encodeTouchEvent(TOUCH_ACTION_DOWN, 360.4, 639.6, 720, 1280, true);
    expect(pkt.byteLength).toBe(32);

    const view = new DataView(pkt.buffer, pkt.byteOffset, pkt.byteLength);
    expect(view.getUint8(0)).toBe(2);
    expect(view.getUint8(1)).toBe(TOUCH_ACTION_DOWN);
    expect(view.getBigUint64(2, false)).toBe(BigInt("0xFFFFFFFFFFFFFFFF"));
    expect(view.getInt32(10, false)).toBe(360);
    expect(view.getInt32(14, false)).toBe(640);
    expect(view.getUint16(18, false)).toBe(720);
    expect(view.getUint16(20, false)).toBe(1280);
    expect(view.getUint16(22, false)).toBe(0xffff);
    expect(view.getUint32(24, false)).toBe(0);
    expect(view.getUint32(28, false)).toBe(0);

    const up = encodeTouchEvent(TOUCH_ACTION_UP, 10, 20, 720, 1280, false);
    const upView = new DataView(up.buffer, up.byteOffset, up.byteLength);
    expect(upView.getUint8(1)).toBe(TOUCH_ACTION_UP);
    expect(upView.getUint16(22, false)).toBe(0);

    const move = encodeTouchEvent(TOUCH_ACTION_MOVE, 100, 200, 720, 1280, true);
    expect(move[1]).toBe(TOUCH_ACTION_MOVE);
  });

  it("encodes 21-byte INJECT_SCROLL_EVENT and clamps deltas to [-1, 1]", () => {
    const pkt = encodeScrollEvent(100, 200, 720, 1280, 2.5, -3.0);
    expect(pkt.byteLength).toBe(21);

    const view = new DataView(pkt.buffer, pkt.byteOffset, pkt.byteLength);
    expect(view.getUint8(0)).toBe(3);
    expect(view.getInt32(1, false)).toBe(100);
    expect(view.getInt32(5, false)).toBe(200);
    expect(view.getUint16(9, false)).toBe(720);
    expect(view.getUint16(11, false)).toBe(1280);
    expect(view.getInt16(13, false)).toBe(32767);
    expect(view.getInt16(15, false)).toBe(-32767);
    expect(view.getUint32(17, false)).toBe(0);
  });

  it("encodes 14-byte INJECT_KEYCODE packet", () => {
    const pkt = encodeKeycodeEvent(0, 66, 1);
    expect(pkt.byteLength).toBe(14);
    const view = new DataView(pkt.buffer, pkt.byteOffset, pkt.byteLength);
    expect(view.getUint8(0)).toBe(0);
    expect(view.getUint8(1)).toBe(0);
    expect(view.getUint32(2, false)).toBe(66);
    expect(view.getUint32(6, false)).toBe(0);
    expect(view.getUint32(10, false)).toBe(1);
  });

  it("encodes UTF-8 INJECT_TEXT with byte length prefix", () => {
    const text = "안녕 Droidy";
    const expectedBytes = new TextEncoder().encode(text);
    const pkt = encodeTextEvent(text);
    expect(pkt.byteLength).toBe(5 + expectedBytes.length);

    const view = new DataView(pkt.buffer, pkt.byteOffset, pkt.byteLength);
    expect(view.getUint8(0)).toBe(1);
    expect(view.getUint32(1, false)).toBe(expectedBytes.length);
    expect(Array.from(pkt.slice(5))).toEqual(Array.from(expectedBytes));
  });

  it("maps known DOM navigation keys and returns null for unmapped keys", () => {
    expect(mapDomKeyToAndroidKeycode("Enter")).toBe(66);
    expect(mapDomKeyToAndroidKeycode("Backspace")).toBe(67);
    expect(mapDomKeyToAndroidKeycode("ArrowUp")).toBe(19);
    expect(mapDomKeyToAndroidKeycode("Escape")).toBe(111);
    expect(mapDomKeyToAndroidKeycode("a")).toBeNull();
  });
});
