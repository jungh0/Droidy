import { useCallback, useEffect, useRef, useState } from "react";

interface UseScrcpyStreamResult {
  connected: boolean;
  fps: number;
  videoWidth: number;
  videoHeight: number;
  error: string | null;
  sendControl: (packet: Uint8Array) => void;
}

export function splitAnnexBNalUnits(data: Uint8Array): Uint8Array[] {
  const units: Uint8Array[] = [];
  const len = data.length;
  let i = 0;

  const findStartCode = (from: number): { pos: number; size: number } | null => {
    for (let idx = from; idx < len - 2; idx++) {
      if (data[idx] === 0 && data[idx + 1] === 0) {
        if (idx + 3 < len && data[idx + 2] === 0 && data[idx + 3] === 1) {
          return { pos: idx, size: 4 };
        }
        if (data[idx + 2] === 1) {
          return { pos: idx, size: 3 };
        }
      }
    }
    return null;
  };

  let cur = findStartCode(i);
  while (cur) {
    const nalStart = cur.pos + cur.size;
    const next = findStartCode(nalStart);
    const nalEnd = next ? next.pos : len;
    if (nalEnd > nalStart) {
      units.push(data.subarray(nalStart, nalEnd));
    }
    cur = next;
  }

  return units;
}

export function buildAvcC(
  spsList: Uint8Array[],
  ppsList: Uint8Array[]
): { codec: string; description: Uint8Array } | null {
  if (spsList.length === 0 || ppsList.length === 0) return null;
  const sps0 = spsList[0];
  if (sps0.length < 4) return null;

  const profile = sps0[1].toString(16).padStart(2, "0");
  const compat = sps0[2].toString(16).padStart(2, "0");
  const level = sps0[3].toString(16).padStart(2, "0");
  const codec = `avc1.${profile}${compat}${level}`;

  let totalLen = 7;
  for (const s of spsList) totalLen += 2 + s.length;
  for (const p of ppsList) totalLen += 2 + p.length;

  const out = new Uint8Array(totalLen);
  let off = 0;
  out[off++] = 1; // configurationVersion
  out[off++] = sps0[1]; // AVCProfileIndication
  out[off++] = sps0[2]; // profile_compatibility
  out[off++] = sps0[3]; // AVCLevelIndication
  out[off++] = 0xff; // 4-byte NAL length size
  out[off++] = 0xe0 | (spsList.length & 0x1f);
  for (const s of spsList) {
    out[off++] = (s.length >> 8) & 0xff;
    out[off++] = s.length & 0xff;
    out.set(s, off);
    off += s.length;
  }
  out[off++] = ppsList.length & 0xff;
  for (const p of ppsList) {
    out[off++] = (p.length >> 8) & 0xff;
    out[off++] = p.length & 0xff;
    out.set(p, off);
    off += p.length;
  }

  return { codec, description: out };
}

export function annexBToAvcc(data: Uint8Array): Uint8Array | null {
  const units = splitAnnexBNalUnits(data);
  if (units.length === 0) return null;

  let total = 0;
  for (const u of units) total += 4 + u.length;

  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  let off = 0;
  for (const u of units) {
    view.setUint32(off, u.length, false);
    off += 4;
    out.set(u, off);
    off += u.length;
  }
  return out;
}

export function parseAvcCodecString(spsData: Uint8Array): string {
  const units = splitAnnexBNalUnits(spsData);
  for (const u of units) {
    if (u.length >= 4 && (u[0] & 0x1f) === 7) {
      const profile = u[1].toString(16).padStart(2, "0");
      const compat = u[2].toString(16).padStart(2, "0");
      const level = u[3].toString(16).padStart(2, "0");
      return `avc1.${profile}${compat}${level}`;
    }
  }
  return "avc1.42E01F";
}

export function useScrcpyStream(
  wsUrl: string | null,
  canvasRef: React.RefObject<HTMLCanvasElement | null>
): UseScrcpyStreamResult {
  const [connected, setConnected] = useState(false);
  const [fps, setFps] = useState(0);
  const [videoWidth, setVideoWidth] = useState(0);
  const [videoHeight, setVideoHeight] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const frameCountRef = useRef(0);

  const sendControl = useCallback((packet: Uint8Array) => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(packet);
    }
  }, []);

  useEffect(() => {
    if (!wsUrl) {
      setConnected(false);
      setFps(0);
      setVideoWidth(0);
      setVideoHeight(0);
      setError(null);
      return;
    }

    if (typeof VideoDecoder === "undefined") {
      setError("[ERR_NO_WEBCODECS]");
      return;
    }

    setError(null);
    setVideoWidth(0);
    setVideoHeight(0);
    let closed = false;
    let spsPps: Uint8Array | null = null;
    let cachedSps: Uint8Array[] = [];
    let cachedPps: Uint8Array[] = [];
    let useAvcc = false;
    let decoderConfigured = false;
    let waitingForKeyframe = true;

    const decoder = new VideoDecoder({
      output: (frame: VideoFrame) => {
        try {
          const canvas = canvasRef.current;
          if (canvas) {
            if (
              canvas.width !== frame.displayWidth ||
              canvas.height !== frame.displayHeight
            ) {
              canvas.width = frame.displayWidth;
              canvas.height = frame.displayHeight;
              setVideoWidth(frame.displayWidth);
              setVideoHeight(frame.displayHeight);
            }
            const ctx = canvas.getContext("2d");
            if (ctx) {
              ctx.drawImage(frame, 0, 0, canvas.width, canvas.height);
            }
          }
          frameCountRef.current += 1;
        } finally {
          frame.close();
        }
      },
      error: (err) => {
        console.error("WebCodecs VideoDecoder error:", err);
        setError(`[ERR_DECODER] ${err.message}`);
      },
    });

    const fpsTimer = window.setInterval(() => {
      setFps(frameCountRef.current);
      frameCountRef.current = 0;
    }, 1000);

    const ws = new WebSocket(wsUrl);
    ws.binaryType = "arraybuffer";
    wsRef.current = ws;

    ws.onopen = () => {
      if (!closed) setConnected(true);
    };

    ws.onclose = () => {
      if (!closed) setConnected(false);
    };

    ws.onerror = () => {
      if (!closed) setError("[ERR_WS_DISCONNECTED]");
    };

    ws.onmessage = (event) => {
      if (closed) return;
      if (typeof event.data === "string") {
        try {
          const meta = JSON.parse(event.data);
          if (meta.type === "meta" && meta.width && meta.height) {
            setVideoWidth(meta.width);
            setVideoHeight(meta.height);
          }
        } catch {
          // ignore
        }
        return;
      }

      const buf = new Uint8Array(event.data as ArrayBuffer);
      if (buf.byteLength < 10) return;

      const flags = buf[0];
      const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
      const ptsUs = Number(view.getBigUint64(1, false));
      const payload = buf.subarray(9);

      const isConfig = (flags & 1) !== 0;
      const isKeyframe = (flags & 2) !== 0;

      if (isConfig) {
        spsPps = new Uint8Array(payload);
        const configUnits = splitAnnexBNalUnits(spsPps);
        const spsInPkt = configUnits.filter((u) => (u[0] & 0x1f) === 7);
        const ppsInPkt = configUnits.filter((u) => (u[0] & 0x1f) === 8);
        if (spsInPkt.length > 0) cachedSps = spsInPkt.map((u) => new Uint8Array(u));
        if (ppsInPkt.length > 0) cachedPps = ppsInPkt.map((u) => new Uint8Array(u));

        // Reset an already-configured decoder before applying a new SPS/PPS
        // (essential on macOS WKWebView/VideoToolbox when rotating portrait <-> landscape).
        if (decoderConfigured && decoder.state === "configured") {
          try {
            decoder.reset();
          } catch (err) {
            console.warn("Decoder reset before reconfigure failed:", err);
          }
          decoderConfigured = false;
        }
        if (decoder.state === "closed") return;

        const avcC = buildAvcC(cachedSps, cachedPps);
        if (avcC) {
          try {
            decoder.configure({
              codec: avcC.codec,
              description: avcC.description,
              hardwareAcceleration: "no-preference",
              optimizeForLatency: true,
            });
            useAvcc = true;
            decoderConfigured = true;
            waitingForKeyframe = true;
            return;
          } catch (err) {
            console.warn("AVCC decoder configure failed, falling back to Annex-B:", err);
          }
        }

        const codec = parseAvcCodecString(spsPps);
        try {
          decoder.configure({
            codec,
            hardwareAcceleration: "no-preference",
            optimizeForLatency: true,
          });
          useAvcc = false;
          decoderConfigured = true;
          waitingForKeyframe = true;
        } catch (err) {
          console.error("Decoder configure failed:", err);
        }
        return;
      }

      if (!decoderConfigured || decoder.state !== "configured") return;
      if (waitingForKeyframe && !isKeyframe) return;

      let chunkData: Uint8Array = payload;
      if (useAvcc) {
        const avcc = annexBToAvcc(payload);
        if (!avcc) return;
        chunkData = avcc;
        if (isKeyframe) {
          waitingForKeyframe = false;
        }
      } else if (isKeyframe && spsPps) {
        const merged = new Uint8Array(spsPps.length + payload.length);
        merged.set(spsPps, 0);
        merged.set(payload, spsPps.length);
        chunkData = merged;
        waitingForKeyframe = false;
      }

      try {
        decoder.decode(
          new EncodedVideoChunk({
            type: isKeyframe ? "key" : "delta",
            timestamp: ptsUs,
            data: chunkData,
          })
        );
      } catch (err) {
        console.error("Decode chunk failed:", err);
        waitingForKeyframe = true;
      }
    };

    return () => {
      closed = true;
      window.clearInterval(fpsTimer);
      ws.close();
      wsRef.current = null;
      if (decoder.state !== "closed") {
        decoder.close();
      }
    };
  }, [wsUrl, canvasRef]);

  return { connected, fps, videoWidth, videoHeight, error, sendControl };
}
