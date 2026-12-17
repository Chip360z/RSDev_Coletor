import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import crypto from 'node:crypto';
import { exec } from 'node:child_process';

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
          sendJson(res, 401, { error: 'Senha incorreta (padrão admin: 1234).' });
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

    // Configuração do Banco de Dados / ERP da empresa
    if (req.method === 'GET' && pathname === '/api/desktop/db-config') {
      const db = readDb();
      const cfg = db.dbConfig || { type: 'local', host: '', port: '', database: '', username: '', apiUrl: '', autoSync: false };
      sendJson(res, 200, {
        type: cfg.type || 'local',
        host: cfg.host || '',
        port: cfg.port || '',
        database: cfg.database || '',
        username: cfg.username || '',
        hasPassword: Boolean(cfg.password),
        apiUrl: cfg.apiUrl || '',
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
        apiToken: body.apiToken ? String(body.apiToken).trim() : (prev.apiToken || ''),
        autoSync: Boolean(body.autoSync),
        updatedAt: new Date().toISOString(),
      };
      writeDb(db);
      sendJson(res, 200, { ok: true, message: 'Configuração do banco salva com sucesso.' });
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
