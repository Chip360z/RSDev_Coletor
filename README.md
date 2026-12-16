# ColetorPro Mobile (APK de Bipagem para Auditoria)

Aplicativo Android (HTML/JS + Capacitor) para **bipagem e auditoria de estoque**, com suporte a:

- **Câmera do celular** (via `@capacitor-mlkit/barcode-scanning` no APK ou `BarcodeDetector`/entrada manual no navegador)
- **Leitor externo Bluetooth/USB ou coletor de dados** (captura automática com foco contínuo + `Enter`)
- **Funcionamento 100% offline** com salvamento automático em `localStorage`
- **Importação e exportação** em `CSV` / `TXT` / `JSON`
- **Sincronização via rede local (Wi-Fi)** com o `ColetorPro_Desktop`

---

## Como gerar o APK Android

### Pré-requisitos
- Node.js 18+
- Android Studio (com Android SDK instalado) ou JDK 17 + Android Command Line Tools

### Passos rápidos

Dentro da pasta `ColetorPro_Mobile`, rode apenas:

```bash
npm run apk
```

O script instala as dependências (se necessário), cria/sincroniza o projeto Android, compila o APK e salva o arquivo pronto em `ColetorPro_Mobile/RSDev-Coletor.apk`.

Se preferir abrir manualmente no Android Studio:

1. Entre na pasta do projeto e instale as dependências:
   ```bash
   cd ColetorPro_Mobile
   npm install
   ```

2. Adicione a plataforma Android e sincronize os arquivos web:
   ```bash
   npx cap add android
   npx cap sync android
   ```

3. Abra no Android Studio para compilar ou gerar o APK:
   ```bash
   npx cap open android
   ```
   No Android Studio: **Build > Build Bundle(s) / APK(s) > Build APK(s)**.

   Ou diretamente via linha de comando (na pasta `android/`):
   ```bash
   ./gradlew assembleDebug
   ```
   O APK será gerado em:
   `android/app/build/outputs/apk/debug/app-debug.apk`

---

## Formato de Importação (Carga de Estoque)

Aceita arquivos `.csv` ou `.txt` (separador `,` ou `;`), com ou sem cabeçalho:

```csv
codigo;sku;descricao;esperado;localizacao
7891234567890;SKU-001;Parafuso Sextavado 10mm;50;A-01
7899876543210;SKU-002;Porca M10 Inox;120;A-02
```

- Se o arquivo tiver apenas **1 coluna** (só códigos de barras), os itens serão carregados com quantidade esperada `0`.
- Você também pode bipar produtos **não cadastrados** na carga (o app marca como *Não cadastrado* para revisão na auditoria).

## Integração Wi-Fi com ColetorPro_Desktop

Na aba **Sincronizar**, informe o endereço do servidor local do desktop (ex.: `http://192.168.1.100:3000`):
- **Baixar Carga (`GET /api/auditoria/carga`)**: espera JSON `{ itens: [...] }` ou array `[...]`.
- **Enviar Auditoria (`POST /api/auditoria/enviar`)**: envia JSON com resumo, timestamp e lista completa de itens bipados.

---

## Enviar o projeto para o GitHub

1. Crie um repositório vazio no GitHub (ex.: `ColetorPro_Mobile`).
2. Dentro da pasta `ColetorPro_Mobile`, execute:
   ```bash
   npm run github:push
   ```
   Na primeira execução, se o `origin` ainda não estiver configurado, o script pedirá a URL do seu repositório (ex.: `https://github.com/seu-usuario/ColetorPro_Mobile.git`).

   Você também pode passar a URL, tipo de versão (`patch`, `minor`, `major`) e/ou mensagem de commit direto no comando:
   ```bash
   npm run github:push -- minor "Novo recurso de fardamento"
   ```

   A cada execução de `npm run github:push`, a versão do app (`package.json` e `www/js/version.js`) é incrementada automaticamente (ex.: `1.0.0` → `1.0.1`), exibida no topo do app e enviada ao GitHub com uma tag (`v1.0.1`).

