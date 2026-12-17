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

function checkJavaTools() {
  try {
    execSync('javac -version', { stdio: 'ignore' });
    execSync('jar --version', { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

function main() {
  if (process.platform !== 'win32') {
    throw new Error('O gerador de instalador Windows (.exe) deve ser executado no Windows.');
  }
  if (!checkJavaTools()) {
    throw new Error('JDK (javac e jar) nao encontrado no PATH. Instale o Java JDK 17+ para compilar o instalador em Java.');
  }
  const cscExe = findCscExe();
  if (!cscExe) {
    throw new Error('Compilador .NET (csc.exe) nao encontrado no Windows.');
  }

  const rootDir = process.cwd();
  const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
  const version = pkg.version || '1.0.0';

  const distDir = path.join(rootDir, 'dist-java-win');
  const appStageDir = path.join(distDir, 'app');
  const javaSrcDir = path.join(distDir, 'java-src');
  const javaOutDir = path.join(distDir, 'java-out');
  fs.rmSync(distDir, { recursive: true, force: true });
  fs.mkdirSync(appStageDir, { recursive: true });
  fs.mkdirSync(javaSrcDir, { recursive: true });
  fs.mkdirSync(javaOutDir, { recursive: true });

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
      throw new Error(`Arquivo necessario nao encontrado: ${src}`);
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

function New-RsDevPngBytes([int]$size, [string]$savePngPath) {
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

  $dotSize = [float]($size * 0.085)
  $dotBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(255, 16, 185, 129))
  $g.FillEllipse($dotBrush, [float]($size * 0.72), [float]($size * 0.21), $dotSize, $dotSize)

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

  $rightPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(255, 56, 189, 248), $chevPenW)
  $rightPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $rightPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $rightPen.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
  $g.DrawLines($rightPen, [System.Drawing.PointF[]]@(
    (New-Object System.Drawing.PointF(($size * 0.70), ($size * 0.39))),
    (New-Object System.Drawing.PointF(($size * 0.80), ($size * 0.48))),
    (New-Object System.Drawing.PointF(($size * 0.70), ($size * 0.57)))
  ))

  $font = New-Object System.Drawing.Font("Segoe UI", [float]($size * 0.25), [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
  $sf = New-Object System.Drawing.StringFormat
  $sf.Alignment = [System.Drawing.StringAlignment]::Center
  $sf.LineAlignment = [System.Drawing.StringAlignment]::Center
  $textRect = New-Object System.Drawing.RectangleF(0, ($size * 0.33), $size, ($size * 0.31))
  $g.DrawString("RS", $font, [System.Drawing.Brushes]::White, $textRect, $sf)

  $linePen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(255, 20, 184, 166), [Math]::Max(1.2, $size * 0.04))
  $linePen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $linePen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $g.DrawLine($linePen, ($size * 0.40), ($size * 0.67), ($size * 0.60), ($size * 0.67))

  if ($savePngPath) {
    $bmp.Save($savePngPath, [System.Drawing.Imaging.ImageFormat]::Png)
  }

  $ms = New-Object System.IO.MemoryStream
  $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $bytes = $ms.ToArray()

  $ms.Dispose(); $linePen.Dispose(); $sf.Dispose(); $font.Dispose()
  $rightPen.Dispose(); $leftPen.Dispose(); $dotBrush.Dispose()
  $borderPen.Dispose(); $gradBrush.Dispose(); $bgBrush.Dispose(); $path.Dispose()
  $g.Dispose(); $bmp.Dispose()
  return ,$bytes
}

$outIco = $args[0]
$outPng = $args[1]
$sizes = @(256, 64, 48, 32, 16)
$images = @()
foreach ($s in $sizes) {
  $pngTarget = if ($s -eq 64) { $outPng } else { $null }
  $images += ,@($s, (New-RsDevPngBytes $s $pngTarget))
}

$fs = New-Object System.IO.FileStream($outIco, [System.IO.FileMode]::Create)
$bw = New-Object System.IO.BinaryWriter($fs)
$bw.Write([UInt16]0)
$bw.Write([UInt16]1)
$bw.Write([UInt16]$images.Count)

$offset = 6 + (16 * $images.Count)
foreach ($img in $images) {
  $sz = [int]$img[0]
  $data = [byte[]]$img[1]
  $dim = if ($sz -ge 256) { [byte]0 } else { [byte]$sz }
  $bw.Write($dim); $bw.Write($dim); $bw.Write([byte]0); $bw.Write([byte]0)
  $bw.Write([UInt16]1); $bw.Write([UInt16]32)
  $bw.Write([UInt32]$data.Length); $bw.Write([UInt32]$offset)
  $offset += $data.Length
}
foreach ($img in $images) {
  $bw.Write([byte[]]$img[1])
}
$bw.Flush(); $bw.Dispose(); $fs.Dispose()
`;

  const icoGenPath = path.join(distDir, 'make-icon.ps1');
  const setupIcoPath = path.join(distDir, 'rsdev-icon.ico');
  const pngIconPath = path.join(javaOutDir, 'rsdev-icon.png');
  fs.writeFileSync(icoGenPath, iconGeneratorPs, 'utf8');
  console.log('Gerando icone RSDev (.ico e .png)...');
  execSync(
    `powershell -NoProfile -ExecutionPolicy Bypass -File "${icoGenPath}" "${setupIcoPath}" "${pngIconPath}"`,
    { stdio: 'inherit' }
  );
  copyFileSafe(setupIcoPath, path.join(appStageDir, 'rsdev-icon.ico'));

  const appLauncherCs = `using System;
using System.Diagnostics;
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

  const zipPath = path.join(javaOutDir, 'payload.zip');
  console.log('Empacotando arquivos do sistema...');
  execSync(
    `powershell -NoProfile -ExecutionPolicy Bypass -Command "Compress-Archive -Path '${appStageDir.replace(/'/g, "''")}\\*' -DestinationPath '${zipPath.replace(/'/g, "''")}' -Force"`,
    { stdio: 'inherit' }
  );

  const javaCode = `import javax.swing.*;
import javax.swing.border.EmptyBorder;
import java.awt.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.util.*;
import java.util.zip.*;

public class RSDevInstaller extends JFrame {
  private int step = 0;
  private final CardLayout cards = new CardLayout();
  private final JPanel contentPanel = new JPanel(cards);
  private final JTextField txtDir = new JTextField();
  private final JCheckBox chkShortcut = new JCheckBox("Criar icone do sistema na Area de Trabalho", true);
  private final JCheckBox chkLaunch = new JCheckBox("Abrir o RSDev ColetorPro Desktop agora", true);
  private final JProgressBar progressBar = new JProgressBar(0, 100);
  private final JLabel lblStatus = new JLabel("Preparando arquivos...");
  private final JButton btnBack = new JButton("< Voltar");
  private final JButton btnNext = new JButton("Proximo >");
  private final JButton btnCancel = new JButton("Cancelar");

  public RSDevInstaller() {
    super("RSDev • Instalador ColetorPro Desktop v${version}");
    setDefaultCloseOperation(EXIT_ON_CLOSE);
    setSize(520, 380);
    setResizable(false);
    setLocationRelativeTo(null);

    Color bg = new Color(15, 23, 42);
    Color headerBg = new Color(11, 18, 32);
    Color fg = new Color(241, 245, 249);
    Color muted = new Color(148, 163, 184);
    Color emerald = new Color(16, 185, 129);
    Color btnDark = new Color(30, 41, 59);

    try {
      java.net.URL iconUrl = RSDevInstaller.class.getResource("/rsdev-icon.png");
      if (iconUrl != null) {
        setIconImage(new ImageIcon(iconUrl).getImage());
      }
    } catch (Exception ignored) {}

    JPanel root = new JPanel(new BorderLayout());
    root.setBackground(bg);

    JPanel header = new JPanel(new BorderLayout(12, 0));
    header.setBackground(headerBg);
    header.setBorder(new EmptyBorder(12, 16, 12, 16));
    try {
      java.net.URL iconUrl = RSDevInstaller.class.getResource("/rsdev-icon.png");
      if (iconUrl != null) {
        Image scaled = new ImageIcon(iconUrl).getImage().getScaledInstance(40, 40, Image.SCALE_SMOOTH);
        header.add(new JLabel(new ImageIcon(scaled)), BorderLayout.WEST);
      }
    } catch (Exception ignored) {}

    JPanel titleBox = new JPanel(new GridLayout(2, 1));
    titleBox.setOpaque(false);
    JLabel lblTitle = new JLabel("RSDev • ColetorPro Desktop v${version}");
    lblTitle.setFont(new Font("Segoe UI", Font.BOLD, 16));
    lblTitle.setForeground(Color.WHITE);
    JLabel lblSub = new JLabel("Assistente de Instalacao Java");
    lblSub.setFont(new Font("Segoe UI", Font.PLAIN, 12));
    lblSub.setForeground(muted);
    titleBox.add(lblTitle);
    titleBox.add(lblSub);
    header.add(titleBox, BorderLayout.CENTER);
    root.add(header, BorderLayout.NORTH);

    contentPanel.setBackground(bg);
    contentPanel.setBorder(new EmptyBorder(18, 20, 12, 20));
    contentPanel.add(buildStep0(bg), "0");
    contentPanel.add(buildStep1(bg, fg, btnDark), "1");
    contentPanel.add(buildStep2(bg, fg, emerald), "2");
    contentPanel.add(buildStep3(bg, fg), "3");
    root.add(contentPanel, BorderLayout.CENTER);

    JPanel footer = new JPanel(new FlowLayout(FlowLayout.RIGHT, 8, 10));
    footer.setBackground(headerBg);
    styleButton(btnBack, btnDark, Color.WHITE);
    styleButton(btnNext, emerald, new Color(5, 46, 22));
    btnNext.setFont(new Font("Segoe UI", Font.BOLD, 12));
    styleButton(btnCancel, btnDark, Color.WHITE);

    btnBack.addActionListener(e -> { if (step == 1) showStep(0); });
    btnNext.addActionListener(e -> onNext());
    btnCancel.addActionListener(e -> System.exit(0));

    footer.add(btnBack);
    footer.add(btnNext);
    footer.add(btnCancel);
    root.add(footer, BorderLayout.SOUTH);

    setContentPane(root);
    showStep(0);
  }

  private void styleButton(JButton b, Color bg, Color fg) {
    b.setBackground(bg);
    b.setForeground(fg);
    b.setFocusPainted(false);
    b.setPreferredSize(new Dimension(105, 32));
  }

  private JPanel buildStep0(Color bg) {
    JPanel p = new JPanel(new BorderLayout());
    p.setBackground(bg);
    JTextArea area = new JTextArea(
      "Bem-vindo ao assistente de instalacao em Java do RSDev ColetorPro Desktop.\\n\\n" +
      "Este instalador ira configurar o sistema no seu computador, criar o atalho com o icone oficial na Area de Trabalho e preparar a sincronizacao Wi-Fi com o coletor.\\n\\n" +
      "Clique em 'Proximo >' para continuar."
    );
    area.setEditable(false);
    area.setLineWrap(true);
    area.setWrapStyleWord(true);
    area.setOpaque(false);
    area.setForeground(new Color(203, 213, 225));
    area.setFont(new Font("Segoe UI", Font.PLAIN, 13));
    p.add(area, BorderLayout.CENTER);
    return p;
  }

  private JPanel buildStep1(Color bg, Color fg, Color btnDark) {
    JPanel p = new JPanel(null);
    p.setBackground(bg);

    JLabel lbl = new JLabel("Pasta de instalacao:");
    lbl.setForeground(fg);
    lbl.setFont(new Font("Segoe UI", Font.BOLD, 13));
    lbl.setBounds(0, 8, 300, 22);
    p.add(lbl);

    String localApp = System.getenv("LOCALAPPDATA");
    if (localApp == null || localApp.isEmpty()) localApp = System.getProperty("user.home");
    txtDir.setText(Paths.get(localApp, "RSDev-ColetorPro-Desktop").toString());
    txtDir.setBounds(0, 36, 360, 28);
    txtDir.setBackground(btnDark);
    txtDir.setForeground(Color.WHITE);
    txtDir.setCaretColor(Color.WHITE);
    p.add(txtDir);

    JButton btnBrowse = new JButton("Procurar...");
    styleButton(btnBrowse, btnDark, Color.WHITE);
    btnBrowse.setBounds(368, 36, 98, 28);
    btnBrowse.addActionListener(e -> {
      JFileChooser fc = new JFileChooser(txtDir.getText());
      fc.setFileSelectionMode(JFileChooser.DIRECTORIES_ONLY);
      if (fc.showOpenDialog(this) == JFileChooser.APPROVE_OPTION) {
        txtDir.setText(fc.getSelectedFile().getAbsolutePath());
      }
    });
    p.add(btnBrowse);

    chkShortcut.setOpaque(false);
    chkShortcut.setForeground(fg);
    chkShortcut.setFont(new Font("Segoe UI", Font.PLAIN, 13));
    chkShortcut.setBounds(0, 86, 400, 26);
    p.add(chkShortcut);

    return p;
  }

  private JPanel buildStep2(Color bg, Color fg, Color emerald) {
    JPanel p = new JPanel(null);
    p.setBackground(bg);
    lblStatus.setForeground(fg);
    lblStatus.setFont(new Font("Segoe UI", Font.PLAIN, 13));
    lblStatus.setBounds(0, 40, 460, 24);
    p.add(lblStatus);

    progressBar.setBounds(0, 72, 465, 24);
    progressBar.setStringPainted(true);
    progressBar.setForeground(emerald);
    p.add(progressBar);
    return p;
  }

  private JPanel buildStep3(Color bg, Color fg) {
    JPanel p = new JPanel(null);
    p.setBackground(bg);
    JLabel done = new JLabel("<html><b>Instalacao concluida com sucesso!</b><br><br>O atalho 'RSDev ColetorPro Desktop' foi criado na sua Area de Trabalho.</html>");
    done.setForeground(new Color(52, 211, 153));
    done.setFont(new Font("Segoe UI", Font.PLAIN, 14));
    done.setBounds(0, 12, 460, 80);
    p.add(done);

    chkLaunch.setOpaque(false);
    chkLaunch.setForeground(fg);
    chkLaunch.setFont(new Font("Segoe UI", Font.PLAIN, 13));
    chkLaunch.setBounds(0, 110, 400, 26);
    p.add(chkLaunch);
    return p;
  }

  private void showStep(int next) {
    step = next;
    cards.show(contentPanel, String.valueOf(step));
    btnBack.setEnabled(step == 1);
    btnCancel.setEnabled(step < 2);
    if (step == 0) btnNext.setText("Proximo >");
    else if (step == 1) btnNext.setText("Instalar >");
    else if (step == 2) btnNext.setEnabled(false);
    else if (step == 3) {
      btnNext.setEnabled(true);
      btnNext.setText("Concluir");
    }
  }

  private void onNext() {
    if (step == 0) {
      showStep(1);
    } else if (step == 1) {
      showStep(2);
      runInstall();
    } else if (step == 3) {
      if (chkLaunch.isSelected()) {
        try {
          File targetDir = new File(txtDir.getText().trim());
          File exe = new File(targetDir, "RSDev-ColetorPro-Desktop.exe");
          if (exe.exists()) {
            new ProcessBuilder(exe.getAbsolutePath())
              .directory(targetDir)
              .start();
          }
        } catch (Exception ignored) {}
      }
      System.exit(0);
    }
  }

  private void runInstall() {
    new SwingWorker<Void, Object[]>() {
      @Override
      protected Void doInBackground() throws Exception {
        Path targetDir = Paths.get(txtDir.getText().trim());
        Files.createDirectories(targetDir);

        byte[] zipBytes;
        try (InputStream is = RSDevInstaller.class.getResourceAsStream("/payload.zip")) {
          if (is == null) throw new IOException("payload.zip nao encontrado.");
          ByteArrayOutputStream baos = new ByteArrayOutputStream();
          byte[] buf = new byte[8192];
          int r;
          while ((r = is.read(buf)) != -1) baos.write(buf, 0, r);
          zipBytes = baos.toByteArray();
        }

        int total = 0;
        try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(zipBytes))) {
          while (zis.getNextEntry() != null) total++;
        }
        total = Math.max(1, total);

        int count = 0;
        try (ZipInputStream zis = new ZipInputStream(new ByteArrayInputStream(zipBytes))) {
          ZipEntry entry;
          while ((entry = zis.getNextEntry()) != null) {
            count++;
            int pct = Math.min(90, (int) ((count * 90.0) / total));
            publish(new Object[]{pct, "Instalando: " + entry.getName()});
            Path dest = targetDir.resolve(entry.getName()).normalize();
            if (!dest.startsWith(targetDir)) continue;
            if (entry.isDirectory()) {
              Files.createDirectories(dest);
            } else {
              Files.createDirectories(dest.getParent());
              Files.copy(zis, dest, StandardCopyOption.REPLACE_EXISTING);
            }
          }
        }

        if (chkShortcut.isSelected()) {
          publish(new Object[]{95, "Criando icone na Area de Trabalho..."});
          Path exePath = targetDir.resolve("RSDev-ColetorPro-Desktop.exe");
          Path icoPath = targetDir.resolve("rsdev-icon.ico");
          String ps = "$desktop = [Environment]::GetFolderPath('DesktopDirectory'); " +
            "if (-not $desktop) { $desktop = Join-Path $env:USERPROFILE 'Desktop' }; " +
            "$startup = [Environment]::GetFolderPath('Startup'); " +
            "$lnk = Join-Path $desktop 'RSDev ColetorPro Desktop.lnk'; " +
            "$stLnk = Join-Path $startup 'RSDev ColetorPro Desktop (Segundo Plano).lnk'; " +
            "$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut($lnk); " +
            "$s.TargetPath = '" + exePath.toString().replace("'", "''") + "'; " +
            "$s.WorkingDirectory = '" + targetDir.toString().replace("'", "''") + "'; " +
            "$s.IconLocation = '" + icoPath.toString().replace("'", "''") + ",0'; " +
            "$s.Description = 'RSDev ColetorPro Desktop'; $s.Save(); " +
            "if ($startup) { $st = $ws.CreateShortcut($stLnk); $st.TargetPath = '" + exePath.toString().replace("'", "''") + "'; $st.Arguments = '--background'; $st.WorkingDirectory = '" + targetDir.toString().replace("'", "''") + "'; $st.IconLocation = '" + icoPath.toString().replace("'", "''") + ",0'; $st.Description = 'RSDev ColetorPro Desktop (Segundo Plano)'; $st.Save() }";
          Process p = new ProcessBuilder("powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", ps).start();
          p.waitFor();
        }
        publish(new Object[]{100, "Concluido! 100%"});
        return null;
      }

      @Override
      protected void process(java.util.List<Object[]> chunks) {
        Object[] last = chunks.get(chunks.size() - 1);
        progressBar.setValue((Integer) last[0]);
        lblStatus.setText((String) last[1]);
      }

      @Override
      protected void done() {
        try {
          get();
          showStep(3);
        } catch (Exception ex) {
          JOptionPane.showMessageDialog(RSDevInstaller.this, "Erro: " + ex.getMessage(), "RSDev • Erro", JOptionPane.ERROR_MESSAGE);
          showStep(1);
        }
      }
    }.execute();
  }

  public static void main(String[] args) {
    SwingUtilities.invokeLater(() -> new RSDevInstaller().setVisible(true));
  }
}
`;

  const javaFile = path.join(javaSrcDir, 'RSDevInstaller.java');
  fs.writeFileSync(javaFile, javaCode, 'utf8');

  console.log('Compilando instalador Java...');
  execSync(`javac -encoding UTF-8 -d "${javaOutDir}" "${javaFile}"`, { stdio: 'inherit' });

  const manifestFile = path.join(distDir, 'MANIFEST.MF');
  fs.writeFileSync(manifestFile, 'Main-Class: RSDevInstaller\r\n', 'utf8');

  const jarPath = path.join(distDir, 'RSDev-Setup.jar');
  execSync(`jar cfm "${jarPath}" "${manifestFile}" -C "${javaOutDir}" .`, { stdio: 'inherit' });

  const launcherCs = `using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;

namespace RSDevJavaExe {
  static class Program {
    [STAThread]
    static void Main() {
      string tmpJar = Path.Combine(Path.GetTempPath(), "RSDev-ColetorPro-Java-Setup.jar");
      using (Stream res = Assembly.GetExecutingAssembly().GetManifestResourceStream("RSDev-Setup.jar")) {
        if (res == null) {
          MessageBox.Show("Pacote Java do instalador nao encontrado.", "RSDev • Erro", MessageBoxButtons.OK, MessageBoxIcon.Error);
          return;
        }
        using (FileStream fs = new FileStream(tmpJar, FileMode.Create, FileAccess.Write)) {
          res.CopyTo(fs);
        }
      }
      try {
        Process.Start(new ProcessStartInfo("javaw", "-jar \\"" + tmpJar + "\\"") { UseShellExecute = true });
      } catch {
        MessageBox.Show("Java (JRE/JDK) nao encontrado no computador. Instale o Java em https://adoptium.net", "RSDev • Java Necessario", MessageBoxButtons.OK, MessageBoxIcon.Warning);
      }
    }
  }
}
`;

  const csLauncherPath = path.join(distDir, 'java-launcher.cs');
  fs.writeFileSync(csLauncherPath, launcherCs, 'utf8');

  const outExe = path.join(rootDir, `RSDev-ColetorPro-Desktop-v${version}-Java-Setup.exe`);
  if (fs.existsSync(outExe)) fs.unlinkSync(outExe);

  console.log('Gerando executavel Windows (.exe) com o instalador Java...');
  execSync(
    `"${cscExe}" /nologo /target:winexe /win32icon:"${setupIcoPath}" /out:"${outExe}" /resource:"${jarPath}",RSDev-Setup.jar /r:System.Windows.Forms.dll "${csLauncherPath}"`,
    { stdio: 'inherit' }
  );

  console.log(`\nInstalador Java (.exe) gerado com sucesso:\n${outExe}`);
}

try {
  main();
} catch (err) {
  console.error('\nErro ao gerar instalador Java (.exe):', err.message);
  process.exit(1);
}
