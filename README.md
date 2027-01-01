# CLUTCH · Desenvolvimento experimental

A versão atual é 0.2.0-alpha.1, com funções parciais de várias etapas. Consulte [estado verificado](IMPLEMENTATION_STATUS.md), [configuração externa](docs/CONFIGURACAO_EXTERNA.md), [conta e e-mails](docs/AUTHENTICATION.md), [modelos locais](docs/MODELOS.md) e [retomada](NEXT_TASKS.md). Não é Release 1.0. Os artefatos desta revisão ficam em `artifacts/testing-2027-01-01-final/`.

# Base Alpha 0.1

**Play. Analyze. Improve. Repeat.**

Gravador e revisor de sessões de Fortnite para Windows x64. Gratuito, de código aberto e sem anúncios, assinaturas ou créditos. A conta Supabase é opcional; as funções locais funcionam como visitante. A única forma de monetização prevista é a doação voluntária. Ainda não há canal de pagamento.

## Primeiro uso

Na primeira abertura, escolha entrar, criar conta ou continuar como visitante. O modo visitante persiste nas próximas inicializações. A Conta interna gerencia perfil e segurança após autenticação. Para links de e-mail reescritos pelo provedor, há um campo de código no aplicativo; o template remoto precisa incluir `{{ .Token }}` conforme [configuração OTP](docs/EMAIL_OTP.md). OAuth ainda exige validação real do retorno e da sessão.

Na página **Gravações**, também é possível selecionar um MP4 local autorizado. O arquivo é copiado para o diretório configurado e entra na fila de análise após a validação; o conteúdo não é presumido como partida de Fortnite sem evidências.

1. Use Windows 11 x64 com WebView2. Para gravar, o CLUTCH precisa de FFmpeg com `gfxcapture` e FFprobe. Se não os encontrar, a tela oferece instalação via WinGet com consentimento. Essa instalação exige conexão e ainda não foi validada em máquina limpa. O instalador do CLUTCH não incorpora FFmpeg.
2. Abra o executável ou o instalador NSIS. A Alpha não tem assinatura de editor. Confira a origem e o SHA-256 antes de executar. A análise local independe de conexão. Uma máquina sem WebView2 pode precisar de internet para instalar o runtime.
3. Em **Configurações**, escolha uma pasta local com espaço, qualidade, bitrate e limite. O padrão é 720p, até 30 FPS, 6 Mbps, 50 GB, H.264 automático, vídeo inteiro sem áudio. O diretório inicial é Vídeos/CLUTCH no perfil do Windows. A troca de pasta tem efeito imediato para os próximos arquivos. A cota considera todas as gravações catalogadas.
4. Com o cliente do jogo aberto e visível, clique em **Preparar gravação**, selecione a janela, autorize e inicie. Minimize o CLUTCH para jogar. **Pausar** finaliza o trecho, **Retomar** cria outro na mesma sessão e **Encerrar** fecha a sessão. Fechar o CLUTCH também encerra a captura. Não há atalhos globais.
5. Feche o Fortnite e mantenha o CLUTCH aberto para processar a fila. Em **Gravações**, abra o vídeo e clique nos horários para conferir os sinais. Use os controles de confirmação ou rejeição para revisar cada marcador. Rejeitados saem do total e continuam auditáveis. A exportação JSON fica em Configurações. A lixeira no histórico exclui vídeo e registro após confirmação.

O registro de sessão é manual. Uma sessão pode conter várias partidas ou nenhuma. A análise básica detecta tela escura persistente e mudança visual brusca. Quando existem templates HUD criados pelo usuário a partir de um quadro pausado, a fila de pós-processamento executa também a comparação visual automaticamente; os eventos exigem revisão. A varredura manual continua disponível para vídeos antigos. Sem templates licenciados e dados de validação, o aplicativo não infere eliminações, resultados, decisões ou habilidade de forma confiável. O treino 3D, o chat local opcional via Qwen3/llama.cpp, os desafios e o backup manual já têm implementação, mas ainda carecem de validação em uso real. Veja [limitações e validação](docs/VALIDACAO.md).

## Compilação no Windows

Pré-requisitos de desenvolvimento incluem Git, Node.js 24 e npm, Rust estável MSVC com rustfmt e Clippy, ferramentas C++ do Visual Studio e Windows SDK. SQLite é compilado com rusqlite. Python e OpenCV só participam do laboratório de dados. Execute a partir da raiz.

```powershell
cd apps/desktop
npm ci
# Copie .env.example para .env.local e preencha somente a URL/chave publishable do Supabase.
npm run tauri dev
# Em outro terminal ou depois de fechar o modo dev
npm run lint
npm test
npm run build
cd ../..
# Para o build com análise visual e chat, prepare os recursos locais antes do Tauri:
python -m pip install -r ai/requirements.txt pyinstaller
.\scripts\stage-visual-detector.ps1
.\scripts\stage-llama-runtime.ps1
python scripts/notices.py
cd apps/desktop
npm run tauri build
cd ../..
cargo fmt --all --check
cargo test --workspace --release --locked
cargo clippy --workspace --all-targets --release --locked -- -D warnings
# Exige ferramentas de vídeo no PATH
cargo test --workspace --release --locked -- --include-ignored
```

Se os atalhos cargo e rustc do rustup não estiverem no PATH, use `$env:Path = "$(Split-Path (rustup which cargo));$env:Path"` na sessão do terminal. O build sai em `target/release` ou em `$env:CARGO_TARGET_DIR/release`. O instalador fica em `bundle/nsis`. Na entrega local, os binários ficam em `artifacts/`. Não comite vídeos, credenciais, modelos ou dados identificáveis.

## Organização

- [apps/desktop](apps/desktop) contém React, TypeScript, Vite e o host Rust do Tauri 2.
- [crates/vision](crates/vision) contém medições visuais e lógica temporal sem dependência do desktop.
- [ai](ai), [training](training), [models](models) e [datasets](datasets) separam ferramentas, protocolo de validação, modelos e dados privados.
- [Arquitetura](docs/ARQUITETURA.md) · [Uso responsável](docs/EPIC.md) · [Privacidade](PRIVACY.md) · [Segurança](SECURITY.md) · [Contribuir](CONTRIBUTING.md) · [Roadmap](ROADMAP.md) · [Mudanças](CHANGELOG.md).

O código próprio usa [MIT](LICENSE). Consulte [licenças e recursos](docs/LICENCAS.md). Projeto independente, sem confirmação de aprovação pela Epic Games.
