export interface ResolutionPreset {
  width: number;
  height: number;
  dpi: number;
}

export interface AppSettings {
  sdkRoot: string;
  useExistingSdk: boolean;
  apiLevel: number;
  ramMb: number;
  cpuCores: number;
  resolution: ResolutionPreset;
  landscape: boolean;
  enableAudio: boolean;
  autoDebloat: boolean;
  useQuickBoot: boolean;
  renderMode: "integrated" | "native";
  maxFps: number;
  videoBitRate: number;
  onboardingCompleted: boolean;
  disabledPackages: string[];
  language?: string;
}

export interface SdkComponentsStatus {
  sdkRoot: string;
  hasEmulator: boolean;
  hasPlatformTools: boolean;
  hasAndroid30: boolean;
  hasAndroid33: boolean;
  hasScrcpyServer: boolean;
}

export interface PreflightReport {
  osName: string;
  cpuName: string;
  cpuVendor: "AMD" | "Intel" | "Unknown" | string;
  cpuLogicalCores?: number;
  cpuVirtualizationEnabled: boolean;
  whpxEnabled: boolean;
  aehdInstalled: boolean;
  aehdDriverPresent: boolean;
  acceleratorReady: boolean;
  acceleratorSummary: string;
  freeDiskGb: number;
  totalRamGb: number;
  existingSdkPath: string | null;
  existingSdkStatus: SdkComponentsStatus | null;
  currentSdkStatus: SdkComponentsStatus;
  warnings: string[];
}

export interface DownloadProgressEvent {
  step: string;
  label: string;
  downloadedBytes: number;
  totalBytes: number;
  percent: number;
  status: "downloading" | "extracting" | "done" | "error";
}

export interface BootStatusEvent {
  stage: string;
  message: string;
}

export interface StreamInfo {
  wsUrl: string;
  width: number;
  height: number;
  deviceName: string;
}

export interface EmulatorStats {
  running: boolean;
  cpuPercent: number;
  ramMb: number;
  uptimeSecs: number;
  serial: string;
}

export interface StorageItem {
  id: string;
  installed: boolean;
  sizeBytes: number;
  path: string;
}

export interface StorageSummary {
  rootPath: string;
  totalBytes: number;
  items: StorageItem[];
}

export type EmulatorLifecycle = "idle" | "booting" | "running" | "stopping" | "error";
