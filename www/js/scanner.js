let audioCtx = null;

/**
 * Emite um bip curto via Web Audio API para confirmar leitura.
 */
export function playBeep(isWarning = false) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!audioCtx) audioCtx = new AudioCtx();

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = isWarning ? 'sawtooth' : 'sine';
    osc.frequency.value = isWarning ? 420 : 1050;
    gain.gain.value = 0.14;

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + (isWarning ? 0.16 : 0.08));
  } catch {
    // Ignora falhas de áudio se navegador bloquear sem gesto prévio
  }
}

export async function triggerHaptic() {
  try {
    const haptics = window.Capacitor?.Plugins?.Haptics;
    if (haptics) {
      await haptics.impact({ style: 'LIGHT' });
    } else if (navigator.vibrate) {
      navigator.vibrate(40);
    }
  } catch {
    // Ignora se não suportado
  }
}

const BARCODE_FORMATS = ['ean_13', 'ean_8', 'code_128', 'code_39', 'code_93', 'upc_a', 'upc_e', 'itf'];
const QR_FORMATS = ['qr_code', 'data_matrix'];

function getFormatsForMode(mode) {
  if (mode === 'barcode') return BARCODE_FORMATS;
  if (mode === 'qr') return QR_FORMATS;
  return [...QR_FORMATS, ...BARCODE_FORMATS];
}

function getMlKitFormatsForMode(mode) {
  const map = {
    qr_code: 'QR_CODE',
    data_matrix: 'DATA_MATRIX',
    ean_13: 'EAN_13',
    ean_8: 'EAN_8',
    code_128: 'CODE_128',
    code_39: 'CODE_39',
    code_93: 'CODE_93',
    upc_a: 'UPC_A',
    upc_e: 'UPC_E',
    itf: 'ITF',
  };
  return getFormatsForMode(mode).map((f) => map[f]).filter(Boolean);
}

/**
 * Solicita permissão da câmera antecipadamente no app Android (Capacitor) ou navegador.
 */
export async function ensureCameraPermission() {
  const mlkit = window.Capacitor?.Plugins?.BarcodeScanner;
  if (mlkit) {
    try {
      const current = await mlkit.checkPermissions();
      if (current.camera === 'granted' || current.camera === 'limited') return true;
      const req = await mlkit.requestPermissions();
      if (req.camera === 'granted' || req.camera === 'limited') return true;
      if (req.camera === 'denied' && typeof mlkit.openSettings === 'function') {
        await mlkit.openSettings().catch(() => {});
      }
      return false;
    } catch {
      return false;
    }
  }
  return Boolean(navigator.mediaDevices?.getUserMedia);
}

/**
 * Tenta ler código usando ML Kit (APK Capacitor) ou fallback de câmera Web.
 */
export async function scanWithCamera({ onCode, onStatus, videoEl, modalEl, mode = 'all', getMode }) {
  const activeMode = () => (typeof getMode === 'function' ? getMode() : mode);
  const mlkit = window.Capacitor?.Plugins?.BarcodeScanner;
  if (mlkit) {
    try {
      const granted = await ensureCameraPermission();
      if (!granted) {
        throw new Error('Permissão de câmera negada. Libere a câmera nas configurações do celular.');
      }
      const currentMode = activeMode();
      const scanOptions = currentMode === 'all' ? {} : { formats: getMlKitFormatsForMode(currentMode) };
      const { barcodes } = await mlkit.scan(scanOptions);
      if (barcodes && barcodes.length > 0 && barcodes[0].rawValue) {
        onCode(barcodes[0].rawValue);
      }
      return () => {};
    } catch (err) {
      onStatus?.(err.message || 'Erro ao abrir câmera nativa.');
      return () => {};
    }
  }

  // Fallback para navegador / WebView com getUserMedia + BarcodeDetector
  if (!navigator.mediaDevices?.getUserMedia) {
    onStatus?.('Câmera indisponível neste dispositivo. Use o leitor externo ou digite o código.');
    return () => {};
  }

  modalEl.classList.remove('hidden');
  onStatus?.('Iniciando câmera...');

  let stream = null;
  let rafId = null;
  let stopped = false;

  const stop = () => {
    stopped = true;
    if (rafId) cancelAnimationFrame(rafId);
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
    modalEl.classList.add('hidden');
  };

  try {
    // Tenta sempre abrir a câmera traseira do celular primeiro
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { exact: 'environment' } },
        audio: false,
      });
    } catch (exactErr) {
      // Fallback caso esteja testando em notebook/desktop sem câmera traseira
      const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
      const rearCam = devices.find(
        (d) => d.kind === 'videoinput' && /back|rear|traseira|environment/i.test(d.label)
      );
      stream = await navigator.mediaDevices.getUserMedia({
        video: rearCam ? { deviceId: { exact: rearCam.deviceId } } : { facingMode: 'environment' },
        audio: false,
      });
    }
    videoEl.srcObject = stream;
    await videoEl.play();

    if (!('BarcodeDetector' in window)) {
      onStatus?.('Navegador sem BarcodeDetector nativo. No APK Android o ML Kit lerá códigos de barras e QR Codes.');
      return stop;
    }

    const supported = typeof window.BarcodeDetector.getSupportedFormats === 'function'
      ? await window.BarcodeDetector.getSupportedFormats()
      : null;

    const createDetector = (targetMode) => {
      const desired = getFormatsForMode(targetMode);
      const filtered = supported ? desired.filter((f) => supported.includes(f)) : desired;
      return new window.BarcodeDetector({ formats: filtered.length > 0 ? filtered : desired });
    };

    let detectorMode = activeMode();
    let detector = createDetector(detectorMode);
    const statusLabel =
      detectorMode === 'barcode'
        ? 'Aponte a câmera para o Código de Barras'
        : detectorMode === 'qr'
          ? 'Aponte a câmera para o QR Code'
          : 'Aponte a câmera para o código de barras ou QR Code';
    onStatus?.(statusLabel);

    const loop = async () => {
      if (stopped) return;
      const latestMode = activeMode();
      if (latestMode !== detectorMode) {
        detectorMode = latestMode;
        detector = createDetector(detectorMode);
        onStatus?.(
          detectorMode === 'barcode'
            ? 'Modo: Código de Barras'
            : detectorMode === 'qr'
              ? 'Modo: QR Code'
              : 'Modo: Barras + QR Code'
        );
      }
      try {
        const codes = await detector.detect(videoEl);
        if (codes.length > 0 && codes[0].rawValue) {
          const code = codes[0].rawValue;
          stop();
          onCode(code);
          return;
        }
      } catch {
        // Continua tentando no próximo frame
      }
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return stop;
  } catch (err) {
    stop();
    onStatus?.(`Não foi possível abrir a câmera: ${err.message}`);
    return () => {};
  }
}
