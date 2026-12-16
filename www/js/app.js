import {
  buildAuditRows,
  exportAuditCsv,
  loadState,
  parseCatalogText,
  saveCatalog,
  saveCounts,
  saveHistory,
  saveServerUrl,
} from './storage.js';
import { playBeep, scanWithCamera, triggerHaptic } from './scanner.js';
import { APP_VERSION } from './version.js';

const state = loadState();
let currentFilter = 'all';
let stopCameraFn = null;

// Elementos principais
const els = {
  appVersion: document.getElementById('app-version'),
  statusBadge: document.getElementById('status-badge'),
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
  auditSearch: document.getElementById('audit-search'),
  auditList: document.getElementById('audit-list'),

  catalogCount: document.getElementById('catalog-count'),
  countedCount: document.getElementById('counted-count'),
  unitsCount: document.getElementById('units-count'),

  serverUrl: document.getElementById('server-url'),
  syncLog: document.getElementById('sync-log'),

  cameraModal: document.getElementById('camera-modal'),
  cameraVideo: document.getElementById('camera-video'),
  cameraStatus: document.getElementById('camera-status'),
  toast: document.getElementById('toast'),
};

function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => els.toast.classList.add('hidden'), 2600);
}

function updateOnlineBadge() {
  const online = navigator.onLine;
  els.statusBadge.textContent = online ? 'Wi-Fi / Online' : 'Offline';
  els.statusBadge.className = `badge ${online ? 'badge-online' : 'badge-offline'}`;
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
  if (qrFardoUnits > 0 && els.chkFardoMode.checked) {
    els.fardoUnits.value = qrFardoUnits;
    updateFardoTotalLabel();
  }

  const { qtyToAdd, fardosAdded, unitsPerFardo, isFardo } = getScanIncrement();
  const location = els.locationInput.value.trim();
  const catItem = state.catalog[code];
  const prev = state.counts[code]?.qty || 0;
  const prevFardos = state.counts[code]?.fardos || 0;
  const nextQty = prev + qtyToAdd;
  const nextFardos = prevFardos + fardosAdded;
  const nowIso = new Date().toISOString();

  state.counts[code] = {
    qty: nextQty,
    fardos: nextFardos,
    customDescription: qrDesc || state.counts[code]?.customDescription || '',
    customCompany: qrCompany || state.counts[code]?.customCompany || '',
    customPhoto: qrPhoto || state.counts[code]?.customPhoto || '',
    location: location || state.counts[code]?.location || catItem?.location || '',
    updatedAt: nowIso,
  };

  const resolvedDesc = qrDesc || catItem?.description || 'Item não cadastrado';
  const resolvedCompany = qrCompany || catItem?.company || '';
  const resolvedPhoto = qrPhoto || catItem?.photo || '';
  const resolvedLocation = state.counts[code].location;

  state.history.unshift({
    code,
    qtyAdded: qtyToAdd,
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
  const fardoTxt = isFardo ? ` (+${fardosAdded} fardo×${unitsPerFardo} = +${qtyToAdd} un.)` : '';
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

function renderThumb(photoUrl) {
  if (!photoUrl) return '<div class="product-thumb">📦</div>';
  return `<div class="product-thumb"><img src="${escapeHtml(photoUrl)}" alt="" onerror="this.parentNode.textContent='📦'" /></div>`;
}

function renderRecentHistory() {
  if (state.history.length === 0) {
    els.recentList.innerHTML = '<div class="empty-state">Nenhuma bipagem registrada ainda.</div>';
    return;
  }

  els.recentList.innerHTML = state.history
    .slice(0, 15)
    .map(
      (h) => `
      <div class="list-item">
        ${renderThumb(h.photo || state.catalog[h.code]?.photo)}
        <div class="list-item-info">
          ${h.company || state.catalog[h.code]?.company ? `<div class="list-item-company">${escapeHtml(h.company || state.catalog[h.code]?.company)}</div>` : ''}
          <div class="list-item-desc">${escapeHtml(h.description)}</div>
          <div class="list-item-code">${escapeHtml(h.code)}</div>
          <div class="list-item-meta">${escapeHtml(h.time)} • +${h.qtyAdded} un.${h.fardoInfo ? ' (' + escapeHtml(h.fardoInfo) + ')' : ''}</div>
        </div>
        <div class="list-item-actions">
          <span class="qty-pill">${h.totalAfter}</span>
        </div>
      </div>`
    )
    .join('');
}

function renderAuditList() {
  const query = els.auditSearch.value.trim().toLowerCase();
  const rows = buildAuditRows(state.catalog, state.counts).filter((r) => {
    if (currentFilter === 'divergent' && r.status === 'ok') return false;
    if (currentFilter === 'missing' && r.status !== 'missing') return false;
    if (currentFilter === 'excess' && r.status !== 'excess') return false;
    if (currentFilter === 'uncataloged' && r.status !== 'uncataloged') return false;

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
          <div class="list-item-code">${escapeHtml(r.code)} <span class="tag ${tagClass}">${statusText}</span></div>
          <div class="list-item-meta">Esperado: ${r.expected} • Contado: ${r.counted}${r.fardos ? ' (' + r.fardos + ' fardos)' : ''}${r.location ? ' • Loc: ' + escapeHtml(r.location) : ''}</div>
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
  });
  document.getElementById('btn-qty-plus').addEventListener('click', () => {
    els.qtyStep.value = (parseInt(els.qtyStep.value, 10) || 1) + 1;
    updateFardoTotalLabel();
  });
  els.qtyStep.addEventListener('input', updateFardoTotalLabel);

  els.chkFardoMode.addEventListener('change', () => {
    const active = els.chkFardoMode.checked;
    els.fardoFields.classList.toggle('hidden', !active);
    els.fardoPresets.classList.toggle('hidden', !active);
    els.unitQtyControl.classList.toggle('hidden', active);
    updateFardoTotalLabel();
  });

  els.fardoQty.addEventListener('input', updateFardoTotalLabel);
  els.fardoUnits.addEventListener('input', updateFardoTotalLabel);
  els.fardoPresets.addEventListener('click', (e) => {
    const chip = e.target.closest('[data-fardo-units]');
    if (!chip) return;
    els.fardoUnits.value = chip.dataset.fardoUnits;
    updateFardoTotalLabel();
  });

  // Câmera
  document.getElementById('btn-camera-scan').addEventListener('click', async () => {
    stopCameraFn = await scanWithCamera({
      videoEl: els.cameraVideo,
      modalEl: els.cameraModal,
      onStatus: (msg) => {
        els.cameraStatus.textContent = msg;
        showToast(msg);
      },
      onCode: (code) => registerScan(code),
    });
  });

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
      curr.qty = Math.max(0, curr.qty - last.qtyAdded);
      if (last.fardosAdded) {
        curr.fardos = Math.max(0, (curr.fardos || 0) - last.fardosAdded);
      }
      if (curr.qty === 0 && !state.catalog[last.code]) {
        delete state.counts[last.code];
      }
    }
    saveCounts(state.counts);
    saveHistory(state.history);
    renderAll();
    showToast(`Desfeito: ${last.code} (-${last.qtyAdded})`);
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

  document.getElementById('btn-export-csv').addEventListener('click', () => {
    const rows = buildAuditRows(state.catalog, state.counts);
    exportFile(exportAuditCsv(rows, ';'), `auditoria-${stamp()}.csv`, 'text/csv;charset=utf-8');
  });

  document.getElementById('btn-export-txt').addEventListener('click', () => {
    const rows = buildAuditRows(state.catalog, state.counts);
    const lines = rows.map((r) => `${r.code};${r.counted};${r.location};${r.status}`);
    exportFile(lines.join('\n'), `auditoria-${stamp()}.txt`, 'text/plain;charset=utf-8');
  });

  document.getElementById('btn-export-json').addEventListener('click', () => {
    const rows = buildAuditRows(state.catalog, state.counts);
    exportFile(JSON.stringify({ exportedAt: new Date().toISOString(), itens: rows }, null, 2), `auditoria-${stamp()}.json`, 'application/json');
  });

  // Sincronização Wi-Fi com ColetorPro_Desktop
  els.serverUrl.value = state.serverUrl;
  els.serverUrl.addEventListener('change', () => {
    state.serverUrl = els.serverUrl.value.trim().replace(/\/+$/, '');
    saveServerUrl(state.serverUrl);
  });

  document.getElementById('btn-sync-pull').addEventListener('click', async () => {
    const base = els.serverUrl.value.trim().replace(/\/+$/, '');
    saveServerUrl(base);
    try {
      appendSyncLog(`Conectando em ${base}/api/auditoria/carga ...`);
      const res = await fetch(`${base}/api/auditoria/carga`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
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
      appendSyncLog(`Carga recebida com sucesso (${Object.keys(catalog).length} itens).`);
      showToast('Carga baixada via Wi-Fi!');
    } catch (err) {
      appendSyncLog(`Erro ao baixar carga: ${err.message}`);
      showToast('Falha na conexão com o Desktop.');
    }
  });

  document.getElementById('btn-sync-push').addEventListener('click', async () => {
    const base = els.serverUrl.value.trim().replace(/\/+$/, '');
    saveServerUrl(base);
    const rows = buildAuditRows(state.catalog, state.counts);
    try {
      appendSyncLog(`Enviando ${rows.length} itens para ${base}/api/auditoria/enviar ...`);
      const res = await fetch(`${base}/api/auditoria/enviar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sentAt: new Date().toISOString(),
          totalItens: rows.length,
          itens: rows,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      appendSyncLog('Auditoria enviada com sucesso!');
      showToast('Auditoria enviada ao Desktop!');
    } catch (err) {
      appendSyncLog(`Erro ao enviar auditoria: ${err.message}`);
      showToast('Falha ao enviar para o Desktop.');
    }
  });

  window.addEventListener('online', updateOnlineBadge);
  window.addEventListener('offline', updateOnlineBadge);
}

// Inicialização
if (els.appVersion) {
  els.appVersion.textContent = `v${APP_VERSION}`;
}
updateOnlineBadge();
bindEvents();
updateFardoTotalLabel();
renderAll();
