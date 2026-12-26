import { APP_VERSION } from './version.js';

const VERSION_JSON_URL =
  'https://raw.githubusercontent.com/Chip360z/RSDev_Coletor/main/www/version.json';
const RELEASES_API_URL =
  'https://api.github.com/repos/Chip360z/RSDev_Coletor/releases/latest';
const DEFAULT_APK_URL =
  'https://github.com/Chip360z/RSDev_Coletor/releases/latest/download/RSDev-Coletor.apk';
const DEFAULT_RELEASES_URL =
  'https://github.com/Chip360z/RSDev_Coletor/releases/latest';

export function compareVersions(a, b) {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export async function checkForAppUpdate() {
  if (!navigator.onLine) {
    return {
      hasUpdate: false,
      offline: true,
      currentVersion: APP_VERSION,
      latestVersion: APP_VERSION,
    };
  }

  let remote = null;

  try {
    const res = await fetch(`${VERSION_JSON_URL}?t=${Date.now()}`, { cache: 'no-store' });
    if (res.ok) {
      remote = await res.json();
    }
  } catch {
    // Tenta fallback pela API de Releases do GitHub
  }

  if (!remote || !remote.version) {
    try {
      const res = await fetch(RELEASES_API_URL, { cache: 'no-store' });
      if (res.ok) {
        const rel = await res.json();
        const apkAsset = (rel.assets || []).find((a) => /\.apk$/i.test(a.name));
        remote = {
          version: String(rel.tag_name || '').replace(/^v/i, ''),
          apkUrl: apkAsset?.browser_download_url || DEFAULT_APK_URL,
          releasesUrl: rel.html_url || DEFAULT_RELEASES_URL,
          notes: rel.name || rel.body || 'Nova versão disponível',
        };
      }
    } catch {
      // Sem resposta do GitHub
    }
  }

  if (!remote || !remote.version) {
    throw new Error('Não foi possível consultar atualizações no GitHub.');
  }

  const latestVersion = String(remote.version).replace(/^v/i, '').trim();
  const hasUpdate = compareVersions(latestVersion, APP_VERSION) > 0;

  return {
    hasUpdate,
    offline: false,
    currentVersion: APP_VERSION,
    latestVersion,
    apkUrl: remote.apkUrl || DEFAULT_APK_URL,
    releasesUrl: remote.releasesUrl || DEFAULT_RELEASES_URL,
    notes: remote.notes || 'Nova atualização disponível',
  };
}
