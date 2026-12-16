# AndroidLite

Android Studio·Java·광고 없이 **Google Play Store가 내장된 초경량 Android(11 / 13)**를 LDPlayer 스타일의 단일 창으로 실행하는 오픈소스 데스크톱 에뮬레이터입니다.

## 주요 특징
- **Zero-Java / Zero-Studio 프로비저닝**: Rust 백엔드가 Google 공식 Android SDK 저장소 XML을 직접 파싱해 `platform-tools`, `emulator(QEMU)`, `google_apis_playstore;x86_64` 이미지를 자동 다운로드 (기존 PC의 Android SDK 재사용도 지원)
- **Play Store & ARM64 호환성**: 공식 Android 11(API 30) / Android 13(API 33) `google_apis_playstore` 이미지 사용 (`libndk_translation` ARM64 번역 내장)
- **단일 창 초저지연 렌더링**: `-no-window` 헤드리스 QEMU + `scrcpy-server` + WebCodecs `<canvas>` 60fps 하드웨어 디코딩 (폴백으로 외부 네이티브 창 모드 지원)
- **실질적 경량화**: WHPX/AEHD 하드웨어 가속, `-gpu host`, 비루트 자동 디블로트(`pm disable-user`), 애니메이션 제거, Quick Boot 스냅샷(2~3초 부팅), Windows Job Object 기반 고아 프로세스 완전 차단
- **편의 기능**: `.apk` 드래그 & 드롭 설치, PC↔Android 파일 공유, 스크린샷, 화면 회전, 볼륨/네비게이션 사이드바, 실시간 CPU/RAM/FPS 모니터

## 개발 및 실행

```bash
# 의존성 설치
npm install

# 개발 모드 실행 (Tauri + Vite)
npm run tauri dev

# 프로덕션 빌드 (Windows .exe / .msi 생성)
npm run tauri build

# Rust 단위 테스트
cargo test --manifest-path src-tauri/Cargo.toml
```

## 요구 사항 (Windows)
- CPU 가상화 (Intel VT-x / AMD-V) 활성화
- **Windows 하이퍼바이저 플랫폼(WHPX)** 또는 **AEHD** 드라이버 활성화
- 여유 디스크 공간 8GB 이상, 시스템 RAM 8GB 이상 권장
