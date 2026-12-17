import { describe, expect, it } from "vitest";
import { localizeBackendMessage, localizeBootStage } from "../../i18n/backendMessages";

describe("backendMessages localization", () => {
  it("localizes known boot stages across locales and falls back cleanly", () => {
    expect(localizeBootStage("spawning", "ko")).toContain("QEMU");
    expect(localizeBootStage("spawning", "en")).toBe("Starting lightweight QEMU emulator...");
    expect(localizeBootStage("recovering", "ja")).toContain("スナップショット");
    expect(localizeBootStage("ready_native", "en")).toContain("external window");
    expect(localizeBootStage("unknown_stage", "en", "custom fallback")).toBe("custom fallback");
  });

  it("localizes structured [ERR_*] backend codes and preserves raw passthrough", () => {
    expect(localizeBackendMessage("[ERR_ACCEL_OFF] raw ko", "en")).toContain("WHPX or AEHD");
    expect(localizeBackendMessage("[ERR_ACCEL_OFF] raw ko", "ko")).toContain("가상화 가속");
    expect(localizeBackendMessage("[ERR_NO_WEBCODECS]", "en")).toContain("WebCodecs VideoDecoder");
    expect(localizeBackendMessage("[ERR_DECODER] bad NAL", "en")).toBe("Video decoder error: bad NAL");
    expect(localizeBackendMessage("raw qemu stderr", "en")).toBe("raw qemu stderr");
    expect(localizeBackendMessage(null, "en")).toBeNull();
  });
});
