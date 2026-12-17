use crate::adb;
use crate::config::{adb_binary, scrcpy_server_path, SCRCPY_VERSION};
use futures_util::{SinkExt, StreamExt};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::process::Stdio;
use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::{TcpListener, TcpStream};
use tokio::process::{Child, Command};
use tokio::sync::broadcast;
use tokio_tungstenite::tungstenite::handshake::server::{ErrorResponse, Request, Response};
use tokio_tungstenite::tungstenite::http::StatusCode;
use tokio_tungstenite::tungstenite::Message;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

const SCRCPY_REMOTE_PATH: &str = "/data/local/tmp/scrcpy-server.jar";
const SCRCPY_LOCAL_PORT: u16 = 27183;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamInfo {
    pub ws_url: String,
    pub width: u32,
    pub height: u32,
    pub device_name: String,
}

pub struct ScrcpySession {
    pub info: StreamInfo,
    server_child: Child,
    shutdown_tx: broadcast::Sender<()>,
}

impl ScrcpySession {
    pub async fn stop(mut self) {
        let _ = self.shutdown_tx.send(());
        let _ = self.server_child.kill().await;
    }
}

fn generate_session_token() -> Result<String, String> {
    let mut bytes = [0u8; 32];
    getrandom::getrandom(&mut bytes).map_err(|e| format!("토큰 생성 실패: {}", e))?;
    Ok(hex::encode(bytes))
}

fn validate_ws_handshake(uri: &str, origin: Option<&str>, expected_token: &str) -> bool {
    let query = uri.split_once('?').map(|(_, q)| q).unwrap_or("");
    let provided = query
        .split('&')
        .find_map(|pair| pair.strip_prefix("token="));
    let token_ok = match provided {
        Some(tok) if tok.len() == expected_token.len() => tok
            .as_bytes()
            .iter()
            .zip(expected_token.as_bytes().iter())
            .fold(0u8, |acc, (a, b)| acc | (a ^ b))
            == 0,
        _ => false,
    };
    if !token_ok {
        return false;
    }

    if let Some(orig) = origin {
        let lower = orig.trim().to_ascii_lowercase();
        let allowed = lower == "tauri://localhost"
            || lower == "http://tauri.localhost"
            || lower == "https://tauri.localhost"
            || lower == "http://localhost:1420"
            || lower == "http://127.0.0.1:1420"
            || lower == "null";
        if !allowed {
            return false;
        }
    }
    true
}

async fn connect_scrcpy_sockets(port: u16) -> Result<(TcpStream, TcpStream), String> {
    let addr = format!("127.0.0.1:{}", port);
    let mut last_err = String::new();

    for _ in 0..100 {
        match TcpStream::connect(&addr).await {
            Ok(mut video_stream) => {
                // With tunnel_forward=true, scrcpy-server sends 1 dummy byte on the first socket
                let mut dummy = [0u8; 1];
                match tokio::time::timeout(
                    tokio::time::Duration::from_millis(500),
                    video_stream.read_exact(&mut dummy),
                )
                .await
                {
                    Ok(Ok(_)) => {
                        let control_stream = TcpStream::connect(&addr)
                            .await
                            .map_err(|e| format!("scrcpy 제어 소켓 연결 실패: {}", e))?;
                        let _ = video_stream.set_nodelay(true);
                        let _ = control_stream.set_nodelay(true);
                        return Ok((video_stream, control_stream));
                    }
                    Ok(Err(e)) => {
                        last_err = e.to_string();
                    }
                    Err(_) => {
                        last_err = "scrcpy handshake timeout".to_string();
                    }
                }
            }
            Err(e) => {
                last_err = e.to_string();
            }
        }
        tokio::time::sleep(tokio::time::Duration::from_millis(80)).await;
    }

    Err(format!("scrcpy-server 연결 실패: {}", last_err))
}

pub async fn start_scrcpy_bridge(
    sdk_root: &Path,
    serial: &str,
    max_fps: u32,
    video_bit_rate: u32,
) -> Result<ScrcpySession, String> {
    let server_jar = scrcpy_server_path();
    if !server_jar.exists() {
        return Err(format!(
            "scrcpy-server 파일이 없습니다: {}",
            server_jar.display()
        ));
    }

    // 1. Push scrcpy-server to device
    let jar_str = server_jar.to_string_lossy().to_string();
    adb::run_adb(sdk_root, Some(serial), &["push", &jar_str, SCRCPY_REMOTE_PATH]).await?;

    // 2. Forward local TCP port to scrcpy abstract socket
    let tcp_spec = format!("tcp:{}", SCRCPY_LOCAL_PORT);
    let _ = adb::run_adb(sdk_root, Some(serial), &["forward", "--remove", &tcp_spec]).await;
    adb::run_adb(
        sdk_root,
        Some(serial),
        &["forward", &tcp_spec, "localabstract:scrcpy"],
    )
    .await?;

    // 3. Launch scrcpy-server via adb shell
    let server_cmd = format!(
        "CLASSPATH={jar} app_process / com.genymobile.scrcpy.Server {ver} \
         tunnel_forward=true audio=false control=true video_codec=h264 \
         max_fps={fps} video_bit_rate={bitrate} \
         send_device_meta=true send_codec_meta=true send_frame_meta=true \
         cleanup=false",
        jar = SCRCPY_REMOTE_PATH,
        ver = SCRCPY_VERSION,
        fps = max_fps,
        bitrate = video_bit_rate
    );

    let mut cmd = Command::new(adb_binary(sdk_root));
    cmd.args(["-s", serial, "shell", &server_cmd])
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .kill_on_drop(true);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let server_child = cmd
        .spawn()
        .map_err(|e| format!("scrcpy-server 실행 실패: {}", e))?;

    // 4. Connect video & control sockets
    let (mut video_stream, control_stream) = connect_scrcpy_sockets(SCRCPY_LOCAL_PORT).await?;

    // Read 64-byte device name + 12-byte codec header (codec_id, width, height) with bounded timeout
    let meta_timeout = tokio::time::Duration::from_secs(10);
    let mut name_buf = [0u8; 64];
    tokio::time::timeout(meta_timeout, video_stream.read_exact(&mut name_buf))
        .await
        .map_err(|_| "디바이스 메타데이터 읽기 시간 초과".to_string())?
        .map_err(|e| format!("디바이스 메타데이터 읽기 실패: {}", e))?;
    let device_name = String::from_utf8_lossy(&name_buf)
        .trim_end_matches('\0')
        .to_string();

    let mut codec_hdr = [0u8; 12];
    tokio::time::timeout(meta_timeout, video_stream.read_exact(&mut codec_hdr))
        .await
        .map_err(|_| "코덱 헤더 읽기 시간 초과".to_string())?
        .map_err(|e| format!("코덱 헤더 읽기 실패: {}", e))?;
    let width = u32::from_be_bytes([codec_hdr[4], codec_hdr[5], codec_hdr[6], codec_hdr[7]]);
    let height = u32::from_be_bytes([codec_hdr[8], codec_hdr[9], codec_hdr[10], codec_hdr[11]]);

    // 5. Bind local WebSocket server for Tauri WebView
    let listener = TcpListener::bind("127.0.0.1:0")
        .await
        .map_err(|e| format!("로컬 WS 바인드 실패: {}", e))?;
    let ws_port = listener
        .local_addr()
        .map_err(|e| format!("로컬 주소 확인 실패: {}", e))?
        .port();
    let session_token = generate_session_token()?;
    let ws_url = format!("ws://127.0.0.1:{}/?token={}", ws_port, session_token);

    let (shutdown_tx, _) = broadcast::channel::<()>(4);
    let (frame_tx, _) = broadcast::channel::<Vec<u8>>(64);
    let (ctrl_tx, mut ctrl_rx) = tokio::sync::mpsc::channel::<Vec<u8>>(128);

    // Cache latest SPS/PPS config packet so newly connecting WebSocket clients immediately decode
    let latest_config = std::sync::Arc::new(tokio::sync::RwLock::new(None::<Vec<u8>>));
    let latest_config_writer = latest_config.clone();

    // Task A: Read H.264 packets from scrcpy video socket -> broadcast to WS clients
    let frame_tx_clone = frame_tx.clone();
    let shutdown_tx_video = shutdown_tx.clone();
    let mut shutdown_rx_video = shutdown_tx.subscribe();
    tokio::spawn(async move {
        let mut hdr = [0u8; 12];
        loop {
            tokio::select! {
                _ = shutdown_rx_video.recv() => break,
                res = video_stream.read_exact(&mut hdr) => {
                    if res.is_err() {
                        break;
                    }
                    let pts_flags = u64::from_be_bytes([
                        hdr[0], hdr[1], hdr[2], hdr[3], hdr[4], hdr[5], hdr[6], hdr[7],
                    ]);
                    let size = u32::from_be_bytes([hdr[8], hdr[9], hdr[10], hdr[11]]) as usize;
                    if size == 0 || size > 16 * 1024 * 1024 {
                        break;
                    }
                    let mut payload = vec![0u8; size];
                    if video_stream.read_exact(&mut payload).await.is_err() {
                        break;
                    }

                    let is_config = (pts_flags & (1u64 << 63)) != 0;
                    let is_keyframe = (pts_flags & (1u64 << 62)) != 0;
                    let pts_us = pts_flags & 0x3FFF_FFFF_FFFF_FFFF;

                    let mut packet = Vec::with_capacity(9 + size);
                    let mut flags: u8 = 0;
                    if is_config { flags |= 1; }
                    if is_keyframe { flags |= 2; }
                    packet.push(flags);
                    packet.extend_from_slice(&pts_us.to_be_bytes());
                    packet.extend_from_slice(&payload);

                    if is_config {
                        *latest_config_writer.write().await = Some(packet.clone());
                    }
                    let _ = frame_tx_clone.send(packet);
                }
            }
        }
        // Propagate premature video socket EOF/error so Task B/C and all WS clients close promptly.
        let _ = shutdown_tx_video.send(());
    });

    // Task B: Forward control packets from WS clients -> scrcpy control socket
    let mut control_writer = control_stream;
    let shutdown_tx_ctrl = shutdown_tx.clone();
    let mut shutdown_rx_ctrl = shutdown_tx.subscribe();
    tokio::spawn(async move {
        loop {
            tokio::select! {
                _ = shutdown_rx_ctrl.recv() => break,
                Some(bytes) = ctrl_rx.recv() => {
                    if control_writer.write_all(&bytes).await.is_err() {
                        break;
                    }
                }
            }
        }
        let _ = shutdown_tx_ctrl.send(());
    });

    // Task C: Accept WebSocket connections from frontend
    let info = StreamInfo {
        ws_url: ws_url.clone(),
        width,
        height,
        device_name: device_name.clone(),
    };
    let meta_json = serde_json::json!({
        "type": "meta",
        "width": width,
        "height": height,
        "deviceName": device_name
    })
    .to_string();

    let shutdown_tx_ws = shutdown_tx.clone();
    let mut shutdown_rx_ws = shutdown_tx.subscribe();
    let expected_token = std::sync::Arc::new(session_token);
    tokio::spawn(async move {
        loop {
            tokio::select! {
                _ = shutdown_rx_ws.recv() => break,
                Ok((tcp, _)) = listener.accept() => {
                    let _ = tcp.set_nodelay(true);
                    let meta = meta_json.clone();
                    let mut frame_rx = frame_tx.subscribe();
                    let ctrl_sender = ctrl_tx.clone();
                    let cfg_cache = latest_config.clone();
                    let auth_token = expected_token.clone();
                    let mut client_shutdown_rx = shutdown_tx_ws.subscribe();
                    let mut writer_shutdown_rx = shutdown_tx_ws.subscribe();

                    tokio::spawn(async move {
                        let callback = |req: &Request, resp: Response| -> Result<Response, ErrorResponse> {
                            let uri = req.uri().to_string();
                            let origin = req
                                .headers()
                                .get("origin")
                                .and_then(|v| v.to_str().ok());
                            if validate_ws_handshake(&uri, origin, &auth_token) {
                                Ok(resp)
                            } else {
                                let mut err = ErrorResponse::new(Some("Forbidden".to_string()));
                                *err.status_mut() = StatusCode::FORBIDDEN;
                                Err(err)
                            }
                        };

                        let Ok(ws) = tokio_tungstenite::accept_hdr_async(tcp, callback).await else {
                            return;
                        };
                        let (mut ws_write, mut ws_read) = ws.split();

                        if ws_write.send(Message::Text(meta.into())).await.is_err() {
                            return;
                        }
                        if let Some(cfg) = cfg_cache.read().await.clone() {
                            let _ = ws_write.send(Message::Binary(cfg.into())).await;
                        }

                        let cfg_cache_writer = cfg_cache.clone();
                        let write_task = tokio::spawn(async move {
                            loop {
                                tokio::select! {
                                    _ = writer_shutdown_rx.recv() => {
                                        let _ = ws_write.close().await;
                                        break;
                                    }
                                    recv_res = frame_rx.recv() => {
                                        match recv_res {
                                            Ok(pkt) => {
                                                if ws_write.send(Message::Binary(pkt.into())).await.is_err() {
                                                    break;
                                                }
                                            }
                                            Err(broadcast::error::RecvError::Lagged(_)) => {
                                                // Re-send SPS/PPS config so decoder can resync on next keyframe
                                                if let Some(cfg) = cfg_cache_writer.read().await.clone() {
                                                    if ws_write.send(Message::Binary(cfg.into())).await.is_err() {
                                                        break;
                                                    }
                                                }
                                                continue;
                                            }
                                            Err(broadcast::error::RecvError::Closed) => {
                                                let _ = ws_write.close().await;
                                                break;
                                            }
                                        }
                                    }
                                }
                            }
                        });

                        loop {
                            tokio::select! {
                                _ = client_shutdown_rx.recv() => break,
                                msg = ws_read.next() => {
                                    match msg {
                                        Some(Ok(Message::Binary(data))) => {
                                            if ctrl_sender.send(data.to_vec()).await.is_err() {
                                                break;
                                            }
                                        }
                                        Some(Ok(_)) => {}
                                        _ => break,
                                    }
                                }
                            }
                        }
                        write_task.abort();
                    });
                }
            }
        }
    });

    Ok(ScrcpySession {
        info,
        server_child,
        shutdown_tx,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validates_ws_handshake_token_and_origin() {
        let tok = "a".repeat(64);
        let valid_uri = format!("/?token={}", tok);
        assert!(validate_ws_handshake(&valid_uri, Some("http://tauri.localhost"), &tok));
        assert!(validate_ws_handshake(&valid_uri, Some("tauri://localhost"), &tok));
        assert!(validate_ws_handshake(&valid_uri, Some("http://localhost:1420"), &tok));
        assert!(validate_ws_handshake(&valid_uri, Some("null"), &tok));
        assert!(validate_ws_handshake(&valid_uri, None, &tok));
        assert!(!validate_ws_handshake(&valid_uri, Some("https://evil.example"), &tok));
        assert!(!validate_ws_handshake("/?token=wrong", Some("http://tauri.localhost"), &tok));
        assert!(!validate_ws_handshake("/", Some("http://tauri.localhost"), &tok));
    }
}
