import { LocaleCode } from "./index";

type BootStage =
  | "spawning"
  | "recovering"
  | "booting"
  | "connecting"
  | "ready"
  | "ready_native"
  | "stopping";

const BOOT_STAGE_MESSAGES: Record<BootStage, Partial<Record<LocaleCode, string>> & { en: string; ko: string }> = {
  spawning: {
    ko: "QEMU 경량 에뮬레이터 시작 중...",
    en: "Starting lightweight QEMU emulator...",
    ja: "軽量 QEMU エミュレーターを起動中...",
    "zh-hans": "正在启动轻量 QEMU 模拟器...",
    "zh-hant": "正在啟動輕量 QEMU 模擬器...",
    "zh-hk": "正在啟動輕量 QEMU 模擬器...",
    de: "Starte leichtgewichtigen QEMU-Emulator...",
    "es-419": "Iniciando emulador QEMU ligero...",
    fr: "Démarrage de l'émulateur QEMU léger...",
    id: "Memulai emulator QEMU ringan...",
    it: "Avvio dell'emulatore QEMU leggero...",
    "pt-br": "Iniciando emulador QEMU leve...",
    th: "กำลังเริ่มอีมูเลเตอร์ QEMU...",
    tr: "Hafif QEMU emülatörü başlatılıyor...",
    vi: "Đang khởi động trình giả lập QEMU...",
  },
  recovering: {
    ko: "스냅샷 복구 중 — 클린 부팅으로 재시도...",
    en: "Recovering snapshot — retrying with clean boot...",
    ja: "スナップショットを復旧中 — クリーンブートで再試行...",
    "zh-hans": "正在恢复快照 — 正在尝试全新启动...",
    "zh-hant": "正在復原快照 — 正在嘗試全新啟動...",
    "zh-hk": "正在復原快照 — 正在嘗試全新啟動...",
    de: "Snapshot wird wiederhergestellt — Neustart...",
    "es-419": "Recuperando instantánea — reintentando arranque limpio...",
    fr: "Récupération de l'instantané — redémarrage propre...",
    id: "Memulihkan snapshot — mencoba boot bersih...",
    it: "Ripristino snapshot — nuovo avvio pulito...",
    "pt-br": "Recuperando snapshot — tentando inicialização limpa...",
    th: "กำลังกู้คืนสแนปช็อต — กำลังเริ่มระบบใหม่...",
    tr: "Anlık görüntü kurtarılıyor — temiz başlatma deneniyor...",
    vi: "Đang khôi phục snapshot — thử khởi động sạch...",
  },
  booting: {
    ko: "Android OS 부팅 대기 중...",
    en: "Waiting for Android OS to boot...",
    ja: "Android OS の起動を待機中...",
    "zh-hans": "正在等待 Android 系统启动...",
    "zh-hant": "正在等待 Android 系統啟動...",
    "zh-hk": "正在等待 Android 系統啟動...",
    de: "Warte auf Start von Android OS...",
    "es-419": "Esperando a que inicie Android OS...",
    fr: "En attente du démarrage d'Android OS...",
    id: "Menunggu Android OS menyala...",
    it: "In attesa dell'avvio di Android OS...",
    "pt-br": "Aguardando inicialização do Android OS...",
    th: "กำลังรอระบบ Android บูต...",
    tr: "Android OS başlatılması bekleniyor...",
    vi: "Đang chờ hệ điều hành Android khởi động...",
  },
  connecting: {
    ko: "초저지연 화면 스트림 연결 중...",
    en: "Connecting ultra-low-latency display stream...",
    ja: "超低遅延画面ストリームに接続中...",
    "zh-hans": "正在连接超低延迟画面流...",
    "zh-hant": "正在連線超低延遲畫面串流...",
    "zh-hk": "正在連線超低延遲畫面串流...",
    de: "Verbinde Bildschirm-Stream mit niedriger Latenz...",
    "es-419": "Conectando transmisión de pantalla de baja latencia...",
    fr: "Connexion au flux vidéo basse latence...",
    id: "Menghubungkan aliran layar latensi rendah...",
    it: "Connessione allo stream schermo a bassa latenza...",
    "pt-br": "Conectando transmissão de tela de baixa latência...",
    th: "กำลังเชื่อมต่อสตรีมหน้าจอความหน่วงต่ำ...",
    tr: "Düşük gecikmeli ekran akışına bağlanılıyor...",
    vi: "Đang kết nối luồng hiển thị độ trễ thấp...",
  },
  ready: {
    ko: "실행 완료",
    en: "Ready",
    ja: "準備完了",
    "zh-hans": "已就绪",
    "zh-hant": "已就緒",
    "zh-hk": "已就緒",
    de: "Bereit",
    "es-419": "Listo",
    fr: "Prêt",
    id: "Siap",
    it: "Pronto",
    "pt-br": "Pronto",
    th: "พร้อมใช้งาน",
    tr: "Hazır",
    vi: "Sẵn sàng",
  },
  ready_native: {
    ko: "외부 창 모드로 실행 완료",
    en: "Running in external window mode",
    ja: "外部ウィンドウモードで起動完了",
    "zh-hans": "已在外部窗口模式运行",
    "zh-hant": "已在外部視窗模式執行",
    "zh-hk": "已在外部視窗模式執行",
    de: "Läuft im externen Fenstermodus",
    "es-419": "Ejecutando en modo ventana externa",
    fr: "Exécution en mode fenêtre externe",
    id: "Berjalan dalam mode jendela eksternal",
    it: "In esecuzione in modalità finestra esterna",
    "pt-br": "Executando em modo janela externa",
    th: "กำลังทำงานในโหมดหน้าต่างภายนอก",
    tr: "Harici pencere modunda çalışıyor",
    vi: "Đang chạy ở chế độ cửa sổ ngoài",
  },
  stopping: {
    ko: "Quick Boot 스냅샷 저장 중...",
    en: "Saving Quick Boot snapshot...",
    ja: "Quick Boot スナップショットを保存中...",
    "zh-hans": "正在保存 Quick Boot 快照...",
    "zh-hant": "正在儲存 Quick Boot 快照...",
    "zh-hk": "正在儲存 Quick Boot 快照...",
    de: "Quick-Boot-Snapshot wird gespeichert...",
    "es-419": "Guardando instantánea de Quick Boot...",
    fr: "Enregistrement de l'instantané Quick Boot...",
    id: "Menyimpan snapshot Quick Boot...",
    it: "Salvataggio snapshot Quick Boot...",
    "pt-br": "Salvando snapshot do Quick Boot...",
    th: "กำลังบันทึกสแนปช็อต Quick Boot...",
    tr: "Quick Boot anlık görüntüsü kaydediliyor...",
    vi: "Đang lưu snapshot Quick Boot...",
  },
};

const ERROR_CODE_MESSAGES: Record<string, { ko: string; en: string }> = {
  ERR_ACCEL_OFF: {
    ko: "하드웨어 가상화 가속(WHPX 또는 AEHD)이 꺼져 있습니다. 화면의 'AEHD 자동 설치' 또는 'WHPX 켜기'를 먼저 진행해 주세요.",
    en: "Hardware virtualization acceleration (WHPX or AEHD) is disabled. Please install AEHD or enable WHPX first.",
  },
  ERR_BOOT_CANCELLED: {
    ko: "에뮬레이터 실행이 중단되었습니다.",
    en: "Emulator startup was cancelled.",
  },
  ERR_BOOT_TIMEOUT: {
    ko: "에뮬레이터 부팅 시간 초과 (sys.boot_completed != 1)",
    en: "Emulator boot timed out (sys.boot_completed != 1).",
  },
  ERR_POWER_OFF_REQUIRED: {
    ko: "안드로이드 전원이 꺼진 상태에서만 이 작업을 실행할 수 있습니다.",
    en: "Please power off Android before performing this action.",
  },
  ERR_NO_WEBCODECS: {
    ko: "이 WebView 환경은 WebCodecs VideoDecoder를 지원하지 않습니다. 설정에서 외부 창 모드로 전환해 주세요.",
    en: "This WebView does not support WebCodecs VideoDecoder. Please switch to External Window mode in Settings.",
  },
  ERR_DECODER: {
    ko: "비디오 디코더 오류",
    en: "Video decoder error",
  },
  ERR_WS_DISCONNECTED: {
    ko: "화면 스트림 WebSocket 연결이 끊어졌습니다.",
    en: "Display stream WebSocket connection was lost.",
  },
};

export function localizeBootStage(
  stage: string,
  locale: LocaleCode,
  fallback?: string
): string {
  const entry = BOOT_STAGE_MESSAGES[stage as BootStage];
  if (!entry) return fallback || stage;
  return entry[locale] ?? entry.en;
}

export function localizeBackendMessage(
  raw: string | null | undefined,
  locale: LocaleCode
): string | null {
  if (!raw) return null;
  const match = raw.match(/^\[(ERR_[A-Z0-9_]+)\]\s*(.*)$/s);
  if (!match) return raw;
  const [, code, detail] = match;
  const entry = ERROR_CODE_MESSAGES[code];
  if (!entry) return detail || raw;
  const base = locale === "ko" ? entry.ko : entry.en;
  if (code === "ERR_DECODER" && detail) {
    return `${base}: ${detail}`;
  }
  return base;
}
