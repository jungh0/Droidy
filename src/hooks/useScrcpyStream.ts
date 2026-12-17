import { useCallback, useEffect, useRef, useState } from "react";

interface UseScrcpyStreamResult {
  connected: boolean;
  fps: number;
  videoWidth: number;
  videoHeight: number;
  error: string | null;
  sendControl: (packet: Uint8Array) => void;
}

function parseAvcCodecString(spsData: Uint8Array): string {
  // Find Annex-B start code (00 00 00 01 or 00 00 01) followed by SPS NAL (type 7)
  for (let i = 0; i < spsData.length - 5; i++) {
    const is4 =
      spsData[i] === 0 &&
      spsData[i + 1] === 0 &&
      spsData[i + 2] === 0 &&
      spsData[i + 3] === 1;
    const is3 =
      spsData[i] === 0 && spsData[i + 1] === 0 && spsData[i + 2] === 1;
    if (is4 || is3) {
      const offset = i + (is4 ? 4 : 3);
      if (offset + 3 < spsData.length && (spsData[offset] & 0x1f) === 7) {
        const profile = spsData[offset + 1].toString(16).padStart(2, "0");
        const compat = spsData[offset + 2].toString(16).padStart(2, "0");
        const level = spsData[offset + 3].toString(16).padStart(2, "0");
        return `avc1.${profile}${compat}${level}`;
      }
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
  const [videoWidth, setVideoWidth] = useState(720);
  const [videoHeight, setVideoHeight] = useState(1280);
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
      return;
    }

    if (typeof VideoDecoder === "undefined") {
      setError("이 WebView 환경은 WebCodecs VideoDecoder를 지원하지 않습니다. 설정에서 외부 창 모드로 전환해 주세요.");
      return;
    }

    setError(null);
    let closed = false;
    let spsPps: Uint8Array | null = null;
    let decoderConfigured = false;
    let waitingForKeyframe = true;

    const decoder = new VideoDecoder({
      output: (frame: VideoFrame) => {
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
        frame.close();
      },
      error: (err) => {
        console.error("WebCodecs VideoDecoder error:", err);
        setError(`디코더 오류: ${err.message}`);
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
      if (!closed) setError("화면 스트림 WebSocket 연결에 실패했습니다.");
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
        const codec = parseAvcCodecString(spsPps);
        try {
          decoder.configure({
            codec,
            hardwareAcceleration: "prefer-hardware",
            optimizeForLatency: true,
          });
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
      if (isKeyframe && spsPps) {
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
