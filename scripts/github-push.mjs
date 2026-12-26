import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

function run(cmd, options = {}) {
  return execSync(cmd, { stdio: 'inherit', ...options });
}

function runCapture(cmd) {
  try {
    return execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch {
    return '';
  }
}

function bumpSemver(version, type = 'patch') {
  const parts = String(version || '1.0.0')
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  const [major = 1, minor = 0, patch = 0] = parts;

  if (type === 'major') return `${major + 1}.0.0`;
  if (type === 'minor') return `${major}.${minor + 1}.0`;
  return `${major}.${minor}.${patch + 1}`;
}

function updateProjectVersion(bumpType, customMsg = '') {
  const pkgPath = path.resolve('package.json');
  const versionJsPath = path.resolve('www', 'js', 'version.js');
  const versionJsonPath = path.resolve('www', 'version.json');

  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const oldVersion = pkg.version || '1.0.0';
  const newVersion = bumpSemver(oldVersion, bumpType);

  pkg.version = newVersion;
  fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
  fs.writeFileSync(versionJsPath, `export const APP_VERSION = '${newVersion}';\n`, 'utf8');

  let versionMeta = {
    version: newVersion,
    apkUrl: 'https://github.com/Chip360z/RSDev_Coletor/releases/latest/download/RSDev-Coletor.apk',
    releasesUrl: 'https://github.com/Chip360z/RSDev_Coletor/releases/latest',
    notes: customMsg || 'Atualização do sistema',
  };
  if (fs.existsSync(versionJsonPath)) {
    try {
      const existing = JSON.parse(fs.readFileSync(versionJsonPath, 'utf8'));
      versionMeta = {
        ...existing,
        version: newVersion,
        notes: customMsg || existing.notes || 'Atualização do sistema',
        updatedAt: new Date().toISOString(),
      };
    } catch {
      // mantém padrão
    }
  }
  fs.writeFileSync(versionJsonPath, JSON.stringify(versionMeta, null, 2) + '\n', 'utf8');

  updateReadme(newVersion, versionMeta.notes, versionMeta.apkUrl);

  console.log(`Versão atualizada: v${oldVersion} -> v${newVersion}`);
  return newVersion;
}

function updateReadme(newVersion, notes, apkUrl) {
  const readmePath = path.resolve('README.md');
  if (!fs.existsSync(readmePath)) return;

  let content = fs.readFileSync(readmePath, 'utf8');
  const nowBr = new Date().toLocaleDateString('pt-BR');
  const cleanNotes = String(notes || 'Atualização do sistema').trim();
  const downloadUrl = apkUrl || 'https://github.com/Chip360z/RSDev_Coletor/releases/latest/download/RSDev-Coletor.apk';

  const versionBlock = [
    '<!-- VERSION_INFO_START -->',
    `> **Versão atual:** \`v${newVersion}\` • **Atualizado em:** \`${nowBr}\` • [Baixar APK mais recente](${downloadUrl})`,
    '<!-- VERSION_INFO_END -->',
  ].join('\n');

  content = content.replace(
    /<!-- VERSION_INFO_START -->[\s\S]*?<!-- VERSION_INFO_END -->/,
    versionBlock
  );

  const changelogMatch = content.match(/<!-- CHANGELOG_START -->([\s\S]*?)<!-- CHANGELOG_END -->/);
  if (changelogMatch) {
    const existingLines = changelogMatch[1]
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.startsWith('- '));
    const newEntry = `- **v${newVersion}** (${nowBr}): ${cleanNotes}`;
    const updatedLines = [newEntry, ...existingLines.filter((l) => !l.startsWith(`- **v${newVersion}**`))].slice(0, 15);
    const changelogBlock = [
      '<!-- CHANGELOG_START -->',
      ...updatedLines,
      '<!-- CHANGELOG_END -->',
    ].join('\n');
    content = content.replace(
      /<!-- CHANGELOG_START -->[\s\S]*?<!-- CHANGELOG_END -->/,
      changelogBlock
    );
  }

  fs.writeFileSync(readmePath, content, 'utf8');
}

async function main() {
  const args = process.argv.slice(2);
  const repoArg = args.find((a) => a.startsWith('http://') || a.startsWith('https://') || a.startsWith('git@'));
  const bumpArg = args.find((a) => ['patch', 'minor', 'major'].includes(a.toLowerCase()));
  const customMsg = args.filter((a) => a !== repoArg && a !== bumpArg).join(' ').trim();

  // 1. Garante repositório Git inicializado
  if (!runCapture('git rev-parse --is-inside-work-tree')) {
    console.log('Inicializando repositório Git...');
    run('git init -b main');
  }

  // 2. Garante branch main
  const currentBranch = runCapture('git branch --show-current');
  if (!currentBranch) {
    run('git checkout -b main');
  }

  // 3. Verifica ou configura o remote origin
  let originUrl = runCapture('git remote get-url origin');
  if (!originUrl) {
    let targetUrl = repoArg || process.env.GITHUB_REPO || '';
    if (!targetUrl) {
      const rl = readline.createInterface({ input, output });
      targetUrl = (await rl.question('Cole a URL do repositório GitHub (ex: https://github.com/usuario/ColetorPro_Mobile.git): ')).trim();
      rl.close();
    }
    if (!targetUrl) {
      console.error('Nenhuma URL informada. Cancelado.');
      process.exit(1);
    }
    run(`git remote add origin "${targetUrl}"`);
    originUrl = targetUrl;
  } else if (repoArg && repoArg !== originUrl) {
    run(`git remote set-url origin "${repoArg}"`);
    originUrl = repoArg;
  }

  console.log(`Remote origin: ${originUrl}`);

  // 3.1 Garante nome e e-mail do autor no Git
  let gitName = runCapture('git config user.name');
  let gitEmail = runCapture('git config user.email');
  if (!gitName || !gitEmail) {
    const rl = readline.createInterface({ input, output });
    if (!gitName) {
      gitName = (await rl.question('Seu nome para os commits do Git (ex: Rodrigo): ')).trim();
      if (gitName) run(`git config user.name "${gitName.replace(/"/g, '\\"')}"`);
    }
    if (!gitEmail) {
      gitEmail = (await rl.question('Seu e-mail do GitHub: ')).trim();
      if (gitEmail) run(`git config user.email "${gitEmail.replace(/"/g, '\\"')}"`);
    }
    rl.close();
  }

  // 4. Atualiza a versão automaticamente antes do commit
  const newVersion = updateProjectVersion(bumpArg?.toLowerCase() || 'patch', customMsg);
  const tagName = `v${newVersion}`;

  // 5. Adiciona arquivos e faz commit
  run('git add .');
  const status = runCapture('git status --porcelain');
  if (status) {
    const msg = customMsg
      ? `${tagName} - ${customMsg}`
      : `${tagName} - Atualização ColetorPro Mobile`;
    run(`git commit -m "${msg.replace(/"/g, '\\"')}"`);
  } else {
    console.log('Nenhuma alteração nova para commit.');
  }

  // 6. Cria tag da versão (se ainda não existir)
  if (!runCapture(`git tag -l "${tagName}"`)) {
    run(`git tag -a "${tagName}" -m "Versão ${newVersion}"`);
  }

  // 7. Envia código e tags para o GitHub (sincronizando se o remoto estiver à frente)
  const branch = runCapture('git branch --show-current') || 'main';
  console.log(`Enviando ${tagName} para origin/${branch}...`);

  try {
    run(`git push -u origin "${branch}" --follow-tags`);
  } catch {
    console.log(`Sincronizando alterações remotas de origin/${branch}...`);
    try {
      run('git fetch origin --tags');
    } catch {
      // Ignora se ainda não houver tags/commits remotos
    }

    try {
      run(`git pull --rebase origin "${branch}"`);
    } catch {
      // Se o histórico local foi iniciado do zero (ex: pasta baixada via ZIP), mescla mantendo os arquivos locais
      try {
        run('git rebase --abort');
      } catch {
        // Sem rebase ativo
      }
      run(`git pull --no-rebase --allow-unrelated-histories -X ours origin "${branch}"`);
    }

    run(`git push -u origin "${branch}"`);
    run(`git push origin "${tagName}" --force`);
  }
  console.log(`Projeto atualizado para ${tagName} e enviado para o GitHub com sucesso!`);
}

main().catch((err) => {
  console.error('Erro ao enviar para o GitHub:', err.message);
  process.exit(1);
});
