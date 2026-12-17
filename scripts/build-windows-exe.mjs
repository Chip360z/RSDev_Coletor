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

  const appLauncherCs = `using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;

namespace RSDevAppLauncher {
  static class Program {
    [STAThread]
    static void Main(string[] args) {
      string baseDir = AppDomain.CurrentDomain.BaseDirectory;
      string extraArgs = args != null && args.Length > 0 ? " " + string.Join(" ", args) : "";
      var psi = new ProcessStartInfo("node", "scripts\\\\desktop-server.mjs" + extraArgs) {
        WorkingDirectory = baseDir,
        CreateNoWindow = true,
        UseShellExecute = false
      };
      try {
        Process.Start(psi);
      } catch {
        MessageBox.Show("Node.js nao encontrado. Instale o Node.js LTS em https://nodejs.org", "RSDev • Aviso", MessageBoxButtons.OK, MessageBoxIcon.Warning);
      }
    }
  }
}
`;
  const appLauncherCsPath = path.join(distDir, 'app-launcher.cs');
  const appLauncherExePath = path.join(appStageDir, 'RSDev-ColetorPro-Desktop.exe');
  fs.writeFileSync(appLauncherCsPath, appLauncherCs, 'utf8');
  execSync(
    `"${cscExe}" /nologo /target:winexe /win32icon:"${setupIcoPath}" /out:"${appLauncherExePath}" /r:System.Windows.Forms.dll "${appLauncherCsPath}"`,
    { stdio: 'inherit' }
  );

  const zipPath = path.join(distDir, 'payload.zip');
  console.log('Empacotando arquivos do sistema...');
  execSync(
    `powershell -NoProfile -ExecutionPolicy Bypass -Command "Compress-Archive -Path '${appStageDir.replace(/'/g, "''")}\\*' -DestinationPath '${zipPath.replace(/'/g, "''")}' -Force"`,
    { stdio: 'inherit' }
  );

  const installerCs = `using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Windows.Forms;

namespace RSDevSetup {
  public class WizardForm : Form {
    private int step = 0;
    private Panel panelStep0, panelStep1, panelStep2, panelStep3;
    private TextBox txtDir;
    private CheckBox chkDesktopShortcut, chkLaunchAfter;
    private ProgressBar progressBar;
    private Label lblProgress;
    private Button btnBack, btnNext, btnCancel;

    public WizardForm() {
      this.Text = "RSDev • Instalador ColetorPro Desktop v${version}";
      this.Size = new Size(500, 360);
      this.FormBorderStyle = FormBorderStyle.FixedDialog;
      this.MaximizeBox = false;
      this.StartPosition = FormStartPosition.CenterScreen;
      this.BackColor = Color.FromArgb(15, 23, 42);
      this.ForeColor = Color.FromArgb(241, 245, 249);
      try {
        this.Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
      } catch {}

      var header = new Panel { Dock = DockStyle.Top, Height = 64, BackColor = Color.FromArgb(11, 18, 32) };
      var lblTitle = new Label {
        Text = "RSDev • ColetorPro Desktop v${version}",
        Font = new Font("Segoe UI", 13, FontStyle.Bold),
        ForeColor = Color.White,
        Location = new Point(18, 12),
        AutoSize = true
      };
      var lblSub = new Label {
        Text = "Assistente de Instalacao no Windows",
        Font = new Font("Segoe UI", 9),
        ForeColor = Color.FromArgb(148, 163, 184),
        Location = new Point(19, 38),
        AutoSize = true
      };
      header.Controls.Add(lblTitle);
      header.Controls.Add(lblSub);
      this.Controls.Add(header);

      var footer = new Panel { Dock = DockStyle.Bottom, Height = 54, BackColor = Color.FromArgb(11, 18, 32) };
      btnBack = new Button { Text = "< Voltar", Width = 95, Height = 32, Location = new Point(165, 11), FlatStyle = FlatStyle.Flat, BackColor = Color.FromArgb(30, 41, 59), ForeColor = Color.White };
      btnNext = new Button { Text = "Proximo >", Width = 105, Height = 32, Location = new Point(268, 11), FlatStyle = FlatStyle.Flat, BackColor = Color.FromArgb(16, 185, 129), ForeColor = Color.FromArgb(5, 46, 22), Font = new Font("Segoe UI", 9, FontStyle.Bold) };
      btnCancel = new Button { Text = "Cancelar", Width = 95, Height = 32, Location = new Point(381, 11), FlatStyle = FlatStyle.Flat, BackColor = Color.FromArgb(30, 41, 59), ForeColor = Color.White };

      btnBack.Click += (s, e) => { if (step == 1) ShowStep(0); };
      btnNext.Click += (s, e) => OnNextClick();
      btnCancel.Click += (s, e) => this.Close();

      footer.Controls.Add(btnBack);
      footer.Controls.Add(btnNext);
      footer.Controls.Add(btnCancel);
      this.Controls.Add(footer);

      BuildStep0();
      BuildStep1();
      BuildStep2();
      BuildStep3();
      ShowStep(0);
    }

    private void BuildStep0() {
      panelStep0 = new Panel { Location = new Point(18, 78), Size = new Size(450, 210) };
      var lbl = new Label {
        Text = "Bem-vindo ao assistente de instalacao do RSDev ColetorPro Desktop.\\n\\n" +
               "Este instalador ira configurar o sistema no seu computador, criar o atalho com o icone oficial na Area de Trabalho e preparar a sincronizacao Wi-Fi com o coletor.\\n\\n" +
               "Clique em 'Proximo >' para continuar.",
        Font = new Font("Segoe UI", 10),
        ForeColor = Color.FromArgb(203, 213, 225),
        Size = new Size(440, 180),
        Location = new Point(4, 10)
      };
      panelStep0.Controls.Add(lbl);
      this.Controls.Add(panelStep0);
    }

    private void BuildStep1() {
      panelStep1 = new Panel { Location = new Point(18, 78), Size = new Size(450, 210) };
      var lbl = new Label { Text = "Pasta de instalacao:", Location = new Point(4, 12), AutoSize = true, Font = new Font("Segoe UI", 9.5f, FontStyle.Bold) };
      string defaultDir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "RSDev-ColetorPro-Desktop");
      txtDir = new TextBox { Text = defaultDir, Location = new Point(4, 38), Width = 345, BackColor = Color.FromArgb(30, 41, 59), ForeColor = Color.White, BorderStyle = BorderStyle.FixedSingle };
      var btnBrowse = new Button { Text = "Procurar...", Location = new Point(356, 36), Width = 88, Height = 26, FlatStyle = FlatStyle.Flat, BackColor = Color.FromArgb(30, 41, 59), ForeColor = Color.White };
      btnBrowse.Click += (s, e) => {
        using (var dlg = new FolderBrowserDialog { SelectedPath = txtDir.Text }) {
          if (dlg.ShowDialog() == DialogResult.OK) txtDir.Text = dlg.SelectedPath;
        }
      };

      chkDesktopShortcut = new CheckBox {
        Text = "Criar icone do sistema na Area de Trabalho",
        Checked = true,
        Location = new Point(4, 88),
        AutoSize = true,
        Font = new Font("Segoe UI", 9.5f)
      };

      panelStep1.Controls.Add(lbl);
      panelStep1.Controls.Add(txtDir);
      panelStep1.Controls.Add(btnBrowse);
      panelStep1.Controls.Add(chkDesktopShortcut);
      this.Controls.Add(panelStep1);
    }

    private void BuildStep2() {
      panelStep2 = new Panel { Location = new Point(18, 78), Size = new Size(450, 210) };
      lblProgress = new Label { Text = "Preparando arquivos...", Location = new Point(4, 42), AutoSize = true, Font = new Font("Segoe UI", 10) };
      progressBar = new ProgressBar { Location = new Point(4, 72), Width = 440, Height = 24, Minimum = 0, Maximum = 100 };
      panelStep2.Controls.Add(lblProgress);
      panelStep2.Controls.Add(progressBar);
      this.Controls.Add(panelStep2);
    }

    private void BuildStep3() {
      panelStep3 = new Panel { Location = new Point(18, 78), Size = new Size(450, 210) };
      var lblDone = new Label {
        Text = "Instalacao concluida com sucesso!\\n\\nO atalho 'RSDev ColetorPro Desktop' foi criado na sua Area de Trabalho.",
        Location = new Point(4, 18),
        Size = new Size(440, 75),
        Font = new Font("Segoe UI", 10.5f, FontStyle.Bold),
        ForeColor = Color.FromArgb(52, 211, 153)
      };
      chkLaunchAfter = new CheckBox {
        Text = "Abrir o RSDev ColetorPro Desktop agora",
        Checked = true,
        Location = new Point(4, 110),
        AutoSize = true,
        Font = new Font("Segoe UI", 9.5f)
      };
      panelStep3.Controls.Add(lblDone);
      panelStep3.Controls.Add(chkLaunchAfter);
      this.Controls.Add(panelStep3);
    }

    private void ShowStep(int nextStep) {
      step = nextStep;
      panelStep0.Visible = step == 0;
      panelStep1.Visible = step == 1;
      panelStep2.Visible = step == 2;
      panelStep3.Visible = step == 3;

      btnBack.Enabled = step == 1;
      btnCancel.Enabled = step < 2;
      if (step == 0) btnNext.Text = "Proximo >";
      else if (step == 1) btnNext.Text = "Instalar >";
      else if (step == 2) btnNext.Enabled = false;
      else if (step == 3) {
        btnNext.Enabled = true;
        btnNext.Text = "Concluir";
      }
    }

    private void OnNextClick() {
      if (step == 0) {
        ShowStep(1);
      } else if (step == 1) {
        ShowStep(2);
        RunInstall();
      } else if (step == 3) {
        if (chkLaunchAfter.Checked) {
          string targetDir = txtDir.Text.Trim();
          string exePath = Path.Combine(targetDir, "RSDev-ColetorPro-Desktop.exe");
          if (File.Exists(exePath)) {
            Process.Start(new ProcessStartInfo(exePath) { WorkingDirectory = targetDir });
          }
        }
        this.Close();
      }
    }

    private void RunInstall() {
      try {
        string targetDir = txtDir.Text.Trim();
        Directory.CreateDirectory(targetDir);

        using (Stream res = Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip")) {
          if (res == null) throw new Exception("Pacote de instalacao nao encontrado.");
          using (ZipArchive archive = new ZipArchive(res, ZipArchiveMode.Read)) {
            int total = Math.Max(1, archive.Entries.Count);
            int done = 0;
            foreach (ZipArchiveEntry entry in archive.Entries) {
              done++;
              int pct = Math.Min(90, (int)((done * 90.0) / total));
              progressBar.Value = pct;
              lblProgress.Text = "Instalando: " + entry.FullName;
              Application.DoEvents();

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

        if (chkDesktopShortcut.Checked) {
          lblProgress.Text = "Criando icone na Area de Trabalho...";
          progressBar.Value = 95;
          Application.DoEvents();

          string exePath = Path.Combine(targetDir, "RSDev-ColetorPro-Desktop.exe");
          string icoPath = Path.Combine(targetDir, "rsdev-icon.ico");
          string desktopPath = Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory);
          if (string.IsNullOrEmpty(desktopPath) || !Directory.Exists(desktopPath)) {
            desktopPath = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "Desktop");
          }
          Directory.CreateDirectory(desktopPath);
          string lnkPath = Path.Combine(desktopPath, "RSDev ColetorPro Desktop.lnk");
          string startupPath = Environment.GetFolderPath(Environment.SpecialFolder.Startup);
          string startupLnkPath = Path.Combine(startupPath, "RSDev ColetorPro Desktop (Segundo Plano).lnk");
          string psCmd = "$ws = New-Object -ComObject WScript.Shell; " +
            "$s = $ws.CreateShortcut('" + lnkPath.Replace("'", "''") + "'); $s.TargetPath = '" + exePath.Replace("'", "''") + "'; $s.WorkingDirectory = '" + targetDir.Replace("'", "''") + "'; $s.IconLocation = '" + icoPath.Replace("'", "''") + ",0'; $s.Description = 'RSDev ColetorPro Desktop'; $s.Save(); " +
            "$st = $ws.CreateShortcut('" + startupLnkPath.Replace("'", "''") + "'); $st.TargetPath = '" + exePath.Replace("'", "''") + "'; $st.Arguments = '--background'; $st.WorkingDirectory = '" + targetDir.Replace("'", "''") + "'; $st.IconLocation = '" + icoPath.Replace("'", "''") + ",0'; $st.Description = 'RSDev ColetorPro Desktop (Segundo Plano)'; $st.Save()";
          Process.Start(new ProcessStartInfo("powershell", "-NoProfile -ExecutionPolicy Bypass -Command \\"" + psCmd + "\\"") {
            CreateNoWindow = true,
            UseShellExecute = false
          }).WaitForExit();
        }

        progressBar.Value = 100;
        lblProgress.Text = "Concluido! 100%";
        Application.DoEvents();
        ShowStep(3);
      } catch (Exception ex) {
        MessageBox.Show("Erro durante a instalacao: " + ex.Message, "RSDev • Erro", MessageBoxButtons.OK, MessageBoxIcon.Error);
        ShowStep(1);
      }
    }
  }

  static class Program {
    [STAThread]
    static void Main() {
      Application.EnableVisualStyles();
      Application.SetCompatibleTextRenderingDefault(false);
      Application.Run(new WizardForm());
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
    `"${cscExe}" /nologo /target:winexe /win32icon:"${setupIcoPath}" /out:"${outExe}" /resource:"${zipPath}",payload.zip /r:System.Drawing.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll /r:System.Windows.Forms.dll "${csPath}"`,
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
