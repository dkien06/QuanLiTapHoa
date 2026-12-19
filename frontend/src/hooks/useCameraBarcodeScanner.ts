import { useCallback, useEffect, useRef, useState } from 'react';
import { BrowserCodeReader, BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';

const SUPPORTED_BARCODE_FORMATS: BarcodeFormat[] = [
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.CODE_128,
  BarcodeFormat.CODE_39,
  BarcodeFormat.QR_CODE,
];

const DEFAULT_COOLDOWN_MS = 1800;

export interface UseCameraBarcodeScannerOptions {
  active: boolean;
  onDetected: (barcode: string) => void | Promise<void>;
  cooldownMs?: number;
}

export interface UseCameraBarcodeScannerResult {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  devices: MediaDeviceInfo[];
  selectedDeviceId: string;
  setSelectedDeviceId: (deviceId: string) => void;
  isStarting: boolean;
  isScanning: boolean;
  errorMessage: string | null;
  torchSupported: boolean;
  torchEnabled: boolean;
  toggleTorch: () => Promise<void>;
  retry: () => void;
  stopScanner: () => void;
}

const stopStreamTracks = (stream: MediaStream | null | undefined) => {
  if (!stream) return;
  for (const track of stream.getTracks()) {
    try {
      track.stop();
    } catch {
      // Bỏ qua lỗi dừng track
    }
  }
};

const mapCameraErrorToMessage = (error: unknown): string => {
  if (typeof window !== 'undefined' && !window.isSecureContext) {
    return 'Trình duyệt chặn mở camera trên kết nối không bảo mật. Hãy chạy trên localhost hoặc bật HTTPS.';
  }

  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
    return 'Trình duyệt hiện tại không hỗ trợ truy cập camera (getUserMedia).';
  }

  const errName = error instanceof Error ? error.name : '';

  switch (errName) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
      return 'Bạn chưa cấp quyền truy cập camera. Hãy cho phép quyền camera trên thanh địa chỉ trình duyệt rồi thử lại.';
    case 'NotFoundError':
    case 'DevicesNotFoundError':
      return 'Không tìm thấy camera nào trên thiết bị. Bạn vẫn có thể dùng máy quét USB hoặc nhập mã thủ công.';
    case 'NotReadableError':
    case 'TrackStartError':
      return 'Camera đang được sử dụng bởi ứng dụng hoặc tab khác. Hãy đóng ứng dụng đó rồi nhấn Thử lại.';
    case 'OverconstrainedError':
    case 'ConstraintNotSatisfiedError':
      return 'Camera đã chọn không đáp ứng cấu hình yêu cầu. Hãy chọn thiết bị camera khác.';
    case 'AbortError':
      return 'Kết nối tới camera bị gián đoạn. Vui lòng thử lại.';
    default:
      if (error instanceof Error && error.message) {
        return `Không thể khởi động camera: ${error.message}`;
      }
      return 'Không thể khởi động camera. Vui lòng kiểm tra thiết bị và quyền trình duyệt.';
  }
};

export const useCameraBarcodeScanner = ({
  active,
  onDetected,
  cooldownMs = DEFAULT_COOLDOWN_MS,
}: UseCameraBarcodeScannerOptions): UseCameraBarcodeScannerResult => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const activeStreamRef = useRef<MediaStream | null>(null);
  const onDetectedRef = useRef(onDetected);
  const lastScannedRef = useRef<{ code: string; timestamp: number } | null>(null);
  const isProcessingRef = useRef(false);
  const sessionIdRef = useRef(0);

  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceIdState] = useState<string>('');
  const [activeDeviceId, setActiveDeviceId] = useState<string>('');
  const [isStarting, setIsStarting] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchEnabled, setTorchEnabled] = useState(false);
  const [retryCounter, setRetryCounter] = useState(0);

  useEffect(() => {
    onDetectedRef.current = onDetected;
  }, [onDetected]);

  const releaseActiveSession = useCallback(() => {
    try {
      controlsRef.current?.stop();
    } catch {
      // Bỏ qua lỗi khi controls đã dừng trước đó
    }
    controlsRef.current = null;

    stopStreamTracks(activeStreamRef.current);
    activeStreamRef.current = null;

    const videoElement = videoRef.current;
    if (videoElement && videoElement.srcObject instanceof MediaStream) {
      stopStreamTracks(videoElement.srcObject);
      videoElement.srcObject = null;
    }

    isProcessingRef.current = false;
  }, []);

  const stopScanner = useCallback(() => {
    sessionIdRef.current += 1;
    lastScannedRef.current = null;
    releaseActiveSession();
    setIsStarting(false);
    setIsScanning(false);
    setTorchSupported(false);
    setTorchEnabled(false);
  }, [releaseActiveSession]);

  const setSelectedDeviceId = useCallback((deviceId: string) => {
    setSelectedDeviceIdState(deviceId);
  }, []);

  const retry = useCallback(() => {
    setErrorMessage(null);
    setRetryCounter((prev) => prev + 1);
  }, []);

  const toggleTorch = useCallback(async () => {
    const controls = controlsRef.current;
    if (!controls?.switchTorch || !torchSupported) return;

    const nextState = !torchEnabled;
    try {
      await controls.switchTorch(nextState);
      setTorchEnabled(nextState);
    } catch {
      setTorchSupported(false);
      setTorchEnabled(false);
    }
  }, [torchEnabled, torchSupported]);

  useEffect(() => {
    if (!active) {
      sessionIdRef.current += 1;
      lastScannedRef.current = null;
      releaseActiveSession();
      return;
    }

    const currentSessionId = ++sessionIdRef.current;
    let isCancelled = false;

    const isStale = () => isCancelled || sessionIdRef.current !== currentSessionId;

    const startCamera = async () => {
      if (isStale()) return;

      releaseActiveSession();

      if (typeof window !== 'undefined' && !window.isSecureContext) {
        setIsStarting(false);
        setIsScanning(false);
        setErrorMessage(mapCameraErrorToMessage(null));
        return;
      }

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setIsStarting(false);
        setIsScanning(false);
        setErrorMessage(mapCameraErrorToMessage(null));
        return;
      }

      const videoElement = videoRef.current;
      if (!videoElement) {
        return;
      }

      setErrorMessage(null);
      setIsStarting(true);
      setIsScanning(false);
      setTorchSupported(false);
      setTorchEnabled(false);

      const constraints: MediaStreamConstraints = selectedDeviceId
        ? {
            video: {
              deviceId: { exact: selectedDeviceId },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          }
        : {
            video: {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
            audio: false,
          };

      let localStream: MediaStream | null = null;

      try {
        localStream = await navigator.mediaDevices.getUserMedia(constraints);

        // Nếu session đã bị hủy trong lúc chờ mở camera, chỉ tắt stream cục bộ này
        // để tuyệt đối không làm tắt stream của session mới hơn (React StrictMode / đổi camera)
        if (isStale()) {
          stopStreamTracks(localStream);
          return;
        }

        activeStreamRef.current = localStream;

        const hints = new Map<DecodeHintType, unknown>();
        hints.set(DecodeHintType.POSSIBLE_FORMATS, SUPPORTED_BARCODE_FORMATS);
        hints.set(DecodeHintType.TRY_HARDER, true);

        const reader = new BrowserMultiFormatReader(hints, {
          delayBetweenScanAttempts: 150,
          delayBetweenScanSuccess: 300,
        });

        const controls = await reader.decodeFromStream(
          localStream,
          videoElement,
          (result) => {
            if (isStale() || !result) return;

            const rawText = result.getText().trim();
            if (!rawText) return;

            const now = Date.now();
            const last = lastScannedRef.current;
            if (last && last.code === rawText && now - last.timestamp < cooldownMs) {
              return;
            }

            if (isProcessingRef.current) {
              return;
            }

            lastScannedRef.current = { code: rawText, timestamp: now };
            isProcessingRef.current = true;

            Promise.resolve(onDetectedRef.current(rawText))
              .catch(() => {})
              .finally(() => {
                if (!isStale()) {
                  isProcessingRef.current = false;
                }
              });
          }
        );

        if (isStale()) {
          controls.stop();
          stopStreamTracks(localStream);
          return;
        }

        controlsRef.current = controls;
        setIsStarting(false);
        setIsScanning(true);

        const videoTrack = localStream.getVideoTracks()[0];
        const trackDeviceId = videoTrack?.getSettings?.().deviceId;
        if (trackDeviceId) {
          setActiveDeviceId(trackDeviceId);
        }

        const canToggleTorch =
          typeof controls.switchTorch === 'function' &&
          BrowserCodeReader.mediaStreamIsTorchCompatible(localStream);
        setTorchSupported(canToggleTorch);
        setTorchEnabled(false);

        try {
          const availableDevices = await BrowserCodeReader.listVideoInputDevices();
          if (!isStale()) {
            setDevices(availableDevices);
          }
        } catch {
          // Không chặn luồng quét nếu liệt kê thiết bị thất bại
        }
      } catch (error: unknown) {
        stopStreamTracks(localStream);
        if (isStale()) return;

        // Nếu deviceId đã chọn trước đó không còn hợp lệ, fallback về camera mặc định
        if (selectedDeviceId) {
          setSelectedDeviceIdState('');
          return;
        }

        releaseActiveSession();
        setIsStarting(false);
        setIsScanning(false);
        setErrorMessage(mapCameraErrorToMessage(error));
      }
    };

    // Trì hoãn 1 tick để tránh React StrictMode mở song song 2 phiên getUserMedia trên cùng webcam
    const startTimer = window.setTimeout(() => {
      void startCamera();
    }, 0);

    return () => {
      isCancelled = true;
      window.clearTimeout(startTimer);
      releaseActiveSession();
    };
  }, [active, selectedDeviceId, cooldownMs, retryCounter, releaseActiveSession]);

  return {
    videoRef,
    devices,
    selectedDeviceId: selectedDeviceId || activeDeviceId,
    setSelectedDeviceId,
    isStarting: active && isStarting,
    isScanning: active && isScanning,
    errorMessage: active ? errorMessage : null,
    torchSupported: active && torchSupported,
    torchEnabled: active && torchEnabled,
    toggleTorch,
    retry,
    stopScanner,
  };
};
