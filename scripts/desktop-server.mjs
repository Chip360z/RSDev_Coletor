import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import crypto from 'node:crypto';
import { exec } from 'node:child_process';

// RSDev Coletor Server - Iniciando
const PORT = Number(process.env.PORT) || 3000;
const DESKTOP_DIR = path.resolve('desktop');
const WWW_DIR = path.resolve('www');
const ASSETS_DIR = path.resolve('www', 'assets');
const DATA_DIR = path.join(DESKTOP_DIR, 'data');
const DB_PATH = path.join(DATA_DIR, 'db.json');

function readSystemVersion() {
  let version = '1.0.0';
  let notes = 'Sistema pronto para uso.';
  let apkUrl = 'https://github.com/Chip360z/RSDev_Coletor/releases/latest/download/RSDev-Coletor.apk';
  try {
    const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
    if (pkg.version) version = pkg.version;
  } catch {
    // ignora
  }
  try {
    const vJson = JSON.parse(fs.readFileSync(path.resolve('www', 'version.json'), 'utf8'));
    if (vJson.version) version = vJson.version;
    if (vJson.notes) notes = vJson.notes;
    if (vJson.apkUrl) apkUrl = vJson.apkUrl;
  } catch {
    // ignora
  }
  return { version, notes, apkUrl };
}

const sseClients = new Set();

function broadcastDesktopEvent(type, payload = {}) {
  const msg = `event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const client of sseClients) {
    try {
      client.write(msg);
    } catch {
      sseClients.delete(client);
    }
  }
}

function compareVersions(a, b) {
  const pa = String(a || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length, 3); i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

const GITHUB_RAW_BASE = 'https://raw.githubusercontent.com/Chip360z/RSDev_Coletor/main';
const SELF_UPDATE_FILES = [
  '.nojekyll',
  'index.html',
  'package.json',
  'desktop/index.html',
  'scripts/desktop-server.mjs',
  'www/version.json',
  'www/index.html',
  'www/manifest.json',
  'www/sw.js',
  'www/css/styles.css',
  'www/js/app.js',
  'www/js/scanner.js',
  'www/js/storage.js',
  'www/js/updater.js',
  'www/js/version.js',
  'www/assets/rsdev-logo.svg',
];

let selfUpdateInFlight = false;

async function checkAndApplyGitHubAutoUpdate() {
  if (selfUpdateInFlight) return { updated: false, reason: 'in_progress' };
  selfUpdateInFlight = true;
  try {
    const localInfo = readSystemVersion();
    const res = await fetch(`${GITHUB_RAW_BASE}/www/version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return { updated: false, reason: 'remote_unavailable' };
    const remote = await res.json();
    if (!remote?.version || compareVersions(remote.version, localInfo.version) <= 0) {
      return { updated: false, version: localInfo.version };
    }

    let updatedCount = 0;
    for (const rel of SELF_UPDATE_FILES) {
      try {
        const fileRes = await fetch(`${GITHUB_RAW_BASE}/${rel}?t=${Date.now()}`, { cache: 'no-store' });
        if (!fileRes.ok) continue;
        const content = await fileRes.text();
        const dest = path.resolve(rel);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.writeFileSync(dest, content, 'utf8');
        updatedCount++;
      } catch {
        // segue para os demais arquivos
      }
    }

    if (updatedCount > 0) {
      console.log(`\n[Auto-Update] Sistema atualizado automaticamente no disco para v${remote.version} (${updatedCount} arquivos).`);
      broadcastDesktopEvent('system-updated', {
        version: remote.version,
        notes: remote.notes || 'Nova versão aplicada automaticamente do GitHub.',
      });
      return { updated: true, version: remote.version, notes: remote.notes || '', files: updatedCount };
    }
    return { updated: false, reason: 'no_files_updated' };
  } catch {
    return { updated: false, reason: 'network_error' };
  } finally {
    selfUpdateInFlight = false;
  }
}

function hashSecret(secret) {
  const clean = String(secret || '');
  if (!clean) return '';
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(clean, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

function verifySecret(secret, storedHash, legacyPlain = '') {
  const clean = String(secret || '');
  if (storedHash && storedHash.includes(':')) {
    const [salt, keyHex] = storedHash.split(':');
    const derived = crypto.scryptSync(clean, salt, 32);
    const keyBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  }
  if (legacyPlain) return clean === String(legacyPlain);
  return true;
}

function sanitizeEmployee(emp) {
  return {
    id: emp.id,
    nome: emp.nome,
    cpf: emp.cpf ? '🔒 Protegido' : '',
    matricula: emp.matricula ? '🔒 Protegida' : '',
    cargo: emp.cargo || 'Operador de Coletor',
    ativo: emp.ativo !== false,
    hasPin: Boolean(emp.pinHash || emp.pin),
    createdAt: emp.createdAt,
  };
}

function ensureDb() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DB_PATH)) {
    const initial = {
      employees: [],
      catalog: [],
      audits: [],
    };
    fs.writeFileSync(DB_PATH, JSON.stringify(initial, null, 2), 'utf8');
  }
}

function readDb() {
  ensureDb();
  try {
    return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
  } catch {
    return { employees: [], catalog: [], audits: [] };
  }
}

function writeDb(db) {
  ensureDb();
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2), 'utf8');
}

function getLocalIps() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
      if (raw.length > 10 * 1024 * 1024) {
        reject(new Error('Payload muito grande'));
      }
    });
    req.on('end', () => {
      try {
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new Error('JSON inválido'));
      }
    });
    req.on('error', reject);
  });
}

function openDesktopWindow(url) {
  if (process.platform === 'win32') {
    const candidates = [
      path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
      path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe'),
      path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    ];
    const browserExe = candidates.find((p) => p && fs.existsSync(p));
    if (browserExe) {
      exec(`"${browserExe}" --app="${url}" --start-maximized`);
      return;
    }
    exec(`start "" "${url}"`);
  } else if (process.platform === 'darwin') {
    exec(`open "${url}"`);
  } else {
    exec(`xdg-open "${url}"`);
  }
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end();
    return;
  }

  const reqUrl = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const pathname = reqUrl.pathname;

  try {
    // Versão atual do sistema para sincronizar com o app no celular
    if (req.method === 'GET' && pathname === '/api/app/version') {
      sendJson(res, 200, readSystemVersion());
      return;
    }

    // Baixa e aplica atualização automática do GitHub nos arquivos instalados
    if (req.method === 'POST' && pathname === '/api/desktop/self-update') {
      const result = await checkAndApplyGitHubAutoUpdate();
      sendJson(res, 200, result);
      return;
    }

    // Ping rápido para o coletor detectar o servidor
    if (req.method === 'GET' && pathname === '/api/auditoria/ping') {
      sendJson(res, 200, { ok: true, service: 'RSDev-ColetorPro-Desktop' });
      return;
    }

    // Stream em tempo real (SSE) para atualizar o Desktop assim que o celular sincronizar
    if (req.method === 'GET' && pathname === '/api/desktop/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
        'Access-Control-Allow-Origin': '*',
      });
      res.write('event: connected\ndata: {}\n\n');
      sseClients.add(res);
      req.on('close', () => sseClients.delete(res));
      return;
    }

    // Endpoint usado pelo Coletor Mobile para baixar carga e detectar o servidor
    if (req.method === 'GET' && pathname === '/api/auditoria/carga') {
      const db = readDb();
      sendJson(res, 200, { itens: db.catalog || [] });
      return;
    }

    // Endpoint usado pelo Coletor Mobile para enviar auditoria / coletas
    if (req.method === 'POST' && (pathname === '/api/auditoria/enviar' || pathname === '/api/coletor/enviar')) {
      const body = await readBody(req);
      const db = readDb();
      const entry = {
        id: `AUD-${Date.now()}`,
        sentAt: body.sentAt || new Date().toISOString(),
        operador: body.operador || null,
        totalItens: Number(body.totalItens || (body.itens || []).length || 0),
        itens: Array.isArray(body.itens) ? body.itens : [],
      };
      db.audits = [entry, ...(db.audits || [])].slice(0, 50);
      writeDb(db);
      broadcastDesktopEvent('audit-received', {
        id: entry.id,
        totalItens: entry.totalItens,
        operador: entry.operador,
        sentAt: entry.sentAt,
      });
      sendJson(res, 200, { ok: true, id: entry.id, received: entry.totalItens });
      if (db.dbConfig?.autoSync && db.dbConfig?.type === 'api' && db.dbConfig?.apiUrl) {
        const headers = { 'Content-Type': 'application/json' };
        if (db.dbConfig.apiToken) headers.Authorization = `Bearer ${db.dbConfig.apiToken}`;
        fetch(db.dbConfig.apiUrl, {
          method: 'POST',
          headers,
          body: JSON.stringify(entry),
        }).catch(() => {});
      }
      return;
    }

    // Login seguro (Desktop e Mobile) sem expor senhas
    if (req.method === 'POST' && pathname === '/api/auth/login') {
      const body = await readBody(req);
      const rawUser = String(body.user || '').trim();
      const pin = String(body.pin || '').trim();
      const u = rawUser.toLowerCase();
      const uDigits = rawUser.replace(/\D/g, '');

      if (u === 'admin') {
        if (pin !== '1234') {
          sendJson(res, 401, { error: 'Senha incorreta (padrão admin: Nioh2@2130).' });
          return;
        }
        sendJson(res, 200, {
          ok: true,
          operator: { id: 'ADMIN', nome: 'Administrador', matricula: 'admin', cargo: 'Gestão' },
        });
        return;
      }

      const db = readDb();
      const emp = (db.employees || []).find((e) => {
        if (e.ativo === false) return false;
        const eCpf = String(e.cpf || '').replace(/\D/g, '');
        return (
          String(e.matricula || '').toLowerCase() === u ||
          String(e.nome || '').toLowerCase() === u ||
          (uDigits && eCpf && eCpf === uDigits)
        );
      });

      if (!emp || !verifySecret(pin, emp.pinHash, emp.pin)) {
        sendJson(res, 401, { error: 'Usuário, CPF, matrícula ou senha inválidos.' });
        return;
      }

      sendJson(res, 200, {
        ok: true,
        operator: { id: emp.id, nome: emp.nome, matricula: emp.matricula, cargo: emp.cargo },
      });
      return;
    }

    // Verificar CPF ou Matrícula para recuperação de senha
    if (req.method === 'POST' && pathname === '/api/auth/check-recovery') {
      const body = await readBody(req);
      const rawDoc = String(body.doc || '').trim();
      const docLower = rawDoc.toLowerCase();
      const docDigits = rawDoc.replace(/\D/g, '');
      const db = readDb();
      const emp = (db.employees || []).find((e) => {
        if (e.ativo === false) return false;
        const eCpf = String(e.cpf || '').replace(/\D/g, '');
        return (
          String(e.matricula || '').toLowerCase() === docLower ||
          (docDigits && eCpf && eCpf === docDigits)
        );
      });
      if (!emp) {
        sendJson(res, 404, { error: 'CPF ou matrícula não encontrado.' });
        return;
      }
      sendJson(res, 200, { ok: true, id: emp.id, nome: emp.nome });
      return;
    }

    // Alterar senha após confirmar CPF ou Matrícula
    if (req.method === 'POST' && pathname === '/api/auth/reset-password') {
      const body = await readBody(req);
      const rawDoc = String(body.doc || '').trim();
      const newPin = String(body.newPin || '').trim();
      const docLower = rawDoc.toLowerCase();
      const docDigits = rawDoc.replace(/\D/g, '');
      if (!newPin) {
        sendJson(res, 400, { error: 'Informe a nova senha.' });
        return;
      }
      const db = readDb();
      const emp = (db.employees || []).find((e) => {
        if (e.ativo === false) return false;
        const eCpf = String(e.cpf || '').replace(/\D/g, '');
        return (
          String(e.matricula || '').toLowerCase() === docLower ||
          (docDigits && eCpf && eCpf === docDigits)
        );
      });
      if (!emp) {
        sendJson(res, 404, { error: 'CPF ou matrícula não encontrado.' });
        return;
      }
      emp.pinHash = hashSecret(newPin);
      delete emp.pin;
      writeDb(db);
      sendJson(res, 200, { ok: true });
      return;
    }

    // Lista funcionários ativos para o Coletor Mobile (sem expor senhas)
    if (req.method === 'GET' && pathname === '/api/funcionarios/ativos') {
      const db = readDb();
      const ativos = (db.employees || []).filter((e) => e.ativo !== false).map(sanitizeEmployee);
      sendJson(res, 200, { funcionarios: ativos });
      return;
    }

    // Dados completos do painel Desktop (sem expor senhas)
    if (req.method === 'GET' && pathname === '/api/desktop/dados') {
      const db = readDb();
      const sys = readSystemVersion();
      sendJson(res, 200, {
        employees: (db.employees || []).map(sanitizeEmployee),
        catalog: db.catalog || [],
        audits: db.audits || [],
        romaneios: db.romaneios || [],
        solicitacoes: db.solicitacoes || [],
        rotas: db.rotas || [],
        destinos: db.destinos || [],
        sectorPermissions: db.sectorPermissions || null,
        serverIps: getLocalIps(),
        port: PORT,
        appVersion: sys.version,
        versionNotes: sys.notes,
        apkUrl: sys.apkUrl,
      });
      return;
    }

    // Cadastrar funcionário (com validação de duplicidade por CPF ou Matrícula)
    if (req.method === 'POST' && pathname === '/api/funcionarios') {
      const body = await readBody(req);
      const nome = String(body.nome || '').trim();
      const cpfRaw = String(body.cpf || '').trim();
      const cpfDigits = cpfRaw.replace(/\D/g, '');
      const matricula = String(body.matricula || '').trim();
      const cargo = String(body.cargo || 'Operador de Coletor').trim();
      const pin = String(body.pin || '').trim();

      if (!nome) {
        sendJson(res, 400, { error: 'Informe o nome do funcionário.' });
        return;
      }

      if (!cpfDigits && !matricula) {
        sendJson(res, 400, { error: 'Informe o CPF ou a Matrícula do funcionário.' });
        return;
      }

      if (cpfDigits && cpfDigits.length !== 11) {
        sendJson(res, 400, { error: 'CPF inválido. Informe os 11 dígitos.' });
        return;
      }

      const db = readDb();
      const employees = db.employees || [];
      const duplicate = employees.find((e) => {
        const eCpf = String(e.cpf || '').replace(/\D/g, '');
        const eMat = String(e.matricula || '').trim().toLowerCase();
        if (cpfDigits && eCpf && eCpf === cpfDigits) return true;
        if (matricula && eMat && eMat === matricula.toLowerCase()) return true;
        return false;
      });

      if (duplicate) {
        sendJson(res, 409, {
          error: `Funcionário já cadastrado (${duplicate.nome}) com este CPF ou matrícula.`,
        });
        return;
      }

      const emp = {
        id: `EMP-${Date.now()}`,
        nome,
        cpf: cpfDigits,
        matricula: matricula || cpfDigits,
        cargo,
        pinHash: pin ? hashSecret(pin) : '',
        ativo: true,
        createdAt: new Date().toISOString(),
      };
      db.employees = [emp, ...employees];
      writeDb(db);
      sendJson(res, 201, { ok: true, employee: sanitizeEmployee(emp) });
      return;
    }

    // Ativar / desativar funcionário
    if (req.method === 'PATCH' && pathname.startsWith('/api/funcionarios/')) {
      const id = decodeURIComponent(pathname.replace('/api/funcionarios/', ''));
      const body = await readBody(req);
      const db = readDb();
      const emp = (db.employees || []).find((e) => e.id === id);
      if (!emp) {
        sendJson(res, 404, { error: 'Funcionário não encontrado.' });
        return;
      }
      if (typeof body.ativo === 'boolean') emp.ativo = body.ativo;
      writeDb(db);
      sendJson(res, 200, { ok: true, employee: emp });
      return;
    }

    // Remover funcionário
    if (req.method === 'DELETE' && pathname.startsWith('/api/funcionarios/')) {
      const id = decodeURIComponent(pathname.replace('/api/funcionarios/', ''));
      const db = readDb();
      db.employees = (db.employees || []).filter((e) => e.id !== id);
      writeDb(db);
      sendJson(res, 200, { ok: true });
      return;
    }

    // Romaneios de separação (Mercadoria e Hortifrúti)
    if (req.method === 'GET' && pathname === '/api/romaneios') {
      const db = readDb();
      sendJson(res, 200, { romaneios: db.romaneios || [] });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/romaneios') {
      const body = await readBody(req);
      const tipo = String(body.tipo || 'Mercadoria').trim();
      const destino = String(body.destino || '').trim();
      const itens = Array.isArray(body.itens) ? body.itens : [];
      if (!destino || itens.length === 0) {
        sendJson(res, 400, { error: 'Informe o destino e adicione pelo menos 1 item ao romaneio.' });
        return;
      }
      const db = readDb();
      const list = Array.isArray(db.romaneios) ? db.romaneios : [];
      const rom = {
        id: `ROM-${Date.now()}`,
        numero: String(list.length + 1).padStart(4, '0'),
        tipo,
        destino,
        empresaDados: body.empresaDados || {
          empresa: destino,
          cnpj: String(body.cnpj || '').trim(),
          telefone: String(body.telefone || '').trim(),
          endereco: String(body.endereco || '').trim(),
          cidade: String(body.cidade || '').trim(),
        },
        responsavel: String(body.responsavel || 'Separador').trim(),
        observacao: String(body.observacao || '').trim(),
        itens,
        status: 'Pendente',
        createdAt: new Date().toISOString(),
      };
      db.romaneios = [rom, ...list];
      writeDb(db);
      broadcastDesktopEvent('romaneio-updated', { id: rom.id, numero: rom.numero });
      sendJson(res, 201, { ok: true, romaneio: rom });
      return;
    }

    if (req.method === 'PATCH' && pathname.startsWith('/api/romaneios/')) {
      const id = decodeURIComponent(pathname.replace('/api/romaneios/', ''));
      const body = await readBody(req);
      const db = readDb();
      const rom = (db.romaneios || []).find((r) => r.id === id);
      if (!rom) {
        sendJson(res, 404, { error: 'Romaneio não encontrado.' });
        return;
      }
      if (body.status) rom.status = String(body.status);
      rom.updatedAt = new Date().toISOString();
      writeDb(db);
      sendJson(res, 200, { ok: true, romaneio: rom });
      return;
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/romaneios/')) {
      const id = decodeURIComponent(pathname.replace('/api/romaneios/', ''));
      const db = readDb();
      db.romaneios = (db.romaneios || []).filter((r) => r.id !== id);
      writeDb(db);
      sendJson(res, 200, { ok: true });
      return;
    }

    // Solicitações de mercadorias de outras empresas / filiais para o estoque
    if (req.method === 'GET' && pathname === '/api/solicitacoes') {
      const db = readDb();
      sendJson(res, 200, { solicitacoes: db.solicitacoes || [] });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/solicitacoes') {
      const body = await readBody(req);
      const empresaSolicitante = String(body.empresaSolicitante || '').trim();
      const solicitanteNome = String(body.solicitanteNome || '').trim();
      const itens = Array.isArray(body.itens) ? body.itens : [];
      if (!empresaSolicitante || !solicitanteNome || !itens.length) {
        sendJson(res, 400, { error: 'Informe a empresa, o nome do funcionário e pelo menos 1 item.' });
        return;
      }
      const db = readDb();
      const list = Array.isArray(db.solicitacoes) ? db.solicitacoes : [];
      const numero = String(list.length + 1).padStart(4, '0');
      const sol = {
        id: `SOL-${Date.now()}`,
        numero,
        empresaSolicitante,
        solicitanteNome,
        solicitanteContato: String(body.solicitanteContato || '').trim(),
        categoria: String(body.categoria || 'Mercadoria + Hortifrúti').trim(),
        prioridade: String(body.prioridade || 'Normal').trim(),
        observacao: String(body.observacao || '').trim(),
        itens,
        status: 'Pendente',
        createdAt: new Date().toISOString(),
      };
      db.solicitacoes = [sol, ...list];

      // Registra também os itens da solicitação nas movimentações / auditoria de estoque
      const nowIso = sol.createdAt;
      const catalogList = Array.isArray(db.catalog) ? db.catalog : [];
      const auditItens = itens.map((it, idx) => {
        const desc = String(it.descricao || '').trim();
        const catMatch = catalogList.find((p) => String(p.descricao || p.description || '').toLowerCase() === desc.toLowerCase());
        const unit = String(it.unidade || 'UNIDADE');
        const cat = sol.categoria === 'Hortifrúti'
          ? 'Hortifrúti'
          : (sol.categoria === 'Descartáveis' ? 'Descartáveis' : (/^(kg|g)$/i.test(unit) ? 'Hortifrúti' : (catMatch?.categoria || 'Seco')));
        const qty = Number(it.quantidade) || 0;
        return {
          code: catMatch?.codigo || catMatch?.code || `SOL-${numero}-${idx + 1}`,
          description: desc,
          category: cat,
          location: empresaSolicitante,
          unit: cat === 'Hortifrúti' ? (/^g$/i.test(unit) ? 'g' : 'kg') : '',
          unitType: unit,
          movement: 'saida',
          expected: qty,
          counted: qty,
          entries: 0,
          exits: qty,
          fardos: 0,
          diff: 0,
          status: 'ok',
          operatorName: `${solicitanteNome} (${empresaSolicitante})`,
          updatedAt: nowIso,
        };
      });
      const audits = Array.isArray(db.audits) ? db.audits : [];
      audits.unshift({
        id: `AUD-SOL-${Date.now()}`,
        sentAt: nowIso,
        operador: { nome: `${solicitanteNome} (${empresaSolicitante})` },
        totalItens: auditItens.length,
        itens: auditItens,
      });
      db.audits = audits.slice(0, 100);

      writeDb(db);
      broadcastDesktopEvent('solicitacao', { id: sol.id, numero: sol.numero, empresaSolicitante: sol.empresaSolicitante });
      sendJson(res, 201, { ok: true, solicitacao: sol });
      return;
    }

    if (req.method === 'PATCH' && pathname.startsWith('/api/solicitacoes/')) {
      const id = decodeURIComponent(pathname.replace('/api/solicitacoes/', ''));
      const body = await readBody(req);
      const db = readDb();
      const sol = (db.solicitacoes || []).find((s) => s.id === id);
      if (!sol) {
        sendJson(res, 404, { error: 'Solicitação não encontrada.' });
        return;
      }
      if (body.status) sol.status = String(body.status);
      if (body.romaneioId) sol.romaneioId = String(body.romaneioId);
      if (body.recebidoPorCD) sol.recebidoPorCD = String(body.recebidoPorCD);
      if (body.recebidoEm) sol.recebidoEm = String(body.recebidoEm);
      if (body.liberacaoStatus !== undefined) sol.liberacaoStatus = String(body.liberacaoStatus);
      if (body.liberacaoSolicitadaPor !== undefined) sol.liberacaoSolicitadaPor = String(body.liberacaoSolicitadaPor);
      if (body.liberacaoSolicitadaEm !== undefined) sol.liberacaoSolicitadaEm = String(body.liberacaoSolicitadaEm);
      if (body.chefeAprovador !== undefined) sol.chefeAprovador = String(body.chefeAprovador);
      if (body.liberacaoAprovadaEm !== undefined) sol.liberacaoAprovadaEm = String(body.liberacaoAprovadaEm);
      if (body.despacho && typeof body.despacho === 'object') sol.despacho = body.despacho;
      sol.updatedAt = new Date().toISOString();
      writeDb(db);
      sendJson(res, 200, { ok: true, solicitacao: sol });
      return;
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/solicitacoes/')) {
      const id = decodeURIComponent(pathname.replace('/api/solicitacoes/', ''));
      const db = readDb();
      db.solicitacoes = (db.solicitacoes || []).filter((s) => s.id !== id);
      writeDb(db);
      sendJson(res, 200, { ok: true });
      return;
    }

    // Rotas de motoristas criadas pelo Chefe
    if (req.method === 'GET' && pathname === '/api/rotas') {
      const db = readDb();
      sendJson(res, 200, { rotas: db.rotas || [] });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/rotas') {
      const body = await readBody(req);
      const motorista = String(body.motorista || '').trim();
      const locais = Array.isArray(body.locais) ? body.locais : [];
      if (!motorista || !locais.length) {
        sendJson(res, 400, { error: 'Informe o motorista e pelo menos 1 local de entrega.' });
        return;
      }
      const db = readDb();
      const list = Array.isArray(db.rotas) ? db.rotas : [];
      const numero = String(list.length + 1).padStart(4, '0');
      const rota = {
        id: `ROTA-${Date.now()}`,
        numero,
        chefeNome: String(body.chefeNome || 'Gestor / Chefe').trim(),
        dataRota: String(body.dataRota || new Date().toISOString().slice(0, 10)).trim(),
        turno: String(body.turno || 'Manhã').trim(),
        motorista,
        motoristaTel: String(body.motoristaTel || '').trim(),
        placa: String(body.placa || '').trim(),
        ajudantes: String(body.ajudantes || '').trim(),
        locais,
        status: 'Liberada pelo Chefe',
        createdAt: new Date().toISOString(),
      };
      db.rotas = [rota, ...list];
      writeDb(db);
      sendJson(res, 201, { ok: true, rota });
      return;
    }

    if (req.method === 'PATCH' && pathname.startsWith('/api/rotas/')) {
      const id = decodeURIComponent(pathname.replace('/api/rotas/', ''));
      const body = await readBody(req);
      const db = readDb();
      const rota = (db.rotas || []).find((r) => r.id === id);
      if (!rota) {
        sendJson(res, 404, { error: 'Rota não encontrada.' });
        return;
      }
      if (body.status) rota.status = String(body.status);
      rota.updatedAt = new Date().toISOString();
      writeDb(db);
      sendJson(res, 200, { ok: true, rota });
      return;
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/rotas/')) {
      const id = decodeURIComponent(pathname.replace('/api/rotas/', ''));
      const db = readDb();
      db.rotas = (db.rotas || []).filter((r) => r.id !== id);
      writeDb(db);
      sendJson(res, 200, { ok: true });
      return;
    }

    // Cadastro de empresas/localidades de destino
    if (req.method === 'POST' && pathname === '/api/desktop/destinos') {
      const body = await readBody(req);
      const empresa = String(body.empresa || '').trim();
      if (!empresa) {
        sendJson(res, 400, { error: 'Informe o nome da empresa de destino.' });
        return;
      }
      const db = readDb();
      const list = Array.isArray(db.destinos) ? db.destinos : [];
      const dest = {
        id: `DEST-${Date.now()}`,
        empresa,
        cnpj: String(body.cnpj || '').trim(),
        telefone: String(body.telefone || '').trim(),
        endereco: String(body.endereco || '').trim(),
        cidade: String(body.cidade || '').trim(),
        createdAt: new Date().toISOString(),
      };
      const idx = list.findIndex((d) => d.empresa.toLowerCase() === empresa.toLowerCase());
      if (idx >= 0) list[idx] = { ...list[idx], ...dest, id: list[idx].id };
      else list.unshift(dest);
      db.destinos = list;
      writeDb(db);
      sendJson(res, 201, { ok: true, destino: dest });
      return;
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/desktop/destinos/')) {
      const id = decodeURIComponent(pathname.replace('/api/desktop/destinos/', ''));
      const db = readDb();
      db.destinos = (db.destinos || []).filter((d) => d.id !== id);
      writeDb(db);
      sendJson(res, 200, { ok: true });
      return;
    }

    // Salvar carga enviada pelo Desktop
    if (req.method === 'POST' && pathname === '/api/desktop/carga') {
      const body = await readBody(req);
      const itens = Array.isArray(body.itens) ? body.itens : [];
      const db = readDb();
      db.catalog = itens;
      writeDb(db);
      sendJson(res, 200, { ok: true, count: itens.length });
      return;
    }

    // Cadastrar ou atualizar produto individual no sistema
    if (req.method === 'POST' && pathname === '/api/desktop/produtos') {
      const body = await readBody(req);
      const codigo = String(body.codigo || '').trim();
      const descricao = String(body.descricao || '').trim();
      if (!codigo || !descricao) {
        sendJson(res, 400, { error: 'Informe o código e a descrição do produto.' });
        return;
      }
      const db = readDb();
      const list = Array.isArray(db.catalog) ? db.catalog : [];
      const prod = {
        codigo,
        sku: String(body.sku || '').trim(),
        descricao,
        categoria: String(body.categoria || 'Seco').trim(),
        unidade: String(body.unidade || 'UNIDADE').trim(),
        esperado: Number(body.esperado) || 0,
        localizacao: String(body.localizacao || '').trim(),
        empresa: String(body.empresa || '').trim(),
        valor: Number(body.valor) || 0,
        dataCompra: String(body.dataCompra || '').trim(),
        foto: String(body.foto || '').trim(),
        updatedAt: new Date().toISOString(),
      };
      const idx = list.findIndex((p) => String(p.codigo || p.code) === codigo);
      if (idx >= 0) {
        list[idx] = { ...list[idx], ...prod };
      } else {
        list.unshift(prod);
      }
      db.catalog = list;
      writeDb(db);
      sendJson(res, 201, { ok: true, product: prod });
      return;
    }

    // Busca automática de produto por código de barras na internet (OpenFoodFacts / OpenProductsFacts / UPCitemdb)
    if (req.method === 'GET' && pathname === '/api/produto/lookup') {
      const code = String(url.searchParams.get('code') || '').trim();
      const shouldSave = url.searchParams.get('save') !== '0';
      if (!code) {
        sendJson(res, 400, { found: false, error: 'Código não informado.' });
        return;
      }
      const db = readDb();
      const list = Array.isArray(db.catalog) ? db.catalog : [];
      const existing = list.find((p) => String(p.codigo || p.code) === code);
      if (existing) {
        sendJson(res, 200, { found: true, source: 'local', produto: existing });
        return;
      }

      let foundProd = null;
      let source = '';

      // 1. OpenFoodFacts + OpenProductsFacts
      for (const apiBase of [
        { name: 'OpenFoodFacts', url: `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json` },
        { name: 'OpenProductsFacts', url: `https://world.openproductsfacts.org/api/v2/product/${encodeURIComponent(code)}.json` },
      ]) {
        if (foundProd) break;
        try {
          const r = await fetch(apiBase.url, { signal: AbortSignal.timeout(4500) });
          if (r.ok) {
            const j = await r.json();
            const p = j?.product;
            const nome = String(p?.product_name_pt || p?.product_name || p?.generic_name_pt || p?.generic_name || '').trim();
            if (j?.status === 1 && nome) {
              const catRaw = String(p?.categories || '').toLowerCase();
              const categoria = /(descart|copo|sacola|embalag|talher)/.test(catRaw)
                ? 'Descartáveis'
                : (/(fruta|verdura|legume|hortifruti)/.test(catRaw) ? 'Hortifrúti' : 'Seco');
              foundProd = {
                codigo: code,
                sku: '',
                descricao: nome,
                categoria,
                unidade: 'UNIDADE',
                esperado: 0,
                localizacao: '',
                empresa: String(p?.brands || '').split(',')[0].trim(),
                foto: String(p?.image_front_small_url || p?.image_url || '').trim(),
                updatedAt: new Date().toISOString(),
              };
              source = apiBase.name;
            }
          }
        } catch {
          // tenta próxima fonte
        }
      }

      // 2. Fallback UPCitemdb
      if (!foundProd) {
        try {
          const r = await fetch(`https://api.upcitemdb.com/prod/trial/lookup?upc=${encodeURIComponent(code)}`, {
            signal: AbortSignal.timeout(4500),
          });
          if (r.ok) {
            const j = await r.json();
            const item = j?.items?.[0];
            if (item?.title) {
              foundProd = {
                codigo: code,
                sku: '',
                descricao: String(item.title).trim(),
                categoria: 'Seco',
                unidade: 'UNIDADE',
                esperado: 0,
                localizacao: '',
                empresa: String(item.brand || '').trim(),
                foto: String(item.images?.[0] || '').trim(),
                updatedAt: new Date().toISOString(),
              };
              source = 'UPCitemdb';
            }
          }
        } catch {
          // ignora
        }
      }

      if (!foundProd) {
        sendJson(res, 200, { found: false });
        return;
      }

      if (shouldSave) {
        list.unshift(foundProd);
        db.catalog = list;
        writeDb(db);
      }
      sendJson(res, 200, { found: true, source, produto: foundProd });
      return;
    }

    // Remover produto cadastrado
    if (req.method === 'DELETE' && pathname.startsWith('/api/desktop/produtos/')) {
      const codigo = decodeURIComponent(pathname.replace('/api/desktop/produtos/', ''));
      const db = readDb();
      db.catalog = (db.catalog || []).filter((p) => String(p.codigo || p.code) !== codigo);
      writeDb(db);
      sendJson(res, 200, { ok: true });
      return;
    }

    // Configuração de permissões por setor (Área Administrativa)
    if (req.method === 'GET' && pathname === '/api/desktop/sector-permissions') {
      const db = readDb();
      sendJson(res, 200, { sectorPermissions: db.sectorPermissions || null });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/desktop/sector-permissions') {
      const body = await readBody(req);
      const db = readDb();
      db.sectorPermissions = body?.sectorPermissions || {};
      writeDb(db);
      sendJson(res, 200, { ok: true, sectorPermissions: db.sectorPermissions });
      return;
    }

    // Configuração do Banco de Dados / ERP da empresa
    if (req.method === 'GET' && pathname === '/api/desktop/db-config') {
      const db = readDb();
      const cfg = db.dbConfig || { type: 'local', host: '', port: '', database: '', username: '', apiUrl: '', pullUrl: '', autoSync: false };
      sendJson(res, 200, {
        type: cfg.type || 'local',
        host: cfg.host || '',
        port: cfg.port || '',
        database: cfg.database || '',
        username: cfg.username || '',
        hasPassword: Boolean(cfg.password),
        apiUrl: cfg.apiUrl || '',
        pullUrl: cfg.pullUrl || '',
        hasApiToken: Boolean(cfg.apiToken),
        autoSync: Boolean(cfg.autoSync),
        updatedAt: cfg.updatedAt || null,
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/desktop/db-config') {
      const body = await readBody(req);
      const db = readDb();
      const prev = db.dbConfig || {};
      db.dbConfig = {
        type: String(body.type || 'local'),
        host: String(body.host || '').trim(),
        port: String(body.port || '').trim(),
        database: String(body.database || '').trim(),
        username: String(body.username || '').trim(),
        password: body.password ? String(body.password) : (prev.password || ''),
        apiUrl: String(body.apiUrl || '').trim(),
        pullUrl: String(body.pullUrl || '').trim(),
        apiToken: body.apiToken ? String(body.apiToken).trim() : (prev.apiToken || ''),
        autoSync: Boolean(body.autoSync),
        updatedAt: new Date().toISOString(),
      };
      writeDb(db);
      sendJson(res, 200, { ok: true, message: 'Configuração do banco salva com sucesso.' });
      return;
    }

    // Puxar produtos, empresas de destino e funcionários do banco/API da empresa
    if (req.method === 'POST' && pathname === '/api/desktop/db-pull') {
      const body = await readBody(req);
      const db = readDb();
      const cfg = { ...(db.dbConfig || {}), ...(body || {}) };
      const targetUrl = String(cfg.pullUrl || cfg.apiUrl || '').trim();
      if (!targetUrl) {
        sendJson(res, 400, { error: 'Informe a URL de consulta / API da empresa para puxar os dados.' });
        return;
      }
      try {
        const headers = {};
        const token = cfg.apiToken || db.dbConfig?.apiToken;
        if (token) headers.Authorization = `Bearer ${token}`;
        const resp = await fetch(targetUrl, { method: 'GET', headers });
        if (!resp.ok) {
          sendJson(res, 502, { error: `Servidor da empresa retornou HTTP ${resp.status}.` });
          return;
        }
        const payload = await resp.json();
        const prods = Array.isArray(payload) ? payload : (payload.produtos || payload.catalog || payload.itens || []);
        const dests = Array.isArray(payload?.destinos || payload?.empresas) ? (payload.destinos || payload.empresas) : [];

        const catalog = Array.isArray(db.catalog) ? db.catalog : [];
        let prodCount = 0;
        for (const p of prods) {
          const codigo = String(p.codigo || p.code || '').trim();
          const descricao = String(p.descricao || p.description || '').trim();
          if (!codigo || !descricao) continue;
          const idx = catalog.findIndex((c) => String(c.codigo || c.code) === codigo);
          const item = {
            codigo,
            sku: String(p.sku || '').trim(),
            descricao,
            categoria: String(p.categoria || p.category || 'Seco'),
            unidade: String(p.unidade || p.unit || 'UNIDADE'),
            esperado: Number(p.esperado ?? p.expected ?? 0) || 0,
            localizacao: String(p.localizacao || p.location || ''),
            empresa: String(p.empresa || p.company || ''),
            updatedAt: new Date().toISOString(),
          };
          if (idx >= 0) catalog[idx] = { ...catalog[idx], ...item };
          else catalog.unshift(item);
          prodCount++;
        }
        db.catalog = catalog;

        const destinos = Array.isArray(db.destinos) ? db.destinos : [];
        let destCount = 0;
        for (const d of dests) {
          const empresa = String(d.empresa || d.nome || '').trim();
          if (!empresa) continue;
          const idx = destinos.findIndex((x) => x.empresa.toLowerCase() === empresa.toLowerCase());
          const entry = {
            id: idx >= 0 ? destinos[idx].id : `DEST-${Date.now()}-${destCount}`,
            empresa,
            cnpj: String(d.cnpj || '').trim(),
            telefone: String(d.telefone || '').trim(),
            endereco: String(d.endereco || '').trim(),
            cidade: String(d.cidade || '').trim(),
            createdAt: new Date().toISOString(),
          };
          if (idx >= 0) destinos[idx] = entry;
          else destinos.unshift(entry);
          destCount++;
        }
        db.destinos = destinos;
        writeDb(db);
        sendJson(res, 200, {
          ok: true,
          message: `Importado do banco da empresa: ${prodCount} produto(s) e ${destCount} empresa(s) de destino.`,
        });
      } catch (err) {
        sendJson(res, 502, { error: `Erro ao buscar dados da empresa: ${err.message}` });
      }
      return;
    }

    // Limpar dados de teste salvos no banco
    if (req.method === 'POST' && pathname === '/api/desktop/clear-test') {
      const db = readDb();
      const testCodes = new Set(['7891000100103', '7891000200209', 'HF-TOMATE', 'DESC-COPO200']);
      const isTestObj = (obj) => /\(teste\)|\[teste\]|operador teste|separador teste|funcionário teste|chefe teste/i.test(JSON.stringify(obj || {}));
      db.audits = (db.audits || []).filter((a) => !isTestObj(a) && !String(a.id || '').startsWith('AUD-TEST'));
      db.romaneios = (db.romaneios || []).filter((r) => !isTestObj(r) && !String(r.id || '').startsWith('ROM-T'));
      db.catalog = (db.catalog || []).filter((p) => !isTestObj(p) && !testCodes.has(String(p.codigo || p.code || '')));
      db.destinos = (db.destinos || []).filter((d) => !isTestObj(d));
      db.solicitacoes = (db.solicitacoes || []).filter((s) => !isTestObj(s) && !String(s.id || '').startsWith('SOL-T'));
      db.rotas = (db.rotas || []).filter((r) => !isTestObj(r) && !String(r.id || '').startsWith('ROTA-T'));
      writeDb(db);
      sendJson(res, 200, { ok: true, message: 'Dados de teste removidos com sucesso.' });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/desktop/db-test') {
      const body = await readBody(req);
      const db = readDb();
      const cfg = { ...(db.dbConfig || {}), ...(body || {}) };
      const type = String(cfg.type || 'local');

      if (type === 'local') {
        sendJson(res, 200, { ok: true, message: 'Banco local (JSON) ativo e operando normalmente.' });
        return;
      }

      if (type === 'api') {
        const apiUrl = String(cfg.apiUrl || '').trim();
        if (!apiUrl) {
          sendJson(res, 400, { error: 'Informe a URL da API / Webhook da empresa.' });
          return;
        }
        const started = Date.now();
        try {
          const headers = {};
          const token = cfg.apiToken || db.dbConfig?.apiToken;
          if (token) headers.Authorization = `Bearer ${token}`;
          const resp = await fetch(apiUrl, { method: 'GET', headers });
          sendJson(res, 200, {
            ok: true,
            message: `Servidor API respondeu (HTTP ${resp.status}) em ${Date.now() - started} ms.`,
          });
        } catch (err) {
          sendJson(res, 502, { error: `Falha ao conectar na API: ${err.message}` });
        }
        return;
      }

      const host = String(cfg.host || '').trim();
      const defaultPorts = { postgres: 5432, mysql: 3306, mssql: 1433, oracle: 1521 };
      const port = Number(cfg.port) || defaultPorts[type] || 5432;
      if (!host) {
        sendJson(res, 400, { error: 'Informe o Host / IP do servidor de banco de dados.' });
        return;
      }
      const started = Date.now();
      await new Promise((resolve) => {
        const socket = net.createConnection({ host, port });
        let settled = false;
        const finish = (status, payload) => {
          if (settled) return;
          settled = true;
          socket.destroy();
          sendJson(res, status, payload);
          resolve();
        };
        socket.setTimeout(3000);
        socket.on('connect', () => {
          finish(200, {
            ok: true,
            message: `Conexão TCP com ${host}:${port} (${type.toUpperCase()}) OK em ${Date.now() - started} ms.`,
          });
        });
        socket.on('timeout', () => {
          finish(504, { error: `Tempo esgotado ao conectar em ${host}:${port}.` });
        });
        socket.on('error', (err) => {
          finish(502, { error: `Não foi possível conectar em ${host}:${port} (${err.code || err.message}).` });
        });
      });
      return;
    }

    // Servir assets da empresa (logo)
    if (req.method === 'GET' && pathname.startsWith('/assets/')) {
      const safeAsset = path.basename(pathname);
      const assetPath = path.join(ASSETS_DIR, safeAsset);
      if (!fs.existsSync(assetPath)) {
        res.writeHead(404);
        res.end();
        return;
      }
      const ext = path.extname(assetPath).toLowerCase();
      const mime = ext === '.svg' ? 'image/svg+xml' : ext === '.png' ? 'image/png' : 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': mime, 'Cache-Control': 'no-store' });
      fs.createReadStream(assetPath).pipe(res);
      return;
    }

    // Servir interface do Coletor (www) em /coletor/ para rodar também direto no PC
    if (req.method === 'GET' && (pathname === '/coletor' || pathname.startsWith('/coletor/'))) {
      const rel = pathname === '/coletor' || pathname === '/coletor/' ? 'index.html' : pathname.replace(/^\/coletor\//, '');
      const safeRel = path.normalize(rel).replace(/^(\.\.[/\\])+/, '');
      const filePath = path.join(WWW_DIR, safeRel);
      if (!filePath.startsWith(WWW_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        res.writeHead(404);
        res.end('Não encontrado');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      const mimeMap = {
        '.html': 'text/html; charset=utf-8',
        '.js': 'application/javascript; charset=utf-8',
        '.css': 'text/css; charset=utf-8',
        '.json': 'application/json; charset=utf-8',
        '.svg': 'image/svg+xml',
        '.png': 'image/png',
      };
      res.writeHead(200, { 'Content-Type': mimeMap[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(filePath).pipe(res);
      return;
    }

    // Servir interface Desktop
    if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
      const htmlPath = path.join(DESKTOP_DIR, 'index.html');
      if (!fs.existsSync(htmlPath)) {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('desktop/index.html não encontrado.');
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
      fs.createReadStream(htmlPath).pipe(res);
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Rota não encontrada');
  } catch (err) {
    sendJson(res, 500, { error: err.message || 'Erro interno' });
  }
});

const IS_BACKGROUND = process.argv.includes('--background') || process.env.RSDEV_BACKGROUND === '1';

server.on('error', async (err) => {
  if (err && err.code === 'EADDRINUSE') {
    const localUrl = `http://127.0.0.1:${PORT}`;
    console.log(`\nA porta ${PORT} já está em uso. Abrindo janela Desktop em ${localUrl}...\n`);
    if (!IS_BACKGROUND) openDesktopWindow(localUrl);
    return;
  }
  console.error('Erro no servidor Desktop:', err);
  process.exit(1);
});

server.listen(PORT, '0.0.0.0', () => {
  const ips = getLocalIps();
  const localUrl = `http://127.0.0.1:${PORT}`;
  console.log(`\nRSDev ColetorPro Desktop rodando em:\n  Local: ${localUrl}`);
  ips.forEach((ip) => console.log(`  Wi-Fi: http://${ip}:${PORT}`));
  console.log('\nPressione Ctrl+C para encerrar.\n');
  if (!IS_BACKGROUND) openDesktopWindow(localUrl);
  setTimeout(() => { checkAndApplyGitHubAutoUpdate(); }, 5000);
  setInterval(() => { checkAndApplyGitHubAutoUpdate(); }, 5 * 60 * 1000);
});
