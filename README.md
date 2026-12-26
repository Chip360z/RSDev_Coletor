# ColetorPro Mobile (RSDev • Auditoria de Estoque)

<!-- VERSION_INFO_START -->
> **Versão atual:** `v1.0.53` • **Atualizado em:** `26/12/2026` • [Baixar APK mais recente](https://github.com/Chip360z/RSDev_Coletor/releases/latest/download/RSDev-Coletor.apk)
<!-- VERSION_INFO_END -->

Aplicativo Android (HTML/JS + Capacitor) para **bipagem, entrada/saída, hortifrúti e auditoria de estoque**, com suporte a:

- **Câmera do celular** com leitor animado e seletor de modo (**Barras + QR**, **Código de Barras** ou **QR Code**)
- **Coleta Normal, Qtd. Manual e Caixa / Fardo** (com detecção automática da quantidade da caixa e suporte a DUN-14)
- **Controle de Entrada e Saída** de produtos gerais com exportação de `entradas` e `saidas`
- **Aba dedicada de Hortifrúti** com autocomplete de frutas, legumes, verduras e **folhas** (`kg`, `g`, `cx`, `un`, `maço`), leitura de etiqueta de balança e atualização direta do peso em estoque
- **Leitor externo Bluetooth/USB ou coletor de dados** (captura automática com foco contínuo + `Enter`)
- **Atualização online automática** com barra de progresso e popup de novidades da **RSDev**
- **Funcionamento 100% offline** com salvamento automático em `localStorage`
- **Importação e exportação** em `CSV` / `TXT` / `JSON` e **sincronização Wi-Fi**

---

## Estrutura do Projeto

```text
RSDev_Coletor/
├── index.html                          # Portal inicial (GitHub Pages: Desktop ERP e Coletor Mobile)
├── package.json                        # Scripts (desktop, apk, publish) e dependências
├── capacitor.config.json               # Configuração do Capacitor (RSDev ColetorPro)
├── README.md                           # Documentação e histórico automático de versões
├── .github/
│   └── workflows/
│       └── update-readme.yml           # GitHub Actions: atualiza README, versão e gera Release do APK
├── desktop/
│   └── index.html                      # Painel Desktop (ERP): Dashboard, Romaneios, CD, Rotas, Modo Dev e Notificações
├── www/                                # Aplicativo Mobile (Capacitor / Web)
│   ├── index.html                      # Interface do coletor mobile e tela de login
│   ├── version.json                    # Metadados da versão atual e URL do APK
│   ├── manifest.json / sw.js           # Configuração PWA / Service Worker
│   ├── assets/
│   │   └── rsdev-logo.svg              # Logotipo RSDev
│   ├── css/
│   │   └── styles.css                  # Estilos do coletor mobile
│   └── js/
│       ├── app.js                      # Lógica principal, auto-descoberta Wi-Fi e sincronização
│       ├── scanner.js                  # Leitura por câmera e feedback sonoro/háptico
│       ├── storage.js                  # Persistência local e geração de auditoria/CSV
│       ├── updater.js                  # Verificação de atualizações no GitHub
│       └── version.js                  # Versão embutida do app
├── scripts/
│   ├── desktop-server.mjs              # Servidor HTTP local do Desktop + SSE + auto-update via GitHub
│   └── github-push.mjs                 # Bump de versão, atualização do README e envio ao GitHub
└── android/                            # Projeto nativo Android (Capacitor)
    └── app/src/main/
        ├── AndroidManifest.xml         # Permissões de rede, Wi-Fi, localização e câmera
        └── java/com/coletorpro/mobile/
            ├── MainActivity.java       # Activity principal com registro do plugin nativo
            └── WifiConnectPlugin.java  # Plugin nativo de scan/conexão Wi-Fi e proteção anti-print
```

---

## Histórico de Atualizações

<!-- CHANGELOG_START -->
- **v1.0.53** (26/12/2026): Descrição do que foi atualizado
- **v1.0.52** (26/12/2026): Descrição do que foi atualizado
- **v1.0.51** (26/12/2026): Descrição do que foi atualizado
- **v1.0.50** (26/12/2026): Descrição do que foi atualizado
- **v1.0.49** (26/12/2026): Descrição do que foi atualizado
- **v1.0.48** (26/12/2026): Descrição do que foi atualizado
- **v1.0.47** (26/12/2026): Descrição do que foi atualizado
- **v1.0.46** (26/12/2026): Descrição do que foi atualizado
- **v1.0.45** (26/12/2026): Descrição do que foi atualizado
- **v1.0.44** (26/12/2026): Descrição do que foi atualizado
- **v1.0.43** (26/12/2026): Descrição do que foi atualizado
- **v1.0.42** (26/12/2026): Descrição do que foi atualizado
- **v1.0.41** (26/12/2026): Descrição do que foi atualizado
- **v1.0.40** (26/12/2026): Descrição do que foi atualizado
- **v1.0.39** (26/12/2026): Descrição do que foi atualizado
<!-- CHANGELOG_END -->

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

Dentro da pasta `ColetorPro_Mobile`, execute:
```bash
npm run publish
```
*(Ou `npm run publish -- minor "Descrição da atualização"`.)*

A cada execução de `npm run publish`:
- A versão do app (`package.json`, `www/js/version.js` e `www/version.json`) é incrementada automaticamente;
- O `README.md` é atualizado automaticamente com a nova versão, data e histórico de alterações;
- O código e a tag (`vX.Y.Z`) são enviados ao GitHub, disparando o build automático do APK no GitHub Actions.

Para testar localmente no navegador em modo desenvolvimento:
```bash
npm run dev
```

