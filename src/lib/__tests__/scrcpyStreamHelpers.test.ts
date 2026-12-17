import { describe, expect, it } from "vitest";
import {
  annexBToAvcc,
  buildAvcC,
  parseAvcCodecString,
  splitAnnexBNalUnits,
} from "../../hooks/useScrcpyStream";

describe("useScrcpyStream H.264 Annex-B / AVCC helpers", () => {
  // Minimal synthetic SPS (NAL type 7, High profile 0x64, compat 0x00, level 0x28 = 4.0) + PPS (NAL type 8)
  const sps = new Uint8Array([0x67, 0x64, 0x00, 0x28, 0xac, 0xd9]);
  const pps = new Uint8Array([0x68, 0xeb, 0xef, 0x20]);

  const annexBConfig = new Uint8Array([
    0x00, 0x00, 0x00, 0x01, ...sps,
    0x00, 0x00, 0x01, ...pps,
  ]);

  it("splits 4-byte and 3-byte Annex-B start codes into NAL units", () => {
    const units = splitAnnexBNalUnits(annexBConfig);
    expect(units.length).toBe(2);
    expect(Array.from(units[0])).toEqual(Array.from(sps));
    expect(Array.from(units[1])).toEqual(Array.from(pps));
  });

  it("extracts avc1.<profile><compat><level> codec string and falls back when SPS is missing", () => {
    expect(parseAvcCodecString(annexBConfig)).toBe("avc1.640028");
    expect(parseAvcCodecString(new Uint8Array([0x00, 0x00, 0x01, 0x68, 0x01]))).toBe(
      "avc1.42E01F"
    );
  });

  it("builds a valid ISO/IEC 14496-15 avcC configuration record", () => {
    const res = buildAvcC([sps], [pps]);
    expect(res).not.toBeNull();
    expect(res!.codec).toBe("avc1.640028");

    const desc = res!.description;
    expect(desc[0]).toBe(1); // configurationVersion
    expect(desc[1]).toBe(0x64);
    expect(desc[2]).toBe(0x00);
    expect(desc[3]).toBe(0x28);
    expect(desc[4]).toBe(0xff); // 4-byte NAL length size
    expect(desc[5]).toBe(0xe1); // 1 SPS
    expect((desc[6] << 8) | desc[7]).toBe(sps.length);
    expect(Array.from(desc.slice(8, 8 + sps.length))).toEqual(Array.from(sps));

    const ppsOffset = 8 + sps.length;
    expect(desc[ppsOffset]).toBe(1); // 1 PPS
    expect((desc[ppsOffset + 1] << 8) | desc[ppsOffset + 2]).toBe(pps.length);
    expect(
      Array.from(desc.slice(ppsOffset + 3, ppsOffset + 3 + pps.length))
    ).toEqual(Array.from(pps));

    expect(buildAvcC([], [pps])).toBeNull();
    expect(buildAvcC([new Uint8Array([0x67, 0x64])], [pps])).toBeNull();
  });

  it("converts Annex-B payloads into 4-byte length-prefixed AVCC chunks", () => {
    const avcc = annexBToAvcc(annexBConfig);
    expect(avcc).not.toBeNull();
    expect(avcc!.byteLength).toBe(4 + sps.length + 4 + pps.length);

    const view = new DataView(avcc!.buffer, avcc!.byteOffset, avcc!.byteLength);
    expect(view.getUint32(0, false)).toBe(sps.length);
    expect(Array.from(avcc!.slice(4, 4 + sps.length))).toEqual(Array.from(sps));
    expect(view.getUint32(4 + sps.length, false)).toBe(pps.length);
    expect(Array.from(avcc!.slice(8 + sps.length))).toEqual(Array.from(pps));

    expect(annexBToAvcc(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});
