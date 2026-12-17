import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function copyFileSafe(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

function findCscExe() {
  const windir = process.env.WINDIR || 'C:\\Windows';
  const candidates = [
    path.join(windir, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
    path.join(windir, 'Microsoft.NET', 'Framework', 'v4.0.30319', 'csc.exe'),
  ];
  return candidates.find((p) => fs.existsSync(p)) || null;
}

function main() {
  if (process.platform !== 'win32') {
    throw new Error('O gerador de instalador Windows (.exe) deve ser executado no Windows.');
  }

  const cscExe = findCscExe();
  if (!cscExe) {
    throw new Error('Compilador .NET (csc.exe) não encontrado no Windows.');
  }

  const rootDir = process.cwd();
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  const version = pkg.version || '1.0.0';

  const distDir = path.join(rootDir, 'dist-win');
  const appStageDir = path.join(distDir, 'app');
  fs.rmSync(distDir, { recursive: true, force: true });
  fs.mkdirSync(appStageDir, { recursive: true });

  const filesToCopy = [
    'scripts/desktop-server.mjs',
    'desktop/index.html',
    'package.json',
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

  for (const rel of filesToCopy) {
    const src = path.join(rootDir, rel);
    if (!fs.existsSync(src)) {
      throw new Error(`Arquivo necessário não encontrado: ${src}`);
    }
    copyFileSafe(src, path.join(appStageDir, rel));
  }

  const launcherBat = [
    '@echo off',
    'title RSDev ColetorPro Desktop',
    'cd /d "%~dp0"',
    'where node >nul 2>nul',
    'if errorlevel 1 (',
    '  echo Node.js nao encontrado. Instale o Node.js LTS em https://nodejs.org',
    '  pause',
    '  exit /b 1',
    ')',
    'node scripts\\desktop-server.mjs',
    '',
  ].join('\r\n');
  fs.writeFileSync(path.join(appStageDir, 'Iniciar-RSDev-Desktop.bat'), launcherBat, 'utf8');

  const iconGeneratorPs = `
Add-Type -AssemblyName System.Drawing

function New-RsDevPngBytes([int]$size) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)

  $pad = [float]($size * 0.06)
  $w = [float]($size - $pad * 2)
  $r = [float]($size * 0.22)

  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $d = $r * 2
  $path.AddArc($pad, $pad, $d, $d, 180, 90)
  $path.AddArc($pad + $w - $d, $pad, $d, $d, 270, 90)
  $path.AddArc($pad + $w - $d, $pad + $w - $d, $d, $d, 0, 90)
  $path.AddArc($pad, $pad + $w - $d, $d, $d, 90, 90)
  $path.CloseFigure()

  $bgBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 11, 18, 32))
  $g.FillPath($bgBrush, $path)

  $borderRect = New-Object System.Drawing.RectangleF($pad, $pad, $w, $w)
  $gradBrush = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
    $borderRect,
    [System.Drawing.Color]::FromArgb(255, 16, 185, 129),
    [System.Drawing.Color]::FromArgb(255, 56, 189, 248),
    45
  )
  $penWidth = [Math]::Max(1.5, $size * 0.055)
  $borderPen = New-Object System.Drawing.Pen($gradBrush, $penWidth)
  $g.DrawPath($borderPen, $path)

  # Ponto verde superior direito
  $dotSize = [float]($size * 0.085)
  $dotX = [float]($size * 0.72)
  $dotY = [float]($size * 0.21)
  $dotBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 16, 185, 129))
  $g.FillEllipse($dotBrush, $dotX, $dotY, $dotSize, $dotSize)

  # Simbolo "<" esquerdo em verde
  $chevPenW = [Math]::Max(1.5, $size * 0.065)
  $leftPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(255, 16, 185, 129), $chevPenW)
  $leftPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $leftPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $leftPen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $g.DrawLines($leftPen, [System.Drawing.PointF[]]@(
    (New-Object System.Drawing.PointF(($size * 0.30), ($size * 0.39))),
    (New-Object System.Drawing.PointF(($size * 0.20), ($size * 0.48))),
    (New-Object System.Drawing.PointF(($size * 0.30), ($size * 0.57)))
  ))

  # Simbolo ">" direito em azul ciano
  $rightPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(255, 56, 189, 248), $chevPenW)
  $rightPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $rightPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $rightPen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $g.DrawLines($rightPen, [System.Drawing.PointF[]]@(
    (New-Object System.Drawing.PointF(($size * 0.70), ($size * 0.39))),
    (New-Object System.Drawing.PointF(($size * 0.80), ($size * 0.48))),
    (New-Object System.Drawing.PointF(($size * 0.70), ($size * 0.57)))
  ))

  # Texto "RS" centralizado em branco
  $fontSize = [float]($size * 0.25)
  $font = New-Object System.Drawing.Font("Segoe UI", $fontSize, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $sf = New-Object System.Drawing.StringFormat
  $sf.Alignment = [System.Drawing.StringAlignment]::Center
  $sf.LineAlignment = [System.Drawing.StringAlignment]::Center
  $textRect = New-Object System.Drawing.RectangleF(0, ($size * 0.33), $size, ($size * 0.31))
  $g.DrawString("RS", $font, [System.Drawing.Brushes]::White, $textRect, $sf)

  # Traco inferior em verde/ciano
  $linePen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(255, 20, 184, 166), [Math]::Max(1.2, $size * 0.04))
  $linePen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $linePen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $g.DrawLine($linePen, ($size * 0.40), ($size * 0.67), ($size * 0.60), ($size * 0.67))

  $ms = New-Object System.IO.MemoryStream
  $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $bytes = $ms.ToArray()

  $ms.Dispose(); $linePen.Dispose(); $sf.Dispose(); $font.Dispose()
  $rightPen.Dispose(); $leftPen.Dispose(); $dotBrush.Dispose()
  $borderPen.Dispose(); $gradBrush.Dispose(); $bgBrush.Dispose(); $path.Dispose()
  $g.Dispose(); $bmp.Dispose()
  return ,$bytes
}

$sizes = @(256, 64, 48, 32, 16)
$images = @()
foreach ($s in $sizes) {
  $images += ,@($s, (New-RsDevPngBytes $s))
}

$outFile = $args[0]
$fs = New-Object System.IO.FileStream($outFile, [System.IO.FileMode]::Create)
$bw = New-Object System.IO.BinaryWriter($fs)

# ICONDIR header
$bw.Write([UInt16]0)
$bw.Write([UInt16]1)
$bw.Write([UInt16]$images.Count)

$offset = 6 + (16 * $images.Count)
foreach ($img in $images) {
  $sz = [int]$img[0]
  $data = [byte[]]$img[1]
  $dim = if ($sz -ge 256) { [byte]0 } else { [byte]$sz }
  $bw.Write($dim)
  $bw.Write($dim)
  $bw.Write([byte]0)
  $bw.Write([byte]0)
  $bw.Write([UInt16]1)
  $bw.Write([UInt16]32)
  $bw.Write([UInt32]$data.Length)
  $bw.Write([UInt32]$offset)
  $offset += $data.Length
}

foreach ($img in $images) {
  $bw.Write([byte[]]$img[1])
}

$bw.Flush()
$bw.Dispose()
$fs.Dispose()
`;

  const icoGenPath = path.join(distDir, 'make-icon.ps1');
  const stageIcoPath = path.join(appStageDir, 'rsdev-icon.ico');
  const setupIcoPath = path.join(distDir, 'rsdev-icon.ico');
  fs.writeFileSync(icoGenPath, iconGeneratorPs, 'utf8');
  console.log('Gerando icone RSDev (.ico)...');
  execSync(
    `powershell -NoProfile -ExecutionPolicy Bypass -File "${icoGenPath}" "${setupIcoPath}"`,
    { stdio: 'inherit' }
  );
  copyFileSafe(setupIcoPath, stageIcoPath);

  const zipPath = path.join(distDir, 'payload.zip');
  console.log('Empacotando arquivos do sistema...');
  execSync(
    `powershell -NoProfile -ExecutionPolicy Bypass -Command "Compress-Archive -Path '${appStageDir.replace(/'/g, "''")}\\*' -DestinationPath '${zipPath.replace(/'/g, "''")}' -Force"`,
    { stdio: 'inherit' }
  );

  const installerCs = `using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Windows.Forms;

namespace RSDevSetup {
  static class Program {
    [STAThread]
    static void Main() {
      Application.EnableVisualStyles();
      var confirm = MessageBox.Show(
        "Deseja instalar o RSDev ColetorPro Desktop v${version}?",
        "RSDev • Instalador",
        MessageBoxButtons.YesNo,
        MessageBoxIcon.Question
      );
      if (confirm != DialogResult.Yes) return;

      string targetDir = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "RSDev-ColetorPro-Desktop"
      );
      Directory.CreateDirectory(targetDir);

      using (Stream res = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip")) {
        if (res == null) throw new Exception("Pacote de instalacao nao encontrado.");
        using (ZipArchive archive = new ZipArchive(res, ZipArchiveMode.Read)) {
          foreach (ZipArchiveEntry entry in archive.Entries) {
            string destPath = Path.Combine(targetDir, entry.FullName);
            if (string.IsNullOrEmpty(entry.Name)) {
              Directory.CreateDirectory(destPath);
              continue;
            }
            Directory.CreateDirectory(Path.GetDirectoryName(destPath));
            entry.ExtractToFile(destPath, true);
          }
        }
      }

      string batPath = Path.Combine(targetDir, "Iniciar-RSDev-Desktop.bat");
      string icoPath = Path.Combine(targetDir, "rsdev-icon.ico");
      string desktopPath = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
      if (string.IsNullOrEmpty(desktopPath) || !Directory.Exists(desktopPath)) {
        desktopPath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Desktop");
      }
      Directory.CreateDirectory(desktopPath);
      string lnkPath = Path.Combine(desktopPath, "RSDev ColetorPro Desktop.lnk");
      string psCmd = "$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut('" + lnkPath.Replace("'", "''") + "'); $s.TargetPath = '" + batPath.Replace("'", "''") + "'; $s.WorkingDirectory = '" + targetDir.Replace("'", "''") + "'; $s.IconLocation = '" + icoPath.Replace("'", "''") + ",0'; $s.Description = 'RSDev ColetorPro Desktop'; $s.Save()";
      Process.Start(new ProcessStartInfo("powershell", "-NoProfile -ExecutionPolicy Bypass -Command \\"" + psCmd + "\\"") {
        CreateNoWindow = true,
        UseShellExecute = false
      }).WaitForExit();

      MessageBox.Show(
        "RSDev ColetorPro Desktop v${version} instalado com sucesso!\\nAtalho criado na Area de Trabalho.",
        "RSDev • Instalacao Concluida",
        MessageBoxButtons.OK,
        MessageBoxIcon.Information
      );

      Process.Start(new ProcessStartInfo(batPath) { WorkingDirectory = targetDir });
    }
  }
}
`;

  const csPath = path.join(distDir, 'installer.cs');
  fs.writeFileSync(csPath, installerCs, 'utf8');

  const outExe = path.join(rootDir, `RSDev-ColetorPro-Desktop-v${version}-Setup.exe`);
  if (fs.existsSync(outExe)) fs.unlinkSync(outExe);

  console.log('Compilando instalador Windows (.exe)...');
  execSync(
    `"${cscExe}" /nologo /target:winexe /win32icon:"${setupIcoPath}" /out:"${outExe}" /resource:"${zipPath}",payload.zip /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll /r:System.Windows.Forms.dll "${csPath}"`,
    { stdio: 'inherit' }
  );

  if (!fs.existsSync(outExe)) {
    throw new Error('Falha ao gerar o arquivo Setup.exe.');
  }

  console.log(`\nInstalador Windows gerado com sucesso:\n${outExe}`);
}

try {
  main();
} catch (err) {
  console.error('\nErro ao gerar instalador Windows:', err.message);
  process.exit(1);
}
