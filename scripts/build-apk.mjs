import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function run(cmd, cwd = process.cwd(), env = process.env) {
  execSync(cmd, { stdio: 'inherit', cwd, env });
}

function findCompatibleJavaHome() {
  const candidates = [];

  if (process.platform === 'win32') {
    const programFiles = [process.env['ProgramFiles'], process.env['ProgramFiles(x86)']].filter(Boolean);
    for (const pf of programFiles) {
      candidates.push(path.join(pf, 'Android', 'Android Studio', 'jbr'));
      candidates.push(path.join(pf, 'Android', 'Android Studio', 'jre'));
      for (const vendor of ['Java', 'Eclipse Adoptium', 'Microsoft', 'Zulu', 'BellSoft', 'Amazon Corretto']) {
        const dir = path.join(pf, vendor);
        if (fs.existsSync(dir)) {
          const entries = fs.readdirSync(dir).filter((name) => /^(jdk|jbr)-?(17|21)/i.test(name));
          for (const entry of entries) {
            candidates.push(path.join(dir, entry));
          }
        }
      }
    }
  }

  for (const dir of candidates) {
    const javaExe = path.join(dir, 'bin', process.platform === 'win32' ? 'java.exe' : 'java');
    if (fs.existsSync(javaExe)) {
      return dir;
    }
  }
  return null;
}

function main() {
  const rootDir = process.cwd();
  const isWin = process.platform === 'win32';

  if (!fs.existsSync(path.join(rootDir, 'node_modules'))) {
    console.log('Instalando dependências (npm install)...');
    run('npm install', rootDir);
  }

  const androidDir = path.join(rootDir, 'android');
  if (!fs.existsSync(androidDir)) {
    console.log('Criando projeto Android com Capacitor...');
    run('npx cap add android', rootDir);
  }

  console.log('Sincronizando arquivos web com Android...');
  run('npx cap sync android', rootDir);

  const manifestPath = path.join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
  if (fs.existsSync(manifestPath)) {
    let manifest = fs.readFileSync(manifestPath, 'utf8');
    if (!manifest.includes('android.permission.CAMERA')) {
      manifest = manifest.replace(
        '</manifest>',
        '    <uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />\n    <uses-permission android:name="android.permission.CHANGE_WIFI_STATE" />\n    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />\n    <uses-permission android:name="android.permission.CHANGE_NETWORK_STATE" />\n    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />\n    <uses-permission android:name="android.permission.NEARBY_WIFI_DEVICES" />\n    <uses-permission android:name="android.permission.CAMERA" />\n    <uses-permission android:name="android.permission.FLASHLIGHT" />\n    <uses-feature android:name="android.hardware.camera" android:required="false" />\n</manifest>'
      );
      fs.writeFileSync(manifestPath, manifest, 'utf8');
    }
  }

  // Garante local.properties no Windows caso ANDROID_HOME não esteja nas variáveis de ambiente
  const localPropsPath = path.join(androidDir, 'local.properties');
  if (!fs.existsSync(localPropsPath)) {
    const sdkCandidates = [
      process.env.ANDROID_HOME,
      process.env.ANDROID_SDK_ROOT,
      isWin && process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Android', 'Sdk') : null,
      !isWin && process.env.HOME ? path.join(process.env.HOME, 'Android', 'Sdk') : null,
    ].filter(Boolean);

    const foundSdk = sdkCandidates.find((p) => fs.existsSync(p));
    if (foundSdk) {
      const escaped = foundSdk.replace(/\\/g, '\\\\').replace(/:/g, '\\:');
      fs.writeFileSync(localPropsPath, `sdk.dir=${escaped}\n`, 'utf8');
      console.log(`Android SDK detectado em: ${foundSdk}`);
    } else {
      console.warn('Aviso: Android SDK não encontrado automaticamente (defina ANDROID_HOME ou instale pelo Android Studio).');
    }
  }

  // Usa o JDK 17/21 ou o JBR do Android Studio para evitar erro do Gradle com Java muito recente (ex: Java 27)
  const buildEnv = { ...process.env };
  const compatJava = findCompatibleJavaHome();
  if (compatJava) {
    console.log(`Usando JDK compatível: ${compatJava}`);
    buildEnv.JAVA_HOME = compatJava;
    buildEnv.PATH = `${path.join(compatJava, 'bin')}${path.delimiter}${buildEnv.PATH || ''}`;
  }

  console.log('Compilando APK Debug...');
  const gradleCmd = isWin ? 'gradlew.bat assembleDebug' : './gradlew assembleDebug';
  run(gradleCmd, androidDir, buildEnv);

  const builtApk = path.join(androidDir, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
  const outApk = path.join(rootDir, 'RSDev-Coletor.apk');

  if (!fs.existsSync(builtApk)) {
    throw new Error(`APK não encontrado em ${builtApk}`);
  }

  fs.copyFileSync(builtApk, outApk);
  console.log(`\nAPK gerado com sucesso em:\n${outApk}`);
}

try {
  main();
} catch (err) {
  console.error('\nErro ao gerar APK:', err.message);
  console.error('Verifique se o JDK 17 e o Android SDK (Android Studio) estão instalados no computador.');
  console.error('Dica: você também pode rodar "npm run github:push" para o GitHub compilar o APK automaticamente na nuvem.');
  process.exit(1);
}
