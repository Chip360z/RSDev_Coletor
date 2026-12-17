using System;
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
        Process.Start(new ProcessStartInfo("javaw", "-jar \"" + tmpJar + "\"") { UseShellExecute = true });
      } catch {
        MessageBox.Show("Java (JRE/JDK) nao encontrado no computador. Instale o Java em https://adoptium.net", "RSDev • Java Necessario", MessageBoxButtons.OK, MessageBoxIcon.Warning);
      }
    }
  }
}
