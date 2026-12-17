const KEYS = {
  CATALOG: 'coletorpro_catalog_v1',
  COUNTS: 'coletorpro_counts_v1',
  HISTORY: 'coletorpro_history_v1',
  SERVER_URL: 'coletorpro_server_url_v1',
  AUTO_SYNC: 'rsdev_auto_sync_v1',
};

export function loadState() {
  return {
    catalog: readJson(KEYS.CATALOG, {}),
    counts: readJson(KEYS.COUNTS, {}),
    history: readJson(KEYS.HISTORY, []),
    serverUrl: localStorage.getItem(KEYS.SERVER_URL) || 'http://192.168.1.100:3000',
    autoSync: localStorage.getItem(KEYS.AUTO_SYNC) === 'true',
  };
}

export function saveCatalog(catalog) {
  localStorage.setItem(KEYS.CATALOG, JSON.stringify(catalog));
}

export function saveCounts(counts) {
  localStorage.setItem(KEYS.COUNTS, JSON.stringify(counts));
}

export function saveHistory(history) {
  localStorage.setItem(KEYS.HISTORY, JSON.stringify(history.slice(0, 100)));
}

export function saveServerUrl(url) {
  localStorage.setItem(KEYS.SERVER_URL, url);
}

export function saveAutoSync(enabled) {
  localStorage.setItem(KEYS.AUTO_SYNC, enabled ? 'true' : 'false');
}

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (err) {
    return fallback;
  }
}

/**
 * Faz o parse de CSV ou TXT (separado por ; ou ,).
 * Colunas esperadas: codigo;sku;descricao;esperado;localizacao;empresa;foto
 */
export function parseCatalogText(text) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const catalog = {};
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const sep = line.includes(';') ? ';' : ',';
    const cols = line.split(sep).map((c) => c.trim().replace(/^"|"$/g, ''));

    // Ignora linha de cabeçalho
    if (i === 0 && /^(codigo|código|barcode|ean)/i.test(cols[0])) {
      continue;
    }

    const code = cols[0];
    if (!code) continue;

    catalog[code] = {
      code,
      sku: cols[1] || '',
      description: cols[2] || `Produto ${code}`,
      expected: Number.isFinite(Number(cols[3])) ? Number(cols[3]) : 0,
      location: cols[4] || '',
      company: cols[5] || '',
      photo: cols[6] || '',
      unitsPerFardo: Number.isFinite(Number(cols[7])) && Number(cols[7]) > 0 ? Number(cols[7]) : 0,
    };
  }
  return catalog;
}

/**
 * Gera lista consolidada da auditoria combinando carga + contagens.
 */
export function buildAuditRows(catalog = {}, counts = {}) {
  const safeCatalog = catalog || {};
  const safeCounts = counts || {};
  const allCodes = new Set([...Object.keys(safeCatalog), ...Object.keys(safeCounts)]);
  const rows = [];

  for (const code of allCodes) {
    const cat = safeCatalog[code];
    const cnt = safeCounts[code];
    const expected = cat ? Number(cat.expected || 0) : 0;
    const counted = cnt ? Number(cnt.qty || 0) : 0;
    const diff = counted - expected;

    let status = 'ok';
    if (!cat) {
      status = 'uncataloged';
    } else if (diff < 0) {
      status = 'missing';
    } else if (diff > 0) {
      status = 'excess';
    }

    rows.push({
      code,
      sku: cat?.sku || '',
      description: cnt?.customDescription || cat?.description || 'Item não cadastrado',
      company: cnt?.customCompany || cat?.company || '',
      photo: cnt?.customPhoto || cat?.photo || '',
      location: cnt?.location || cat?.location || '',
      category: cnt?.category || cat?.category || (cnt?.customCompany === 'Hortifrúti' ? 'Hortifrúti' : 'Seco'),
      unit: cnt?.unit || '',
      expected,
      counted,
      entries: cnt?.entries || 0,
      exits: cnt?.exits || 0,
      fardos: cnt?.fardos || 0,
      diff,
      status,
      operatorName: cnt?.operatorName || '',
      updatedAt: cnt?.updatedAt || null,
    });
  }

  return rows.sort((a, b) => a.code.localeCompare(b.code));
}

export function exportAuditCsv(rows = [], delimiter = ';') {
  const header = ['codigo', 'sku', 'descricao', 'categoria', 'localizacao', 'esperado', 'contado', 'entradas', 'saidas', 'fardos', 'diferenca', 'status', 'funcionario', 'data_hora'].join(delimiter);
  const body = (rows || []).map((r) =>
    [
      r.code,
      r.sku,
      `"${String(r.description).replace(/"/g, '""')}"`,
      r.category || 'Seco',
      r.location,
      r.expected,
      r.counted,
      r.entries || 0,
      r.exits || 0,
      r.fardos || 0,
      r.diff,
      r.status,
      `"${String(r.operatorName || '').replace(/"/g, '""')}"`,
      r.updatedAt ? new Date(r.updatedAt).toLocaleString('pt-BR') : '',
    ].join(delimiter)
  );
  return [header, ...body].join('\n');
}
