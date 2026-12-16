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

/**
 * Tenta ler código usando ML Kit (APK Capacitor) ou fallback de câmera Web.
 */
export async function scanWithCamera({ onCode, onStatus, videoEl, modalEl }) {
  const mlkit = window.Capacitor?.Plugins?.BarcodeScanner;
  if (mlkit) {
    try {
      const perm = await mlkit.requestPermissions();
      if (perm.camera !== 'granted' && perm.camera !== 'limited') {
        throw new Error('Permissão de câmera negada.');
      }
      const { barcodes } = await mlkit.scan();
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

    const desiredFormats = [
      'qr_code',
      'ean_13',
      'ean_8',
      'code_128',
      'code_39',
      'code_93',
      'upc_a',
      'upc_e',
      'itf',
      'data_matrix',
    ];
    let formats = desiredFormats;
    if (typeof window.BarcodeDetector.getSupportedFormats === 'function') {
      const supported = await window.BarcodeDetector.getSupportedFormats();
      const filtered = desiredFormats.filter((f) => supported.includes(f));
      if (filtered.length > 0) formats = filtered;
    }

    const detector = new window.BarcodeDetector({ formats });
    onStatus?.('Aponte a câmera para o código de barras ou QR Code');

    const loop = async () => {
      if (stopped) return;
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
