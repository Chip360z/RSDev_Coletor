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

  if (isWin) {
    const resDir = path.join(androidDir, 'app', 'src', 'main', 'res');
    const iconPs = `
Add-Type -AssemblyName System.Drawing
function Save-RsDevIcon([int]$size, [string]$outPath, [bool]$roundMask) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear([System.Drawing.Color]::FromArgb(255, 11, 18, 32))

  $pad = [float]($size * 0.12)
  $w = [float]($size - $pad * 2)
  $r = [float]($size * 0.20)
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $path.AddArc($pad, $pad, $d, $d, 180, 90)
  $path.AddArc($pad + $w - $d, $pad, $d, $d, 270, 90)
  $path.AddArc($pad + $w - $d, $pad + $w - $d, $d, $d, 0, 90)
  $path.AddArc($pad, $pad + $w - $d, $d, $d, 90, 90)
  $path.CloseFigure()

  $borderRect = New-Object System.Drawing.RectangleF($pad, $pad, $w, $w)
  $gradBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush($borderRect, [System.Drawing.Color]::FromArgb(255, 16, 185, 129), [System.Drawing.Color]::FromArgb(255, 56, 189, 248), 45)
  $borderPen = New-Object System.Drawing.Pen($gradBrush, [Math]::Max(1.5, $size * 0.05))
  $g.DrawPath($borderPen, $path)

  $dotBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 16, 185, 129))
  $dotSz = [float]($size * 0.08)
  $g.FillEllipse($dotBrush, [float]($size * 0.70), [float]($size * 0.24), $dotSz, $dotSz)

  $chevW = [Math]::Max(1.5, $size * 0.055)
  $leftPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(255, 16, 185, 129), $chevW)
  $leftPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round; $leftPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round; $leftPen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $g.DrawLines($leftPen, [System.Drawing.PointF[]]@((New-Object System.Drawing.PointF(($size * 0.32), ($size * 0.40))), (New-Object System.Drawing.PointF(($size * 0.22), ($size * 0.48))), (New-Object System.Drawing.PointF(($size * 0.32), ($size * 0.56)))))

  $rightPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(255, 56, 189, 248), $chevW)
  $rightPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round; $rightPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round; $rightPen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $g.DrawLines($rightPen, [System.Drawing.PointF[]]@((New-Object System.Drawing.PointF(($size * 0.68), ($size * 0.40))), (New-Object System.Drawing.PointF(($size * 0.78), ($size * 0.48))), (New-Object System.Drawing.PointF(($size * 0.68), ($size * 0.56)))))

  $font = New-Object System.Drawing.Font("Segoe UI", [float]($size * 0.22), [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $sf = New-Object System.Drawing.StringFormat; $sf.Alignment = [System.Drawing.StringAlignment]::Center; $sf.LineAlignment = [System.Drawing.StringAlignment]::Center
  $g.DrawString("RS", $font, [System.Drawing.Brushes]::White, (New-Object System.Drawing.RectangleF(0, ($size * 0.34), $size, ($size * 0.29))), $sf)

  $linePen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(255, 20, 184, 166), [Math]::Max(1.2, $size * 0.035))
  $linePen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round; $linePen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $g.DrawLine($linePen, ($size * 0.41), ($size * 0.65), ($size * 0.59), ($size * 0.65))

  $dir = Split-Path -Parent $outPath
  if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
  $bmp.Save($outPath, [System.Drawing.Imaging.ImageFormat]::Png)
  $linePen.Dispose(); $sf.Dispose(); $font.Dispose(); $rightPen.Dispose(); $leftPen.Dispose(); $dotBrush.Dispose(); $borderPen.Dispose(); $gradBrush.Dispose(); $path.Dispose(); $g.Dispose(); $bmp.Dispose()
}

$resDir = $args[0]
$densities = @{
  'mipmap-mdpi' = @(48, 108)
  'mipmap-hdpi' = @(72, 162)
  'mipmap-xhdpi' = @(96, 216)
  'mipmap-xxhdpi' = @(144, 324)
  'mipmap-xxxhdpi' = @(192, 432)
}
foreach ($k in $densities.Keys) {
  $szLauncher = $densities[$k][0]
  $szFg = $densities[$k][1]
  Save-RsDevIcon $szLauncher (Join-Path $resDir "$k\\ic_launcher.png") $false
  Save-RsDevIcon $szLauncher (Join-Path $resDir "$k\\ic_launcher_round.png") $true
  Save-RsDevIcon $szFg (Join-Path $resDir "$k\\ic_launcher_foreground.png") $false
}
`;
    const iconPsPath = path.join(rootDir, 'android', 'gen-icons.ps1');
    fs.writeFileSync(iconPsPath, iconPs, 'utf8');
    console.log('Gerando icones RSDev para o APK Android...');
    execSync(`powershell -NoProfile -ExecutionPolicy Bypass -File "${iconPsPath}" "${resDir}"`, { stdio: 'inherit' });
  }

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
