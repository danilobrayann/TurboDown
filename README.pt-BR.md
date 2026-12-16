# ⬇️ TurboDown

[![Versão](https://img.shields.io/github/v/release/danilobrayann/TurboDown?label=vers%C3%A3o&color=8b5cf6)](https://github.com/danilobrayann/TurboDown/releases)
[![Plataforma](https://img.shields.io/badge/plataforma-Windows-0078d4)]()
[![Licença](https://img.shields.io/badge/licen%C3%A7a-GPL--3.0-blue)](LICENSE)
[![Electron](https://img.shields.io/badge/Electron-latest-47848F?logo=electron&logoColor=white)]()

<p align="center">
  <strong>Aplicativo desktop moderno para assistir, baixar e organizar vídeos, músicas e playlists do YouTube — com armazenamento em nuvem via Telegram.</strong><br>
  Construído com Electron, design Glassmorphism, temas com gradientes personalizáveis e suporte a imagem de fundo do computador.
</p>

<p align="center">
  <img src="assets/turbodown-preview.jpg.webp" alt="Prévia do TurboDown" width="800">
</p>

<p align="center">
  <a href="#-funcionalidades">Funcionalidades</a> •
  <a href="#-instalação-rápida-1-clique">Instalação</a> •
  <a href="#-como-gerar-o-executável-exe">Build</a> •
  <a href="#-como-usar">Como usar</a> •
  <a href="#-nuvem">Nuvem</a> •
  <a href="README.md">🇺🇸 English</a>
</p>

---

## ✨ Funcionalidades

### 🎬 Assistir e Navegar
- **Player do YouTube embutido** — assista direto no app em alta definição, preenchendo 100% da janela.
- **Modo cinema / tela cheia** — oculte a barra lateral com 1 clique para uma experiência imersiva.
- **Navegador Google integrado** — abas independentes, barra de endereço com busca, favoritos e histórico salvos localmente.
  - Abas privadas usam sessão temporária: sem histórico e dados limpos ao fechar a última aba.
  - **Bloqueio básico de anúncios/rastreadores** com liga/desliga em 1 clique.
  - Atalhos de 1 clique para Internet Archive, Jamendo, LibriVox, DistroWatch, Goalzen e muito mais.
- **Abas extras**: Wallpapers HD, Goalzen, Pluto TV, YouTube Music, Gemini e Twitch — cada uma com sessão persistente e controles de navegação.
- **Redes + 1.000** — atalhos para redes sociais, streaming, música e quadros colaborativos (FigJam, Canva Whiteboards etc.) além de marketplaces brasileiros (Mercado Livre, KaBuM!, Amazon, Shopee...).

### ⬇️ Downloads Inteligentes
- **Até 4K (2160p) e 1440p**, além de 1080p/720p e formatos só de áudio (MP3, M4A, Opus).
- **Fila sequencial** com pausar, retomar (downloads parciais continuam de onde pararam), cancelar e tentar novamente.
- **Organização automática de pastas**:
  - Vídeos → `Downloads/Vídeos/`
  - Músicas → `Downloads/Músicas/`
  - Playlists → `Downloads/Playlists/[Nome da Playlist]/` com faixas numeradas (`01 - Música.mp3`...)
- **Barra de progresso dinâmica** que muda de cor conforme a porcentagem avança.
- **Aviso prévio de playlist** com a quantidade exata de itens.
- **Notificação nativa + som** ao concluir, com botões **Abrir pasta** / **Reproduzir**.
- **Erros explicados** — conexão, qualidade indisponível, permissão e ausência de FFmpeg aparecem em linguagem simples.

### ☁️ Nuvem (Cloud Storage)
- **Nuvem 1 — Telegram Bot API**: envie e baixe arquivos de um grupo privado do Telegram via bot.
- **Nuvem 2 — MTProto**: nuvem na conta pessoal para arquivos de até ~2 GB.
- **Vigia de pastas** — arquivos novos em pastas monitoradas sobem automaticamente.
- **Downloads retomáveis** — downloads interrompidos continuam de onde pararam.
- Arquivos grandes são divididos em partes de até 19 MB para respeitar o limite do Bot API.
- Copiar links, enviar cópias, download em massa, lixeira e zip de pasta — tudo na aba Nuvem.

### 🎨 Personalização
- **7 temas prontos**: Dark, AMOLED (preto puro), Midnight, Ocean, Forest, Sunset e Light.
- Gradientes personalizados (ângulo + duas cores), controles de desfoque e opacidade do vidro.
- **Papel de parede do PC como fundo do app** (`.jpg`, `.png`, `.webp`) ou modo transparente.
- **Cor da capa** — sidebar, barra de título e glow do painel assumem a cor dominante da capa da música tocando, com slider de intensidade em Configurações → Aparência.
- Micro-animações nos botões de ação.

### 🛠️ Confiabilidade
- **Auto-update** via GitHub Releases (`latest.yml`) — a versão instalada pelo Setup se atualiza sozinha.
- **Painel de diagnóstico** — confira versões do yt-dlp/FFmpeg, atualize o yt-dlp pelo app, veja o espaço em disco e atualizações do TurboDown.
- **Histórico de downloads**, agendamento e limite de velocidade.

---

## ⚡ Instalação Rápida (1 Clique)

Não precisa configurar nada manualmente por terminal — o projeto já vem com instalador automático.

1. Abra a pasta do projeto.
2. Dê **dois cliques** em:
   ```text
   instalar.bat
   ```
3. O instalador irá:
   - ✅ Buscar a atualização mais recente da branch Git configurada (alterações locais são preservadas).
   - ✅ Verificar e configurar o **Node.js**.
   - ✅ Gerar o ícone oficial do **TurboDown** (`assets\icon.ico`).
   - ✅ Instalar as dependências do Electron (`npm install`).
   - ✅ Gerar e abrir o instalador nativo do Windows.
   - ✅ Instalar o app, criar atalhos no Desktop/menu Iniciar e iniciar o TurboDown.

> **Importante:** a atualização automática exige que a pasta seja um clone Git com branch remota configurada.
> Para versões já compiladas, basta baixar o `TurboDown-Setup-x.y.z.exe` em [Releases](https://github.com/danilobrayann/TurboDown/releases).

---

## 📦 Como Gerar o Executável (.exe)

Para transformar o projeto em um `.exe` independente no Windows:

1. Dê dois cliques em `construir.bat` e escolha:
   - **Opção `1` — Executável Nativo Direto (recomendado)**: gera `dist\win-unpacked\TurboDown.exe` com ícone embutido, sem precisar de Administrador.
   - **Opção `2` — Instalador Setup Completo**: gera `TurboDown-Setup-x.y.z.exe` em `dist\` (rode como Administrador se necessário).

Ou manualmente:

```powershell
npm install
npm run build:win
```

---

## 🎮 Como Usar

### Assistir vídeos
- O app abre na página inicial do YouTube. Cole qualquer link na barra de endereço ou digite uma pesquisa e pressione **Enter**.
- `‹` `›` navegam o histórico · `↻` recarrega · `🏠` volta ao início · `⛶` modo cinema.

### Aba Música
- Clique em **♫ Música** na barra lateral para abrir o YouTube Music dentro do TurboDown.

### Downloads
- Assistindo a um vídeo, clique em **⬇ Baixar** ao lado da barra de endereço para escolher o formato rápido.
- Ou abra **⬇️ Downloads**, cole o link do vídeo/playlist, escolha o formato (até 4K, MP3...) e clique em **Baixar**.
- Troque a pasta de destino quando quiser com **📁 Alterar Pasta**.

### Nuvem
- Abra **☁️ Nuvem** na barra lateral, conecte o token do bot do Telegram (Nuvem 1) ou a sessão MTProto (Nuvem 2) e envie/baixe/mova arquivos entre o PC e a nuvem.

### Temas
- **⚙️ Configurações** → escolha um preset, personalize cores/ângulo do gradiente, ajuste desfoque e opacidade do vidro, ou use um papel de parede do PC como fundo.
- **Interface**: alterne entre a UI **Clássica** e a **React (beta)**.
- **Intensidade da cor da capa**: slider em Aparência controla o quanto a sidebar e a barra de título seguem a cor do álbum.

---

## ⌨️ Atalhos do Teclado

| Atalho | Ação |
| :--- | :--- |
| `Ctrl + L` | Focar a barra de endereço da aba atual |
| `Ctrl + T` | Nova aba (Google Web) |
| `Ctrl + Shift + N` | Nova aba privada |
| `Ctrl + W` | Fechar a aba atual |
| `Ctrl + G` | Abrir a aba Google Web |
| `Ctrl + D` | Abrir a aba Downloads |
| `Ctrl + ,` | Abrir Configurações |
| `Enter` | Carregar vídeo / pesquisar |
| `Esc` | Fechar modais |

---

## 📁 Scripts do Projeto

| Arquivo | Função |
| :--- | :--- |
| **`instalar.bat`** | ⭐ Instalador principal — prepara dependências, gera e abre o Setup do Windows. |
| **`iniciar.bat`** | Inicia o app rapidamente em modo dev. |
| **`construir.bat`** | Compila o app e gera o `.exe` em `dist\`. |
| **`gerar-icone.bat`** | Gera `assets\icon.ico` via script .NET. |
| **`atualizar-ytdlp.bat`** | Atualiza o yt-dlp para a versão mais recente. |

---

## 🛠️ Requisitos (Manual, Opcional)

O instalador pronto não exige nada. Para uso manual/dev:

1. **Node.js** 18+ — [nodejs.org](https://nodejs.org/)
2. **yt-dlp** — [github.com/yt-dlp/yt-dlp/releases](https://github.com/yt-dlp/yt-dlp/releases)
3. **FFmpeg** — necessário para extrair MP3 e juntar vídeo 1080p+ (`winget install Gyan.FFmpeg`)
4. **Rust + MSVC C++ Build Tools** — apenas para compilar o código upstream `ytm-rs` incluído

---

## ❓ Resolução de Problemas

- **"File is too big" ao baixar da nuvem** — arquivos enviados antes da v2.22.1 usavam partes de 45 MB, acima do limite de 20 MB do Bot API. Reenvie-os com a versão atual.
- **Sidebar não muda de cor** — confirme que a música está **tocando** (não pausada) e tem capa. Ajuste o slider de intensidade em Configurações → Aparência.
- **Erros do yt-dlp** — rode `atualizar-ytdlp.bat` ou use a atualização dentro do app; o YouTube muda com frequência e quebra versões antigas.
- **"Acesso negado" / cache** — feche e reabra o app; o cache do Chromium fica em `%LOCALAPPDATA%\TurboDown\Cache`.

---

## 📄 Licença

GPL-3.0-only. O código `ytm-rs` incluído mantém sua licença e avisos originais.

---

<p align="center">
  Feito com ☕ por <a href="https://github.com/danilobrayann">danilobrayann</a> ·
  <a href="README.md">English version</a>
</p>
