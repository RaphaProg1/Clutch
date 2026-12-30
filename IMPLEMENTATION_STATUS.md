# CLUTCH — estado em 30/12/2026

Objetivo: 1.0 funcional. Versão atual: `0.2.0-alpha.1` experimental. Compilação não valida gameplay. Nenhuma release foi publicada. `git remote -v` está vazio.

Continuação após esta revisão: tela inicial de boas-vindas e autenticação adicionada. O modo visitante persiste entre aberturas; sessões autenticadas recuperadas entram no dashboard. A Conta interna mostra gerenciamento para usuários autenticados e oferece ao visitante acesso à tela de entrada. Botões Google/Discord usam símbolos obtidos dos sites oficiais. Campo de código Supabase para cadastro, recuperação e mudança de e-mail implementado; requer `{{ .Token }}` nos templates do projeto. O usuário informou que o protocolo `clutch://` abriu o aplicativo, mas isso ainda não valida conclusão de OAuth nem de e-mail. Os links com rastreamento seguem sem confirmação de funcionamento.

O usuário confirmou que os templates OTP e migrations 002/003 estão pendentes e que os logins Google e Discord falharam. Teste local do SDK confirmou a geração de URL PKCE com provider, callback e desafio corretos para ambos; a falha real ainda não foi localizada e requer observação do retorno sem expor códigos ou tokens. A importação de MP4 selecionado pelo usuário foi implementada com cópia local, limite de espaço, validação por FFprobe, inserção em SQLite e análise posterior ao fechamento do jogo. O fluxo de diálogo/importação ainda precisa de teste manual com arquivo autorizado.

Verificação da continuação: 10 testes Rust e 4 de visão passaram (1 teste de vídeo ignorado); Clippy sem avisos; 7 testes Vitest e 6 testes Node passaram, incluindo geração de URLs PKCE dos dois provedores; ESLint, TypeScript, Vite e teste isolado de interface de e-mail/visitante passaram. O teste de interface usa respostas simuladas. Build nativo atualizado em andamento. Não foi criado artefato `artifacts/1.0.0`, pois os requisitos centrais da versão 1.0 ainda não estão prontos.

| Área | Implementado | Falta validar ou implementar |
| --- | --- | --- |
| Captura | Tauri/Rust, janela Fortnite externa, WGC via FFmpeg, encoder NVENC/QSV/AMF/CPU, pausa, cota, player e recorte | Partida real, início/fim automáticos, áudio opcional, highlights automáticos, FFmpeg em máquina limpa |
| Análise | Quadros escuros/mudanças visuais conservadores, timestamps, diário manual por partida, gravidade e confiança | HUD/OCR, eventos e erros automáticos; modelos e dados anotados licenciados |
| Aprendizado | Perfis por modo/periférico, peso temporal, recomendações após sete partidas revisadas com evidência em três; chat textual por regras | LLM, validação em jogo, confiança calibrada, evolução avançada |
| Treino | Arena Three.js com flick, tracking amostrado a cada 50 ms, reflexo com latência média dos acertos, movimento, Gamepad API e histórico SQLite | Exercícios e controle físico não testados nesta revisão; construção, edição e adaptação completa |
| Sensibilidade | Histórico local de DPI, ADS, build/edit, deadzone, curva e binds textuais | Teste comparativo e recomendações causais verificadas |
| Conta | Supabase público, cadastro/login, OAuth Google/Discord PKCE, deep link Tauri, DPAPI, perfil, logout, recuperação, mudança de senha/e-mail, exclusão via RPC | Sessões e callbacks reais; migrations RPC remotas; MFA e avatar |
| E-mail | Avisos literais PT-BR/EN, 60 s entre reenvios, correção do endereço, falhas genéricas | Usuário confirmou recebimento; clique abriu página vazia. Reteste do link necessário após instalar o novo build |
| Nuvem | Backup local; upload JSON explícito de até 8 MiB, revisão com conflito e download | Migration 003, restauração segura, sincronização incremental e teste entre duas contas |
| Social e distribuição | Perfil público/privado, publicação voluntária de resumo estatístico, listagem e exclusão de relatórios próprios, envio de denúncia, CI, MIT, NSIS | Fluxos sociais não testados com contas reais; amigos, equipes, ranking confiável, moderação operacional, atualizações assinadas, instalador assinado, 1.0 |

## Evidências reais

- Cargo nesta revisão: 10 testes Rust passaram, 1 teste de vídeo ignorado; 4 testes de visão passaram. Execução com teste de vídeo ignorado falhou por `deferred` porque Fortnite está aberto. `clippy --release --all-targets -D warnings` passou.
- Frontend nesta revisão: 7 testes Vitest e 5 testes Node do motor de coach passaram. Teste isolado de UI de e-mail aprovado com respostas simuladas. ESLint, TypeScript e Vite passaram. Os bundles maiores que 500 kB geraram aviso de otimização, sem falha.
- Supabase `/auth/v1/settings`: HTTP 200, email/Google/Discord habilitados. Tabelas iniciais rejeitaram leitura anônima com 401; RLS entre usuários autenticados não testada.
- Endereço de teste autorizado pelo usuário: confirmação reenviada às 16:21:30 UTC e recuperação solicitada às 21:15:42 UTC; ambas HTTP 200. O usuário confirmou recebimento e falha ao clicar; o destino abriu uma página vazia por redirecionamento de rastreamento. Endereço não versionado.
- Sem teste completo de login, OAuth, callback de sessão com app aberto/fechado, links de e-mail ou exclusão. O usuário confirmou que `clutch://` abriu o aplicativo; isso valida a abertura do protocolo, não a troca do código por sessão.
- O usuário confirmou recebimento, mas o clique abriu uma página vazia via rastreador de cliques do provedor. O protocolo `clutch` não estava registrado no Windows durante esse teste (`HKCU\\Software\\Classes\\clutch` ausente). O app agora solicita registro por usuário ao iniciar, além do instalador e da preparação do callback. O clique posterior ainda precisa de reteste; o provedor pode continuar bloqueando o redirecionamento. O link recebido não foi aberto nem salvo.

## SQL e ambiente

Migration `supabase/migrations/001_private_workspace.sql` já foi aplicada remotamente pelo usuário. Não reaplicar. `002_account_operations.sql` e `003_backup_revisions.sql` são incrementais e não foram aplicadas. Testar com duas contas antes de ativar os RPCs.

O caminho Rust informado `D:\DevStorage\User.rustup\toolchains\stable-x86_64-pc-windows-msvc\bin` não existe nesta sessão; ferramenta instalada em `%USERPROFILE%\.rustup\toolchains\stable-x86_64-pc-windows-msvc\bin`. Target em `%LOCALAPPDATA%\clutch-build-alpha`. Fortnite estava aberto nesta revisão; captura e inferência pesadas foram evitadas.

## Arquivos e próximo trabalho

Conta: `apps/desktop/src/account.tsx`, `auth.ts`, `auth-policy.ts`, `apps/desktop/src-tauri/src/auth_store.rs`, `docs/AUTHENTICATION.md`. Aprendizado: `coach-engine.ts`, `coach-chat.tsx`, `journal.tsx`, `src-tauri/src/learning.rs`. Captura: `src-tauri/src/main.rs`, `media.rs`, `archive.rs`. Treino: `training.tsx`.

Concluir build e artefatos recentes, validar UI nativa e callbacks com conta autorizada, testar RLS com duas contas, obter gameplay licenciada/anotada para visão e completar as áreas pendentes da tabela. Ver também `DEVELOPMENT_STATUS.md` e `NEXT_TASKS.md`.

## Artefatos desta revisão

Build Tauri/NSIS concluído em Windows x64. Instalador: `artifacts/experimental-auth/CLUTCH_0.2.0-alpha.1_x64-setup.exe` (5.900.614 bytes); executável portátil: `artifacts/experimental-auth/portable/CLUTCH.exe` (14.545.408 bytes, com LICENSE e NOTICES ao lado); código-fonte: `artifacts/experimental-auth/CLUTCH-0.2.0-alpha.1-source.zip`. Hashes em `artifacts/experimental-auth/SHA256SUMS.txt`. O instalador não tem assinatura digital. O ZIP foi criado com `git archive` e verificado sem vídeos, bancos, caches, variáveis de ambiente ou dependências regeneráveis.

O novo executável não foi aberto nesta sessão porque Fortnite continuou em execução. Consumo de RAM, GPU e impacto no FPS do build novo não foram medidos. O registro de protocolo na inicialização e o link de e-mail precisam de reteste após instalação. Nenhuma release foi publicada.

## Continuação do onboarding

Foram adicionados a tela dedicada inicial, persistência da escolha visitante, restauração da sessão Supabase e navegação direta ao dashboard, Conta interna para gerenciamento, símbolos oficiais de Google e Discord e verificação de OTP por e-mail. Os arquivos principais são `apps/desktop/src/main.tsx`, `account.tsx`, `style.css` e `docs/EMAIL_OTP.md`. Os templates de confirmação, recuperação e alteração de e-mail ainda precisam incluir `{{ .Token }}` no Supabase. O teste de UI com respostas simuladas cobriu o fluxo visitante e os avisos; não representa login real. O build desta continuação ainda está em execução. A meta de 1.0 permanece pendente.
