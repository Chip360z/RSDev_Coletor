import javax.swing.*;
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
    super("RSDev • Instalador ColetorPro Desktop v1.0.26");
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
    JLabel lblTitle = new JLabel("RSDev • ColetorPro Desktop v1.0.26");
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
      "Bem-vindo ao assistente de instalacao em Java do RSDev ColetorPro Desktop.\n\n" +
      "Este instalador ira configurar o sistema no seu computador, criar o atalho com o icone oficial na Area de Trabalho e preparar a sincronizacao Wi-Fi com o coletor.\n\n" +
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
          File bat = new File(targetDir, "Iniciar-RSDev-Desktop.bat");
          if (bat.exists()) {
            new ProcessBuilder("cmd", "/c", "start", "", bat.getAbsolutePath())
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
          Path batPath = targetDir.resolve("Iniciar-RSDev-Desktop.bat");
          Path icoPath = targetDir.resolve("rsdev-icon.ico");
          String ps = "$desktop = [Environment]::GetFolderPath('DesktopDirectory'); " +
            "if (-not $desktop) { $desktop = Join-Path $env:USERPROFILE 'Desktop' }; " +
            "$lnk = Join-Path $desktop 'RSDev ColetorPro Desktop.lnk'; " +
            "$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut($lnk); " +
            "$s.TargetPath = '" + batPath.toString().replace("'", "''") + "'; " +
            "$s.WorkingDirectory = '" + targetDir.toString().replace("'", "''") + "'; " +
            "$s.IconLocation = '" + icoPath.toString().replace("'", "''") + ",0'; " +
            "$s.Description = 'RSDev ColetorPro Desktop'; $s.Save()";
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
