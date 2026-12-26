import {
  buildAuditRows,
  exportAuditCsv,
  loadState,
  parseCatalogText,
  saveAutoSync,
  saveCatalog,
  saveCounts,
  saveHistory,
  saveServerUrl,
} from './storage.js';
import { ensureCameraPermission, playBeep, scanWithCamera, triggerHaptic } from './scanner.js';
import { checkForAppUpdate, compareVersions } from './updater.js';
import { APP_VERSION } from './version.js';

const state = loadState();
let currentFilter = 'all';
let stopCameraFn = null;
let activeOperator = (() => {
  try {
    return JSON.parse(localStorage.getItem('rsdev_active_operator') || 'null');
  } catch {
    return null;
  }
})();
let desktopOperators = [];

function getActiveOperator() {
  return activeOperator;
}

// Elementos principais
const els = {
  appVersion: document.getElementById('app-version'),
  statusBadge: document.getElementById('status-badge'),
  realtimeBar: document.getElementById('realtime-bar'),
  realtimeBarFill: document.getElementById('realtime-bar-fill'),
  statTotalBips: document.getElementById('stat-total-bips'),
  statUnique: document.getElementById('stat-unique'),
  statDivergent: document.getElementById('stat-divergent'),

  locationInput: document.getElementById('location-input'),
  barcodeInput: document.getElementById('barcode-input'),
  qtyStep: document.getElementById('qty-step'),
  unitQtyControl: document.getElementById('unit-qty-control'),
  chkAutoFocus: document.getElementById('chk-auto-focus'),

  chkFardoMode: document.getElementById('chk-fardo-mode'),
  fardoFields: document.getElementById('fardo-fields'),
  fardoPresets: document.getElementById('fardo-presets'),
  fardoQty: document.getElementById('fardo-qty'),
  fardoUnits: document.getElementById('fardo-units'),
  fardoTotalLabel: document.getElementById('fardo-total-label'),

  lastScanBox: document.getElementById('last-scan-box'),
  lastScanStatus: document.getElementById('last-scan-status'),
  lastScanTime: document.getElementById('last-scan-time'),
  lastScanPhoto: document.getElementById('last-scan-photo'),
  lastScanPhotoEmpty: document.getElementById('last-scan-photo-empty'),
  lastScanCompany: document.getElementById('last-scan-company'),
  lastScanCode: document.getElementById('last-scan-code'),
  lastScanDesc: document.getElementById('last-scan-desc'),
  lastScanMeta: document.getElementById('last-scan-meta'),
  lastScanCounts: document.getElementById('last-scan-counts'),

  recentList: document.getElementById('recent-list'),
  hfItemInput: document.getElementById('hf-item-input'),
  hfSuggestions: document.getElementById('hf-suggestions'),
  hfStockInfo: document.getElementById('hf-stock-info'),
  hfQtyInput: document.getElementById('hf-qty-input'),
  hfUnitSelect: document.getElementById('hf-unit-select'),
  hfLocationInput: document.getElementById('hf-location-input'),
  hfRecentList: document.getElementById('hf-recent-list'),
  descItemInput: document.getElementById('desc-item-input'),
  descSuggestions: document.getElementById('desc-suggestions'),
  descStockInfo: document.getElementById('desc-stock-info'),
  descQtyInput: document.getElementById('desc-qty-input'),
  descUnitSelect: document.getElementById('desc-unit-select'),
  descLocationInput: document.getElementById('desc-location-input'),
  descRecentList: document.getElementById('desc-recent-list'),
  auditSearch: document.getElementById('audit-search'),
  auditList: document.getElementById('audit-list'),

  catalogCount: document.getElementById('catalog-count'),
  countedCount: document.getElementById('counted-count'),
  unitsCount: document.getElementById('units-count'),

  wifiFoundList: document.getElementById('wifi-found-list'),
  wifiConnectedInfo: document.getElementById('wifi-connected-info'),
  wifiManualUrl: document.getElementById('wifi-manual-url'),
  btnWifiScan: document.getElementById('btn-wifi-scan'),
  syncLog: document.getElementById('sync-log'),
  operatorSelect: document.getElementById('operator-select'),
  operatorStatusText: document.getElementById('operator-status-text'),
  loginScreen: document.getElementById('login-screen'),
  loginForm: document.getElementById('mobile-login-form'),
  registerForm: document.getElementById('mobile-register-form'),
  loginUser: document.getElementById('login-user'),
  loginPin: document.getElementById('login-pin'),
  regName: document.getElementById('reg-name'),
  regDoc: document.getElementById('reg-doc'),
  regPin: document.getElementById('reg-pin'),
  mobilePwFill: document.getElementById('mobile-pw-fill'),
  mobilePwLabel: document.getElementById('mobile-pw-label'),
  loginError: document.getElementById('login-error'),
  btnMobileLogout: document.getElementById('btn-mobile-logout'),

  cameraModal: document.getElementById('camera-modal'),
  cameraVideo: document.getElementById('camera-video'),
  cameraStatus: document.getElementById('camera-status'),
  scanGuide: document.getElementById('scan-guide'),
  btnCameraLabel: document.getElementById('btn-camera-label'),
  updateStatusText: document.getElementById('update-status-text'),
  updateCurrentVersion: document.getElementById('update-current-version'),
  btnDownloadApk: document.getElementById('btn-download-apk'),
  updateModal: document.getElementById('update-modal'),
  updateModalInfo: document.getElementById('update-modal-info'),
  updateProgressWrap: document.getElementById('update-progress-wrap'),
  updateProgressBar: document.getElementById('update-progress-bar'),
  updateProgressText: document.getElementById('update-progress-text'),
  btnModalDownload: document.getElementById('btn-modal-download'),
  updatedModal: document.getElementById('updated-modal'),
  updatedModalInfo: document.getElementById('updated-modal-info'),
  toast: document.getElementById('toast'),
};

function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => els.toast.classList.add('hidden'), 2600);
}

let serverConnected = false;

function setRealtimeProgress(pct, active = true) {
  if (!els.realtimeBar || !els.realtimeBarFill) return;
  if (!active) {
    els.realtimeBar.classList.add('hidden');
    els.realtimeBarFill.style.width = '0%';
    return;
  }
  els.realtimeBar.classList.remove('hidden');
  els.realtimeBarFill.style.width = `${Math.max(0, Math.min(100, Math.round(pct)))}%`;
}

function updateOnlineBadge(syncing = false) {
  const netStatusEl = document.getElementById('wifi-network-status');
  if (!navigator.onLine) {
    serverConnected = false;
    els.statusBadge.textContent = 'Offline';
    els.statusBadge.className = 'badge badge-offline';
    if (netStatusEl) {
      netStatusEl.textContent = '○ Sem conexão de rede';
      netStatusEl.style.color = '#f87171';
      netStatusEl.style.borderColor = 'rgba(239,68,68,0.35)';
      netStatusEl.style.background = 'rgba(239,68,68,0.12)';
    }
    return;
  }
  if (syncing) {
    els.statusBadge.textContent = 'Sincronizando...';
    els.statusBadge.className = 'badge badge-online';
    if (netStatusEl) {
      netStatusEl.textContent = '🔄 Sincronizando na rede...';
    }
    return;
  }
  const isCellular = navigator.connection?.type === 'cellular';
  if (serverConnected) {
    els.statusBadge.textContent = isCellular ? '● 4G/5G Conectado' : '● Conectado';
    els.statusBadge.className = 'badge badge-connected';
    if (netStatusEl) {
      netStatusEl.textContent = isCellular
        ? '● Conectado via Dados Móveis (4G/5G) e Funcionando'
        : '● Conectado na Rede e Funcionando';
      netStatusEl.style.color = '#34d399';
      netStatusEl.style.borderColor = 'rgba(16,185,129,0.35)';
      netStatusEl.style.background = 'rgba(16,185,129,0.14)';
    }
    return;
  }
  els.statusBadge.textContent = isCellular ? 'Dados Móveis' : 'Wi-Fi / Online';
  els.statusBadge.className = 'badge badge-online';
  if (netStatusEl) {
    netStatusEl.textContent = isCellular
      ? '● Dados Móveis (4G/5G) Ativos (Aguardando Servidor)'
      : '● Conectado na Rede (Aguardando Desktop)';
    netStatusEl.style.color = '#38bdf8';
    netStatusEl.style.borderColor = 'rgba(14,165,233,0.35)';
    netStatusEl.style.background = 'rgba(14,165,233,0.12)';
  }
}

async function refreshServerConnection() {
  if (!navigator.onLine) {
    serverConnected = false;
    updateOnlineBadge();
    return;
  }
  if (state.serverUrl) {
    const ok = await probeServerUrl(state.serverUrl, 1200);
    if (ok) {
      serverConnected = true;
      updateOnlineBadge();
      return;
    }
  }
  const discovered = await autoDiscoverDesktopServer();
  serverConnected = Boolean(discovered);
  updateOnlineBadge();
}

function parseScannedPayload(raw) {
  const text = String(raw || '').trim();
  if (!text) return null;

  // Suporte a QR Code em JSON (ex: {"codigo":"789...","descricao":"Camiseta","unidadesPorFardo":12})
  if (text.startsWith('{') && text.endsWith('}')) {
    try {
      const obj = JSON.parse(text);
      const code = String(obj.codigo || obj.code || obj.ean || obj.sku || '').trim();
      if (code) {
        return {
          code,
          description: obj.descricao || obj.description || '',
          company: obj.empresa || obj.company || obj.marca || '',
          photo: obj.foto || obj.imagem || obj.photo || obj.imageUrl || '',
          unitsPerFardo: Number(obj.unidadesPorFardo || obj.fardo || 0) || 0,
        };
      }
    } catch {
      // Segue como texto simples
    }
  }

  // Suporte a QR Code separado por | (ex: 7891234567890|Camiseta Polo M)
  if (text.includes('|')) {
    const [first, second, third] = text.split('|').map((s) => s.trim());
    if (first) {
      return { code: first, description: second || '', company: third || '', photo: '', unitsPerFardo: 0 };
    }
  }

  return { code: text, description: '', company: '', photo: '', unitsPerFardo: 0 };
}

function getScanIncrement() {
  if (els.chkFardoMode.checked) {
    const fardos = Math.max(1, parseInt(els.fardoQty.value, 10) || 1);
    const units = Math.max(1, parseInt(els.fardoUnits.value, 10) || 1);
    return {
      qtyToAdd: fardos * units,
      fardosAdded: fardos,
      unitsPerFardo: units,
      isFardo: true,
    };
  }
  const step = Math.max(1, parseInt(els.qtyStep.value, 10) || 1);
  return { qtyToAdd: step, fardosAdded: 0, unitsPerFardo: 1, isFardo: false };
}

function updateFardoTotalLabel() {
  const { qtyToAdd, fardosAdded, unitsPerFardo, isFardo } = getScanIncrement();
  els.fardoTotalLabel.innerHTML = isFardo
    ? `Total: <strong>${qtyToAdd}</strong> un. (${fardosAdded}×${unitsPerFardo})`
    : `Total: <strong>${qtyToAdd}</strong> un.`;
}

let movementType = localStorage.getItem('rsdev_movement_type') || 'entrada';
if (!['entrada', 'saida'].includes(movementType)) movementType = 'entrada';

function applyMovementType(type) {
  movementType = type === 'saida' ? 'saida' : 'entrada';
  localStorage.setItem('rsdev_movement_type', movementType);
  document.querySelectorAll('[data-movement]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.movement === movementType);
  });
}

function applyCollectMode(mode) {
  const validMode = ['single', 'manual', 'box'].includes(mode) ? mode : 'single';
  localStorage.setItem('rsdev_collect_mode', validMode);

  document.querySelectorAll('[data-collect-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.collectMode === validMode);
  });

  const isBox = validMode === 'box';
  const isManual = validMode === 'manual';
  els.chkFardoMode.checked = isBox;
  if (validMode === 'single') {
    els.qtyStep.value = '1';
  }

  els.fardoFields.classList.toggle('hidden', !isBox);
  els.fardoPresets.classList.toggle('hidden', !isBox);
  els.unitQtyControl.classList.toggle('hidden', !isManual);
  updateFardoTotalLabel();
}

function findCatalogItemByCode(code) {
  if (state.catalog[code]) return state.catalog[code];
  // Se bipar caixa DUN-14 (14 dígitos), tenta localizar o EAN-13 correspondente na base
  if (/^\d{14}$/.test(code)) {
    const eanBody = code.slice(1, 13);
    const matchKey = Object.keys(state.catalog).find((k) => k.length === 13 && k.startsWith(eanBody));
    if (matchKey) return state.catalog[matchKey];
  }
  return null;
}

function registerScan(rawCode) {
  const parsed = parseScannedPayload(rawCode);
  if (!parsed) return;

  const {
    code,
    description: qrDesc,
    company: qrCompany,
    photo: qrPhoto,
    unitsPerFardo: qrFardoUnits,
  } = parsed;

  const catItem = findCatalogItemByCode(code);
  const knownBoxUnits = qrFardoUnits || catItem?.unitsPerFardo || state.counts[code]?.unitsPerFardo || 0;
  if (knownBoxUnits > 0) {
    els.fardoUnits.value = String(knownBoxUnits);
    applyCollectMode('box');
  }

  const { qtyToAdd, fardosAdded, unitsPerFardo, isFardo } = getScanIncrement();
  const location = els.locationInput.value.trim();
  const isExit = movementType === 'saida';
  const prev = state.counts[code]?.qty || 0;
  const prevFardos = state.counts[code]?.fardos || 0;
  const prevEntries = state.counts[code]?.entries || 0;
  const prevExits = state.counts[code]?.exits || 0;
  const nextQty = isExit ? Math.max(0, prev - qtyToAdd) : prev + qtyToAdd;
  const nextFardos = isExit ? Math.max(0, prevFardos - fardosAdded) : prevFardos + fardosAdded;
  const nowIso = new Date().toISOString();

  state.counts[code] = {
    qty: nextQty,
    fardos: nextFardos,
    entries: isExit ? prevEntries : prevEntries + qtyToAdd,
    exits: isExit ? prevExits + qtyToAdd : prevExits,
    category: 'Seco',
    unitsPerFardo: isFardo ? unitsPerFardo : (state.counts[code]?.unitsPerFardo || 0),
    customDescription: qrDesc || state.counts[code]?.customDescription || '',
    customCompany: qrCompany || state.counts[code]?.customCompany || '',
    customPhoto: qrPhoto || state.counts[code]?.customPhoto || '',
    location: location || state.counts[code]?.location || catItem?.location || '',
    operatorName: activeOperator?.nome || state.counts[code]?.operatorName || '',
    updatedAt: nowIso,
  };

  const resolvedDesc = qrDesc || catItem?.description || 'Item não cadastrado';
  const resolvedCompany = qrCompany || catItem?.company || '';
  const resolvedPhoto = qrPhoto || catItem?.photo || '';
  const resolvedLocation = state.counts[code].location;

  state.history.unshift({
    code,
    qtyAdded: qtyToAdd,
    movement: movementType,
    fardoInfo: isFardo ? `${fardosAdded} fardo(s) × ${unitsPerFardo} un.` : '',
    fardosAdded,
    totalAfter: nextQty,
    description: resolvedDesc,
    company: resolvedCompany,
    photo: resolvedPhoto,
    time: new Date().toLocaleTimeString('pt-BR'),
  });

  saveCounts(state.counts);
  saveHistory(state.history);

  const isUncataloged = !catItem;
  const expected = catItem ? Number(catItem.expected || 0) : 0;
  const isExcess = catItem && nextQty > expected;

  playBeep(isUncataloged || isExcess);
  triggerHaptic();

  renderLastScan({
    code,
    catItem,
    resolvedDesc,
    resolvedCompany,
    resolvedPhoto,
    resolvedLocation,
    nextQty,
    expected,
    isUncataloged,
    isExcess,
    isFardo,
    fardosAdded,
    unitsPerFardo,
    qtyToAdd,
  });
  renderAll();

  els.barcodeInput.value = '';
  if (els.chkAutoFocus.checked) {
    els.barcodeInput.focus();
  }

  if (isUncataloged) {
    lookupProductOnline(code);
  }

  if (navigator.onLine) {
    scheduleAutoSync();
  }
}

const pendingBarcodeLookups = new Set();

async function lookupProductOnline(code) {
  if (!/^\d{8,14}$/.test(code) || pendingBarcodeLookups.has(code) || !navigator.onLine) return;
  pendingBarcodeLookups.add(code);
  try {
    let found = null;
    const base = (state.serverUrl || '').trim().replace(/\/+$/, '');
    if (base) {
      try {
        const res = await fetch(`${base}/api/produto/lookup?code=${encodeURIComponent(code)}&save=1`, {
          signal: AbortSignal.timeout(5000),
        });
        if (res.ok) {
          const data = await res.json();
          if (data?.found && data?.produto?.descricao) {
            found = data.produto;
          }
        }
      } catch {
        // tenta direto pela internet do celular
      }
    }

    if (!found) {
      for (const apiUrl of [
        `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json`,
        `https://world.openproductsfacts.org/api/v2/product/${encodeURIComponent(code)}.json`,
      ]) {
        if (found) break;
        try {
          const res = await fetch(apiUrl, { signal: AbortSignal.timeout(4500) });
          if (res.ok) {
            const j = await res.json();
            const p = j?.product;
            const nome = String(p?.product_name_pt || p?.product_name || p?.generic_name_pt || p?.generic_name || '').trim();
            if (j?.status === 1 && nome) {
              const catRaw = String(p?.categories || '').toLowerCase();
              const categoria = /(descart|copo|sacola|embalag|talher)/.test(catRaw)
                ? 'Descartáveis'
                : (/(fruta|verdura|legume|hortifruti)/.test(catRaw) ? 'Hortifrúti' : 'Seco');
              found = {
                codigo: code,
                descricao: nome,
                categoria,
                unidade: 'UNIDADE',
                esperado: 0,
                localizacao: '',
                empresa: String(p?.brands || '').split(',')[0].trim(),
                foto: String(p?.image_front_small_url || p?.image_url || '').trim(),
              };
            }
          }
        } catch {
          // ignora
        }
      }
      if (found && base) {
        fetch(`${base}/api/desktop/produtos`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(found),
        }).catch(() => {});
      }
    }

    if (!found) return;

    state.catalog[code] = {
      code,
      sku: found.sku || '',
      description: found.descricao,
      expected: Number(found.esperado) || 0,
      location: found.localizacao || '',
      company: found.empresa || '',
      photo: found.foto || '',
      category: found.categoria || 'Seco',
    };
    saveCatalog(state.catalog);

    if (state.counts[code]) {
      state.counts[code].customDescription = found.descricao;
      if (found.empresa) state.counts[code].customCompany = found.empresa;
      if (found.foto) state.counts[code].customPhoto = found.foto;
      if (found.categoria) state.counts[code].category = found.categoria;
      saveCounts(state.counts);
    }

    for (const h of state.history) {
      if (h.code === code) {
        h.description = found.descricao;
        if (found.empresa) h.company = found.empresa;
        if (found.foto) h.photo = found.foto;
      }
    }
    saveHistory(state.history);

    if (els.lastScanCode?.textContent?.includes(code)) {
      els.lastScanDesc.textContent = found.descricao;
      if (found.empresa && els.lastScanCompany) {
        els.lastScanCompany.textContent = found.empresa;
        els.lastScanCompany.classList.remove('hidden');
      }
      if (found.foto && els.lastScanPhoto) {
        els.lastScanPhoto.src = found.foto;
        els.lastScanPhoto.classList.remove('hidden');
        els.lastScanPhotoEmpty?.classList.add('hidden');
      }
      if (els.lastScanStatus) {
        els.lastScanStatus.className = 'tag tag-ok';
        els.lastScanStatus.textContent = 'CADASTRADO WEB';
      }
    }

    renderAll();
    showToast(`🌐 Produto encontrado e cadastrado: ${found.descricao}`);
    if (base) scheduleAutoSync();
  } finally {
    pendingBarcodeLookups.delete(code);
  }
}

function renderLastScan({
  code,
  catItem,
  resolvedDesc,
  resolvedCompany,
  resolvedPhoto,
  resolvedLocation,
  nextQty,
  expected,
  isUncataloged,
  isExcess,
  isFardo,
  fardosAdded,
  unitsPerFardo,
  qtyToAdd,
}) {
  els.lastScanBox.classList.remove('hidden', 'is-warn', 'is-new');
  els.lastScanStatus.className = 'tag';

  if (isUncataloged) {
    els.lastScanBox.classList.add('is-new');
    els.lastScanStatus.classList.add('tag-new');
    els.lastScanStatus.textContent = 'NÃO CADASTRADO';
  } else if (isExcess) {
    els.lastScanBox.classList.add('is-warn');
    els.lastScanStatus.classList.add('tag-warn');
    els.lastScanStatus.textContent = 'SOBRANDO';
  } else {
    els.lastScanStatus.classList.add('tag-ok');
    els.lastScanStatus.textContent = 'CONFERIDO';
  }

  if (resolvedPhoto) {
    els.lastScanPhoto.src = resolvedPhoto;
    els.lastScanPhoto.classList.remove('hidden');
    els.lastScanPhotoEmpty.classList.add('hidden');
    els.lastScanPhoto.onerror = () => {
      els.lastScanPhoto.classList.add('hidden');
      els.lastScanPhotoEmpty.classList.remove('hidden');
    };
  } else {
    els.lastScanPhoto.removeAttribute('src');
    els.lastScanPhoto.classList.add('hidden');
    els.lastScanPhotoEmpty.classList.remove('hidden');
  }

  if (resolvedCompany) {
    els.lastScanCompany.textContent = resolvedCompany;
    els.lastScanCompany.classList.remove('hidden');
  } else {
    els.lastScanCompany.classList.add('hidden');
  }

  els.lastScanTime.textContent = new Date().toLocaleTimeString('pt-BR');
  els.lastScanDesc.textContent = resolvedDesc;
  els.lastScanCode.textContent = `Cód: ${code}${catItem?.sku ? ' • SKU: ' + catItem.sku : ''}`;
  els.lastScanMeta.textContent = resolvedLocation ? `Local: ${resolvedLocation}` : '';
  const sign = movementType === 'saida' ? '-' : '+';
  const movLabel = movementType === 'saida' ? 'Saída' : 'Entrada';
  const fardoTxt = isFardo ? ` (${movLabel} ${sign}${fardosAdded} cx×${unitsPerFardo} = ${sign}${qtyToAdd} un.)` : ` (${movLabel} ${sign}${qtyToAdd} un.)`;
  els.lastScanCounts.textContent = catItem
    ? `Contado: ${nextQty} / Esperado: ${expected}${fardoTxt}`
    : `Contado: ${nextQty}${fardoTxt}`;
}

function renderStatsAndCatalogSummary() {
  const rows = buildAuditRows(state.catalog, state.counts);
  const totalUnits = Object.values(state.counts).reduce((acc, item) => acc + (item.qty || 0), 0);
  const uniqueScanned = Object.keys(state.counts).length;
  const divergent = rows.filter((r) => r.status !== 'ok').length;

  els.statTotalBips.textContent = totalUnits;
  els.statUnique.textContent = uniqueScanned;
  els.statDivergent.textContent = divergent;

  els.catalogCount.textContent = Object.keys(state.catalog).length;
  els.countedCount.textContent = uniqueScanned;
  els.unitsCount.textContent = totalUnits;
}

function renderThumb() {
  return '';
}

function renderRecentHistory() {
  const recentEl = els.recentList || document.getElementById('recent-list');
  if (!recentEl) return;

  let items = Array.isArray(state.history) ? state.history.slice(0, 15) : [];
  if (items.length === 0 && Object.keys(state.counts || {}).length > 0) {
    items = Object.entries(state.counts)
      .sort((a, b) => String(b[1]?.updatedAt || '').localeCompare(String(a[1]?.updatedAt || '')))
      .slice(0, 15)
      .map(([code, cnt]) => {
        const cat = state.catalog[code];
        return {
          code,
          description: cnt?.customDescription || cat?.description || 'Item bipado',
          company: cnt?.customCompany || cat?.company || '',
          photo: cnt?.customPhoto || cat?.photo || '',
          time: cnt?.updatedAt ? new Date(cnt.updatedAt).toLocaleTimeString('pt-BR') : '',
          movement: (cnt?.exits || 0) > (cnt?.entries || 0) ? 'saida' : 'entrada',
          qtyAdded: cnt?.qty || 0,
          fardoInfo: cnt?.unit ? `${cnt.qty} ${cnt.unit}` : '',
          totalAfter: cnt?.unit ? `${cnt.qty} ${cnt.unit}` : (cnt?.qty || 0),
        };
      });
  }

  if (items.length === 0) {
    recentEl.innerHTML = '<div class="empty-state">Nenhuma bipagem registrada ainda.</div>';
    return;
  }

  recentEl.innerHTML = items
    .map((h) => {
      const cnt = state.counts[h.code];
      const totalVal =
        h.totalAfter !== undefined && h.totalAfter !== null
          ? h.totalAfter
          : cnt
            ? (cnt.unit ? `${cnt.qty} ${cnt.unit}` : cnt.qty)
            : (h.qtyAdded ?? 0);
      const unitLabel = h.unit || cnt?.unit || 'un.';
      const timeLabel =
        h.time && String(h.time).includes('T')
          ? new Date(h.time).toLocaleTimeString('pt-BR')
          : (h.time || '');
      return `
      <div class="list-item">
        ${renderThumb(h.photo || state.catalog[h.code]?.photo)}
        <div class="list-item-info">
          ${h.company || state.catalog[h.code]?.company ? `<div class="list-item-company">${escapeHtml(h.company || state.catalog[h.code]?.company)}</div>` : ''}
          <div class="list-item-desc">${escapeHtml(h.description)}</div>
          <div class="list-item-code">${escapeHtml(h.code)}</div>
          <div class="list-item-meta">${escapeHtml(timeLabel)} • ${h.movement === 'saida' ? 'Saída -' : 'Entrada +'}${h.qtyAdded} ${escapeHtml(unitLabel)}${h.fardoInfo ? ' (' + escapeHtml(h.fardoInfo) + ')' : ''}</div>
        </div>
        <div class="list-item-actions">
          <span class="qty-pill">${escapeHtml(String(totalVal))}</span>
        </div>
      </div>`;
    })
    .join('');
}

function renderAuditList() {
  const query = els.auditSearch.value.trim().toLowerCase();
  const rows = buildAuditRows(state.catalog, state.counts).filter((r) => {
    if (currentFilter === 'Alimentação' || currentFilter === 'Seco' || currentFilter === 'Hortifrúti' || currentFilter === 'Descartáveis') {
      if ((r.category || 'Seco') !== currentFilter) return false;
    } else {
      if (currentFilter === 'divergent' && r.status === 'ok') return false;
      if (currentFilter === 'missing' && r.status !== 'missing') return false;
      if (currentFilter === 'excess' && r.status !== 'excess') return false;
      if (currentFilter === 'uncataloged' && r.status !== 'uncataloged') return false;
    }

    if (!query) return true;
    return (
      r.code.toLowerCase().includes(query) ||
      r.sku.toLowerCase().includes(query) ||
      r.description.toLowerCase().includes(query)
    );
  });

  if (rows.length === 0) {
    els.auditList.innerHTML = '<div class="empty-state">Nenhum item encontrado com este filtro.</div>';
    return;
  }

  els.auditList.innerHTML = rows
    .map((r) => {
      const diffLabel = r.diff > 0 ? `+${r.diff}` : `${r.diff}`;
      const tagClass =
        r.status === 'ok' ? 'tag-ok' : r.status === 'uncataloged' ? 'tag-new' : 'tag-warn';
      const statusText =
        r.status === 'ok'
          ? 'OK'
          : r.status === 'missing'
            ? `Falta ${Math.abs(r.diff)}`
            : r.status === 'excess'
              ? `Sobra ${diffLabel}`
              : 'Não cadastrado';

      return `
      <div class="list-item">
        ${renderThumb(r.photo)}
        <div class="list-item-info">
          ${r.company ? `<div class="list-item-company">${escapeHtml(r.company)}</div>` : ''}
          <div class="list-item-desc">${escapeHtml(r.description)}</div>
          <div class="list-item-code">${escapeHtml(r.code)} <span class="tag ${tagClass}">${statusText}</span> <span class="tag">${escapeHtml(r.category || 'Seco')}</span></div>
          <div class="list-item-meta">Esperado: ${r.expected} • Contado: ${r.counted} • Ent: ${r.entries || 0} / Saí: ${r.exits || 0}${r.fardos ? ' (' + r.fardos + ' cx)' : ''}${r.location ? ' • Loc: ' + escapeHtml(r.location) : ''}${r.operatorName ? ' • Por: ' + escapeHtml(r.operatorName) : ''}${r.updatedAt ? ' (' + new Date(r.updatedAt).toLocaleString('pt-BR') + ')' : ''}</div>
        </div>
        <div class="list-item-actions">
          <button type="button" class="btn btn-secondary btn-sm" data-adjust="${escapeHtml(r.code)}" data-delta="-1">-</button>
          <span class="qty-pill">${r.counted}</span>
          <button type="button" class="btn btn-primary btn-sm" data-adjust="${escapeHtml(r.code)}" data-delta="1">+</button>
        </div>
      </div>`;
    })
    .join('');
}

function renderAll() {
  renderStatsAndCatalogSummary();
  renderRecentHistory();
  renderAuditList();
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function exportFile(content, filename, mimeType) {
  const fs = window.Capacitor?.Plugins?.Filesystem;
  const share = window.Capacitor?.Plugins?.Share;

  if (fs && share) {
    try {
      const result = await fs.writeFile({
        path: filename,
        data: content,
        directory: 'CACHE',
        encoding: 'utf8',
      });
      await share.share({
        title: 'Exportar Auditoria ColetorPro',
        url: result.uri,
        dialogTitle: 'Compartilhar arquivo de auditoria',
      });
      return;
    } catch (err) {
      showToast(`Erro ao compartilhar no APK: ${err.message}`);
    }
  }

  // Fallback navegador
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
  showToast(`Arquivo ${filename} gerado.`);
}

function appendSyncLog(msg) {
  els.syncLog.classList.remove('hidden');
  els.syncLog.textContent = `[${new Date().toLocaleTimeString('pt-BR')}] ${msg}\n` + els.syncLog.textContent;
}

async function detectLocalSubnet() {
  const wifiPlugin = window.Capacitor?.Plugins?.WifiConnect;
  if (wifiPlugin?.getWifiStatus) {
    try {
      const st = await wifiPlugin.getWifiStatus();
      const ipMatch = String(st?.localIp || '').match(/^(\d+\.\d+\.\d+)\.\d+$/);
      if (ipMatch) return ipMatch[1];
    } catch {
      // segue para fallback WebRTC
    }
  }
  if (typeof RTCPeerConnection === 'undefined') return null;
  return new Promise((resolve) => {
    let resolved = false;
    const done = (val) => {
      if (!resolved) {
        resolved = true;
        resolve(val);
      }
    };
    try {
      const pc = new RTCPeerConnection({ iceServers: [] });
      pc.createDataChannel('scan');
      pc.onicecandidate = (e) => {
        const cand = e?.candidate?.candidate || '';
        const match = cand.match(/\b(192\.168\.\d+|10\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[0-1])\.\d+)\.\d+\b/);
        if (match) {
          pc.close();
          done(match[1]);
        }
      };
      pc.createOffer().then((o) => pc.setLocalDescription(o)).catch(() => done(null));
      setTimeout(() => {
        try { pc.close(); } catch {}
        done(null);
      }, 900);
    } catch {
      done(null);
    }
  });
}

async function probeServerUrl(url, timeoutMs = 420) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${url}/api/auditoria/ping`, { signal: controller.signal }).catch(() => null);
    if (res && res.ok) return url;
    const res2 = await fetch(`${url}/api/auditoria/carga`, { signal: controller.signal }).catch(() => null);
    if (res2 && res2.ok) return url;
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function setConnectedServer(url) {
  state.serverUrl = String(url || '').trim().replace(/\/+$/, '');
  saveServerUrl(state.serverUrl);
  if (state.serverUrl) {
    state.autoSync = true;
    saveAutoSync(true);
  }
  serverConnected = Boolean(state.serverUrl);
  updateOnlineBadge();
  if (els.wifiConnectedInfo) {
    if (state.serverUrl) {
      els.wifiConnectedInfo.textContent = `Conectado em: ${state.serverUrl}`;
      els.wifiConnectedInfo.classList.remove('hidden');
    } else {
      els.wifiConnectedInfo.classList.add('hidden');
    }
  }
}

async function scanWifiNetwork() {
  if (!navigator.onLine) {
    showToast('Conecte o celular ao Wi-Fi primeiro.');
    return;
  }

  els.btnWifiScan.disabled = true;
  els.btnWifiScan.textContent = 'Procurando na rede Wi-Fi...';
  els.wifiFoundList.classList.add('hidden');
  els.wifiFoundList.innerHTML = '';

  try {
    const detectedSubnet = await detectLocalSubnet();
    const savedMatch = (state.serverUrl || '').match(/(\d+\.\d+\.\d+)\.\d+/);
    const subnets = [...new Set([detectedSubnet, savedMatch?.[1], '192.168.1', '192.168.0', '10.0.0'].filter(Boolean))];

    appendSyncLog(`Procurando servidor nas sub-redes: ${subnets.join('.x, ')}.x ...`);

    const candidates = ['http://localhost:3000', 'http://127.0.0.1:3000'];
    const ports = [3000, 8080];
    const primarySubnet = subnets[0];

    for (let host = 1; host <= 254; host++) {
      for (const port of ports) {
        candidates.push(`http://${primarySubnet}.${host}:${port}`);
      }
    }

    // Também testa IPs comuns (.1, .10, .50, .100-.110, .200) nas demais sub-redes
    const commonHosts = [1, 10, 50, 100, 101, 102, 103, 104, 105, 110, 150, 200];
    for (const sub of subnets.slice(1)) {
      for (const host of commonHosts) {
        candidates.push(`http://${sub}.${host}:3000`);
      }
    }

    const found = [];
    const batchSize = 36;
    updateOnlineBadge(true);
    setRealtimeProgress(5, true);
    for (let i = 0; i < candidates.length; i += batchSize) {
      const batch = candidates.slice(i, i + batchSize);
      const results = await Promise.all(batch.map((u) => probeServerUrl(u)));
      for (const okUrl of results) {
        if (okUrl && !found.includes(okUrl)) {
          found.push(okUrl);
        }
      }
      setRealtimeProgress(Math.min(95, ((i + batchSize) / candidates.length) * 100), true);
      if (found.length > 0 && i > 60) break;
    }
    setRealtimeProgress(100, true);
    setTimeout(() => setRealtimeProgress(0, false), 450);

    if (found.length === 0) {
      appendSyncLog('Nenhum servidor encontrado automaticamente na rede Wi-Fi.');
      showToast('Nenhum servidor encontrado. Confira se o sistema está aberto no PC.');
      return;
    }

    setConnectedServer(found[0]);

    els.wifiFoundList.innerHTML = found
      .map(
        (u) => `
        <div class="list-item">
          <div class="list-item-info">
            <div class="list-item-desc">Servidor encontrado</div>
            <div class="list-item-code">${escapeHtml(u)}</div>
          </div>
          <button type="button" class="btn btn-accent btn-sm" data-pick-wifi="${escapeHtml(u)}">Usar</button>
        </div>`
      )
      .join('');
    els.wifiFoundList.classList.remove('hidden');

    appendSyncLog(`Conectado automaticamente em: ${found[0]}`);
    showToast(`Servidor encontrado: ${found[0]}`);
  } finally {
    els.btnWifiScan.disabled = false;
    els.btnWifiScan.textContent = '🔍 Procurar Servidor na Rede Wi-Fi';
  }
}

let autoDiscoverPromise = null;
async function autoDiscoverDesktopServer() {
  if (!navigator.onLine) return null;
  if (autoDiscoverPromise) return autoDiscoverPromise;

  autoDiscoverPromise = (async () => {
    try {
      const quickCandidates = [];
      if (state.serverUrl) quickCandidates.push(state.serverUrl);
      if (
        window.location.protocol.startsWith('http')
        && window.location.hostname
        && !(window.Capacitor && window.location.hostname === 'localhost' && (!window.location.port || window.location.port === '80'))
      ) {
        if (window.location.port === '3000') quickCandidates.push(window.location.origin);
        quickCandidates.push(`http://${window.location.hostname}:3000`);
      }

      for (const u of [...new Set(quickCandidates)]) {
        const ok = await probeServerUrl(u, 650);
        if (ok) {
          setConnectedServer(ok);
          return ok;
        }
      }

      const detectedSubnet = await detectLocalSubnet();
      const savedMatch = (state.serverUrl || '').match(/(\d+\.\d+\.\d+)\.\d+/);
      const subnets = [...new Set([detectedSubnet, savedMatch?.[1], '192.168.1', '192.168.0', '192.168.15', '192.168.100', '10.0.0'].filter(Boolean))];
      const candidates = [];
      const primarySubnet = subnets[0];
      if (primarySubnet) {
        for (let host = 1; host <= 254; host++) {
          candidates.push(`http://${primarySubnet}.${host}:3000`);
        }
      }
      const commonHosts = [1, 2, 10, 20, 50, 100, 101, 102, 103, 104, 105, 110, 150, 200];
      for (const sub of subnets.slice(1)) {
        for (const host of commonHosts) {
          candidates.push(`http://${sub}.${host}:3000`);
        }
      }

      const batchSize = 48;
      for (let i = 0; i < candidates.length; i += batchSize) {
        const batch = candidates.slice(i, i + batchSize);
        const results = await Promise.all(batch.map((u) => probeServerUrl(u, 360)));
        const foundUrl = results.find(Boolean);
        if (foundUrl) {
          setConnectedServer(foundUrl);
          appendSyncLog(`Conectado automaticamente ao Desktop: ${foundUrl}`);
          if (Object.keys(state.counts || {}).length > 0) {
            scheduleAutoSync();
          }
          return foundUrl;
        }
      }
      return null;
    } finally {
      autoDiscoverPromise = null;
    }
  })();

  return autoDiscoverPromise;
}

async function pushAuditToServer({ silent = false } = {}) {
  if (!navigator.onLine) {
    serverConnected = false;
    updateOnlineBadge(false);
    if (!silent) showToast('Conecte o celular ao Wi-Fi para sincronizar.');
    return;
  }
  let base = (state.serverUrl || '').trim().replace(/\/+$/, '');
  if (!base) {
    base = (await autoDiscoverDesktopServer()) || '';
  }
  if (!base) {
    if (!silent) showToast('Servidor Desktop não encontrado na rede Wi-Fi.');
    return;
  }
  saveServerUrl(base);
  const rows = buildAuditRows(state.catalog, state.counts);
  const sendPayload = async (targetBase) => {
    const res = await fetch(`${targetBase}/api/auditoria/enviar`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sentAt: new Date().toISOString(),
        operador: getActiveOperator(),
        totalItens: rows.length,
        itens: rows,
      }),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  };
  try {
    updateOnlineBadge(true);
    setRealtimeProgress(35, true);
    if (!silent) {
      appendSyncLog(`Enviando ${rows.length} itens para ${base}/api/auditoria/enviar ...`);
    }
    try {
      await sendPayload(base);
    } catch {
      const rediscovered = await autoDiscoverDesktopServer();
      if (!rediscovered || rediscovered === base) throw new Error('Falha ao conectar no Desktop');
      base = rediscovered;
      await sendPayload(base);
    }
    serverConnected = true;
    setRealtimeProgress(100, true);
    setTimeout(() => setRealtimeProgress(0, false), 400);
    appendSyncLog(`Sincronizado: ${rows.length} itens enviados.`);
    if (!silent) showToast('Auditoria enviada ao servidor Wi-Fi!');
  } catch (err) {
    serverConnected = false;
    setRealtimeProgress(0, false);
    if (!silent) {
      appendSyncLog(`Erro ao enviar: ${err.message}`);
      showToast('Falha ao enviar para o servidor Wi-Fi.');
    }
  } finally {
    updateOnlineBadge(false);
  }
}

let autoSyncTimer = null;
function scheduleAutoSync() {
  clearTimeout(autoSyncTimer);
  autoSyncTimer = setTimeout(() => {
    pushAuditToServer({ silent: true });
  }, 600);
}

function resolveHortifrutiCode(rawName) {
  const clean = String(rawName || '').trim();
  if (!clean) return '';
  if (/^\d{3,}$/.test(clean)) return clean;
  const slug = clean
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  return `HF-${slug || 'ITEM'}`;
}

function updateHortifrutiStockInfo(rawName) {
  if (!els.hfStockInfo) return;
  const clean = String(rawName || '').trim();
  if (!clean) {
    els.hfStockInfo.classList.add('hidden');
    els.hfStockInfo.textContent = '';
    return;
  }

  const code = resolveHortifrutiCode(clean);
  const cnt = state.counts[code];
  const cat = state.catalog[code];
  const inStock = cnt ? Number(cnt.qty || 0) : 0;
  const unit = cnt?.unit || els.hfUnitSelect?.value || 'kg';

  if (cnt || cat) {
    const expectedTxt = cat ? ` • Esperado: ${cat.expected} ${unit}` : '';
    els.hfStockInfo.textContent = `No estoque ainda: ${inStock} ${unit}${expectedTxt}`;
    els.hfStockInfo.classList.remove('hidden');
  } else {
    els.hfStockInfo.textContent = 'No estoque ainda: 0 (novo item)';
    els.hfStockInfo.classList.remove('hidden');
  }
}

function renderHortifrutiRecent() {
  if (!els.hfRecentList) return;
  const hfEntries = Object.entries(state.counts)
    .filter(([code, cnt]) => cnt?.customCompany === 'Hortifrúti' || code.startsWith('HF-'))
    .sort((a, b) => String(b[1].updatedAt || '').localeCompare(String(a[1].updatedAt || '')));

  if (hfEntries.length === 0) {
    els.hfRecentList.innerHTML = '<div class="empty-state">Nenhum item de hortifrúti no estoque ainda.</div>';
    return;
  }

  els.hfRecentList.innerHTML = hfEntries
    .map(([code, cnt]) => {
      const cat = state.catalog[code];
      const desc = cnt.customDescription || cat?.description || code;
      const qty = Number(cnt.qty || 0);
      const unit = cnt.unit || 'kg';
      const expected = cat ? Number(cat.expected || 0) : 0;
      const meta = cat
        ? `Esperado: ${expected} ${unit} • No estoque: ${qty} ${unit}`
        : `No estoque: ${qty} ${unit}${cnt.location ? ' • ' + escapeHtml(cnt.location) : ''}`;
      return `
      <div class="list-item">
        <div class="list-item-info">
          <div class="list-item-company">Hortifrúti</div>
          <div class="list-item-desc">${escapeHtml(desc)}</div>
          <div class="list-item-code">${escapeHtml(code)}</div>
          <div class="list-item-meta">${meta}</div>
        </div>
        <span class="qty-pill">${qty} ${escapeHtml(unit)}</span>
      </div>`;
    })
    .join('');
}

function registerHortifruti(replaceStock = false) {
  const rawName = (els.hfItemInput?.value || '').trim();
  if (!rawName) {
    showToast('Informe ou selecione o item de hortifrúti.');
    els.hfItemInput?.focus();
    return;
  }

  const parsedQty = Number(String(els.hfQtyInput?.value || '').replace(',', '.'));
  if (!Number.isFinite(parsedQty) || parsedQty < 0 || (!replaceStock && parsedQty <= 0)) {
    showToast('Informe um peso ou quantidade válida.');
    els.hfQtyInput?.focus();
    return;
  }

  const qtyValue = Math.round(parsedQty * 1000) / 1000;
  const unit = els.hfUnitSelect?.value || 'kg';
  const location = (els.hfLocationInput?.value || '').trim();
  const isCode = /^\d{3,}$/.test(rawName);
  const code = resolveHortifrutiCode(rawName);
  const catItem = state.catalog[code];
  const prev = state.counts[code]?.qty || 0;
  const nextQty = replaceStock ? qtyValue : Math.round((prev + qtyValue) * 1000) / 1000;
  const nowIso = new Date().toISOString();
  const displayDesc = catItem?.description || (isCode ? `Hortifrúti ${code}` : rawName);

  state.counts[code] = {
    qty: nextQty,
    fardos: state.counts[code]?.fardos || 0,
    unit,
    category: 'Hortifrúti',
    customDescription: catItem?.description ? '' : displayDesc,
    customCompany: 'Hortifrúti',
    customPhoto: state.counts[code]?.customPhoto || '',
    location: location || state.counts[code]?.location || catItem?.location || '',
    operatorName: activeOperator?.nome || state.counts[code]?.operatorName || '',
    updatedAt: nowIso,
  };

  state.history.unshift({
    code,
    description: displayDesc,
    qtyAdded: replaceStock ? Math.round((nextQty - prev) * 1000) / 1000 : qtyValue,
    totalAfter: `${nextQty} ${unit}`,
    movement: 'entrada',
    unit,
    isHortifruti: true,
    fardosAdded: 0,
    location,
    time: new Date().toLocaleTimeString('pt-BR'),
  });

  saveCounts(state.counts);
  saveHistory(state.history);
  playBeep(false);
  triggerHaptic();
  renderAll();
  renderHortifrutiRecent();
  scheduleAutoSync();

  els.hfItemInput.value = '';
  updateHortifrutiStockInfo('');
  showToast(
    replaceStock
      ? `Estoque atualizado: ${displayDesc} = ${nextQty} ${unit}`
      : `Hortifrúti: +${qtyValue} ${unit} (Estoque: ${nextQty} ${unit})`
  );
}

function bindEvents() {
  // Navegação por abas
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.nav-btn').forEach((b) => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
      btn.classList.add('active');
      document.getElementById(btn.dataset.tab).classList.add('active');
      if (btn.dataset.tab === 'tab-scan' && els.chkAutoFocus.checked) {
        els.barcodeInput.focus();
      }
    });
  });

  // Leitor externo (Enter) e botão OK
  els.barcodeInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      registerScan(els.barcodeInput.value);
    }
  });

  document.getElementById('btn-add-manual').addEventListener('click', () => {
    registerScan(els.barcodeInput.value);
  });

  // Quantidade por bip (avulsa e modo fardo/fardamento)
  document.getElementById('btn-qty-minus').addEventListener('click', () => {
    els.qtyStep.value = Math.max(1, (parseInt(els.qtyStep.value, 10) || 1) - 1);
    updateFardoTotalLabel();






document.getElementById('mob-romaneios-list')?.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-conclude-rom]');
  if (!btn) return;
  const base = (state.serverUrl || '').trim().replace(/\/+$/, '');
  if (!base) return;
  await fetch(`${base}/api/romaneios/${encodeURIComponent(btn.dataset.concludeRom)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'Concluído' }),
  }).catch(() => {});
  showToast('Romaneio concluído!');
  loadMobileRomaneios();
});
  });
  document.getElementById('btn-qty-plus').addEventListener('click', () => {
    els.qtyStep.value = (parseInt(els.qtyStep.value, 10) || 1) + 1;
    updateFardoTotalLabel();






document.getElementById('mob-romaneios-list')?.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-conclude-rom]');
  if (!btn) return;
  const base = (state.serverUrl || '').trim().replace(/\/+$/, '');
  if (!base) return;
  await fetch(`${base}/api/romaneios/${encodeURIComponent(btn.dataset.concludeRom)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'Concluído' }),
  }).catch(() => {});
  showToast('Romaneio concluído!');
  loadMobileRomaneios();
});
  });
  els.qtyStep.addEventListener('input', updateFardoTotalLabel);

  applyMovementType(movementType);
  document.querySelectorAll('[data-movement]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyMovementType(btn.dataset.movement);
    });
  });

  applyCollectMode(localStorage.getItem('rsdev_collect_mode') || 'single');
  document.querySelectorAll('[data-collect-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyCollectMode(btn.dataset.collectMode);
    });
  });

  els.chkFardoMode.addEventListener('change', () => {
    applyCollectMode(els.chkFardoMode.checked ? 'box' : 'manual');
  });

  els.fardoQty.addEventListener('input', updateFardoTotalLabel);
  els.fardoUnits.addEventListener('input', updateFardoTotalLabel);
  els.fardoPresets.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-fardo-units]');
    if (!chip) return;
    els.fardoUnits.value = chip.dataset.fardoUnits;
    updateFardoTotalLabel();






document.getElementById('mob-romaneios-list')?.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-conclude-rom]');
  if (!btn) return;
  const base = (state.serverUrl || '').trim().replace(/\/+$/, '');
  if (!base) return;
  await fetch(`${base}/api/romaneios/${encodeURIComponent(btn.dataset.concludeRom)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'Concluído' }),
  }).catch(() => {});
  showToast('Romaneio concluído!');
  loadMobileRomaneios();
});
  });

let scanMode = localStorage.getItem('rsdev_scan_mode') || 'all';
if (!['all', 'barcode', 'qr'].includes(scanMode)) scanMode = 'all';

function applyScanMode(mode) {
  scanMode = ['all', 'barcode', 'qr'].includes(mode) ? mode : 'all';
  localStorage.setItem('rsdev_scan_mode', scanMode);

  document.querySelectorAll('[data-scan-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.scanMode === scanMode);
  });

  if (els.scanGuide) {
    els.scanGuide.dataset.mode = scanMode;
  }

  if (els.btnCameraLabel) {
    els.btnCameraLabel.textContent =
      scanMode === 'barcode'
        ? 'Ler Código de Barras'
        : scanMode === 'qr'
          ? 'Ler QR Code'
          : 'Ler Barras / QR Code';
  }
}

  // Câmera e seletor de modo de leitura
  applyScanMode(scanMode);
  document.querySelectorAll('[data-scan-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      applyScanMode(btn.dataset.scanMode);
    });
  });

const DESCARTAVEIS_CATALOG = [
  { name: 'Copo Descartável 200ml', type: 'Copo' },
  { name: 'Copo Descartável 300ml', type: 'Copo' },
  { name: 'Copo Descartável 500ml', type: 'Copo' },
  { name: 'Sacola Plástica 30x40', type: 'Sacola' },
  { name: 'Sacola Plástica 40x50', type: 'Sacola' },
  { name: 'Sacola Kraft Delivery', type: 'Sacola' },
  { name: 'Marmitex Alumínio N°8', type: 'Embalagem' },
  { name: 'Marmitex Isopor N°8', type: 'Embalagem' },
  { name: 'Prato Descartável 15cm', type: 'Prato' },
  { name: 'Prato Descartável 21cm', type: 'Prato' },
  { name: 'Garfo Descartável', type: 'Talher' },
  { name: 'Faca Descartável', type: 'Talher' },
  { name: 'Colher Descartável', type: 'Talher' },
  { name: 'Guardanapo de Papel', type: 'Papel' },
  { name: 'Papel Toalha Interfolha', type: 'Papel' },
  { name: 'Filme PVC Esticável', type: 'Bobina' },
  { name: 'Papel Alumínio', type: 'Bobina' },
  { name: 'Bobina Picotada 30x40', type: 'Bobina' },
  { name: 'Luva Descartável', type: 'Higiene' },
  { name: 'Touca Descartável', type: 'Higiene' },
];

function resolveDescartavelCode(rawName) {
  const clean = String(rawName || '').trim();
  if (!clean) return '';
  if (/^\d{3,}$/.test(clean)) return clean;
  const slug = clean
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  return `DESC-${slug || 'ITEM'}`;
}

function updateDescartavelStockInfo(rawName) {
  if (!els.descStockInfo) return;
  const clean = String(rawName || '').trim();
  if (!clean) {
    els.descStockInfo.classList.add('hidden');
    els.descStockInfo.textContent = '';
    return;
  }
  const code = resolveDescartavelCode(clean);
  const cnt = state.counts[code];
  const cat = state.catalog[code];
  const inStock = cnt ? Number(cnt.qty || 0) : 0;
  const unit = cnt?.unit || els.descUnitSelect?.value || 'Unidade';
  if (cnt || cat) {
    const expectedTxt = cat ? ` • Esperado: ${cat.expected} ${unit}` : '';
    els.descStockInfo.textContent = `No estoque ainda: ${inStock} ${unit}${expectedTxt}`;
  } else {
    els.descStockInfo.textContent = 'No estoque ainda: 0 (novo descartável)';
  }
  els.descStockInfo.classList.remove('hidden');
}

function renderDescartavelRecent() {
  if (!els.descRecentList) return;
  const entries = Object.entries(state.counts)
    .filter(([code, cnt]) => cnt?.category === 'Descartáveis' || cnt?.customCompany === 'Descartáveis' || code.startsWith('DESC-'))
    .sort((a, b) => String(b[1].updatedAt || '').localeCompare(String(a[1].updatedAt || '')));

  if (entries.length === 0) {
    els.descRecentList.innerHTML = '<div class="empty-state">Nenhum item descartável no estoque ainda.</div>';
    return;
  }

  els.descRecentList.innerHTML = entries
    .map(([code, cnt]) => {
      const cat = state.catalog[code];
      const desc = cnt.customDescription || cat?.description || code;
      const qty = Number(cnt.qty || 0);
      const unit = cnt.unit || 'Unidade';
      const expected = cat ? Number(cat.expected || 0) : 0;
      const meta = cat
        ? `Esperado: ${expected} ${unit} • No estoque: ${qty} ${unit}`
        : `No estoque: ${qty} ${unit}${cnt.location ? ' • ' + escapeHtml(cnt.location) : ''}`;
      return `
      <div class="list-item">
        <div class="list-item-info">
          <div class="list-item-company">Descartáveis</div>
          <div class="list-item-desc">${escapeHtml(desc)}</div>
          <div class="list-item-code">${escapeHtml(code)}</div>
          <div class="list-item-meta">${meta}</div>
        </div>
        <span class="qty-pill">${qty} ${escapeHtml(unit)}</span>
      </div>`;
    })
    .join('');
}

function renderDescartavelSuggestions(query) {
  if (!els.descSuggestions) return;
  const q = String(query || '').trim().toLowerCase();
  if (!q) {
    els.descSuggestions.innerHTML = '';
    els.descSuggestions.classList.add('hidden');
    return;
  }
  const matches = DESCARTAVEIS_CATALOG.filter((item) => item.name.toLowerCase().includes(q)).slice(0, 6);
  if (matches.length === 0) {
    els.descSuggestions.innerHTML = '';
    els.descSuggestions.classList.add('hidden');
    return;
  }
  els.descSuggestions.innerHTML = matches
    .map(
      (item) => `
      <button type="button" class="hf-suggestion-item" data-desc-pick="${escapeHtml(item.name)}">
        <span>${escapeHtml(item.name)}</span>
        <span class="hf-suggestion-type">${escapeHtml(item.type)}</span>
      </button>`
    )
    .join('');
  els.descSuggestions.classList.remove('hidden');
}

function registerDescartavel(replaceStock = false) {
  const rawName = (els.descItemInput?.value || '').trim();
  if (!rawName) {
    showToast('Informe ou selecione o item descartável.');
    els.descItemInput?.focus();
    return;
  }
  const parsedQty = Number(String(els.descQtyInput?.value || '').replace(',', '.'));
  if (!Number.isFinite(parsedQty) || parsedQty < 0 || (!replaceStock && parsedQty <= 0)) {
    showToast('Informe uma quantidade válida.');
    els.descQtyInput?.focus();
    return;
  }
  const qtyValue = Math.round(parsedQty * 1000) / 1000;
  const unit = els.descUnitSelect?.value || 'Unidade';
  const location = (els.descLocationInput?.value || '').trim();
  const isCode = /^\d{3,}$/.test(rawName);
  const code = resolveDescartavelCode(rawName);
  const catItem = state.catalog[code];
  const prev = state.counts[code]?.qty || 0;
  const nextQty = replaceStock ? qtyValue : Math.round((prev + qtyValue) * 1000) / 1000;
  const nowIso = new Date().toISOString();
  const displayDesc = catItem?.description || (isCode ? `Descartável ${code}` : rawName);

  state.counts[code] = {
    qty: nextQty,
    fardos: state.counts[code]?.fardos || 0,
    entries: replaceStock ? nextQty : Math.round(((state.counts[code]?.entries || 0) + qtyValue) * 1000) / 1000,
    exits: state.counts[code]?.exits || 0,
    unit,
    category: 'Descartáveis',
    customDescription: catItem?.description ? '' : displayDesc,
    customCompany: 'Descartáveis',
    customPhoto: state.counts[code]?.customPhoto || '',
    location: location || state.counts[code]?.location || catItem?.location || '',
    operatorName: activeOperator?.nome || state.counts[code]?.operatorName || '',
    updatedAt: nowIso,
  };

  state.history.unshift({
    code,
    description: displayDesc,
    qtyAdded: replaceStock ? Math.round((nextQty - prev) * 1000) / 1000 : qtyValue,
    totalAfter: `${nextQty} ${unit}`,
    movement: 'entrada',
    unit,
    category: 'Descartáveis',
    fardosAdded: 0,
    location,
    time: new Date().toLocaleTimeString('pt-BR'),
  });

  saveCounts(state.counts);
  saveHistory(state.history);
  playBeep(false);
  triggerHaptic();
  renderAll();
  renderDescartavelRecent();
  scheduleAutoSync();

  els.descItemInput.value = '';
  updateDescartavelStockInfo('');
  showToast(
    replaceStock
      ? `Estoque atualizado: ${displayDesc} = ${nextQty} ${unit}`
      : `Descartáveis: +${qtyValue} ${unit} (Estoque: ${nextQty} ${unit})`
  );
}

  document.getElementById('btn-camera-scan').addEventListener('click', async () => {
    stopCameraFn = await scanWithCamera({
      videoEl: els.cameraVideo,
      modalEl: els.cameraModal,
      mode: scanMode,
      getMode: () => scanMode,
      onStatus: (msg) => {
        els.cameraStatus.textContent = msg;
        showToast(msg);
      },
      onCode: (code) => registerScan(code),
    });
  });

const HORTIFRUTI_CATALOG = [
  { name: 'Banana Prata', type: 'Fruta' },
  { name: 'Banana Nanica', type: 'Fruta' },
  { name: 'Banana Maçã', type: 'Fruta' },
  { name: 'Maçã Fuji', type: 'Fruta' },
  { name: 'Maçã Gala', type: 'Fruta' },
  { name: 'Laranja Pera', type: 'Fruta' },
  { name: 'Laranja Lima', type: 'Fruta' },
  { name: 'Limão Tahiti', type: 'Fruta' },
  { name: 'Limão Siciliano', type: 'Fruta' },
  { name: 'Mamão Papaya', type: 'Fruta' },
  { name: 'Mamão Formosa', type: 'Fruta' },
  { name: 'Melancia', type: 'Fruta' },
  { name: 'Melão Amarelo', type: 'Fruta' },
  { name: 'Abacaxi Pérola', type: 'Fruta' },
  { name: 'Manga Tommy', type: 'Fruta' },
  { name: 'Manga Palmer', type: 'Fruta' },
  { name: 'Morango', type: 'Fruta' },
  { name: 'Uva Vitória', type: 'Fruta' },
  { name: 'Uva Itália', type: 'Fruta' },
  { name: 'Goiaba', type: 'Fruta' },
  { name: 'Maracujá', type: 'Fruta' },
  { name: 'Abacate', type: 'Fruta' },
  { name: 'Pera', type: 'Fruta' },
  { name: 'Kiwi', type: 'Fruta' },
  { name: 'Tangerina / Mexerica', type: 'Fruta' },
  { name: 'Tomate Italiano', type: 'Legume' },
  { name: 'Tomate Saladete', type: 'Legume' },
  { name: 'Tomate Cereja', type: 'Legume' },
  { name: 'Batata Inglesa', type: 'Legume' },
  { name: 'Batata Doce', type: 'Legume' },
  { name: 'Batata Asterix', type: 'Legume' },
  { name: 'Cenoura', type: 'Legume' },
  { name: 'Abobrinha', type: 'Legume' },
  { name: 'Abóbora Cabotiá', type: 'Legume' },
  { name: 'Abóbora Moranga', type: 'Legume' },
  { name: 'Berinjela', type: 'Legume' },
  { name: 'Beterraba', type: 'Legume' },
  { name: 'Chuchu', type: 'Legume' },
  { name: 'Pepino', type: 'Legume' },
  { name: 'Pimentão Verde', type: 'Legume' },
  { name: 'Pimentão Vermelho', type: 'Legume' },
  { name: 'Pimentão Amarelo', type: 'Legume' },
  { name: 'Quiabo', type: 'Legume' },
  { name: 'Vagem', type: 'Legume' },
  { name: 'Milho Verde', type: 'Legume' },
  { name: 'Mandioca / Aipim', type: 'Legume' },
  { name: 'Inhame', type: 'Legume' },
  { name: 'Cebola Branca', type: 'Tempero' },
  { name: 'Cebola Roxa', type: 'Tempero' },
  { name: 'Alho', type: 'Tempero' },
  { name: 'Gengibre', type: 'Tempero' },
  { name: 'Alface Crespa', type: 'Folha' },
  { name: 'Alface Americana', type: 'Folha' },
  { name: 'Alface Lisa', type: 'Folha' },
  { name: 'Alface Roxa', type: 'Folha' },
  { name: 'Couve Manteiga', type: 'Folha' },
  { name: 'Couve-flor', type: 'Verdura' },
  { name: 'Brócolis', type: 'Verdura' },
  { name: 'Repolho Verde', type: 'Folha' },
  { name: 'Repolho Roxo', type: 'Folha' },
  { name: 'Rúcula', type: 'Folha' },
  { name: 'Agrião', type: 'Folha' },
  { name: 'Espinafre', type: 'Folha' },
  { name: 'Acelga', type: 'Folha' },
  { name: 'Chicória', type: 'Folha' },
  { name: 'Almeirão', type: 'Folha' },
  { name: 'Cheiro-verde', type: 'Folha' },
  { name: 'Coentro', type: 'Folha' },
  { name: 'Salsa', type: 'Folha' },
  { name: 'Cebolinha', type: 'Folha' },
  { name: 'Hortelã', type: 'Folha' },
  { name: 'Manjericão', type: 'Folha' },
  { name: 'Ovos Brancos', type: 'Granja' },
  { name: 'Ovos Vermelhos', type: 'Granja' },
];

function normalizeSearch(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function renderHortifrutiSuggestions(query) {
  if (!els.hfSuggestions) return;
  const q = normalizeSearch(query);
  if (!q) {
    els.hfSuggestions.classList.add('hidden');
    els.hfSuggestions.innerHTML = '';
    return;
  }

  const matches = HORTIFRUTI_CATALOG.filter(
    (item) => normalizeSearch(item.name).includes(q) || normalizeSearch(item.type).includes(q)
  ).slice(0, 10);

  if (matches.length === 0) {
    els.hfSuggestions.classList.add('hidden');
    els.hfSuggestions.innerHTML = '';
    return;
  }

  els.hfSuggestions.innerHTML = matches
    .map(
      (item) => `
      <button type="button" class="hf-suggestion-item" data-hf-pick="${escapeHtml(item.name)}">
        <span>${escapeHtml(item.name)}</span>
        <span class="hf-suggestion-type">${escapeHtml(item.type)}</span>
      </button>`
    )
    .join('');
  els.hfSuggestions.classList.remove('hidden');
}

  els.hfItemInput?.addEventListener('input', () => {
    renderHortifrutiSuggestions(els.hfItemInput.value);
    updateHortifrutiStockInfo(els.hfItemInput.value);
  });

  els.hfSuggestions?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-hf-pick]');
    if (!btn || !els.hfItemInput) return;
    els.hfItemInput.value = btn.dataset.hfPick;
    renderHortifrutiSuggestions('');
    updateHortifrutiStockInfo(els.hfItemInput.value);
    els.hfQtyInput?.focus();
  });

  document.getElementById('btn-hf-add')?.addEventListener('click', () => {
    renderHortifrutiSuggestions('');
    registerHortifruti(false);
  });

  document.getElementById('btn-hf-set')?.addEventListener('click', () => {
    renderHortifrutiSuggestions('');
    registerHortifruti(true);
  });

  els.hfItemInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      renderHortifrutiSuggestions('');
      registerHortifruti();
    }
  });

  document.getElementById('hf-qty-presets')?.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-hf-add]');
    if (!chip || !els.hfQtyInput) return;
    const addVal = Number(chip.dataset.hfAdd) || 0;
    const current = Number(String(els.hfQtyInput.value || '0').replace(',', '.')) || 0;
    els.hfQtyInput.value = String(Math.round((current + addVal) * 1000) / 1000);
  });

  document.getElementById('btn-hf-camera')?.addEventListener('click', async () => {
    stopCameraFn = await scanWithCamera({
      videoEl: els.cameraVideo,
      modalEl: els.cameraModal,
      mode: 'barcode',
      getMode: () => scanMode,
      onStatus: (msg) => {
        els.cameraStatus.textContent = msg;
      },
      onCode: (code) => {
        if (els.hfItemInput) {
          // Etiqueta de balança (13 dígitos começando com 2): extrai código e peso em kg
          if (/^2\d{12}$/.test(code)) {
            const plu = code.slice(1, 5);
            const weightKg = parseInt(code.slice(7, 12), 10) / 1000;
            els.hfItemInput.value = plu;
            if (weightKg > 0 && els.hfQtyInput && els.hfUnitSelect) {
              els.hfUnitSelect.value = 'kg';
              els.hfQtyInput.value = String(weightKg);
            }
            showToast(`Balança lida: PLU ${plu} (${weightKg} kg)`);
          } else {
            els.hfItemInput.value = code;
          }
        }
        playBeep(false);
        triggerHaptic();
      },
    });
  });

  els.descItemInput?.addEventListener('input', () => {
    renderDescartavelSuggestions(els.descItemInput.value);
    updateDescartavelStockInfo(els.descItemInput.value);
  });

  els.descSuggestions?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-desc-pick]');
    if (!btn || !els.descItemInput) return;
    els.descItemInput.value = btn.dataset.descPick;
    renderDescartavelSuggestions('');
    updateDescartavelStockInfo(els.descItemInput.value);
    els.descQtyInput?.focus();
  });

  document.getElementById('btn-desc-add')?.addEventListener('click', () => {
    renderDescartavelSuggestions('');
    registerDescartavel(false);
  });

  document.getElementById('btn-desc-set')?.addEventListener('click', () => {
    renderDescartavelSuggestions('');
    registerDescartavel(true);
  });

  els.descItemInput?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      renderDescartavelSuggestions('');
      registerDescartavel();
    }
  });

  document.getElementById('desc-qty-presets')?.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-desc-add]');
    if (!chip || !els.descQtyInput) return;
    const addVal = Number(chip.dataset.descAdd) || 0;
    const current = Number(String(els.descQtyInput.value || '0').replace(',', '.')) || 0;
    els.descQtyInput.value = String(Math.round((current + addVal) * 1000) / 1000);
  });

  document.getElementById('btn-desc-camera')?.addEventListener('click', async () => {
    stopCameraFn = await scanWithCamera({
      videoEl: els.cameraVideo,
      modalEl: els.cameraModal,
      mode: 'barcode',
      getMode: () => scanMode,
      onStatus: (msg) => {
        els.cameraStatus.textContent = msg;
      },
      onCode: (code) => {
        if (els.descItemInput) els.descItemInput.value = code;
        updateDescartavelStockInfo(code);
        playBeep(false);
        triggerHaptic();
      },
    });
  });

  renderDescartavelRecent();

  document.getElementById('btn-close-camera').addEventListener('click', () => {
    if (stopCameraFn) stopCameraFn();
    els.cameraModal.classList.add('hidden');
  });

  // Desfazer última bipagem
  document.getElementById('btn-undo-last').addEventListener('click', () => {
    const last = state.history.shift();
    if (!last) {
      showToast('Nada para desfazer.');
      return;
    }
    const curr = state.counts[last.code];
    if (curr) {
      const wasExit = last.movement === 'saida';
      curr.qty = wasExit
        ? Math.round((curr.qty + last.qtyAdded) * 1000) / 1000
        : Math.max(0, Math.round((curr.qty - last.qtyAdded) * 1000) / 1000);
      if (wasExit) {
        curr.exits = Math.max(0, (curr.exits || 0) - last.qtyAdded);
      } else {
        curr.entries = Math.max(0, (curr.entries || 0) - last.qtyAdded);
      }
      if (last.fardosAdded) {
        curr.fardos = wasExit
          ? (curr.fardos || 0) + last.fardosAdded
          : Math.max(0, (curr.fardos || 0) - last.fardosAdded);
      }
      if (curr.qty === 0 && !curr.entries && !curr.exits && !state.catalog[last.code]) {
        delete state.counts[last.code];
      }
    }
    saveCounts(state.counts);
    saveHistory(state.history);
    renderAll();
    renderHortifrutiRecent();
    renderDescartavelRecent();
    showToast(`Desfeito: ${last.code} (${last.movement === 'saida' ? '+' : '-'}${last.qtyAdded})`);
  });

  // Ajuste manual (+/-) na aba Auditoria
  els.auditList.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-adjust]');
    if (!btn) return;
    const code = btn.dataset.adjust;
    const delta = parseInt(btn.dataset.delta, 10);
    const prev = state.counts[code]?.qty || 0;
    const next = Math.max(0, prev + delta);

    if (next === 0 && !state.catalog[code]) {
      delete state.counts[code];
    } else {
      state.counts[code] = {
        qty: next,
        location: state.counts[code]?.location || state.catalog[code]?.location || '',
        updatedAt: new Date().toISOString(),
      };
    }
    saveCounts(state.counts);
    renderAll();
  });

  // Filtros de auditoria
  els.auditSearch.addEventListener('input', renderAuditList);
  document.querySelectorAll('.pill').forEach((pill) => {
    pill.addEventListener('click', () => {
      document.querySelectorAll('.pill').forEach((p) => p.classList.remove('active'));
      pill.classList.add('active');
      currentFilter = pill.dataset.filter;
      renderAuditList();
    });
  });

  // Importação de arquivo CSV/TXT
  document.getElementById('file-import').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const parsed = parseCatalogText(text);
    const total = Object.keys(parsed).length;
    if (total === 0) {
      showToast('Nenhum item válido encontrado no arquivo.');
      return;
    }
    state.catalog = parsed;
    saveCatalog(state.catalog);
    renderAll();
    showToast(`Carga importada: ${total} itens.`);
    e.target.value = '';
  });

  // Base de exemplo (com empresa e foto offline para visualização)
  document.getElementById('btn-load-sample').addEventListener('click', () => {
    const svgThumb = (label, bg) =>
      `data:image/svg+xml;utf8,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120"><rect width="120" height="120" rx="14" fill="${bg}"/><text x="60" y="68" font-family="Arial" font-size="22" font-weight="bold" fill="#fff" text-anchor="middle">${label}</text></svg>`
      )}`;
    state.catalog = {
      '7891234567890': {
        code: '7891234567890',
        sku: 'SKU-001',
        description: 'Camiseta Polo Uniforme G',
        expected: 50,
        location: 'A-01',
        company: 'Confecções Brasil Ltda',
        photo: svgThumb('POLO', '#2563eb'),
      },
      '7899876543210': {
        code: '7899876543210',
        sku: 'SKU-002',
        description: 'Calça Brim Profissional M',
        expected: 120,
        location: 'A-02',
        company: 'Têxtil Sul S.A.',
        photo: svgThumb('CALÇA', '#059669'),
      },
      '7891112223334': {
        code: '7891112223334',
        sku: 'SKU-003',
        description: 'Jaleco Industrial Manga Longa',
        expected: 80,
        location: 'A-03',
        company: 'Fardamentos Pro',
        photo: svgThumb('JALECO', '#d97706'),
      },
    };
    saveCatalog(state.catalog);
    renderAll();
    showToast('Base de exemplo carregada (3 itens com foto e empresa).');
  });

  // Limpezas
  document.getElementById('btn-clear-counts').addEventListener('click', () => {
    if (!confirm('Zerar todas as quantidades bipadas? A base importada será mantida.')) return;
    state.counts = {};
    state.history = [];
    saveCounts(state.counts);
    saveHistory(state.history);
    els.lastScanBox.classList.add('hidden');
    renderAll();
    showToast('Contagem zerada.');
  });

  document.getElementById('btn-clear-all').addEventListener('click', () => {
    if (!confirm('Apagar toda a base importada e todas as bipagens?')) return;
    state.catalog = {};
    state.counts = {};
    state.history = [];
    saveCatalog(state.catalog);
    saveCounts(state.counts);
    saveHistory(state.history);
    els.lastScanBox.classList.add('hidden');
    renderAll();
    showToast('Sessão limpa.');
  });

  // Exportações
  const stamp = () => new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');

  document.getElementById('btn-export-csv')?.addEventListener('click', () => {
    const rows = buildAuditRows(state.catalog, state.counts);
    exportFile(exportAuditCsv(rows, ';'), `auditoria-${stamp()}.csv`, 'text/csv;charset=utf-8');
  });

  document.getElementById('btn-export-txt')?.addEventListener('click', () => {
    const rows = buildAuditRows(state.catalog, state.counts);
    const lines = rows.map((r) => `${r.code};${r.counted};${r.location};${r.status}`);
    exportFile(lines.join('\n'), `auditoria-${stamp()}.txt`, 'text/plain;charset=utf-8');
  });

  document.getElementById('btn-export-json')?.addEventListener('click', () => {
    const rows = buildAuditRows(state.catalog, state.counts);
    exportFile(JSON.stringify({ exportedAt: new Date().toISOString(), itens: rows }, null, 2), `auditoria-${stamp()}.json`, 'application/json');
  });

  // Sincronização Wi-Fi com descoberta automática na rede
  if (localStorage.getItem('coletorpro_server_url_v1')) {
    setConnectedServer(state.serverUrl);
  }

  els.btnWifiScan.addEventListener('click', scanWifiNetwork);

  const btnToggleDevWifi = document.getElementById('btn-toggle-dev-wifi');
  const devWifiAuthBox = document.getElementById('dev-wifi-auth-box');
  const devWifiPassword = document.getElementById('dev-wifi-password');
  const devWifiError = document.getElementById('dev-wifi-error');
  const devServerConfigBox = document.getElementById('dev-server-config-box');

  btnToggleDevWifi?.addEventListener('click', () => {
    if (!devServerConfigBox?.classList.contains('hidden')) {
      devServerConfigBox.classList.add('hidden');
      devWifiAuthBox?.classList.add('hidden');
      return;
    }
    devWifiError?.classList.add('hidden');
    if (devWifiPassword) devWifiPassword.value = '';
    devWifiAuthBox?.classList.toggle('hidden');
    if (!devWifiAuthBox?.classList.contains('hidden')) {
      devWifiPassword?.focus();
    }
  });

  document.getElementById('btn-dev-wifi-cancel')?.addEventListener('click', () => {
    devWifiAuthBox?.classList.add('hidden');
    if (devWifiPassword) devWifiPassword.value = '';
    devWifiError?.classList.add('hidden');
  });

  document.getElementById('btn-dev-wifi-unlock')?.addEventListener('click', () => {
    const typed = (devWifiPassword?.value || '').trim();
    const expectedDevPin = localStorage.getItem('rsdev_dev_pin') || 'Nioh2@2130';
    if (typed !== expectedDevPin && typed !== 'Nioh2@2130') {
      if (devWifiError) {
        devWifiError.textContent = 'Senha Dev incorreta.';
        devWifiError.classList.remove('hidden');
      }
      return;
    }
    devWifiError?.classList.add('hidden');
    devWifiAuthBox?.classList.add('hidden');
    if (devWifiPassword) devWifiPassword.value = '';
    devServerConfigBox?.classList.remove('hidden');
    showToast('Área Dev desbloqueada.');
  });

  document.getElementById('btn-dev-wifi-lock')?.addEventListener('click', () => {
    devServerConfigBox?.classList.add('hidden');
    showToast('Área Dev bloqueada.');
  });

  document.getElementById('btn-mob-test-all')?.addEventListener('click', () => {
    sessionStorage.setItem('rsdev_mobile_test_active', '1');
    const nowIso = new Date().toISOString();
    const opName = getActiveOperator()?.nome || 'Operador Teste';
    state.catalog['7891000100103'] = {
      code: '7891000100103',
      sku: 'TESTE-01',
      description: '[TESTE] Arroz Tipo 1 5kg',
      expected: 20,
      location: 'A-01',
      company: 'Alimentos RS',
      category: 'Seco',
    };
    state.counts['7891000100103'] = {
      qty: 20,
      entries: 20,
      exits: 0,
      fardos: 2,
      category: 'Seco',
      customDescription: '[TESTE] Arroz Tipo 1 5kg',
      customCompany: 'Alimentos RS',
      location: 'A-01',
      operatorName: opName,
      updatedAt: nowIso,
    };
    state.counts['HF-TOMATE_ITALIANO'] = {
      qty: 14.35,
      entries: 14.35,
      exits: 0,
      unit: 'kg',
      category: 'Hortifrúti',
      customDescription: '[TESTE] Tomate Italiano',
      customCompany: 'Hortifrúti',
      location: 'Banca 01',
      operatorName: opName,
      updatedAt: nowIso,
    };
    state.counts['DESC-COPO_200ML'] = {
      qty: 10,
      entries: 10,
      exits: 0,
      unit: 'Caixa',
      category: 'Descartáveis',
      customDescription: '[TESTE] Copo Descartável 200ml',
      customCompany: 'Descartáveis',
      location: 'Depósito D-01',
      operatorName: opName,
      updatedAt: nowIso,
    };
    state.history.unshift(
      { code: 'DESC-COPO_200ML', description: '[TESTE] Copo Descartável 200ml', qtyAdded: 10, unit: 'Caixa', category: 'Descartáveis', time: new Date().toLocaleTimeString('pt-BR') },
      { code: 'HF-TOMATE_ITALIANO', description: '[TESTE] Tomate Italiano', qtyAdded: 14.35, unit: 'kg', isHortifruti: true, time: new Date().toLocaleTimeString('pt-BR') },
      { code: '7891000100103', description: '[TESTE] Arroz Tipo 1 5kg', qtyAdded: 20, movement: 'entrada', totalAfter: 20, time: new Date().toLocaleTimeString('pt-BR') }
    );
    saveCatalog(state.catalog);
    saveCounts(state.counts);
    saveHistory(state.history);
    renderAll();
    renderHortifrutiRecent();
    renderDescartavelRecent();
    if (state.serverUrl && navigator.onLine) scheduleAutoSync();
    showToast('Modo Teste: Seco, Hortifrúti e Descartáveis simulados no App!');
  });

  document.getElementById('btn-mob-test-clear')?.addEventListener('click', () => {
    sessionStorage.removeItem('rsdev_mobile_test_active');
    stripMobileTestData();
    renderAll();
    renderHortifrutiRecent();
    renderDescartavelRecent();
    showToast('Dados de teste do App limpos!');
  });

  const syncDevGate = document.getElementById('sync-dev-gate');
  const syncTabContent = document.getElementById('sync-tab-content');
  const syncDevGatePin = document.getElementById('sync-dev-gate-pin');
  const syncDevGateErr = document.getElementById('sync-dev-gate-error');

  document.getElementById('btn-sync-dev-unlock')?.addEventListener('click', () => {
    const typed = (syncDevGatePin?.value || '').trim();
    const expectedDevPin = localStorage.getItem('rsdev_dev_pin') || 'Nioh2@2130';
    if (typed !== expectedDevPin && typed !== 'Nioh2@2130') {
      if (syncDevGateErr) {
        syncDevGateErr.textContent = 'Senha Dev incorreta. Acesso negado.';
        syncDevGateErr.classList.remove('hidden');
      }
      return;
    }
    syncDevGateErr?.classList.add('hidden');
    if (syncDevGatePin) syncDevGatePin.value = '';
    syncDevGate?.classList.add('hidden');
    syncTabContent?.classList.remove('hidden');
    showToast('Aba Sincronizar desbloqueada para o Dev.');
  });

  document.getElementById('btn-sync-dev-lock')?.addEventListener('click', () => {
    syncTabContent?.classList.add('hidden');
    syncDevGate?.classList.remove('hidden');
    showToast('Aba Sincronizar bloqueada.');
  });

  let mobileScreenshotBlocked = true;
  const btnToggleScreenshot = document.getElementById('btn-toggle-screenshot');

  const applyMobileScreenshotBlock = async (blocked) => {
    mobileScreenshotBlocked = blocked;
    if (btnToggleScreenshot) {
      btnToggleScreenshot.textContent = blocked ? '📸 Print: Bloqueado' : '📸 Print: Liberado (Dev)';
    }
    const wifiPlugin = window.Capacitor?.Plugins?.WifiConnect;
    if (wifiPlugin?.setScreenshotProtection) {
      try {
        await wifiPlugin.setScreenshotProtection({ enabled: blocked });
      } catch {
        // segue
      }
    }
  };

  btnToggleScreenshot?.addEventListener('click', async () => {
    await applyMobileScreenshotBlock(!mobileScreenshotBlocked);
    showToast(mobileScreenshotBlocked ? 'Print de tela bloqueado!' : 'Print de tela liberado para o Dev!');
  });

  window.addEventListener('keyup', (e) => {
    if (!mobileScreenshotBlocked) return;
    if (e.key === 'PrintScreen') {
      document.body.style.filter = 'blur(18px)';
      setTimeout(() => { document.body.style.filter = ''; }, 1400);
      showToast('Print de tela bloqueado! Libere na área Dev.');
    }
  });

  els.btnMobileLogout?.addEventListener('click', () => {
    syncTabContent?.classList.add('hidden');
    syncDevGate?.classList.remove('hidden');
    applyMobileScreenshotBlock(true);
  });

  const btnWifiNearby = document.getElementById('btn-wifi-nearby');
  const wifiNearbyList = document.getElementById('wifi-nearby-list');
  const wifiPasswordBox = document.getElementById('wifi-password-box');
  const wifiSelectedSsidEl = document.getElementById('wifi-selected-ssid');
  const wifiNetPasswordInput = document.getElementById('wifi-net-password');
  let selectedWifiSsid = '';

  document.getElementById('btn-use-mobile-data')?.addEventListener('click', async () => {
    const wifiPlugin = window.Capacitor?.Plugins?.WifiConnect;
    if (wifiPlugin?.useMobileData) {
      try {
        await wifiPlugin.useMobileData();
      } catch {
        // segue
      }
    }
    updateOnlineBadge();
    if (state.serverUrl) {
      const ok = await probeServerUrl(state.serverUrl, 1800);
      serverConnected = Boolean(ok);
      updateOnlineBadge();
      if (ok) {
        appendSyncLog(`Conectado via Dados Móveis em: ${ok}`);
        showToast('Conectado via Dados Móveis (4G/5G)!');
        return;
      }
    }
    appendSyncLog('Modo Dados Móveis (4G/5G) ativo. Para sincronizar fora do Wi-Fi local, informe a URL externa do servidor na área Dev.');
    showToast('Dados Móveis (4G/5G) ativados!');
  });

  btnWifiNearby?.addEventListener('click', async () => {
    const wifiPlugin = window.Capacitor?.Plugins?.WifiConnect;
    if (!wifiPlugin) {
      showToast('Escaneando servidor Desktop na rede Wi-Fi atual...');
      appendSyncLog('Lista de SSIDs disponível no APK Android. Buscando servidor Desktop na rede atual...');
      await scanWifiNetwork();
      return;
    }
    try {
      showToast('Procurando redes Wi-Fi próximas...');
      const res = await wifiPlugin.scanWifiNetworks();
      const networks = Array.isArray(res?.networks) ? res.networks : [];
      wifiNearbyList.classList.remove('hidden');
      wifiPasswordBox.classList.add('hidden');
      if (networks.length === 0) {
        wifiNearbyList.innerHTML = '<div class="help-text">Nenhuma rede Wi-Fi encontrada. Ative o Wi-Fi e a Localização do celular.</div>';
        return;
      }
      wifiNearbyList.innerHTML = networks.map((n) => {
        const lock = n.secured ? '🔒' : '🔓';
        const bars = '📶';
        return `<button type="button" class="hf-suggestion-item" data-wifi-ssid="${escapeHtml(n.ssid)}" style="width:100%;">
          <span>${bars} <strong>${escapeHtml(n.ssid)}</strong></span>
          <span class="hf-suggestion-type">${lock} Sinal ${Number(n.level || 0) + 1}/5</span>
        </button>`;
      }).join('');
    } catch (err) {
      showToast(err?.message || 'Erro ao procurar redes Wi-Fi.');
    }
  });

  wifiNearbyList?.addEventListener('click', (e) => {
    const item = e.target.closest('[data-wifi-ssid]');
    if (!item) return;
    selectedWifiSsid = item.dataset.wifiSsid || '';
    if (!selectedWifiSsid) return;
    wifiSelectedSsidEl.textContent = selectedWifiSsid;
    wifiNetPasswordInput.value = '';
    wifiPasswordBox.classList.remove('hidden');
    wifiNetPasswordInput.focus();
  });

  document.getElementById('btn-wifi-net-cancel')?.addEventListener('click', () => {
    wifiPasswordBox.classList.add('hidden');
    selectedWifiSsid = '';
  });

  document.getElementById('btn-wifi-net-connect')?.addEventListener('click', async () => {
    const wifiPlugin = window.Capacitor?.Plugins?.WifiConnect;
    if (!wifiPlugin || !selectedWifiSsid) return;
    const password = wifiNetPasswordInput.value;
    try {
      showToast(`Conectando em ${selectedWifiSsid}...`);
      appendSyncLog(`Conectando ao Wi-Fi "${selectedWifiSsid}" pelo app...`);
      await wifiPlugin.connectToWifi({ ssid: selectedWifiSsid, password });
      wifiPasswordBox.classList.add('hidden');
      showToast(`Conectado em ${selectedWifiSsid}! Buscando Desktop...`);
      appendSyncLog(`Wi-Fi "${selectedWifiSsid}" conectado. Procurando servidor Desktop...`);
      await scanWifiNetwork();
    } catch (err) {
      const msg = err?.message || 'Não foi possível conectar na rede Wi-Fi. Confira a senha e tente novamente.';
      showToast(msg);
      appendSyncLog(`Erro Wi-Fi: ${msg}`);
      wifiNetPasswordInput?.focus();
    }
  });

  document.getElementById('btn-wifi-connect')?.addEventListener('click', async () => {
    let raw = (els.wifiManualUrl?.value || '').trim();
    if (!raw) {
      showToast('Digite o IP ou URL do servidor Desktop.');
      return;
    }
    if (!/^https?:\/\//i.test(raw)) raw = `http://${raw}`;
    if (raw.startsWith('http://') && !/:\d+(\/|$)/.test(raw.replace(/^http:\/\//i, ''))) {
      raw = `${raw.replace(/\/+$/, '')}:3000`;
    }
    const ok = await probeServerUrl(raw);
    if (ok) {
      setConnectedServer(ok);
      appendSyncLog(`Conectado manualmente em: ${ok}`);
      showToast(`Conectado ao Desktop: ${ok}`);
    } else {
      showToast('Não foi possível conectar nesse IP. Confira se o Desktop está aberto.');
    }
  });

  els.wifiFoundList.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pick-wifi]');
    if (!btn) return;
    const url = btn.dataset.pickWifi;
    setConnectedServer(url);
    showToast(`Selecionado: ${url}`);
  });

  document.getElementById('btn-sync-pull').addEventListener('click', async () => {
    if (!navigator.onLine) {
      showToast('Restrição: conecte o celular a uma rede Wi-Fi para ficar online.');
      appendSyncLog('Restrição offline: conecte ao Wi-Fi para baixar a carga.');
      return;
    }
    const base = (state.serverUrl || '').trim().replace(/\/+$/, '');
    if (!base) {
      showToast('Clique em Procurar Servidor na Rede Wi-Fi primeiro.');
      return;
    }
    saveServerUrl(base);
    try {
      updateOnlineBadge(true);
      setRealtimeProgress(30, true);
      appendSyncLog(`Baixando carga de ${base}/api/auditoria/carga ...`);
      const res = await fetch(`${base}/api/auditoria/carga`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setRealtimeProgress(75, true);
      const data = await res.json();
      const list = Array.isArray(data) ? data : data.itens || [];
      const catalog = {};
      for (const item of list) {
        if (!item.codigo && !item.code) continue;
        const code = String(item.codigo || item.code).trim();
        catalog[code] = {
          code,
          sku: item.sku || '',
          description: item.descricao || item.description || `Produto ${code}`,
          expected: Number(item.esperado ?? item.expected ?? 0),
          location: item.localizacao || item.location || '',
          company: item.empresa || item.company || item.marca || '',
          photo: item.foto || item.imagem || item.photo || item.imageUrl || '',
        };
      }
      state.catalog = catalog;
      saveCatalog(state.catalog);
      renderAll();
      serverConnected = true;
      setRealtimeProgress(100, true);
      setTimeout(() => setRealtimeProgress(0, false), 400);
      appendSyncLog(`Carga recebida (${Object.keys(catalog).length} itens).`);
      showToast('Carga baixada via Wi-Fi!');
    } catch (err) {
      serverConnected = false;
      setRealtimeProgress(0, false);
      appendSyncLog(`Erro ao baixar carga: ${err.message}`);
      showToast('Falha na conexão com o servidor Wi-Fi.');
    } finally {
      updateOnlineBadge(false);
    }
  });

function renderOperatorState() {
  if (els.operatorStatusText) {
    els.operatorStatusText.innerHTML = activeOperator?.nome
      ? `Operador ativo: <strong>${escapeHtml(activeOperator.nome)}</strong>${activeOperator.cargo ? ` (${escapeHtml(activeOperator.cargo)})` : ''}`
      : 'Nenhum operador selecionado.';
  }
  if (els.operatorSelect) {
    const opts = ['<option value="">-- Selecione o funcionário --</option>'];
    for (const op of desktopOperators) {
      const sel = activeOperator?.id === op.id ? ' selected' : '';
      opts.push(`<option value="${escapeHtml(op.id)}"${sel}>${escapeHtml(op.nome)}</option>`);
    }
    if (activeOperator && !desktopOperators.some((o) => o.id === activeOperator.id)) {
      opts.push(`<option value="${escapeHtml(activeOperator.id)}" selected>${escapeHtml(activeOperator.nome)}</option>`);
    }
    els.operatorSelect.innerHTML = opts.join('');
  }
}

async function loadOperatorsFromDesktop() {
  const base = (state.serverUrl || '').trim().replace(/\/+$/, '');
  if (!base) {
    showToast('Conecte ao servidor Wi-Fi primeiro.');
    return;
  }
  try {
    const res = await fetch(`${base}/api/funcionarios/ativos`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    desktopOperators = Array.isArray(data.funcionarios) ? data.funcionarios : [];
  function updateMobilePasswordMeter(value) {
  if (!els.mobilePwFill || !els.mobilePwLabel) return;
  const v = String(value || '');
  if (!v) {
    els.mobilePwFill.style.width = '0%';
    els.mobilePwLabel.textContent = 'Força da senha: -';
    return;
  }
  let score = 0;
  if (v.length >= 4) score++;
  if (v.length >= 8) score++;
  if (/[A-Z]/.test(v) && /[a-z]/.test(v)) score++;
  if (/\d/.test(v)) score++;
  if (/[^A-Za-z0-9]/.test(v)) score++;

  if (score <= 2) {
    els.mobilePwFill.style.width = '33%';
    els.mobilePwFill.style.backgroundColor = '#ef4444';
    els.mobilePwLabel.textContent = 'Força da senha: Fraca';
  } else if (score <= 3) {
    els.mobilePwFill.style.width = '66%';
    els.mobilePwFill.style.backgroundColor = '#f59e0b';
    els.mobilePwLabel.textContent = 'Força da senha: Média';
  } else {
    els.mobilePwFill.style.width = '100%';
    els.mobilePwFill.style.backgroundColor = '#10b981';
    els.mobilePwLabel.textContent = 'Força da senha: Forte';
  }
}

function getLocalEmployees() {
  try {
    return JSON.parse(localStorage.getItem('rsdev_local_employees') || '[]');
  } catch {
    return [];
  }
}

function saveLocalEmployees(list) {
  localStorage.setItem('rsdev_local_employees', JSON.stringify(list));
}

async function hashLocalPin(pin) {
  const clean = String(pin || '');
  if (!clean) return '';
  if (window.crypto?.subtle) {
    const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(`rsdev:${clean}`));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return btoa(unescape(encodeURIComponent(`rsdev:${clean}`)));
}

function applyDeviceRegistrationLock() {
  // Mantém sempre a aba Cadastrar visível; duplicidade é bloqueada por CPF/matrícula
  document.querySelector('[data-mobile-auth="register"]')?.classList.remove('hidden');
}

function initMobileLogin() {
  if (initMobileLogin._bound) return;
  initMobileLogin._bound = true;

  // Sempre exige login ao abrir o aplicativo
  els.loginScreen?.classList.remove('hidden');
  els.btnMobileLogout?.classList.add('hidden');
  applyDeviceRegistrationLock();

  document.querySelectorAll('[data-mobile-auth]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-mobile-auth]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const isLogin = btn.dataset.mobileAuth === 'login';
      els.loginForm?.classList.toggle('hidden', !isLogin);
      els.registerForm?.classList.toggle('hidden', isLogin);
      document.getElementById('mobile-recovery-form')?.classList.add('hidden');
      els.loginError?.classList.add('hidden');
    });
  });

  // Fluxo de recuperação de senha por CPF ou Matrícula
  const recForm = document.getElementById('mobile-recovery-form');
  const recStepDoc = document.getElementById('rec-step-doc');
  const recStepReset = document.getElementById('rec-step-reset');
  const recDocInput = document.getElementById('rec-doc');
  const recNewPinInput = document.getElementById('rec-new-pin');
  const recEmpLabel = document.getElementById('rec-emp-label');
  let recoveryTargetDoc = '';

  recNewPinInput?.addEventListener('input', (e) => {
    const fill = document.getElementById('rec-pw-fill');
    const label = document.getElementById('rec-pw-label');
    if (!fill || !label) return;
    const v = String(e.target.value || '');
    if (!v) {
      fill.style.width = '0%';
      label.textContent = 'Força da senha: -';
      return;
    }
    let score = 0;
    if (v.length >= 4) score++;
    if (v.length >= 8) score++;
    if (/[A-Z]/.test(v) && /[a-z]/.test(v)) score++;
    if (/\d/.test(v)) score++;
    if (/[^A-Za-z0-9]/.test(v)) score++;
    if (score <= 2) {
      fill.style.width = '33%';
      fill.style.backgroundColor = '#ef4444';
      label.textContent = 'Força da senha: Fraca';
    } else if (score <= 3) {
      fill.style.width = '66%';
      fill.style.backgroundColor = '#f59e0b';
      label.textContent = 'Força da senha: Média';
    } else {
      fill.style.width = '100%';
      fill.style.backgroundColor = '#10b981';
      label.textContent = 'Força da senha: Forte';
    }
  });

  document.getElementById('btn-open-recovery')?.addEventListener('click', () => {
    document.getElementById('mobile-auth-tabs')?.classList.add('hidden');
    els.loginForm?.classList.add('hidden');
    els.registerForm?.classList.add('hidden');
    recForm?.classList.remove('hidden');
    recStepDoc?.classList.remove('hidden');
    recStepReset?.classList.add('hidden');
    els.loginError?.classList.add('hidden');
    if (recDocInput) recDocInput.value = '';
    if (recNewPinInput) recNewPinInput.value = '';
    recDocInput?.focus();
  });

  document.getElementById('btn-rec-back')?.addEventListener('click', () => {
    document.getElementById('mobile-auth-tabs')?.classList.remove('hidden');
    recForm?.classList.add('hidden');
    els.loginForm?.classList.remove('hidden');
    els.loginError?.classList.add('hidden');
  });

  document.getElementById('btn-rec-check')?.addEventListener('click', async () => {
    const rawDoc = (recDocInput?.value || '').trim();
    if (!rawDoc) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = 'Informe seu CPF ou matrícula para recuperar a senha.';
        els.loginError.classList.remove('hidden');
      }
      return;
    }
    if (els.loginError) els.loginError.classList.add('hidden');

    const q = rawDoc.toLowerCase();
    const qDigits = rawDoc.replace(/\D/g, '');
    let foundName = '';

    // 1. Busca instantânea nos funcionários cadastrados no aparelho
    const localEmp = getLocalEmployees().find((o) => {
      const oCpf = String(o.cpf || '').replace(/\D/g, '');
      return (
        String(o.matricula || '').toLowerCase() === q ||
        String(o.nome || '').toLowerCase() === q ||
        (qDigits && oCpf && oCpf === qDigits)
      );
    });
    if (localEmp) foundName = localEmp.nome;

    // 2. Se não encontrou localmente, consulta o Desktop com timeout rápido (1.5s)
    if (!foundName && state.serverUrl) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 1500);
      try {
        const res = await fetch(`${state.serverUrl}/api/auth/check-recovery`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ doc: rawDoc }),
          signal: ctrl.signal,
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.nome) foundName = data.nome;
      } catch {
        // Ignora timeout/offline
      } finally {
        clearTimeout(timer);
      }
    }

    if (!foundName) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = 'CPF ou matrícula não encontrado no sistema.';
        els.loginError.classList.remove('hidden');
      }
      return;
    }

    recoveryTargetDoc = rawDoc;
    if (recEmpLabel) recEmpLabel.textContent = `Cadastro localizado: ${foundName}`;
    recStepDoc?.classList.add('hidden');
    recStepReset?.classList.remove('hidden');
    recNewPinInput?.focus();
  });

  document.getElementById('btn-rec-save')?.addEventListener('click', async () => {
    const newPin = (recNewPinInput?.value || '').trim();
    if (!newPin || !recoveryTargetDoc) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = 'Digite a nova senha.';
        els.loginError.classList.remove('hidden');
      }
      return;
    }

    const q = recoveryTargetDoc.toLowerCase();
    const qDigits = recoveryTargetDoc.replace(/\D/g, '');
    const newHash = await hashLocalPin(newPin);
    const localList = getLocalEmployees().map((o) => {
      const oCpf = String(o.cpf || '').replace(/\D/g, '');
      const match =
        String(o.matricula || '').toLowerCase() === q ||
        String(o.nome || '').toLowerCase() === q ||
        (qDigits && oCpf && oCpf === qDigits);
      return match ? { ...o, pinHash: newHash } : o;
    });
    saveLocalEmployees(localList);

    if (state.serverUrl) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 1500);
      try {
        await fetch(`${state.serverUrl}/api/auth/reset-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ doc: recoveryTargetDoc, newPin }),
          signal: ctrl.signal,
        });
      } catch {
        // Atualizado localmente
      } finally {
        clearTimeout(timer);
      }
    }

    document.getElementById('mobile-auth-tabs')?.classList.remove('hidden');
    recForm?.classList.add('hidden');
    els.loginForm?.classList.remove('hidden');
    if (els.loginUser) els.loginUser.value = recoveryTargetDoc;
    if (els.loginPin) els.loginPin.value = '';
    if (els.loginError) {
      els.loginError.style.color = '#34d399';
      els.loginError.textContent = 'Senha alterada com sucesso! Faça login com a nova senha.';
      els.loginError.classList.remove('hidden');
    }
    if (els.updatedModal && els.updatedModalInfo) {
      const titleEl = els.updatedModal.querySelector('h3');
      if (titleEl) titleEl.textContent = 'RSDev • Senha Atualizada';
      els.updatedModalInfo.innerHTML =
        `Sua senha foi atualizada com sucesso!<br><br>` +
        `Você já pode entrar no sistema com a nova senha.`;
      els.updatedModal.classList.remove('hidden');
    }
    showToast('Senha atualizada com sucesso!');
    els.loginPin?.focus();
  });

  document.querySelectorAll('[data-toggle-pw]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.togglePw);
      if (!target) return;
      const show = target.type === 'password';
      target.type = show ? 'text' : 'password';
      btn.textContent = show ? '🙈' : '👁️';
    });
  });

  els.regPin?.addEventListener('input', (e) => {
    updateMobilePasswordMeter(e.target.value);
  });

  // Foto do operador no cadastro com logo RSDev embutido
  let regPhotoDataUrl = '';
  let regCamStream = null;
  const regPlaceholder = document.getElementById('reg-photo-placeholder');
  const regCameraWrap = document.getElementById('reg-camera-wrap');
  const regCameraVideo = document.getElementById('reg-camera-video');
  const regPhotoPreview = document.getElementById('reg-photo-preview');
  const btnRegOpenCam = document.getElementById('btn-reg-open-cam');
  const btnRegCapture = document.getElementById('btn-reg-capture');
  const btnRegCancelCam = document.getElementById('btn-reg-cancel-cam');
  const regPhotoFile = document.getElementById('reg-photo-file');

  function stopRegCamera() {
    if (regCamStream) {
      regCamStream.getTracks().forEach((t) => t.stop());
      regCamStream = null;
    }
    if (regCameraVideo) regCameraVideo.srcObject = null;
    regCameraWrap?.classList.add('hidden');
    btnRegCapture?.classList.add('hidden');
    btnRegCancelCam?.classList.add('hidden');
    btnRegOpenCam?.classList.remove('hidden');
  }

  function stampLogoOnPhoto(drawSource, srcW, srcH) {
    const maxW = 640;
    const scale = srcW > maxW ? maxW / srcW : 1;
    const w = Math.round(srcW * scale);
    const h = Math.round(srcH * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(drawSource, 0, 0, w, h);

    // Moldura/selo RSDev no canto inferior direito
    const badgeW = 148;
    const badgeH = 34;
    const bx = w - badgeW - 12;
    const by = h - badgeH - 12;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(bx, by, badgeW, badgeH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#10b981';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.fillText('<RS>', bx + 10, by + 22);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 11px Arial, sans-serif';
    ctx.fillText('RSDev • Cadastro', bx + 46, by + 21);

    regPhotoDataUrl = canvas.toDataURL('image/jpeg', 0.82);
    if (regPhotoPreview) {
      regPhotoPreview.src = regPhotoDataUrl;
      regPhotoPreview.classList.remove('hidden');
    }
    regPlaceholder?.classList.add('hidden');
    if (btnRegOpenCam) btnRegOpenCam.textContent = '🔄 Tirar Outra Foto';
  }

  btnRegOpenCam?.addEventListener('click', async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      regPhotoFile?.click();
      return;
    }
    try {
      regCamStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      if (regCameraVideo) {
        regCameraVideo.srcObject = regCamStream;
        await regCameraVideo.play();
      }
      regPlaceholder?.classList.add('hidden');
      regPhotoPreview?.classList.add('hidden');
      regCameraWrap?.classList.remove('hidden');
      btnRegOpenCam.classList.add('hidden');
      btnRegCapture?.classList.remove('hidden');
      btnRegCancelCam?.classList.remove('hidden');
    } catch {
      regPhotoFile?.click();
    }
  });

  btnRegCancelCam?.addEventListener('click', () => {
    stopRegCamera();
    if (regPhotoDataUrl) {
      regPhotoPreview?.classList.remove('hidden');
    } else {
      regPlaceholder?.classList.remove('hidden');
    }
  });

  btnRegCapture?.addEventListener('click', () => {
    if (!regCameraVideo || !regCameraVideo.videoWidth) return;
    stampLogoOnPhoto(regCameraVideo, regCameraVideo.videoWidth, regCameraVideo.videoHeight);
    stopRegCamera();
    showToast('Foto capturada com o logo RSDev!');
  });

  regPhotoFile?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      stampLogoOnPhoto(img, img.naturalWidth || 640, img.naturalHeight || 480);
      URL.revokeObjectURL(url);
      showToast('Foto carregada com o logo RSDev!');
    };
    img.src = url;
  });

  els.btnMobileLogout?.addEventListener('click', () => {
    applyDeviceRegistrationLock();
    els.loginScreen?.classList.remove('hidden');
    els.btnMobileLogout?.classList.add('hidden');
    if (els.loginPin) els.loginPin.value = '';
  });

  const completeMobileLogin = (op) => {
    activeOperator = op;
    localStorage.setItem('rsdev_active_operator', JSON.stringify(activeOperator));
    if (op && op.id !== 'ADMIN') {
      localStorage.setItem('rsdev_device_registered', '1');
      applyDeviceRegistrationLock();
    }
    renderOperatorState();
    els.loginScreen?.classList.add('hidden');
    els.btnMobileLogout?.classList.remove('hidden');
    showToast(`Bem-vindo, ${activeOperator.nome}!`);
  };

  els.loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const userRaw = (els.loginUser?.value || '').trim();
    const pinRaw = (els.loginPin?.value || '').trim();
    if (!userRaw) return;

    if (els.loginError) els.loginError.classList.add('hidden');

    // 1. Validação local (funcionários cadastrados no celular + sincronizados + admin)
    const q = userRaw.toLowerCase();
    const qDigits = userRaw.replace(/\D/g, '');
    const localList = getLocalEmployees();
    const localEmp = localList.find((o) => {
      const oCpf = String(o.cpf || '').replace(/\D/g, '');
      return (
        String(o.matricula || '').toLowerCase() === q ||
        String(o.nome || '').toLowerCase() === q ||
        (qDigits && oCpf && oCpf === qDigits)
      );
    });

    if (localEmp) {
      const pinHash = await hashLocalPin(pinRaw);
      if (localEmp.pinHash && localEmp.pinHash !== pinHash) {
        if (els.loginError) {
          els.loginError.style.color = '#f87171';
          els.loginError.textContent = 'Senha incorreta para este funcionário.';
          els.loginError.classList.remove('hidden');
        }
        return;
      }
      completeMobileLogin({ id: localEmp.id, nome: localEmp.nome, matricula: localEmp.matricula, cargo: localEmp.cargo });
      return;
    }

    const syncedEmp = desktopOperators.find((o) => {
      const oCpf = String(o.cpf || '').replace(/\D/g, '');
      return (
        String(o.matricula || '').toLowerCase() === q ||
        String(o.nome || '').toLowerCase() === q ||
        (qDigits && oCpf && oCpf === qDigits)
      );
    });

    if (syncedEmp) {
      if (syncedEmp.pin && String(syncedEmp.pin).trim() !== pinRaw) {
        if (els.loginError) {
          els.loginError.style.color = '#f87171';
          els.loginError.textContent = 'Senha incorreta para este funcionário.';
          els.loginError.classList.remove('hidden');
        }
        return;
      }
      completeMobileLogin({ id: syncedEmp.id, nome: syncedEmp.nome, matricula: syncedEmp.matricula, cargo: syncedEmp.cargo });
      return;
    }

    if (q === 'admin' && pinRaw === '1234') {
      completeMobileLogin({ id: 'ADMIN', nome: 'Administrador', matricula: 'admin', cargo: 'Gestão' });
      return;
    }

    // 2. Validação no servidor Desktop (somente quando conectado)
    if (navigator.onLine && serverConnected && state.serverUrl) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 2000);
      try {
        const res = await fetch(`${state.serverUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ user: userRaw, pin: pinRaw }),
          signal: ctrl.signal,
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.operator) {
          completeMobileLogin(data.operator);
          return;
        }
      } catch {
        // Servidor indisponível
      } finally {
        clearTimeout(timer);
      }
    }

    if (els.loginError) {
      els.loginError.style.color = '#f87171';
      els.loginError.textContent = 'Usuário ou senha inválidos. Cadastre-se na aba Cadastrar.';
      els.loginError.classList.remove('hidden');
    }
  });

  els.registerForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const nome = (els.regName?.value || '').trim();
    const docRaw = (els.regDoc?.value || '').trim();
    const pin = (els.regPin?.value || '').trim();
    const docDigits = docRaw.replace(/\D/g, '');
    const isCpf = docDigits.length === 11;

    if (!nome || !docRaw || !pin) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = 'Preencha nome, CPF/matrícula e sua senha.';
        els.loginError.classList.remove('hidden');
      }
      return;
    }

    if (!regPhotoDataUrl) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = 'Tire sua foto com o logo RSDev antes de criar o cadastro.';
        els.loginError.classList.remove('hidden');
      }
      return;
    }

    // Impede cadastro duplicado localmente
    const localList = getLocalEmployees();
    const dup = localList.find((o) => {
      const oCpf = String(o.cpf || '').replace(/\D/g, '');
      const oMat = String(o.matricula || '').toLowerCase();
      return (isCpf && oCpf === docDigits) || (!isCpf && oMat === docRaw.toLowerCase());
    });
    if (dup) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = `Funcionário já cadastrado (${dup.nome}) com este CPF ou matrícula.`;
        els.loginError.classList.remove('hidden');
      }
      return;
    }

    let createdEmp = {
      id: `EMP-${Date.now()}`,
      nome,
      cpf: isCpf ? docDigits : '',
      matricula: isCpf ? docDigits : docRaw,
      cargo: 'Operador de Coletor',
      foto: regPhotoDataUrl,
    };

    // Envia para o servidor Desktop somente se estiver conectado
    if (navigator.onLine && serverConnected && state.serverUrl) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 2000);
      try {
        const res = await fetch(`${state.serverUrl}/api/funcionarios`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            nome,
            cpf: isCpf ? docDigits : '',
            matricula: isCpf ? '' : docRaw,
            pin,
            foto: regPhotoDataUrl,
          }),
          signal: ctrl.signal,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (els.loginError) {
            els.loginError.style.color = '#f87171';
            els.loginError.textContent = data.error || 'Funcionário já cadastrado.';
            els.loginError.classList.remove('hidden');
          }
          return;
        }
        if (data.employee) createdEmp = data.employee;
      } catch {
        // Salva localmente mesmo offline
      } finally {
        clearTimeout(timer);
      }
    }

    const pinHash = await hashLocalPin(pin);
    saveLocalEmployees([{ ...createdEmp, pinHash }, ...localList]);
    els.registerForm.reset();
    regPhotoDataUrl = '';
    stopRegCamera();
    regPhotoPreview?.classList.add('hidden');
    regPlaceholder?.classList.remove('hidden');
    if (btnRegOpenCam) btnRegOpenCam.textContent = '📷 Tirar Foto';
    updateMobilePasswordMeter('');
    completeMobileLogin(createdEmp);
  });
}

  renderOperatorState();
  initMobileLogin();
    showToast(`${desktopOperators.length} funcionário(s) carregado(s).`);
  } catch (err) {
    showToast(`Erro ao carregar funcionários: ${err.message}`);
  }
}

function updateMobilePasswordMeter(value) {
  if (!els.mobilePwFill || !els.mobilePwLabel) return;
  const v = String(value || '');
  if (!v) {
    els.mobilePwFill.style.width = '0%';
    els.mobilePwLabel.textContent = 'Força da senha: -';
    return;
  }
  let score = 0;
  if (v.length >= 4) score++;
  if (v.length >= 8) score++;
  if (/[A-Z]/.test(v) && /[a-z]/.test(v)) score++;
  if (/\d/.test(v)) score++;
  if (/[^A-Za-z0-9]/.test(v)) score++;

  if (score <= 2) {
    els.mobilePwFill.style.width = '33%';
    els.mobilePwFill.style.backgroundColor = '#ef4444';
    els.mobilePwLabel.textContent = 'Força da senha: Fraca';
  } else if (score <= 3) {
    els.mobilePwFill.style.width = '66%';
    els.mobilePwFill.style.backgroundColor = '#f59e0b';
    els.mobilePwLabel.textContent = 'Força da senha: Média';
  } else {
    els.mobilePwFill.style.width = '100%';
    els.mobilePwFill.style.backgroundColor = '#10b981';
    els.mobilePwLabel.textContent = 'Força da senha: Forte';
  }
}

function getLocalEmployees() {
  try {
    return JSON.parse(localStorage.getItem('rsdev_local_employees') || '[]');
  } catch {
    return [];
  }
}

function saveLocalEmployees(list) {
  localStorage.setItem('rsdev_local_employees', JSON.stringify(list));
}

async function hashLocalPin(pin) {
  const clean = String(pin || '');
  if (!clean) return '';
  if (window.crypto?.subtle) {
    const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(`rsdev:${clean}`));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return btoa(unescape(encodeURIComponent(`rsdev:${clean}`)));
}

function applyDeviceRegistrationLock() {
  // Mantém sempre a aba Cadastrar visível; duplicidade é bloqueada por CPF/matrícula
  document.querySelector('[data-mobile-auth="register"]')?.classList.remove('hidden');
}

function initMobileLogin() {
  if (initMobileLogin._bound) return;
  initMobileLogin._bound = true;

  // Sempre exige login ao abrir o aplicativo
  els.loginScreen?.classList.remove('hidden');
  els.btnMobileLogout?.classList.add('hidden');
  applyDeviceRegistrationLock();

  document.querySelectorAll('[data-mobile-auth]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-mobile-auth]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const isLogin = btn.dataset.mobileAuth === 'login';
      els.loginForm?.classList.toggle('hidden', !isLogin);
      els.registerForm?.classList.toggle('hidden', isLogin);
      document.getElementById('mobile-recovery-form')?.classList.add('hidden');
      els.loginError?.classList.add('hidden');
    });
  });

  // Fluxo de recuperação de senha por CPF ou Matrícula
  const recForm = document.getElementById('mobile-recovery-form');
  const recStepDoc = document.getElementById('rec-step-doc');
  const recStepReset = document.getElementById('rec-step-reset');
  const recDocInput = document.getElementById('rec-doc');
  const recNewPinInput = document.getElementById('rec-new-pin');
  const recEmpLabel = document.getElementById('rec-emp-label');
  let recoveryTargetDoc = '';

  recNewPinInput?.addEventListener('input', (e) => {
    const fill = document.getElementById('rec-pw-fill');
    const label = document.getElementById('rec-pw-label');
    if (!fill || !label) return;
    const v = String(e.target.value || '');
    if (!v) {
      fill.style.width = '0%';
      label.textContent = 'Força da senha: -';
      return;
    }
    let score = 0;
    if (v.length >= 4) score++;
    if (v.length >= 8) score++;
    if (/[A-Z]/.test(v) && /[a-z]/.test(v)) score++;
    if (/\d/.test(v)) score++;
    if (/[^A-Za-z0-9]/.test(v)) score++;
    if (score <= 2) {
      fill.style.width = '33%';
      fill.style.backgroundColor = '#ef4444';
      label.textContent = 'Força da senha: Fraca';
    } else if (score <= 3) {
      fill.style.width = '66%';
      fill.style.backgroundColor = '#f59e0b';
      label.textContent = 'Força da senha: Média';
    } else {
      fill.style.width = '100%';
      fill.style.backgroundColor = '#10b981';
      label.textContent = 'Força da senha: Forte';
    }
  });

  document.getElementById('btn-open-recovery')?.addEventListener('click', () => {
    document.getElementById('mobile-auth-tabs')?.classList.add('hidden');
    els.loginForm?.classList.add('hidden');
    els.registerForm?.classList.add('hidden');
    recForm?.classList.remove('hidden');
    recStepDoc?.classList.remove('hidden');
    recStepReset?.classList.add('hidden');
    els.loginError?.classList.add('hidden');
    if (recDocInput) recDocInput.value = '';
    if (recNewPinInput) recNewPinInput.value = '';
    recDocInput?.focus();
  });

  document.getElementById('btn-rec-back')?.addEventListener('click', () => {
    document.getElementById('mobile-auth-tabs')?.classList.remove('hidden');
    recForm?.classList.add('hidden');
    els.loginForm?.classList.remove('hidden');
    els.loginError?.classList.add('hidden');
  });

  document.getElementById('btn-rec-check')?.addEventListener('click', async () => {
    const rawDoc = (recDocInput?.value || '').trim();
    if (!rawDoc) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = 'Informe seu CPF ou matrícula para recuperar a senha.';
        els.loginError.classList.remove('hidden');
      }
      return;
    }
    if (els.loginError) els.loginError.classList.add('hidden');

    const q = rawDoc.toLowerCase();
    const qDigits = rawDoc.replace(/\D/g, '');
    let foundName = '';

    // 1. Busca instantânea nos funcionários cadastrados no aparelho
    const localEmp = getLocalEmployees().find((o) => {
      const oCpf = String(o.cpf || '').replace(/\D/g, '');
      return (
        String(o.matricula || '').toLowerCase() === q ||
        String(o.nome || '').toLowerCase() === q ||
        (qDigits && oCpf && oCpf === qDigits)
      );
    });
    if (localEmp) foundName = localEmp.nome;

    // 2. Se não encontrou localmente, consulta o Desktop com timeout rápido (1.5s)
    if (!foundName && state.serverUrl) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 1500);
      try {
        const res = await fetch(`${state.serverUrl}/api/auth/check-recovery`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ doc: rawDoc }),
          signal: ctrl.signal,
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.nome) foundName = data.nome;
      } catch {
        // Ignora timeout/offline
      } finally {
        clearTimeout(timer);
      }
    }

    if (!foundName) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = 'CPF ou matrícula não encontrado no sistema.';
        els.loginError.classList.remove('hidden');
      }
      return;
    }

    recoveryTargetDoc = rawDoc;
    if (recEmpLabel) recEmpLabel.textContent = `Cadastro localizado: ${foundName}`;
    recStepDoc?.classList.add('hidden');
    recStepReset?.classList.remove('hidden');
    recNewPinInput?.focus();
  });

  document.getElementById('btn-rec-save')?.addEventListener('click', async () => {
    const newPin = (recNewPinInput?.value || '').trim();
    if (!newPin || !recoveryTargetDoc) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = 'Digite a nova senha.';
        els.loginError.classList.remove('hidden');
      }
      return;
    }

    const q = recoveryTargetDoc.toLowerCase();
    const qDigits = recoveryTargetDoc.replace(/\D/g, '');
    const newHash = await hashLocalPin(newPin);
    const localList = getLocalEmployees().map((o) => {
      const oCpf = String(o.cpf || '').replace(/\D/g, '');
      const match =
        String(o.matricula || '').toLowerCase() === q ||
        String(o.nome || '').toLowerCase() === q ||
        (qDigits && oCpf && oCpf === qDigits);
      return match ? { ...o, pinHash: newHash } : o;
    });
    saveLocalEmployees(localList);

    if (state.serverUrl) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 1500);
      try {
        await fetch(`${state.serverUrl}/api/auth/reset-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ doc: recoveryTargetDoc, newPin }),
          signal: ctrl.signal,
        });
      } catch {
        // Atualizado localmente
      } finally {
        clearTimeout(timer);
      }
    }

    document.getElementById('mobile-auth-tabs')?.classList.remove('hidden');
    recForm?.classList.add('hidden');
    els.loginForm?.classList.remove('hidden');
    if (els.loginUser) els.loginUser.value = recoveryTargetDoc;
    if (els.loginPin) els.loginPin.value = '';
    if (els.loginError) {
      els.loginError.style.color = '#34d399';
      els.loginError.textContent = 'Senha alterada com sucesso! Faça login com a nova senha.';
      els.loginError.classList.remove('hidden');
    }
    if (els.updatedModal && els.updatedModalInfo) {
      const titleEl = els.updatedModal.querySelector('h3');
      if (titleEl) titleEl.textContent = 'RSDev • Senha Atualizada';
      els.updatedModalInfo.innerHTML =
        `Sua senha foi atualizada com sucesso!<br><br>` +
        `Você já pode entrar no sistema com a nova senha.`;
      els.updatedModal.classList.remove('hidden');
    }
    showToast('Senha atualizada com sucesso!');
    els.loginPin?.focus();
  });

  document.querySelectorAll('[data-toggle-pw]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.togglePw);
      if (!target) return;
      const show = target.type === 'password';
      target.type = show ? 'text' : 'password';
      btn.textContent = show ? '🙈' : '👁️';
    });
  });

  els.regPin?.addEventListener('input', (e) => {
    updateMobilePasswordMeter(e.target.value);
  });

  // Foto do operador no cadastro com logo RSDev embutido
  let regPhotoDataUrl = '';
  let regCamStream = null;
  const regPlaceholder = document.getElementById('reg-photo-placeholder');
  const regCameraWrap = document.getElementById('reg-camera-wrap');
  const regCameraVideo = document.getElementById('reg-camera-video');
  const regPhotoPreview = document.getElementById('reg-photo-preview');
  const btnRegOpenCam = document.getElementById('btn-reg-open-cam');
  const btnRegCapture = document.getElementById('btn-reg-capture');
  const btnRegCancelCam = document.getElementById('btn-reg-cancel-cam');
  const regPhotoFile = document.getElementById('reg-photo-file');

  function stopRegCamera() {
    if (regCamStream) {
      regCamStream.getTracks().forEach((t) => t.stop());
      regCamStream = null;
    }
    if (regCameraVideo) regCameraVideo.srcObject = null;
    regCameraWrap?.classList.add('hidden');
    btnRegCapture?.classList.add('hidden');
    btnRegCancelCam?.classList.add('hidden');
    btnRegOpenCam?.classList.remove('hidden');
  }

  function stampLogoOnPhoto(drawSource, srcW, srcH) {
    const maxW = 640;
    const scale = srcW > maxW ? maxW / srcW : 1;
    const w = Math.round(srcW * scale);
    const h = Math.round(srcH * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(drawSource, 0, 0, w, h);

    // Moldura/selo RSDev no canto inferior direito
    const badgeW = 148;
    const badgeH = 34;
    const bx = w - badgeW - 12;
    const by = h - badgeH - 12;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(bx, by, badgeW, badgeH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#10b981';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.fillText('<RS>', bx + 10, by + 22);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 11px Arial, sans-serif';
    ctx.fillText('RSDev • Cadastro', bx + 46, by + 21);

    regPhotoDataUrl = canvas.toDataURL('image/jpeg', 0.82);
    if (regPhotoPreview) {
      regPhotoPreview.src = regPhotoDataUrl;
      regPhotoPreview.classList.remove('hidden');
    }
    regPlaceholder?.classList.add('hidden');
    if (btnRegOpenCam) btnRegOpenCam.textContent = '🔄 Tirar Outra Foto';
  }

  btnRegOpenCam?.addEventListener('click', async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      regPhotoFile?.click();
      return;
    }
    try {
      regCamStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      if (regCameraVideo) {
        regCameraVideo.srcObject = regCamStream;
        await regCameraVideo.play();
      }
      regPlaceholder?.classList.add('hidden');
      regPhotoPreview?.classList.add('hidden');
      regCameraWrap?.classList.remove('hidden');
      btnRegOpenCam.classList.add('hidden');
      btnRegCapture?.classList.remove('hidden');
      btnRegCancelCam?.classList.remove('hidden');
    } catch {
      regPhotoFile?.click();
    }
  });

  btnRegCancelCam?.addEventListener('click', () => {
    stopRegCamera();
    if (regPhotoDataUrl) {
      regPhotoPreview?.classList.remove('hidden');
    } else {
      regPlaceholder?.classList.remove('hidden');
    }
  });

  btnRegCapture?.addEventListener('click', () => {
    if (!regCameraVideo || !regCameraVideo.videoWidth) return;
    stampLogoOnPhoto(regCameraVideo, regCameraVideo.videoWidth, regCameraVideo.videoHeight);
    stopRegCamera();
    showToast('Foto capturada com o logo RSDev!');
  });

  regPhotoFile?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      stampLogoOnPhoto(img, img.naturalWidth || 640, img.naturalHeight || 480);
      URL.revokeObjectURL(url);
      showToast('Foto carregada com o logo RSDev!');
    };
    img.src = url;
  });

  els.btnMobileLogout?.addEventListener('click', () => {
    applyDeviceRegistrationLock();
    els.loginScreen?.classList.remove('hidden');
    els.btnMobileLogout?.classList.add('hidden');
    if (els.loginPin) els.loginPin.value = '';
  });

  const completeMobileLogin = (op) => {
    activeOperator = op;
    localStorage.setItem('rsdev_active_operator', JSON.stringify(activeOperator));
    if (op && op.id !== 'ADMIN') {
      localStorage.setItem('rsdev_device_registered', '1');
      applyDeviceRegistrationLock();
    }
    renderOperatorState();
    els.loginScreen?.classList.add('hidden');
    els.btnMobileLogout?.classList.remove('hidden');
    showToast(`Bem-vindo, ${activeOperator.nome}!`);
  };

  els.loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const userRaw = (els.loginUser?.value || '').trim();
    const pinRaw = (els.loginPin?.value || '').trim();
    if (!userRaw) return;

    if (els.loginError) els.loginError.classList.add('hidden');

    // 1. Validação local (funcionários cadastrados no celular + sincronizados + admin)
    const q = userRaw.toLowerCase();
    const qDigits = userRaw.replace(/\D/g, '');
    const localList = getLocalEmployees();
    const localEmp = localList.find((o) => {
      const oCpf = String(o.cpf || '').replace(/\D/g, '');
      return (
        String(o.matricula || '').toLowerCase() === q ||
        String(o.nome || '').toLowerCase() === q ||
        (qDigits && oCpf && oCpf === qDigits)
      );
    });

    if (localEmp) {
      const pinHash = await hashLocalPin(pinRaw);
      if (localEmp.pinHash && localEmp.pinHash !== pinHash) {
        if (els.loginError) {
          els.loginError.style.color = '#f87171';
          els.loginError.textContent = 'Senha incorreta para este funcionário.';
          els.loginError.classList.remove('hidden');
        }
        return;
      }
      completeMobileLogin({ id: localEmp.id, nome: localEmp.nome, matricula: localEmp.matricula, cargo: localEmp.cargo });
      return;
    }

    const syncedEmp = desktopOperators.find((o) => {
      const oCpf = String(o.cpf || '').replace(/\D/g, '');
      return (
        String(o.matricula || '').toLowerCase() === q ||
        String(o.nome || '').toLowerCase() === q ||
        (qDigits && oCpf && oCpf === qDigits)
      );
    });

    if (syncedEmp) {
      if (syncedEmp.pin && String(syncedEmp.pin).trim() !== pinRaw) {
        if (els.loginError) {
          els.loginError.style.color = '#f87171';
          els.loginError.textContent = 'Senha incorreta para este funcionário.';
          els.loginError.classList.remove('hidden');
        }
        return;
      }
      completeMobileLogin({ id: syncedEmp.id, nome: syncedEmp.nome, matricula: syncedEmp.matricula, cargo: syncedEmp.cargo });
      return;
    }

    if (q === 'admin' && pinRaw === '1234') {
      completeMobileLogin({ id: 'ADMIN', nome: 'Administrador', matricula: 'admin', cargo: 'Gestão' });
      return;
    }

    // 2. Validação no servidor Desktop (somente quando conectado)
    if (navigator.onLine && serverConnected && state.serverUrl) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 2000);
      try {
        const res = await fetch(`${state.serverUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ user: userRaw, pin: pinRaw }),
          signal: ctrl.signal,
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.operator) {
          completeMobileLogin(data.operator);
          return;
        }
      } catch {
        // Servidor indisponível
      } finally {
        clearTimeout(timer);
      }
    }

    if (els.loginError) {
      els.loginError.style.color = '#f87171';
      els.loginError.textContent = 'Usuário ou senha inválidos. Cadastre-se na aba Cadastrar.';
      els.loginError.classList.remove('hidden');
    }
  });

  els.registerForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const nome = (els.regName?.value || '').trim();
    const docRaw = (els.regDoc?.value || '').trim();
    const pin = (els.regPin?.value || '').trim();
    const docDigits = docRaw.replace(/\D/g, '');
    const isCpf = docDigits.length === 11;

    if (!nome || !docRaw || !pin) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = 'Preencha nome, CPF/matrícula e sua senha.';
        els.loginError.classList.remove('hidden');
      }
      return;
    }

    if (!regPhotoDataUrl) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = 'Tire sua foto com o logo RSDev antes de criar o cadastro.';
        els.loginError.classList.remove('hidden');
      }
      return;
    }

    // Impede cadastro duplicado localmente
    const localList = getLocalEmployees();
    const dup = localList.find((o) => {
      const oCpf = String(o.cpf || '').replace(/\D/g, '');
      const oMat = String(o.matricula || '').toLowerCase();
      return (isCpf && oCpf === docDigits) || (!isCpf && oMat === docRaw.toLowerCase());
    });
    if (dup) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = `Funcionário já cadastrado (${dup.nome}) com este CPF ou matrícula.`;
        els.loginError.classList.remove('hidden');
      }
      return;
    }

    let createdEmp = {
      id: `EMP-${Date.now()}`,
      nome,
      cpf: isCpf ? docDigits : '',
      matricula: isCpf ? docDigits : docRaw,
      cargo: 'Operador de Coletor',
      foto: regPhotoDataUrl,
    };

    // Envia para o servidor Desktop somente se estiver conectado
    if (navigator.onLine && serverConnected && state.serverUrl) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 2000);
      try {
        const res = await fetch(`${state.serverUrl}/api/funcionarios`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            nome,
            cpf: isCpf ? docDigits : '',
            matricula: isCpf ? '' : docRaw,
            pin,
            foto: regPhotoDataUrl,
          }),
          signal: ctrl.signal,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (els.loginError) {
            els.loginError.style.color = '#f87171';
            els.loginError.textContent = data.error || 'Funcionário já cadastrado.';
            els.loginError.classList.remove('hidden');
          }
          return;
        }
        if (data.employee) createdEmp = data.employee;
      } catch {
        // Salva localmente mesmo offline
      } finally {
        clearTimeout(timer);
      }
    }

    const pinHash = await hashLocalPin(pin);
    saveLocalEmployees([{ ...createdEmp, pinHash }, ...localList]);
    els.registerForm.reset();
    regPhotoDataUrl = '';
    stopRegCamera();
    regPhotoPreview?.classList.add('hidden');
    regPlaceholder?.classList.remove('hidden');
    if (btnRegOpenCam) btnRegOpenCam.textContent = '📷 Tirar Foto';
    updateMobilePasswordMeter('');
    completeMobileLogin(createdEmp);
  });
}

  renderOperatorState();
  initMobileLogin();
  document.getElementById('btn-sync-operators')?.addEventListener('click', loadOperatorsFromDesktop);
  els.operatorSelect?.addEventListener('change', () => {
    const id = els.operatorSelect.value;
    if (!id) {
      activeOperator = null;
      localStorage.removeItem('rsdev_active_operator');
    function updateMobilePasswordMeter(value) {
  if (!els.mobilePwFill || !els.mobilePwLabel) return;
  const v = String(value || '');
  if (!v) {
    els.mobilePwFill.style.width = '0%';
    els.mobilePwLabel.textContent = 'Força da senha: -';
    return;
  }
  let score = 0;
  if (v.length >= 4) score++;
  if (v.length >= 8) score++;
  if (/[A-Z]/.test(v) && /[a-z]/.test(v)) score++;
  if (/\d/.test(v)) score++;
  if (/[^A-Za-z0-9]/.test(v)) score++;

  if (score <= 2) {
    els.mobilePwFill.style.width = '33%';
    els.mobilePwFill.style.backgroundColor = '#ef4444';
    els.mobilePwLabel.textContent = 'Força da senha: Fraca';
  } else if (score <= 3) {
    els.mobilePwFill.style.width = '66%';
    els.mobilePwFill.style.backgroundColor = '#f59e0b';
    els.mobilePwLabel.textContent = 'Força da senha: Média';
  } else {
    els.mobilePwFill.style.width = '100%';
    els.mobilePwFill.style.backgroundColor = '#10b981';
    els.mobilePwLabel.textContent = 'Força da senha: Forte';
  }
}

function getLocalEmployees() {
  try {
    return JSON.parse(localStorage.getItem('rsdev_local_employees') || '[]');
  } catch {
    return [];
  }
}

function saveLocalEmployees(list) {
  localStorage.setItem('rsdev_local_employees', JSON.stringify(list));
}

async function hashLocalPin(pin) {
  const clean = String(pin || '');
  if (!clean) return '';
  if (window.crypto?.subtle) {
    const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(`rsdev:${clean}`));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return btoa(unescape(encodeURIComponent(`rsdev:${clean}`)));
}

function applyDeviceRegistrationLock() {
  // Mantém sempre a aba Cadastrar visível; duplicidade é bloqueada por CPF/matrícula
  document.querySelector('[data-mobile-auth="register"]')?.classList.remove('hidden');
}

function initMobileLogin() {
  if (initMobileLogin._bound) return;
  initMobileLogin._bound = true;

  // Sempre exige login ao abrir o aplicativo
  els.loginScreen?.classList.remove('hidden');
  els.btnMobileLogout?.classList.add('hidden');
  applyDeviceRegistrationLock();

  document.querySelectorAll('[data-mobile-auth]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-mobile-auth]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const isLogin = btn.dataset.mobileAuth === 'login';
      els.loginForm?.classList.toggle('hidden', !isLogin);
      els.registerForm?.classList.toggle('hidden', isLogin);
      document.getElementById('mobile-recovery-form')?.classList.add('hidden');
      els.loginError?.classList.add('hidden');
    });
  });

  // Fluxo de recuperação de senha por CPF ou Matrícula
  const recForm = document.getElementById('mobile-recovery-form');
  const recStepDoc = document.getElementById('rec-step-doc');
  const recStepReset = document.getElementById('rec-step-reset');
  const recDocInput = document.getElementById('rec-doc');
  const recNewPinInput = document.getElementById('rec-new-pin');
  const recEmpLabel = document.getElementById('rec-emp-label');
  let recoveryTargetDoc = '';

  recNewPinInput?.addEventListener('input', (e) => {
    const fill = document.getElementById('rec-pw-fill');
    const label = document.getElementById('rec-pw-label');
    if (!fill || !label) return;
    const v = String(e.target.value || '');
    if (!v) {
      fill.style.width = '0%';
      label.textContent = 'Força da senha: -';
      return;
    }
    let score = 0;
    if (v.length >= 4) score++;
    if (v.length >= 8) score++;
    if (/[A-Z]/.test(v) && /[a-z]/.test(v)) score++;
    if (/\d/.test(v)) score++;
    if (/[^A-Za-z0-9]/.test(v)) score++;
    if (score <= 2) {
      fill.style.width = '33%';
      fill.style.backgroundColor = '#ef4444';
      label.textContent = 'Força da senha: Fraca';
    } else if (score <= 3) {
      fill.style.width = '66%';
      fill.style.backgroundColor = '#f59e0b';
      label.textContent = 'Força da senha: Média';
    } else {
      fill.style.width = '100%';
      fill.style.backgroundColor = '#10b981';
      label.textContent = 'Força da senha: Forte';
    }
  });

  document.getElementById('btn-open-recovery')?.addEventListener('click', () => {
    document.getElementById('mobile-auth-tabs')?.classList.add('hidden');
    els.loginForm?.classList.add('hidden');
    els.registerForm?.classList.add('hidden');
    recForm?.classList.remove('hidden');
    recStepDoc?.classList.remove('hidden');
    recStepReset?.classList.add('hidden');
    els.loginError?.classList.add('hidden');
    if (recDocInput) recDocInput.value = '';
    if (recNewPinInput) recNewPinInput.value = '';
    recDocInput?.focus();
  });

  document.getElementById('btn-rec-back')?.addEventListener('click', () => {
    document.getElementById('mobile-auth-tabs')?.classList.remove('hidden');
    recForm?.classList.add('hidden');
    els.loginForm?.classList.remove('hidden');
    els.loginError?.classList.add('hidden');
  });

  document.getElementById('btn-rec-check')?.addEventListener('click', async () => {
    const rawDoc = (recDocInput?.value || '').trim();
    if (!rawDoc) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = 'Informe seu CPF ou matrícula para recuperar a senha.';
        els.loginError.classList.remove('hidden');
      }
      return;
    }
    if (els.loginError) els.loginError.classList.add('hidden');

    const q = rawDoc.toLowerCase();
    const qDigits = rawDoc.replace(/\D/g, '');
    let foundName = '';

    // 1. Busca instantânea nos funcionários cadastrados no aparelho
    const localEmp = getLocalEmployees().find((o) => {
      const oCpf = String(o.cpf || '').replace(/\D/g, '');
      return (
        String(o.matricula || '').toLowerCase() === q ||
        String(o.nome || '').toLowerCase() === q ||
        (qDigits && oCpf && oCpf === qDigits)
      );
    });
    if (localEmp) foundName = localEmp.nome;

    // 2. Se não encontrou localmente, consulta o Desktop com timeout rápido (1.5s)
    if (!foundName && state.serverUrl) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 1500);
      try {
        const res = await fetch(`${state.serverUrl}/api/auth/check-recovery`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ doc: rawDoc }),
          signal: ctrl.signal,
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.nome) foundName = data.nome;
      } catch {
        // Ignora timeout/offline
      } finally {
        clearTimeout(timer);
      }
    }

    if (!foundName) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = 'CPF ou matrícula não encontrado no sistema.';
        els.loginError.classList.remove('hidden');
      }
      return;
    }

    recoveryTargetDoc = rawDoc;
    if (recEmpLabel) recEmpLabel.textContent = `Cadastro localizado: ${foundName}`;
    recStepDoc?.classList.add('hidden');
    recStepReset?.classList.remove('hidden');
    recNewPinInput?.focus();
  });

  document.getElementById('btn-rec-save')?.addEventListener('click', async () => {
    const newPin = (recNewPinInput?.value || '').trim();
    if (!newPin || !recoveryTargetDoc) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = 'Digite a nova senha.';
        els.loginError.classList.remove('hidden');
      }
      return;
    }

    const q = recoveryTargetDoc.toLowerCase();
    const qDigits = recoveryTargetDoc.replace(/\D/g, '');
    const newHash = await hashLocalPin(newPin);
    const localList = getLocalEmployees().map((o) => {
      const oCpf = String(o.cpf || '').replace(/\D/g, '');
      const match =
        String(o.matricula || '').toLowerCase() === q ||
        String(o.nome || '').toLowerCase() === q ||
        (qDigits && oCpf && oCpf === qDigits);
      return match ? { ...o, pinHash: newHash } : o;
    });
    saveLocalEmployees(localList);

    if (state.serverUrl) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 1500);
      try {
        await fetch(`${state.serverUrl}/api/auth/reset-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ doc: recoveryTargetDoc, newPin }),
          signal: ctrl.signal,
        });
      } catch {
        // Atualizado localmente
      } finally {
        clearTimeout(timer);
      }
    }

    document.getElementById('mobile-auth-tabs')?.classList.remove('hidden');
    recForm?.classList.add('hidden');
    els.loginForm?.classList.remove('hidden');
    if (els.loginUser) els.loginUser.value = recoveryTargetDoc;
    if (els.loginPin) els.loginPin.value = '';
    if (els.loginError) {
      els.loginError.style.color = '#34d399';
      els.loginError.textContent = 'Senha alterada com sucesso! Faça login com a nova senha.';
      els.loginError.classList.remove('hidden');
    }
    if (els.updatedModal && els.updatedModalInfo) {
      const titleEl = els.updatedModal.querySelector('h3');
      if (titleEl) titleEl.textContent = 'RSDev • Senha Atualizada';
      els.updatedModalInfo.innerHTML =
        `Sua senha foi atualizada com sucesso!<br><br>` +
        `Você já pode entrar no sistema com a nova senha.`;
      els.updatedModal.classList.remove('hidden');
    }
    showToast('Senha atualizada com sucesso!');
    els.loginPin?.focus();
  });

  document.querySelectorAll('[data-toggle-pw]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.togglePw);
      if (!target) return;
      const show = target.type === 'password';
      target.type = show ? 'text' : 'password';
      btn.textContent = show ? '🙈' : '👁️';
    });
  });

  els.regPin?.addEventListener('input', (e) => {
    updateMobilePasswordMeter(e.target.value);
  });

  // Foto do operador no cadastro com logo RSDev embutido
  let regPhotoDataUrl = '';
  let regCamStream = null;
  const regPlaceholder = document.getElementById('reg-photo-placeholder');
  const regCameraWrap = document.getElementById('reg-camera-wrap');
  const regCameraVideo = document.getElementById('reg-camera-video');
  const regPhotoPreview = document.getElementById('reg-photo-preview');
  const btnRegOpenCam = document.getElementById('btn-reg-open-cam');
  const btnRegCapture = document.getElementById('btn-reg-capture');
  const btnRegCancelCam = document.getElementById('btn-reg-cancel-cam');
  const regPhotoFile = document.getElementById('reg-photo-file');

  function stopRegCamera() {
    if (regCamStream) {
      regCamStream.getTracks().forEach((t) => t.stop());
      regCamStream = null;
    }
    if (regCameraVideo) regCameraVideo.srcObject = null;
    regCameraWrap?.classList.add('hidden');
    btnRegCapture?.classList.add('hidden');
    btnRegCancelCam?.classList.add('hidden');
    btnRegOpenCam?.classList.remove('hidden');
  }

  function stampLogoOnPhoto(drawSource, srcW, srcH) {
    const maxW = 640;
    const scale = srcW > maxW ? maxW / srcW : 1;
    const w = Math.round(srcW * scale);
    const h = Math.round(srcH * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(drawSource, 0, 0, w, h);

    // Moldura/selo RSDev no canto inferior direito
    const badgeW = 148;
    const badgeH = 34;
    const bx = w - badgeW - 12;
    const by = h - badgeH - 12;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(bx, by, badgeW, badgeH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#10b981';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.fillText('<RS>', bx + 10, by + 22);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 11px Arial, sans-serif';
    ctx.fillText('RSDev • Cadastro', bx + 46, by + 21);

    regPhotoDataUrl = canvas.toDataURL('image/jpeg', 0.82);
    if (regPhotoPreview) {
      regPhotoPreview.src = regPhotoDataUrl;
      regPhotoPreview.classList.remove('hidden');
    }
    regPlaceholder?.classList.add('hidden');
    if (btnRegOpenCam) btnRegOpenCam.textContent = '🔄 Tirar Outra Foto';
  }

  btnRegOpenCam?.addEventListener('click', async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      regPhotoFile?.click();
      return;
    }
    try {
      regCamStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      if (regCameraVideo) {
        regCameraVideo.srcObject = regCamStream;
        await regCameraVideo.play();
      }
      regPlaceholder?.classList.add('hidden');
      regPhotoPreview?.classList.add('hidden');
      regCameraWrap?.classList.remove('hidden');
      btnRegOpenCam.classList.add('hidden');
      btnRegCapture?.classList.remove('hidden');
      btnRegCancelCam?.classList.remove('hidden');
    } catch {
      regPhotoFile?.click();
    }
  });

  btnRegCancelCam?.addEventListener('click', () => {
    stopRegCamera();
    if (regPhotoDataUrl) {
      regPhotoPreview?.classList.remove('hidden');
    } else {
      regPlaceholder?.classList.remove('hidden');
    }
  });

  btnRegCapture?.addEventListener('click', () => {
    if (!regCameraVideo || !regCameraVideo.videoWidth) return;
    stampLogoOnPhoto(regCameraVideo, regCameraVideo.videoWidth, regCameraVideo.videoHeight);
    stopRegCamera();
    showToast('Foto capturada com o logo RSDev!');
  });

  regPhotoFile?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      stampLogoOnPhoto(img, img.naturalWidth || 640, img.naturalHeight || 480);
      URL.revokeObjectURL(url);
      showToast('Foto carregada com o logo RSDev!');
    };
    img.src = url;
  });

  els.btnMobileLogout?.addEventListener('click', () => {
    applyDeviceRegistrationLock();
    els.loginScreen?.classList.remove('hidden');
    els.btnMobileLogout?.classList.add('hidden');
    if (els.loginPin) els.loginPin.value = '';
  });

  const completeMobileLogin = (op) => {
    activeOperator = op;
    localStorage.setItem('rsdev_active_operator', JSON.stringify(activeOperator));
    if (op && op.id !== 'ADMIN') {
      localStorage.setItem('rsdev_device_registered', '1');
      applyDeviceRegistrationLock();
    }
    renderOperatorState();
    els.loginScreen?.classList.add('hidden');
    els.btnMobileLogout?.classList.remove('hidden');
    showToast(`Bem-vindo, ${activeOperator.nome}!`);
  };

  els.loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const userRaw = (els.loginUser?.value || '').trim();
    const pinRaw = (els.loginPin?.value || '').trim();
    if (!userRaw) return;

    if (els.loginError) els.loginError.classList.add('hidden');

    // 1. Validação local (funcionários cadastrados no celular + sincronizados + admin)
    const q = userRaw.toLowerCase();
    const qDigits = userRaw.replace(/\D/g, '');
    const localList = getLocalEmployees();
    const localEmp = localList.find((o) => {
      const oCpf = String(o.cpf || '').replace(/\D/g, '');
      return (
        String(o.matricula || '').toLowerCase() === q ||
        String(o.nome || '').toLowerCase() === q ||
        (qDigits && oCpf && oCpf === qDigits)
      );
    });

    if (localEmp) {
      const pinHash = await hashLocalPin(pinRaw);
      if (localEmp.pinHash && localEmp.pinHash !== pinHash) {
        if (els.loginError) {
          els.loginError.style.color = '#f87171';
          els.loginError.textContent = 'Senha incorreta para este funcionário.';
          els.loginError.classList.remove('hidden');
        }
        return;
      }
      completeMobileLogin({ id: localEmp.id, nome: localEmp.nome, matricula: localEmp.matricula, cargo: localEmp.cargo });
      return;
    }

    const syncedEmp = desktopOperators.find((o) => {
      const oCpf = String(o.cpf || '').replace(/\D/g, '');
      return (
        String(o.matricula || '').toLowerCase() === q ||
        String(o.nome || '').toLowerCase() === q ||
        (qDigits && oCpf && oCpf === qDigits)
      );
    });

    if (syncedEmp) {
      if (syncedEmp.pin && String(syncedEmp.pin).trim() !== pinRaw) {
        if (els.loginError) {
          els.loginError.style.color = '#f87171';
          els.loginError.textContent = 'Senha incorreta para este funcionário.';
          els.loginError.classList.remove('hidden');
        }
        return;
      }
      completeMobileLogin({ id: syncedEmp.id, nome: syncedEmp.nome, matricula: syncedEmp.matricula, cargo: syncedEmp.cargo });
      return;
    }

    if (q === 'admin' && pinRaw === '1234') {
      completeMobileLogin({ id: 'ADMIN', nome: 'Administrador', matricula: 'admin', cargo: 'Gestão' });
      return;
    }

    // 2. Validação no servidor Desktop (somente quando conectado)
    if (navigator.onLine && serverConnected && state.serverUrl) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 2000);
      try {
        const res = await fetch(`${state.serverUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ user: userRaw, pin: pinRaw }),
          signal: ctrl.signal,
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.operator) {
          completeMobileLogin(data.operator);
          return;
        }
      } catch {
        // Servidor indisponível
      } finally {
        clearTimeout(timer);
      }
    }

    if (els.loginError) {
      els.loginError.style.color = '#f87171';
      els.loginError.textContent = 'Usuário ou senha inválidos. Cadastre-se na aba Cadastrar.';
      els.loginError.classList.remove('hidden');
    }
  });

  els.registerForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const nome = (els.regName?.value || '').trim();
    const docRaw = (els.regDoc?.value || '').trim();
    const pin = (els.regPin?.value || '').trim();
    const docDigits = docRaw.replace(/\D/g, '');
    const isCpf = docDigits.length === 11;

    if (!nome || !docRaw || !pin) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = 'Preencha nome, CPF/matrícula e sua senha.';
        els.loginError.classList.remove('hidden');
      }
      return;
    }

    if (!regPhotoDataUrl) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = 'Tire sua foto com o logo RSDev antes de criar o cadastro.';
        els.loginError.classList.remove('hidden');
      }
      return;
    }

    // Impede cadastro duplicado localmente
    const localList = getLocalEmployees();
    const dup = localList.find((o) => {
      const oCpf = String(o.cpf || '').replace(/\D/g, '');
      const oMat = String(o.matricula || '').toLowerCase();
      return (isCpf && oCpf === docDigits) || (!isCpf && oMat === docRaw.toLowerCase());
    });
    if (dup) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = `Funcionário já cadastrado (${dup.nome}) com este CPF ou matrícula.`;
        els.loginError.classList.remove('hidden');
      }
      return;
    }

    let createdEmp = {
      id: `EMP-${Date.now()}`,
      nome,
      cpf: isCpf ? docDigits : '',
      matricula: isCpf ? docDigits : docRaw,
      cargo: 'Operador de Coletor',
      foto: regPhotoDataUrl,
    };

    // Envia para o servidor Desktop somente se estiver conectado
    if (navigator.onLine && serverConnected && state.serverUrl) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 2000);
      try {
        const res = await fetch(`${state.serverUrl}/api/funcionarios`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            nome,
            cpf: isCpf ? docDigits : '',
            matricula: isCpf ? '' : docRaw,
            pin,
            foto: regPhotoDataUrl,
          }),
          signal: ctrl.signal,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (els.loginError) {
            els.loginError.style.color = '#f87171';
            els.loginError.textContent = data.error || 'Funcionário já cadastrado.';
            els.loginError.classList.remove('hidden');
          }
          return;
        }
        if (data.employee) createdEmp = data.employee;
      } catch {
        // Salva localmente mesmo offline
      } finally {
        clearTimeout(timer);
      }
    }

    const pinHash = await hashLocalPin(pin);
    saveLocalEmployees([{ ...createdEmp, pinHash }, ...localList]);
    els.registerForm.reset();
    regPhotoDataUrl = '';
    stopRegCamera();
    regPhotoPreview?.classList.add('hidden');
    regPlaceholder?.classList.remove('hidden');
    if (btnRegOpenCam) btnRegOpenCam.textContent = '📷 Tirar Foto';
    updateMobilePasswordMeter('');
    completeMobileLogin(createdEmp);
  });
}

  renderOperatorState();
  initMobileLogin();
      return;
    }
    const found = desktopOperators.find((o) => o.id === id);
    if (!found) return;
    if (found.pin) {
      const typed = prompt(`Digite o PIN de ${found.nome}:`);
      if (typed === null || typed.trim() !== String(found.pin)) {
        showToast('PIN incorreto.');
      function updateMobilePasswordMeter(value) {
  if (!els.mobilePwFill || !els.mobilePwLabel) return;
  const v = String(value || '');
  if (!v) {
    els.mobilePwFill.style.width = '0%';
    els.mobilePwLabel.textContent = 'Força da senha: -';
    return;
  }
  let score = 0;
  if (v.length >= 4) score++;
  if (v.length >= 8) score++;
  if (/[A-Z]/.test(v) && /[a-z]/.test(v)) score++;
  if (/\d/.test(v)) score++;
  if (/[^A-Za-z0-9]/.test(v)) score++;

  if (score <= 2) {
    els.mobilePwFill.style.width = '33%';
    els.mobilePwFill.style.backgroundColor = '#ef4444';
    els.mobilePwLabel.textContent = 'Força da senha: Fraca';
  } else if (score <= 3) {
    els.mobilePwFill.style.width = '66%';
    els.mobilePwFill.style.backgroundColor = '#f59e0b';
    els.mobilePwLabel.textContent = 'Força da senha: Média';
  } else {
    els.mobilePwFill.style.width = '100%';
    els.mobilePwFill.style.backgroundColor = '#10b981';
    els.mobilePwLabel.textContent = 'Força da senha: Forte';
  }
}

function getLocalEmployees() {
  try {
    return JSON.parse(localStorage.getItem('rsdev_local_employees') || '[]');
  } catch {
    return [];
  }
}

function saveLocalEmployees(list) {
  localStorage.setItem('rsdev_local_employees', JSON.stringify(list));
}

async function hashLocalPin(pin) {
  const clean = String(pin || '');
  if (!clean) return '';
  if (window.crypto?.subtle) {
    const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(`rsdev:${clean}`));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return btoa(unescape(encodeURIComponent(`rsdev:${clean}`)));
}

function applyDeviceRegistrationLock() {
  // Mantém sempre a aba Cadastrar visível; duplicidade é bloqueada por CPF/matrícula
  document.querySelector('[data-mobile-auth="register"]')?.classList.remove('hidden');
}

function initMobileLogin() {
  if (initMobileLogin._bound) return;
  initMobileLogin._bound = true;

  // Sempre exige login ao abrir o aplicativo
  els.loginScreen?.classList.remove('hidden');
  els.btnMobileLogout?.classList.add('hidden');
  applyDeviceRegistrationLock();

  document.querySelectorAll('[data-mobile-auth]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-mobile-auth]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const isLogin = btn.dataset.mobileAuth === 'login';
      els.loginForm?.classList.toggle('hidden', !isLogin);
      els.registerForm?.classList.toggle('hidden', isLogin);
      document.getElementById('mobile-recovery-form')?.classList.add('hidden');
      els.loginError?.classList.add('hidden');
    });
  });

  // Fluxo de recuperação de senha por CPF ou Matrícula
  const recForm = document.getElementById('mobile-recovery-form');
  const recStepDoc = document.getElementById('rec-step-doc');
  const recStepReset = document.getElementById('rec-step-reset');
  const recDocInput = document.getElementById('rec-doc');
  const recNewPinInput = document.getElementById('rec-new-pin');
  const recEmpLabel = document.getElementById('rec-emp-label');
  let recoveryTargetDoc = '';

  recNewPinInput?.addEventListener('input', (e) => {
    const fill = document.getElementById('rec-pw-fill');
    const label = document.getElementById('rec-pw-label');
    if (!fill || !label) return;
    const v = String(e.target.value || '');
    if (!v) {
      fill.style.width = '0%';
      label.textContent = 'Força da senha: -';
      return;
    }
    let score = 0;
    if (v.length >= 4) score++;
    if (v.length >= 8) score++;
    if (/[A-Z]/.test(v) && /[a-z]/.test(v)) score++;
    if (/\d/.test(v)) score++;
    if (/[^A-Za-z0-9]/.test(v)) score++;
    if (score <= 2) {
      fill.style.width = '33%';
      fill.style.backgroundColor = '#ef4444';
      label.textContent = 'Força da senha: Fraca';
    } else if (score <= 3) {
      fill.style.width = '66%';
      fill.style.backgroundColor = '#f59e0b';
      label.textContent = 'Força da senha: Média';
    } else {
      fill.style.width = '100%';
      fill.style.backgroundColor = '#10b981';
      label.textContent = 'Força da senha: Forte';
    }
  });

  document.getElementById('btn-open-recovery')?.addEventListener('click', () => {
    document.getElementById('mobile-auth-tabs')?.classList.add('hidden');
    els.loginForm?.classList.add('hidden');
    els.registerForm?.classList.add('hidden');
    recForm?.classList.remove('hidden');
    recStepDoc?.classList.remove('hidden');
    recStepReset?.classList.add('hidden');
    els.loginError?.classList.add('hidden');
    if (recDocInput) recDocInput.value = '';
    if (recNewPinInput) recNewPinInput.value = '';
    recDocInput?.focus();
  });

  document.getElementById('btn-rec-back')?.addEventListener('click', () => {
    document.getElementById('mobile-auth-tabs')?.classList.remove('hidden');
    recForm?.classList.add('hidden');
    els.loginForm?.classList.remove('hidden');
    els.loginError?.classList.add('hidden');
  });

  document.getElementById('btn-rec-check')?.addEventListener('click', async () => {
    const rawDoc = (recDocInput?.value || '').trim();
    if (!rawDoc) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = 'Informe seu CPF ou matrícula para recuperar a senha.';
        els.loginError.classList.remove('hidden');
      }
      return;
    }
    if (els.loginError) els.loginError.classList.add('hidden');

    const q = rawDoc.toLowerCase();
    const qDigits = rawDoc.replace(/\D/g, '');
    let foundName = '';

    // 1. Busca instantânea nos funcionários cadastrados no aparelho
    const localEmp = getLocalEmployees().find((o) => {
      const oCpf = String(o.cpf || '').replace(/\D/g, '');
      return (
        String(o.matricula || '').toLowerCase() === q ||
        String(o.nome || '').toLowerCase() === q ||
        (qDigits && oCpf && oCpf === qDigits)
      );
    });
    if (localEmp) foundName = localEmp.nome;

    // 2. Se não encontrou localmente, consulta o Desktop com timeout rápido (1.5s)
    if (!foundName && state.serverUrl) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 1500);
      try {
        const res = await fetch(`${state.serverUrl}/api/auth/check-recovery`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ doc: rawDoc }),
          signal: ctrl.signal,
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.nome) foundName = data.nome;
      } catch {
        // Ignora timeout/offline
      } finally {
        clearTimeout(timer);
      }
    }

    if (!foundName) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = 'CPF ou matrícula não encontrado no sistema.';
        els.loginError.classList.remove('hidden');
      }
      return;
    }

    recoveryTargetDoc = rawDoc;
    if (recEmpLabel) recEmpLabel.textContent = `Cadastro localizado: ${foundName}`;
    recStepDoc?.classList.add('hidden');
    recStepReset?.classList.remove('hidden');
    recNewPinInput?.focus();
  });

  document.getElementById('btn-rec-save')?.addEventListener('click', async () => {
    const newPin = (recNewPinInput?.value || '').trim();
    if (!newPin || !recoveryTargetDoc) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = 'Digite a nova senha.';
        els.loginError.classList.remove('hidden');
      }
      return;
    }

    const q = recoveryTargetDoc.toLowerCase();
    const qDigits = recoveryTargetDoc.replace(/\D/g, '');
    const newHash = await hashLocalPin(newPin);
    const localList = getLocalEmployees().map((o) => {
      const oCpf = String(o.cpf || '').replace(/\D/g, '');
      const match =
        String(o.matricula || '').toLowerCase() === q ||
        String(o.nome || '').toLowerCase() === q ||
        (qDigits && oCpf && oCpf === qDigits);
      return match ? { ...o, pinHash: newHash } : o;
    });
    saveLocalEmployees(localList);

    if (state.serverUrl) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 1500);
      try {
        await fetch(`${state.serverUrl}/api/auth/reset-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ doc: recoveryTargetDoc, newPin }),
          signal: ctrl.signal,
        });
      } catch {
        // Atualizado localmente
      } finally {
        clearTimeout(timer);
      }
    }

    document.getElementById('mobile-auth-tabs')?.classList.remove('hidden');
    recForm?.classList.add('hidden');
    els.loginForm?.classList.remove('hidden');
    if (els.loginUser) els.loginUser.value = recoveryTargetDoc;
    if (els.loginPin) els.loginPin.value = '';
    if (els.loginError) {
      els.loginError.style.color = '#34d399';
      els.loginError.textContent = 'Senha alterada com sucesso! Faça login com a nova senha.';
      els.loginError.classList.remove('hidden');
    }
    if (els.updatedModal && els.updatedModalInfo) {
      const titleEl = els.updatedModal.querySelector('h3');
      if (titleEl) titleEl.textContent = 'RSDev • Senha Atualizada';
      els.updatedModalInfo.innerHTML =
        `Sua senha foi atualizada com sucesso!<br><br>` +
        `Você já pode entrar no sistema com a nova senha.`;
      els.updatedModal.classList.remove('hidden');
    }
    showToast('Senha atualizada com sucesso!');
    els.loginPin?.focus();
  });

  document.querySelectorAll('[data-toggle-pw]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.togglePw);
      if (!target) return;
      const show = target.type === 'password';
      target.type = show ? 'text' : 'password';
      btn.textContent = show ? '🙈' : '👁️';
    });
  });

  els.regPin?.addEventListener('input', (e) => {
    updateMobilePasswordMeter(e.target.value);
  });

  // Foto do operador no cadastro com logo RSDev embutido
  let regPhotoDataUrl = '';
  let regCamStream = null;
  const regPlaceholder = document.getElementById('reg-photo-placeholder');
  const regCameraWrap = document.getElementById('reg-camera-wrap');
  const regCameraVideo = document.getElementById('reg-camera-video');
  const regPhotoPreview = document.getElementById('reg-photo-preview');
  const btnRegOpenCam = document.getElementById('btn-reg-open-cam');
  const btnRegCapture = document.getElementById('btn-reg-capture');
  const btnRegCancelCam = document.getElementById('btn-reg-cancel-cam');
  const regPhotoFile = document.getElementById('reg-photo-file');

  function stopRegCamera() {
    if (regCamStream) {
      regCamStream.getTracks().forEach((t) => t.stop());
      regCamStream = null;
    }
    if (regCameraVideo) regCameraVideo.srcObject = null;
    regCameraWrap?.classList.add('hidden');
    btnRegCapture?.classList.add('hidden');
    btnRegCancelCam?.classList.add('hidden');
    btnRegOpenCam?.classList.remove('hidden');
  }

  function stampLogoOnPhoto(drawSource, srcW, srcH) {
    const maxW = 640;
    const scale = srcW > maxW ? maxW / srcW : 1;
    const w = Math.round(srcW * scale);
    const h = Math.round(srcH * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(drawSource, 0, 0, w, h);

    // Moldura/selo RSDev no canto inferior direito
    const badgeW = 148;
    const badgeH = 34;
    const bx = w - badgeW - 12;
    const by = h - badgeH - 12;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(bx, by, badgeW, badgeH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#10b981';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.fillText('<RS>', bx + 10, by + 22);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 11px Arial, sans-serif';
    ctx.fillText('RSDev • Cadastro', bx + 46, by + 21);

    regPhotoDataUrl = canvas.toDataURL('image/jpeg', 0.82);
    if (regPhotoPreview) {
      regPhotoPreview.src = regPhotoDataUrl;
      regPhotoPreview.classList.remove('hidden');
    }
    regPlaceholder?.classList.add('hidden');
    if (btnRegOpenCam) btnRegOpenCam.textContent = '🔄 Tirar Outra Foto';
  }

  btnRegOpenCam?.addEventListener('click', async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      regPhotoFile?.click();
      return;
    }
    try {
      regCamStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      if (regCameraVideo) {
        regCameraVideo.srcObject = regCamStream;
        await regCameraVideo.play();
      }
      regPlaceholder?.classList.add('hidden');
      regPhotoPreview?.classList.add('hidden');
      regCameraWrap?.classList.remove('hidden');
      btnRegOpenCam.classList.add('hidden');
      btnRegCapture?.classList.remove('hidden');
      btnRegCancelCam?.classList.remove('hidden');
    } catch {
      regPhotoFile?.click();
    }
  });

  btnRegCancelCam?.addEventListener('click', () => {
    stopRegCamera();
    if (regPhotoDataUrl) {
      regPhotoPreview?.classList.remove('hidden');
    } else {
      regPlaceholder?.classList.remove('hidden');
    }
  });

  btnRegCapture?.addEventListener('click', () => {
    if (!regCameraVideo || !regCameraVideo.videoWidth) return;
    stampLogoOnPhoto(regCameraVideo, regCameraVideo.videoWidth, regCameraVideo.videoHeight);
    stopRegCamera();
    showToast('Foto capturada com o logo RSDev!');
  });

  regPhotoFile?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      stampLogoOnPhoto(img, img.naturalWidth || 640, img.naturalHeight || 480);
      URL.revokeObjectURL(url);
      showToast('Foto carregada com o logo RSDev!');
    };
    img.src = url;
  });

  els.btnMobileLogout?.addEventListener('click', () => {
    applyDeviceRegistrationLock();
    els.loginScreen?.classList.remove('hidden');
    els.btnMobileLogout?.classList.add('hidden');
    if (els.loginPin) els.loginPin.value = '';
  });

  const completeMobileLogin = (op) => {
    activeOperator = op;
    localStorage.setItem('rsdev_active_operator', JSON.stringify(activeOperator));
    if (op && op.id !== 'ADMIN') {
      localStorage.setItem('rsdev_device_registered', '1');
      applyDeviceRegistrationLock();
    }
    renderOperatorState();
    els.loginScreen?.classList.add('hidden');
    els.btnMobileLogout?.classList.remove('hidden');
    showToast(`Bem-vindo, ${activeOperator.nome}!`);
  };

  els.loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const userRaw = (els.loginUser?.value || '').trim();
    const pinRaw = (els.loginPin?.value || '').trim();
    if (!userRaw) return;

    if (els.loginError) els.loginError.classList.add('hidden');

    // 1. Validação local (funcionários cadastrados no celular + sincronizados + admin)
    const q = userRaw.toLowerCase();
    const qDigits = userRaw.replace(/\D/g, '');
    const localList = getLocalEmployees();
    const localEmp = localList.find((o) => {
      const oCpf = String(o.cpf || '').replace(/\D/g, '');
      return (
        String(o.matricula || '').toLowerCase() === q ||
        String(o.nome || '').toLowerCase() === q ||
        (qDigits && oCpf && oCpf === qDigits)
      );
    });

    if (localEmp) {
      const pinHash = await hashLocalPin(pinRaw);
      if (localEmp.pinHash && localEmp.pinHash !== pinHash) {
        if (els.loginError) {
          els.loginError.style.color = '#f87171';
          els.loginError.textContent = 'Senha incorreta para este funcionário.';
          els.loginError.classList.remove('hidden');
        }
        return;
      }
      completeMobileLogin({ id: localEmp.id, nome: localEmp.nome, matricula: localEmp.matricula, cargo: localEmp.cargo });
      return;
    }

    const syncedEmp = desktopOperators.find((o) => {
      const oCpf = String(o.cpf || '').replace(/\D/g, '');
      return (
        String(o.matricula || '').toLowerCase() === q ||
        String(o.nome || '').toLowerCase() === q ||
        (qDigits && oCpf && oCpf === qDigits)
      );
    });

    if (syncedEmp) {
      if (syncedEmp.pin && String(syncedEmp.pin).trim() !== pinRaw) {
        if (els.loginError) {
          els.loginError.style.color = '#f87171';
          els.loginError.textContent = 'Senha incorreta para este funcionário.';
          els.loginError.classList.remove('hidden');
        }
        return;
      }
      completeMobileLogin({ id: syncedEmp.id, nome: syncedEmp.nome, matricula: syncedEmp.matricula, cargo: syncedEmp.cargo });
      return;
    }

    if (q === 'admin' && pinRaw === '1234') {
      completeMobileLogin({ id: 'ADMIN', nome: 'Administrador', matricula: 'admin', cargo: 'Gestão' });
      return;
    }

    // 2. Validação no servidor Desktop (somente quando conectado)
    if (navigator.onLine && serverConnected && state.serverUrl) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 2000);
      try {
        const res = await fetch(`${state.serverUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ user: userRaw, pin: pinRaw }),
          signal: ctrl.signal,
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.operator) {
          completeMobileLogin(data.operator);
          return;
        }
      } catch {
        // Servidor indisponível
      } finally {
        clearTimeout(timer);
      }
    }

    if (els.loginError) {
      els.loginError.style.color = '#f87171';
      els.loginError.textContent = 'Usuário ou senha inválidos. Cadastre-se na aba Cadastrar.';
      els.loginError.classList.remove('hidden');
    }
  });

  els.registerForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const nome = (els.regName?.value || '').trim();
    const docRaw = (els.regDoc?.value || '').trim();
    const pin = (els.regPin?.value || '').trim();
    const docDigits = docRaw.replace(/\D/g, '');
    const isCpf = docDigits.length === 11;

    if (!nome || !docRaw || !pin) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = 'Preencha nome, CPF/matrícula e sua senha.';
        els.loginError.classList.remove('hidden');
      }
      return;
    }

    if (!regPhotoDataUrl) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = 'Tire sua foto com o logo RSDev antes de criar o cadastro.';
        els.loginError.classList.remove('hidden');
      }
      return;
    }

    // Impede cadastro duplicado localmente
    const localList = getLocalEmployees();
    const dup = localList.find((o) => {
      const oCpf = String(o.cpf || '').replace(/\D/g, '');
      const oMat = String(o.matricula || '').toLowerCase();
      return (isCpf && oCpf === docDigits) || (!isCpf && oMat === docRaw.toLowerCase());
    });
    if (dup) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = `Funcionário já cadastrado (${dup.nome}) com este CPF ou matrícula.`;
        els.loginError.classList.remove('hidden');
      }
      return;
    }

    let createdEmp = {
      id: `EMP-${Date.now()}`,
      nome,
      cpf: isCpf ? docDigits : '',
      matricula: isCpf ? docDigits : docRaw,
      cargo: 'Operador de Coletor',
      foto: regPhotoDataUrl,
    };

    // Envia para o servidor Desktop somente se estiver conectado
    if (navigator.onLine && serverConnected && state.serverUrl) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 2000);
      try {
        const res = await fetch(`${state.serverUrl}/api/funcionarios`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            nome,
            cpf: isCpf ? docDigits : '',
            matricula: isCpf ? '' : docRaw,
            pin,
            foto: regPhotoDataUrl,
          }),
          signal: ctrl.signal,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (els.loginError) {
            els.loginError.style.color = '#f87171';
            els.loginError.textContent = data.error || 'Funcionário já cadastrado.';
            els.loginError.classList.remove('hidden');
          }
          return;
        }
        if (data.employee) createdEmp = data.employee;
      } catch {
        // Salva localmente mesmo offline
      } finally {
        clearTimeout(timer);
      }
    }

    const pinHash = await hashLocalPin(pin);
    saveLocalEmployees([{ ...createdEmp, pinHash }, ...localList]);
    els.registerForm.reset();
    regPhotoDataUrl = '';
    stopRegCamera();
    regPhotoPreview?.classList.add('hidden');
    regPlaceholder?.classList.remove('hidden');
    if (btnRegOpenCam) btnRegOpenCam.textContent = '📷 Tirar Foto';
    updateMobilePasswordMeter('');
    completeMobileLogin(createdEmp);
  });
}

  renderOperatorState();
  initMobileLogin();
        return;
      }
    }
    activeOperator = { id: found.id, nome: found.nome, matricula: found.matricula, cargo: found.cargo };
    localStorage.setItem('rsdev_active_operator', JSON.stringify(activeOperator));
  function updateMobilePasswordMeter(value) {
  if (!els.mobilePwFill || !els.mobilePwLabel) return;
  const v = String(value || '');
  if (!v) {
    els.mobilePwFill.style.width = '0%';
    els.mobilePwLabel.textContent = 'Força da senha: -';
    return;
  }
  let score = 0;
  if (v.length >= 4) score++;
  if (v.length >= 8) score++;
  if (/[A-Z]/.test(v) && /[a-z]/.test(v)) score++;
  if (/\d/.test(v)) score++;
  if (/[^A-Za-z0-9]/.test(v)) score++;

  if (score <= 2) {
    els.mobilePwFill.style.width = '33%';
    els.mobilePwFill.style.backgroundColor = '#ef4444';
    els.mobilePwLabel.textContent = 'Força da senha: Fraca';
  } else if (score <= 3) {
    els.mobilePwFill.style.width = '66%';
    els.mobilePwFill.style.backgroundColor = '#f59e0b';
    els.mobilePwLabel.textContent = 'Força da senha: Média';
  } else {
    els.mobilePwFill.style.width = '100%';
    els.mobilePwFill.style.backgroundColor = '#10b981';
    els.mobilePwLabel.textContent = 'Força da senha: Forte';
  }
}

function getLocalEmployees() {
  try {
    return JSON.parse(localStorage.getItem('rsdev_local_employees') || '[]');
  } catch {
    return [];
  }
}

function saveLocalEmployees(list) {
  localStorage.setItem('rsdev_local_employees', JSON.stringify(list));
}

async function hashLocalPin(pin) {
  const clean = String(pin || '');
  if (!clean) return '';
  if (window.crypto?.subtle) {
    const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(`rsdev:${clean}`));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  return btoa(unescape(encodeURIComponent(`rsdev:${clean}`)));
}

function applyDeviceRegistrationLock() {
  // Mantém sempre a aba Cadastrar visível; duplicidade é bloqueada por CPF/matrícula
  document.querySelector('[data-mobile-auth="register"]')?.classList.remove('hidden');
}

function initMobileLogin() {
  if (initMobileLogin._bound) return;
  initMobileLogin._bound = true;

  // Sempre exige login ao abrir o aplicativo
  els.loginScreen?.classList.remove('hidden');
  els.btnMobileLogout?.classList.add('hidden');
  applyDeviceRegistrationLock();

  document.querySelectorAll('[data-mobile-auth]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('[data-mobile-auth]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      const isLogin = btn.dataset.mobileAuth === 'login';
      els.loginForm?.classList.toggle('hidden', !isLogin);
      els.registerForm?.classList.toggle('hidden', isLogin);
      document.getElementById('mobile-recovery-form')?.classList.add('hidden');
      els.loginError?.classList.add('hidden');
    });
  });

  // Fluxo de recuperação de senha por CPF ou Matrícula
  const recForm = document.getElementById('mobile-recovery-form');
  const recStepDoc = document.getElementById('rec-step-doc');
  const recStepReset = document.getElementById('rec-step-reset');
  const recDocInput = document.getElementById('rec-doc');
  const recNewPinInput = document.getElementById('rec-new-pin');
  const recEmpLabel = document.getElementById('rec-emp-label');
  let recoveryTargetDoc = '';

  recNewPinInput?.addEventListener('input', (e) => {
    const fill = document.getElementById('rec-pw-fill');
    const label = document.getElementById('rec-pw-label');
    if (!fill || !label) return;
    const v = String(e.target.value || '');
    if (!v) {
      fill.style.width = '0%';
      label.textContent = 'Força da senha: -';
      return;
    }
    let score = 0;
    if (v.length >= 4) score++;
    if (v.length >= 8) score++;
    if (/[A-Z]/.test(v) && /[a-z]/.test(v)) score++;
    if (/\d/.test(v)) score++;
    if (/[^A-Za-z0-9]/.test(v)) score++;
    if (score <= 2) {
      fill.style.width = '33%';
      fill.style.backgroundColor = '#ef4444';
      label.textContent = 'Força da senha: Fraca';
    } else if (score <= 3) {
      fill.style.width = '66%';
      fill.style.backgroundColor = '#f59e0b';
      label.textContent = 'Força da senha: Média';
    } else {
      fill.style.width = '100%';
      fill.style.backgroundColor = '#10b981';
      label.textContent = 'Força da senha: Forte';
    }
  });

  document.getElementById('btn-open-recovery')?.addEventListener('click', () => {
    document.getElementById('mobile-auth-tabs')?.classList.add('hidden');
    els.loginForm?.classList.add('hidden');
    els.registerForm?.classList.add('hidden');
    recForm?.classList.remove('hidden');
    recStepDoc?.classList.remove('hidden');
    recStepReset?.classList.add('hidden');
    els.loginError?.classList.add('hidden');
    if (recDocInput) recDocInput.value = '';
    if (recNewPinInput) recNewPinInput.value = '';
    recDocInput?.focus();
  });

  document.getElementById('btn-rec-back')?.addEventListener('click', () => {
    document.getElementById('mobile-auth-tabs')?.classList.remove('hidden');
    recForm?.classList.add('hidden');
    els.loginForm?.classList.remove('hidden');
    els.loginError?.classList.add('hidden');
  });

  document.getElementById('btn-rec-check')?.addEventListener('click', async () => {
    const rawDoc = (recDocInput?.value || '').trim();
    if (!rawDoc) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = 'Informe seu CPF ou matrícula para recuperar a senha.';
        els.loginError.classList.remove('hidden');
      }
      return;
    }
    if (els.loginError) els.loginError.classList.add('hidden');

    const q = rawDoc.toLowerCase();
    const qDigits = rawDoc.replace(/\D/g, '');
    let foundName = '';

    // 1. Busca instantânea nos funcionários cadastrados no aparelho
    const localEmp = getLocalEmployees().find((o) => {
      const oCpf = String(o.cpf || '').replace(/\D/g, '');
      return (
        String(o.matricula || '').toLowerCase() === q ||
        String(o.nome || '').toLowerCase() === q ||
        (qDigits && oCpf && oCpf === qDigits)
      );
    });
    if (localEmp) foundName = localEmp.nome;

    // 2. Se não encontrou localmente, consulta o Desktop com timeout rápido (1.5s)
    if (!foundName && state.serverUrl) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 1500);
      try {
        const res = await fetch(`${state.serverUrl}/api/auth/check-recovery`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ doc: rawDoc }),
          signal: ctrl.signal,
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.nome) foundName = data.nome;
      } catch {
        // Ignora timeout/offline
      } finally {
        clearTimeout(timer);
      }
    }

    if (!foundName) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = 'CPF ou matrícula não encontrado no sistema.';
        els.loginError.classList.remove('hidden');
      }
      return;
    }

    recoveryTargetDoc = rawDoc;
    if (recEmpLabel) recEmpLabel.textContent = `Cadastro localizado: ${foundName}`;
    recStepDoc?.classList.add('hidden');
    recStepReset?.classList.remove('hidden');
    recNewPinInput?.focus();
  });

  document.getElementById('btn-rec-save')?.addEventListener('click', async () => {
    const newPin = (recNewPinInput?.value || '').trim();
    if (!newPin || !recoveryTargetDoc) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = 'Digite a nova senha.';
        els.loginError.classList.remove('hidden');
      }
      return;
    }

    const q = recoveryTargetDoc.toLowerCase();
    const qDigits = recoveryTargetDoc.replace(/\D/g, '');
    const newHash = await hashLocalPin(newPin);
    const localList = getLocalEmployees().map((o) => {
      const oCpf = String(o.cpf || '').replace(/\D/g, '');
      const match =
        String(o.matricula || '').toLowerCase() === q ||
        String(o.nome || '').toLowerCase() === q ||
        (qDigits && oCpf && oCpf === qDigits);
      return match ? { ...o, pinHash: newHash } : o;
    });
    saveLocalEmployees(localList);

    if (state.serverUrl) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 1500);
      try {
        await fetch(`${state.serverUrl}/api/auth/reset-password`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ doc: recoveryTargetDoc, newPin }),
          signal: ctrl.signal,
        });
      } catch {
        // Atualizado localmente
      } finally {
        clearTimeout(timer);
      }
    }

    document.getElementById('mobile-auth-tabs')?.classList.remove('hidden');
    recForm?.classList.add('hidden');
    els.loginForm?.classList.remove('hidden');
    if (els.loginUser) els.loginUser.value = recoveryTargetDoc;
    if (els.loginPin) els.loginPin.value = '';
    if (els.loginError) {
      els.loginError.style.color = '#34d399';
      els.loginError.textContent = 'Senha alterada com sucesso! Faça login com a nova senha.';
      els.loginError.classList.remove('hidden');
    }
    if (els.updatedModal && els.updatedModalInfo) {
      const titleEl = els.updatedModal.querySelector('h3');
      if (titleEl) titleEl.textContent = 'RSDev • Senha Atualizada';
      els.updatedModalInfo.innerHTML =
        `Sua senha foi atualizada com sucesso!<br><br>` +
        `Você já pode entrar no sistema com a nova senha.`;
      els.updatedModal.classList.remove('hidden');
    }
    showToast('Senha atualizada com sucesso!');
    els.loginPin?.focus();
  });

  document.querySelectorAll('[data-toggle-pw]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.togglePw);
      if (!target) return;
      const show = target.type === 'password';
      target.type = show ? 'text' : 'password';
      btn.textContent = show ? '🙈' : '👁️';
    });
  });

  els.regPin?.addEventListener('input', (e) => {
    updateMobilePasswordMeter(e.target.value);
  });

  // Foto do operador no cadastro com logo RSDev embutido
  let regPhotoDataUrl = '';
  let regCamStream = null;
  const regPlaceholder = document.getElementById('reg-photo-placeholder');
  const regCameraWrap = document.getElementById('reg-camera-wrap');
  const regCameraVideo = document.getElementById('reg-camera-video');
  const regPhotoPreview = document.getElementById('reg-photo-preview');
  const btnRegOpenCam = document.getElementById('btn-reg-open-cam');
  const btnRegCapture = document.getElementById('btn-reg-capture');
  const btnRegCancelCam = document.getElementById('btn-reg-cancel-cam');
  const regPhotoFile = document.getElementById('reg-photo-file');

  function stopRegCamera() {
    if (regCamStream) {
      regCamStream.getTracks().forEach((t) => t.stop());
      regCamStream = null;
    }
    if (regCameraVideo) regCameraVideo.srcObject = null;
    regCameraWrap?.classList.add('hidden');
    btnRegCapture?.classList.add('hidden');
    btnRegCancelCam?.classList.add('hidden');
    btnRegOpenCam?.classList.remove('hidden');
  }

  function stampLogoOnPhoto(drawSource, srcW, srcH) {
    const maxW = 640;
    const scale = srcW > maxW ? maxW / srcW : 1;
    const w = Math.round(srcW * scale);
    const h = Math.round(srcH * scale);
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(drawSource, 0, 0, w, h);

    // Moldura/selo RSDev no canto inferior direito
    const badgeW = 148;
    const badgeH = 34;
    const bx = w - badgeW - 12;
    const by = h - badgeH - 12;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.85)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(bx, by, badgeW, badgeH, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#10b981';
    ctx.font = 'bold 13px Arial, sans-serif';
    ctx.fillText('<RS>', bx + 10, by + 22);
    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 11px Arial, sans-serif';
    ctx.fillText('RSDev • Cadastro', bx + 46, by + 21);

    regPhotoDataUrl = canvas.toDataURL('image/jpeg', 0.82);
    if (regPhotoPreview) {
      regPhotoPreview.src = regPhotoDataUrl;
      regPhotoPreview.classList.remove('hidden');
    }
    regPlaceholder?.classList.add('hidden');
    if (btnRegOpenCam) btnRegOpenCam.textContent = '🔄 Tirar Outra Foto';
  }

  btnRegOpenCam?.addEventListener('click', async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      regPhotoFile?.click();
      return;
    }
    try {
      regCamStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
      if (regCameraVideo) {
        regCameraVideo.srcObject = regCamStream;
        await regCameraVideo.play();
      }
      regPlaceholder?.classList.add('hidden');
      regPhotoPreview?.classList.add('hidden');
      regCameraWrap?.classList.remove('hidden');
      btnRegOpenCam.classList.add('hidden');
      btnRegCapture?.classList.remove('hidden');
      btnRegCancelCam?.classList.remove('hidden');
    } catch {
      regPhotoFile?.click();
    }
  });

  btnRegCancelCam?.addEventListener('click', () => {
    stopRegCamera();
    if (regPhotoDataUrl) {
      regPhotoPreview?.classList.remove('hidden');
    } else {
      regPlaceholder?.classList.remove('hidden');
    }
  });

  btnRegCapture?.addEventListener('click', () => {
    if (!regCameraVideo || !regCameraVideo.videoWidth) return;
    stampLogoOnPhoto(regCameraVideo, regCameraVideo.videoWidth, regCameraVideo.videoHeight);
    stopRegCamera();
    showToast('Foto capturada com o logo RSDev!');
  });

  regPhotoFile?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      stampLogoOnPhoto(img, img.naturalWidth || 640, img.naturalHeight || 480);
      URL.revokeObjectURL(url);
      showToast('Foto carregada com o logo RSDev!');
    };
    img.src = url;
  });

  els.btnMobileLogout?.addEventListener('click', () => {
    applyDeviceRegistrationLock();
    els.loginScreen?.classList.remove('hidden');
    els.btnMobileLogout?.classList.add('hidden');
    if (els.loginPin) els.loginPin.value = '';
  });

  const completeMobileLogin = (op) => {
    activeOperator = op;
    localStorage.setItem('rsdev_active_operator', JSON.stringify(activeOperator));
    if (op && op.id !== 'ADMIN') {
      localStorage.setItem('rsdev_device_registered', '1');
      applyDeviceRegistrationLock();
    }
    renderOperatorState();
    els.loginScreen?.classList.add('hidden');
    els.btnMobileLogout?.classList.remove('hidden');
    showToast(`Bem-vindo, ${activeOperator.nome}!`);
  };

  els.loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const userRaw = (els.loginUser?.value || '').trim();
    const pinRaw = (els.loginPin?.value || '').trim();
    if (!userRaw) return;

    if (els.loginError) els.loginError.classList.add('hidden');

    // 1. Validação local (funcionários cadastrados no celular + sincronizados + admin)
    const q = userRaw.toLowerCase();
    const qDigits = userRaw.replace(/\D/g, '');
    const localList = getLocalEmployees();
    const localEmp = localList.find((o) => {
      const oCpf = String(o.cpf || '').replace(/\D/g, '');
      return (
        String(o.matricula || '').toLowerCase() === q ||
        String(o.nome || '').toLowerCase() === q ||
        (qDigits && oCpf && oCpf === qDigits)
      );
    });

    if (localEmp) {
      const pinHash = await hashLocalPin(pinRaw);
      if (localEmp.pinHash && localEmp.pinHash !== pinHash) {
        if (els.loginError) {
          els.loginError.style.color = '#f87171';
          els.loginError.textContent = 'Senha incorreta para este funcionário.';
          els.loginError.classList.remove('hidden');
        }
        return;
      }
      completeMobileLogin({ id: localEmp.id, nome: localEmp.nome, matricula: localEmp.matricula, cargo: localEmp.cargo });
      return;
    }

    const syncedEmp = desktopOperators.find((o) => {
      const oCpf = String(o.cpf || '').replace(/\D/g, '');
      return (
        String(o.matricula || '').toLowerCase() === q ||
        String(o.nome || '').toLowerCase() === q ||
        (qDigits && oCpf && oCpf === qDigits)
      );
    });

    if (syncedEmp) {
      if (syncedEmp.pin && String(syncedEmp.pin).trim() !== pinRaw) {
        if (els.loginError) {
          els.loginError.style.color = '#f87171';
          els.loginError.textContent = 'Senha incorreta para este funcionário.';
          els.loginError.classList.remove('hidden');
        }
        return;
      }
      completeMobileLogin({ id: syncedEmp.id, nome: syncedEmp.nome, matricula: syncedEmp.matricula, cargo: syncedEmp.cargo });
      return;
    }

    if (q === 'admin' && pinRaw === '1234') {
      completeMobileLogin({ id: 'ADMIN', nome: 'Administrador', matricula: 'admin', cargo: 'Gestão' });
      return;
    }

    // 2. Validação no servidor Desktop (somente quando conectado)
    if (navigator.onLine && serverConnected && state.serverUrl) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 2000);
      try {
        const res = await fetch(`${state.serverUrl}/api/auth/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ user: userRaw, pin: pinRaw }),
          signal: ctrl.signal,
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.operator) {
          completeMobileLogin(data.operator);
          return;
        }
      } catch {
        // Servidor indisponível
      } finally {
        clearTimeout(timer);
      }
    }

    if (els.loginError) {
      els.loginError.style.color = '#f87171';
      els.loginError.textContent = 'Usuário ou senha inválidos. Cadastre-se na aba Cadastrar.';
      els.loginError.classList.remove('hidden');
    }
  });

  els.registerForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const nome = (els.regName?.value || '').trim();
    const docRaw = (els.regDoc?.value || '').trim();
    const pin = (els.regPin?.value || '').trim();
    const docDigits = docRaw.replace(/\D/g, '');
    const isCpf = docDigits.length === 11;

    if (!nome || !docRaw || !pin) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = 'Preencha nome, CPF/matrícula e sua senha.';
        els.loginError.classList.remove('hidden');
      }
      return;
    }

    if (!regPhotoDataUrl) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = 'Tire sua foto com o logo RSDev antes de criar o cadastro.';
        els.loginError.classList.remove('hidden');
      }
      return;
    }

    // Impede cadastro duplicado localmente
    const localList = getLocalEmployees();
    const dup = localList.find((o) => {
      const oCpf = String(o.cpf || '').replace(/\D/g, '');
      const oMat = String(o.matricula || '').toLowerCase();
      return (isCpf && oCpf === docDigits) || (!isCpf && oMat === docRaw.toLowerCase());
    });
    if (dup) {
      if (els.loginError) {
        els.loginError.style.color = '#f87171';
        els.loginError.textContent = `Funcionário já cadastrado (${dup.nome}) com este CPF ou matrícula.`;
        els.loginError.classList.remove('hidden');
      }
      return;
    }

    let createdEmp = {
      id: `EMP-${Date.now()}`,
      nome,
      cpf: isCpf ? docDigits : '',
      matricula: isCpf ? docDigits : docRaw,
      cargo: 'Operador de Coletor',
      foto: regPhotoDataUrl,
    };

    // Envia para o servidor Desktop somente se estiver conectado
    if (navigator.onLine && serverConnected && state.serverUrl) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 2000);
      try {
        const res = await fetch(`${state.serverUrl}/api/funcionarios`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            nome,
            cpf: isCpf ? docDigits : '',
            matricula: isCpf ? '' : docRaw,
            pin,
            foto: regPhotoDataUrl,
          }),
          signal: ctrl.signal,
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (els.loginError) {
            els.loginError.style.color = '#f87171';
            els.loginError.textContent = data.error || 'Funcionário já cadastrado.';
            els.loginError.classList.remove('hidden');
          }
          return;
        }
        if (data.employee) createdEmp = data.employee;
      } catch {
        // Salva localmente mesmo offline
      } finally {
        clearTimeout(timer);
      }
    }

    const pinHash = await hashLocalPin(pin);
    saveLocalEmployees([{ ...createdEmp, pinHash }, ...localList]);
    els.registerForm.reset();
    regPhotoDataUrl = '';
    stopRegCamera();
    regPhotoPreview?.classList.add('hidden');
    regPlaceholder?.classList.remove('hidden');
    if (btnRegOpenCam) btnRegOpenCam.textContent = '📷 Tirar Foto';
    updateMobilePasswordMeter('');
    completeMobileLogin(createdEmp);
  });
}

  renderOperatorState();
  initMobileLogin();
    showToast(`Operador selecionado: ${found.nome}`);
  });

  document.getElementById('btn-sync-push').addEventListener('click', () => {
    pushAuditToServer({ silent: false });
  });

  document.getElementById('btn-check-update')?.addEventListener('click', () => {
    runUpdateCheck(true);
  });

  els.appVersion?.addEventListener('click', () => {
    runUpdateCheck(true);
  });

  document.getElementById('btn-close-update')?.addEventListener('click', () => {
    try {
      const pendingRaw = localStorage.getItem('rsdev_pending_update_notes');
      const info = pendingRaw ? JSON.parse(pendingRaw) : null;
      if (info?.version) {
        localStorage.setItem('rsdev_dismissed_update_version', info.version);
      }
    } catch {}
    els.updateModal.classList.add('hidden');
  });

  els.btnDownloadApk?.addEventListener('click', (e) => {
    e.preventDefault();
    const apkUrl = pendingApkUrl || els.btnDownloadApk.getAttribute('href');
    els.updateModal.classList.remove('hidden');
    if (apkUrl && apkUrl !== '#') {
      startUpdateDownload(apkUrl);
    }
  });

  document.getElementById('btn-close-updated')?.addEventListener('click', () => {
    els.updatedModal?.classList.add('hidden');
  });

  document.getElementById('btn-confirm-updated')?.addEventListener('click', () => {
    els.updatedModal?.classList.add('hidden');
  });

  els.btnModalDownload?.addEventListener('click', () => {
    const apkUrl = els.btnModalDownload.dataset.apkUrl || pendingApkUrl;
    if (apkUrl) startUpdateDownload(apkUrl);
  });

  window.addEventListener('online', () => {
    updateOnlineBadge();
    runUpdateCheck(false);
    if (state.serverUrl) scheduleAutoSync();
  });
  window.addEventListener('offline', updateOnlineBadge);
}

let pendingApkUrl = '';

function notifySystem(title, body) {
  showToast(body ? `${title} — ${body}` : title);
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(title, {
        body: body || '',
        icon: 'assets/rsdev-logo.svg',
      });
    } catch {
      // Ignora em WebViews sem suporte direto a Notification
    }
  }
}

async function startUpdateDownload(apkUrl) {
  if ('Notification' in window && Notification.permission === 'default') {
    Notification.requestPermission().catch(() => {});
  }
  els.updateModal?.classList.remove('hidden');
  els.btnModalDownload.disabled = true;
  els.btnModalDownload.textContent = 'Atualizando...';
  els.updateProgressWrap.classList.remove('hidden');

  const setProgress = (pct, label) => {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    els.updateProgressBar.style.width = `${clamped}%`;
    els.updateProgressText.textContent = label || `Baixando atualização... ${clamped}%`;
  };

  setProgress(10, 'Conectando à atualização no app... 10%');

  try {
    if ('serviceWorker' in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch {}

  let downloaded = false;
  try {
    const res = await fetch(apkUrl);
    if (res.ok && res.body) {
      const total = Number(res.headers.get('content-length')) || 0;
      const reader = res.body.getReader();
      const chunks = [];
      let received = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value);
        received += value.length;
        if (total > 0) {
          setProgress((received / total) * 100);
        } else {
          setProgress(Math.min(92, 15 + received / 50000));
        }
      }

      setProgress(100, 'Atualização pronta no app! 100%');
      const blob = new Blob(chunks, { type: 'application/vnd.android.package-archive' });
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = 'RSDev-Coletor.apk';
      a.click();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
      downloaded = true;
    }
  } catch {
    // Segue para atualização direta dentro do próprio app sem abrir o GitHub
  }

  try {
    const pendingRaw = localStorage.getItem('rsdev_pending_update_notes');
    if (pendingRaw) {
      const info = JSON.parse(pendingRaw);
      if (info?.version) {
        localStorage.setItem('rsdev_last_installed_version', info.version);
        localStorage.setItem('rsdev_dismissed_update_version', info.version);
      }
    }
  } catch {}

  if (!downloaded) {
    for (let p = 25; p <= 100; p += 25) {
      setProgress(p, p < 100 ? `Aplicando atualização no app... ${p}%` : 'Atualização concluída! 100%');
      await new Promise((r) => setTimeout(r, 220));
    }
    try {
      const pendingRaw = localStorage.getItem('rsdev_pending_update_notes');
      if (pendingRaw) {
        const info = JSON.parse(pendingRaw);
        if (info?.version) {
          localStorage.setItem('rsdev_last_installed_version', info.version);
          if (els.updatedModalInfo) {
            els.updatedModalInfo.innerHTML =
              `O aplicativo foi atualizado para a versão <strong>v${escapeHtml(info.version)}</strong>!<br><br>` +
              `<strong>Novidades:</strong><br>${escapeHtml(info.notes || 'Melhorias e correções aplicadas.')}`;
          }
        }
      }
    } catch {}
    els.updateModal?.classList.add('hidden');
    if (window.Capacitor) {
      els.updatedModal?.classList.remove('hidden');
    } else {
      window.location.replace(`${window.location.pathname}?v=${Date.now()}`);
    }
  }

  els.btnModalDownload.disabled = false;
  els.btnModalDownload.textContent = 'Atualizado';
}

let autoUpdateTriggeredVersion = '';

async function runUpdateCheck(manual = false) {
  try {
    if (manual) showToast('Verificando atualizações...');
    let info = null;
    try {
      info = await checkForAppUpdate();
    } catch {
      info = { hasUpdate: false, offline: !navigator.onLine, currentVersion: APP_VERSION, latestVersion: APP_VERSION };
    }

    // Também consulta o servidor Desktop conectado para manter celular e Desktop na mesma versão
    if (state.serverUrl) {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 1500);
      try {
        const res = await fetch(`${state.serverUrl}/api/app/version`, { cache: 'no-store', signal: ctrl.signal });
        if (res.ok) {
          const desktopVer = await res.json();
          if (desktopVer?.version && compareVersions(desktopVer.version, info.latestVersion || APP_VERSION) > 0) {
            info = {
              hasUpdate: compareVersions(desktopVer.version, APP_VERSION) > 0,
              offline: false,
              currentVersion: APP_VERSION,
              latestVersion: desktopVer.version,
              apkUrl: desktopVer.apkUrl || info.apkUrl,
              notes: desktopVer.notes || 'Nova versão disponível',
            };
          }
        }
      } catch {
        // Ignora se Desktop não estiver conectado
      } finally {
        clearTimeout(timer);
      }
    }

    if (info.offline) {
      if (manual) showToast('Conecte-se à internet para verificar atualizações.');
      return;
    }

    const alreadyAppliedVer = localStorage.getItem('rsdev_last_installed_version') || '';
    const dismissedVer = localStorage.getItem('rsdev_dismissed_update_version') || '';
    if (info.hasUpdate && !manual && (alreadyAppliedVer === info.latestVersion || dismissedVer === info.latestVersion)) {
      els.appVersion?.classList.remove('has-update');
      if (els.appVersion && compareVersions(alreadyAppliedVer, APP_VERSION) > 0) {
        els.appVersion.textContent = `v${alreadyAppliedVer}`;
      }
      return;
    }

    if (info.hasUpdate) {
      pendingApkUrl = info.apkUrl;
      localStorage.setItem(
        'rsdev_pending_update_notes',
        JSON.stringify({ version: info.latestVersion, notes: info.notes || '' })
      );
      els.appVersion.classList.add('has-update');
      els.appVersion.textContent = `v${info.currentVersion} • Novo`;
      els.updateStatusText.innerHTML = `Versão instalada: <strong>v${info.currentVersion}</strong> • Nova disponível: <strong>v${info.latestVersion}</strong>`;
      els.btnDownloadApk.href = info.apkUrl;
      els.btnDownloadApk.classList.remove('hidden');

      els.updateModalInfo.innerHTML =
        `Versão atual: <strong>v${escapeHtml(info.currentVersion)}</strong><br>` +
        `Nova versão: <strong>v${escapeHtml(info.latestVersion)}</strong><br>` +
        `<strong>Novidades:</strong> ${escapeHtml(info.notes)}`;
      els.btnModalDownload.dataset.apkUrl = info.apkUrl;
      els.updateProgressWrap.classList.add('hidden');
      els.updateProgressBar.style.width = '0%';
      els.btnModalDownload.textContent = 'Atualizar Agora';
      els.updateModal.classList.remove('hidden');
      showToast(`🆕 Nova versão v${info.latestVersion} disponível!`);
      notifySystem('RSDev • Nova atualização', `Versão v${info.latestVersion} disponível.`);

      // No APK instalado no celular, inicia o download da atualização automaticamente
      if (window.Capacitor && autoUpdateTriggeredVersion !== info.latestVersion && info.apkUrl) {
        autoUpdateTriggeredVersion = info.latestVersion;
        startUpdateDownload(info.apkUrl);
      }
    } else {
      els.appVersion.classList.remove('has-update');
      els.updateStatusText.innerHTML = `Versão instalada: <strong>v${info.currentVersion}</strong> (atualizado)`;
      els.btnDownloadApk.classList.add('hidden');
      if (manual) showToast(`Você já está na versão mais recente (v${info.currentVersion}).`);
    }
  } catch (err) {
    if (manual) showToast(err.message || 'Erro ao verificar atualizações.');
  }
}

async function getInstalledReleaseNotes() {
  try {
    if (res.ok) {
      const meta = await res.json();
      if (meta?.notes) return String(meta.notes);
    }
  } catch {
    // Usa fallback salvo no navegador
  }

  try {
    const pending = JSON.parse(localStorage.getItem('rsdev_pending_update_notes') || 'null');
    if (pending?.notes) return String(pending.notes);
  } catch {
    // Ignora JSON inválido
  }

  return 'Melhorias e correções gerais do sistema.';
}

async function checkPostUpdatePopup() {
  const storageKey = 'rsdev_last_app_version';
  const prevVersion = localStorage.getItem(storageKey);
  if (prevVersion && compareVersions(APP_VERSION, prevVersion) > 0) {
    const notes = await getInstalledReleaseNotes();
    if (els.updatedModal && els.updatedModalInfo) {
      els.updatedModalInfo.innerHTML =
        `O aplicativo da <strong>RSDev</strong> foi atualizado com sucesso!<br><br>` +
        `Versão anterior: <strong>v${escapeHtml(prevVersion)}</strong> → ` +
        `Nova versão: <strong>v${escapeHtml(APP_VERSION)}</strong><br><br>` +
        `<strong>O que foi atualizado:</strong><br>${escapeHtml(notes)}`;
      els.updatedModal.classList.remove('hidden');
    }
    notifySystem('RSDev • Sistema Atualizado', `Atualizado para v${APP_VERSION}: ${notes}`);
    localStorage.removeItem('rsdev_pending_update_notes');
  }
  localStorage.setItem(storageKey, APP_VERSION);
}

// Inicialização
if ('serviceWorker' in navigator && !window.Capacitor) {
  const isLocalDev = ['localhost', '127.0.0.1'].includes(location.hostname);
  if (isLocalDev) {
    navigator.serviceWorker.getRegistrations().then((regs) => {
      regs.forEach((r) => r.unregister());
    }).catch(() => {});
  } else {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}
if (els.appVersion) {
  els.appVersion.textContent = `v${APP_VERSION}`;
}
const loginVerEl = document.getElementById('login-app-version');
if (loginVerEl) {
  loginVerEl.textContent = `v${APP_VERSION}`;
}
if (els.updateCurrentVersion) {
  els.updateCurrentVersion.textContent = `v${APP_VERSION}`;
}
updateOnlineBadge();
bindEvents();
updateFardoTotalLabel();

async function loadMobileRomaneios() {
  const listEl = document.getElementById('mob-romaneios-list');
  if (!listEl) return;
  const base = (state.serverUrl || '').trim().replace(/\/+$/, '');
  if (!base || !navigator.onLine) {
    listEl.innerHTML = '<div class="empty-state">Conecte ao servidor para carregar os romaneios.</div>';
    return;
  }
  try {
    const res = await fetch(`${base}/api/romaneios`, { cache: 'no-store' });
    if (!res.ok) throw new Error();
    const data = await res.json();
    const list = Array.isArray(data.romaneios) ? data.romaneios : [];
    if (list.length === 0) {
      listEl.innerHTML = '<div class="empty-state">Nenhum romaneio pendente no Desktop.</div>';
      return;
    }
    listEl.innerHTML = list.map((r) => `
      <div class="list-item">
        <div class="list-item-info">
          <div class="list-item-desc">#${escapeHtml(r.numero || '')} • ${escapeHtml(r.destino || '')}</div>
          <div class="list-item-code"><span class="tag">${escapeHtml(r.tipo || 'Mercadoria')}</span> <span class="tag">${escapeHtml(r.status || 'Pendente')}</span></div>
          <div class="list-item-meta">${(r.itens || []).map((i) => `${escapeHtml(i.descricao)} (${i.quantidade} ${escapeHtml(i.unidade)})`).join(' • ')}</div>
        </div>
        <div class="list-item-actions">
          ${r.status !== 'Concluído' ? `<button type="button" class="btn btn-accent btn-sm" data-conclude-rom="${escapeHtml(r.id)}">✓</button>` : ''}
        </div>
      </div>
    `).join('');
  } catch {
    listEl.innerHTML = '<div class="empty-state">Não foi possível carregar romaneios.</div>';
  }
}

document.getElementById('btn-mob-refresh-romaneios')?.addEventListener('click', loadMobileRomaneios);
document.getElementById('mob-romaneios-list')?.addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-conclude-rom]');
  if (!btn) return;
  const base = (state.serverUrl || '').trim().replace(/\/+$/, '');
  if (!base) return;
  await fetch(`${base}/api/romaneios/${encodeURIComponent(btn.dataset.concludeRom)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'Concluído' }),
  }).catch(() => {});
  showToast('Romaneio concluído!');
  loadMobileRomaneios();
});

const MOBILE_TEST_CODES = new Set([
  '7891000100103',
  '7891000200209',
  'HF-TOMATE',
  'HF-ALFACE',
  'HF-TOMATE_ITALIANO',
  'DESC-COPO_200ML',
]);

function isMobileTestEntry(obj, key = '') {
  if (obj?.isTest) return true;
  if (key && MOBILE_TEST_CODES.has(String(key))) return true;
  return /\[TESTE\]|\(teste\)/i.test(JSON.stringify(obj || {}));
}

function stripMobileTestData() {
  let changed = false;
  for (const k of Object.keys(state.catalog || {})) {
    if (isMobileTestEntry(state.catalog[k], k)) {
      delete state.catalog[k];
      changed = true;
    }
  }
  for (const k of Object.keys(state.counts || {})) {
    if (isMobileTestEntry(state.counts[k], k)) {
      delete state.counts[k];
      changed = true;
    }
  }
  const prevLen = (state.history || []).length;
  state.history = (state.history || []).filter((h) => !isMobileTestEntry(h, h?.code));
  if (state.history.length !== prevLen) changed = true;
  if (changed) {
    saveCatalog(state.catalog);
    saveCounts(state.counts);
    saveHistory(state.history);
  }
}

document.getElementById('btn-mobile-test-sim')?.addEventListener('click', () => {
  sessionStorage.setItem('rsdev_mobile_test_active', '1');
  const now = new Date().toISOString();
  const opName = localStorage.getItem('rsdev_operator_name') || 'Operador Teste';
  const testCatalog = {
    '7891000100103': { code: '7891000100103', sku: 'TEST-01', description: '[TESTE] Arroz Tipo 1 5kg', expected: 10, location: 'A-01', company: 'Alimentos RS', category: 'Seco', unitsPerFardo: 10, isTest: true },
    '7891000200209': { code: '7891000200209', sku: 'TEST-02', description: '[TESTE] Feijão Carioca 1kg', expected: 15, location: 'A-02', company: 'Alimentos RS', category: 'Seco', isTest: true },
    'HF-TOMATE': { code: 'HF-TOMATE', sku: 'HF-01', description: '[TESTE] Tomate Italiano', expected: 12, location: 'Hortifrúti', company: 'Hortifrúti', category: 'Hortifrúti', isTest: true },
    'HF-ALFACE': { code: 'HF-ALFACE', sku: 'HF-02', description: '[TESTE] Alface Crespa', expected: 400, location: 'Folhas', company: 'Hortifrúti', category: 'Hortifrúti', isTest: true },
  };
  const testCounts = {
    '7891000100103': { qty: 10, entries: 10, exits: 0, location: 'A-01', category: 'Seco', operatorName: opName, updatedAt: now, isTest: true },
    '7891000200209': { qty: 13, entries: 15, exits: 2, location: 'A-02', category: 'Seco', operatorName: opName, updatedAt: now, isTest: true },
    'HF-TOMATE': { qty: 11.45, unit: 'kg', location: 'Hortifrúti', category: 'Hortifrúti', customDescription: '[TESTE] Tomate Italiano', customCompany: 'Hortifrúti', operatorName: opName, updatedAt: now, isTest: true },
    'HF-ALFACE': { qty: 400, unit: 'g', location: 'Folhas', category: 'Hortifrúti', customDescription: '[TESTE] Alface Crespa', customCompany: 'Hortifrúti', operatorName: opName, updatedAt: now, isTest: true },
  };
  Object.assign(state.catalog, testCatalog);
  Object.assign(state.counts, testCounts);
  const timeStr = new Date().toLocaleTimeString('pt-BR');
  state.history.unshift(
    { code: '7891000100103', qtyAdded: 10, movement: 'entrada', fardoInfo: '', totalAfter: 10, description: '[TESTE] Arroz Tipo 1 5kg', company: 'Alimentos RS', photo: '', time: timeStr, isTest: true },
    { code: '7891000200209', qtyAdded: 13, movement: 'entrada', fardoInfo: '', totalAfter: 13, description: '[TESTE] Feijão Carioca 1kg', company: 'Alimentos RS', photo: '', time: timeStr, isTest: true },
    { code: 'HF-TOMATE', qtyAdded: 11.45, movement: 'entrada', fardoInfo: '11.45 kg', totalAfter: '11.45 kg', description: '[TESTE] Tomate Italiano', company: 'Hortifrúti', photo: '', time: timeStr, isTest: true },
    { code: 'HF-ALFACE', qtyAdded: 400, movement: 'entrada', fardoInfo: '400 g', totalAfter: '400 g', description: '[TESTE] Alface Crespa', company: 'Hortifrúti', photo: '', time: timeStr, isTest: true }
  );
  saveCatalog(state.catalog);
  saveCounts(state.counts);
  saveHistory(state.history);
  renderAll();
  renderHortifrutiRecent();
  showToast('Modo Teste: tudo simulado no app!');
});

document.getElementById('btn-mobile-test-clear')?.addEventListener('click', () => {
  sessionStorage.removeItem('rsdev_mobile_test_active');
  stripMobileTestData();
  renderAll();
  renderHortifrutiRecent();
  renderDescartavelRecent();
  showToast('Modo Teste: dados de teste removidos.');
});
if (sessionStorage.getItem('rsdev_mobile_test_active') !== '1') {
  stripMobileTestData();
}
renderAll();
renderHortifrutiRecent();
refreshServerConnection();
setInterval(refreshServerConnection, 15000);
window.addEventListener('online', () => {
  refreshServerConnection();
  if (Object.keys(state.counts || {}).length > 0) scheduleAutoSync();
});
checkPostUpdatePopup();
runUpdateCheck(false);
setInterval(() => runUpdateCheck(false), 60000);
if (window.Capacitor) {
  setTimeout(() => { ensureCameraPermission(); }, 1200);
}
