import { execSync } from 'node:child_process';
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

async function main() {
  const args = process.argv.slice(2);
  const repoArg = args.find((a) => a.startsWith('http://') || a.startsWith('https://') || a.startsWith('git@'));
  const customMsg = args.filter((a) => a !== repoArg).join(' ').trim();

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

  // 4. Adiciona arquivos e faz commit se houver alterações
  run('git add .');
  const status = runCapture('git status --porcelain');
  if (status) {
    const msg = customMsg || `Atualização ColetorPro Mobile (${new Date().toISOString().slice(0, 16).replace('T', ' ')})`;
    run(`git commit -m "${msg.replace(/"/g, '\\"')}"`);
  } else {
    console.log('Nenhuma alteração nova para commit.');
  }

  // 5. Envia para o GitHub
  const branch = runCapture('git branch --show-current') || 'main';
  console.log(`Enviando para origin/${branch}...`);
  run(`git push -u origin "${branch}"`);
  console.log('Projeto enviado para o GitHub com sucesso!');
}

main().catch((err) => {
  console.error('Erro ao enviar para o GitHub:', err.message);
  process.exit(1);
});
