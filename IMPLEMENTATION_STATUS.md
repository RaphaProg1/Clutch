# CLUTCH — estado em 30/12/2026

Objetivo: 1.0 funcional. Versão atual: `0.2.0-alpha.1` experimental. Compilação não valida gameplay. Nenhuma release foi publicada. `git remote -v` está vazio.

Continuação após esta revisão: tela inicial de boas-vindas e autenticação adicionada. O modo visitante persiste entre aberturas; sessões autenticadas recuperadas entram no dashboard. A Conta interna mostra gerenciamento para usuários autenticados e oferece ao visitante acesso à tela de entrada. Botões Google/Discord usam símbolos obtidos dos sites oficiais. Campo de código Supabase para cadastro, recuperação e mudança de e-mail implementado; requer `{{ .Token }}` nos templates do projeto. O usuário informou que o protocolo `clutch://` abriu o aplicativo, mas isso ainda não valida conclusão de OAuth nem de e-mail. Os links com rastreamento seguem sem confirmação de funcionamento.

O usuário confirmou que os templates OTP e migrations 002/003 estão pendentes e que os logins Google e Discord falharam. Teste local do SDK confirmou a geração de URL PKCE com provider, callback e desafio corretos para ambos; a falha real ainda não foi localizada e requer observação do retorno sem expor códigos ou tokens. A importação de MP4 selecionado pelo usuário foi implementada com cópia local, limite de espaço, validação por FFprobe, inserção em SQLite e análise posterior ao fechamento do jogo. O fluxo de diálogo/importação ainda precisa de teste manual com arquivo autorizado.

Teste remoto apenas de início OAuth: o endpoint Supabase respondeu HTTP 302 para `accounts.google.com` e `discord.com`, com `client_id` presente e callback de ambos em `/auth/v1/callback` no projeto correto. Não houve login ou troca de código neste teste. O erro de usuário ocorre depois desse ponto ou no retorno ao app; a UI agora distingue URL rejeitada, navegador, protocolo, cancelamento, PKCE ausente e troca de sessão recusada sem registrar tokens.

Teste isolado da UI verificou que os botões Google/Discord chamam o comando nativo de abertura com o provedor correto; usou fixtures e não realizou consentimento real. Isso não encerra o defeito OAuth reportado.

Verificação da continuação: 12 testes Rust e 4 de visão passaram (1 teste de vídeo ignorado); Clippy sem avisos; 10 testes Vitest e 6 testes Node passaram, incluindo geração de URLs PKCE dos dois provedores; ESLint, TypeScript, Vite, um teste Python e teste isolado de interface de e-mail/visitante passaram. O teste de interface usa respostas simuladas. O build Tauri mais recente sem bundle passou em Windows x64, em `%LOCALAPPDATA%\clutch-build-alpha\release\clutch.exe`. Não foi criado artefato `artifacts/1.0.0`, pois os requisitos centrais da versão 1.0 ainda não estão prontos.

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

## Continuação do laboratório e chat local

O laboratório 3D agora permite flick, tracking, reflexos, precisão com alvo menor, troca alternada de lado e alvo móvel. A duração pode ser 30, 60 ou 120 segundos. Para disparos, o raio do alvo muda após dez tentativas conforme a taxa real de acertos; no tracking, após cem amostras de 50 ms. O SQLite aceita os modos novos. Um desafio pessoal de precisão usa apenas o resultado anterior do mesmo exercício e periférico. Arquivos: `apps/desktop/src/training.tsx`, `training-logic.ts`, `training-logic.test.ts`, `src-tauri/src/learning.rs`. As métricas não equivalem à precisão no Fortnite; sessões reais com mouse/controle ainda precisam ser testadas.

O chat por regras passou a salvar perguntas e respostas no SQLite, separado por modalidade/periférico, com migration local `003.sql`. Respostas sobre partidas revisadas e categorias incluem timestamps e confiança das observações. A migração foi testada partindo de banco v2 com dados e preservou a tabela antiga. Isso não é um LLM; não há modelo generativo local instalado. O instalador de FFmpeg por WinGet agora encerra após três minutos ou ao começar uma partida, com processo subordinado a job Windows. O fluxo de instalação real em máquina limpa permanece sem validação.

O armazenamento DPAPI agora substitui atomicamente um arquivo de sessão existente por `MoveFileExW` e remove o temporário quando a troca falha. Teste Rust gravou um valor criptografado antigo, substituiu pelo novo e verificou a descriptografia e a remoção do temporário. Isso corrige um possível bloqueio em tentativas OAuth posteriores e na renovação da sessão; o login Google/Discord real ainda não foi validado e não deve ser declarado corrigido. Após este ajuste, 13 testes Rust e 4 de visão passaram, um teste de vídeo permaneceu ignorado, e Clippy passou. O build nativo sem bundle anterior passou; precisa recompilar com este último ajuste antes de distribuição.

Permanecem bloqueadores para 1.0: reconhecimento confiável do HUD e de eventos de Fortnite, datasets/modelos validados, fluxo OAuth real após consentimento, templates OTP e migrations remotas pendentes, restauração/sincronização completa, recursos sociais e treinamento completo, testes com Fortnite e benchmark. A versão não foi alterada para 1.0.0.

## Mesclagem de backup e comparação de configurações

Migration local `004.sql` acrescenta origem única a exercícios e configurações. O comando `import_cloud_training` restaura manualmente esses dados a partir do JSON da própria conta, valida todos os registros antes da transação, limita o arquivo a 8 MiB e evita duplicatas pelo SHA-256 do conteúdo. Nenhuma partida é criada sem vídeo. O botão de restauração exige confirmação. Teste Rust: primeira importação adicionou um exercício e uma configuração; segunda adicionou zero; dados inválidos foram rejeitados. Não foi testado contra o Supabase remoto porque a migration PostgreSQL 003 segue pendente.

O Sensitivity Lab agora compara a média da precisão de sessões reais do mesmo exercício, periférico e duração nos 14 dias antes e depois de uma configuração registrada, com mínimo de três sessões de cada lado. É comparação descritiva do treino local, sem causalidade atribuída e sem alegar medição de Fortnite. Teste unitário cobre separação de modos, duração, periférico e falta de amostra. Última verificação: 14 testes Rust passaram, 4 testes de visão passaram, 1 teste de vídeo ignorado; Clippy passou, 11 Vitest e 6 Node passaram, ESLint, TypeScript e Vite passaram. Um teste Python passou anteriormente. O executável nativo precisa de novo build após essas alterações; nenhum instalador intermediário foi gerado.

Após esse checkpoint, o chat ganhou exclusão local por modalidade/periférico, com teste de isolamento. A busca inicial de FFmpeg/encoder aguarda o Fortnite fechar para não disputar recursos na abertura do jogo. O teste de vídeo FFmpeg anteriormente ignorado passou usando um vídeo sintético local; isso valida probe, varredura e recorte, não captura do Fortnite. O build Tauri Windows x64 sem bundle passou com migration local v4 e essas mudanças. Nenhum instalador intermediário foi gerado e nenhuma release foi publicada.

O diário de partidas revisadas agora permite exportar em lote até 30 clipes de evidências anotadas com confiança acima de zero. O usuário escolhe a pasta; os recortes de 10 segundos são limitados aos intervalos da partida, arquivos existentes são preservados e a codificação cessa se o Fortnite abrir. Teste Rust verificou os limites dos recortes; o teste FFmpeg sintético validou recorte individual. A exportação em lote via diálogo e partidas reais ainda precisa de teste manual. Após essa mudança, 15 testes Rust e 4 de visão passaram (1 vídeo ignorado na suíte padrão), Clippy, ESLint, TypeScript e Vite passaram. O último build nativo sem bundle é anterior a essa exportação em lote.

As observações manuais agora podem ser carregadas no formulário para corrigir avaliação, gravidade, confiança e texto, ou excluídas individualmente. Trocar timestamp/categoria no formulário cria nova observação, com aviso explícito. Backend valida a exclusão pelo ID. Rust, Clippy, lint, tipos e Vite passaram; interação manual ainda não testada.

O diário agora exporta relatório JSON individual por partida, com modalidade, intervalo, avaliação revisada e observações do jogador. O relatório identifica a origem manual e omite o caminho local do vídeo. Teste Rust verificou conteúdo e ausência desse caminho. Após a mudança, 16 testes Rust e 4 de visão passaram, Clippy, ESLint, TypeScript e Vite passaram; teste de diálogo/exportação manual pendente. Nenhum build 1.0 ou instalador intermediário foi gerado.

O treino 3D ganhou modo de deslocamento por pontos; salva número de pontos alcançados em vez de percentagem de mira. O AI Coach passou a mostrar gráfico semanal/mensal de contagens de observações positivas/negativas apenas de partidas revisadas no perfil selecionado, com teste de isolamento de modalidade e periférico. Isso não é uma pontuação automática de desempenho. ESLint, 12 Vitest, 6 testes Node, TypeScript e Vite passaram; interação real do novo exercício ainda pendente.

Medição nativa em repouso após 10 segundos: antes do carregamento tardio, processo CLUTCH 29.114.368 bytes e soma dos working sets de CLUTCH + seis processos WebView 376.270.848 bytes; após, 29.179.904 e 378.970.112 bytes. A soma inclui páginas compartilhadas contadas por processo e não é memória privada única; a meta de 300 MB não foi demonstrada. O pacote inicial JS caiu de ~533 KB para ~504 KB, sem melhoria medida na memória. O banco local existente foi copiado para `local/smoke/before-v4.sqlite` (ignorado por Git), migrou de v2 para v4 ao executar o app e as seis tabelas existentes mantiveram suas contagens (todas zero nessa instalação). Não houve teste de FPS com Fortnite.

Corrigida a mesclagem de backup no próprio computador: agora compara conteúdo/data dos registros locais anteriores ao backup, além do hash de origem, para evitar duplicá-los na primeira restauração. Teste Rust confirmou zero inserções nesse caso e na reimportação, e rejeição de entrada inválida. Rust, Clippy, frontend e teste isolado de onboarding passaram. O executável sem bundle foi gerado antes desta última correção; nenhum instalador intermediário foi criado.

Exclusão individual de exercícios 3D e configurações de sensibilidade implementada com confirmação na interface; o backend só exclui ID positivo existente. Testes Rust, Clippy, ESLint, TypeScript e Vite passaram. Não houve exclusão de dados reais durante esta revisão. O último build nativo sem bundle é anterior a esses comandos.

Exercício de recuo simulado adicionado ao laboratório: cada disparo desloca a câmera por um padrão determinístico próprio, e acertos/tiros são medidos na sessão. Não usa padrões proprietários do Fortnite. Backend aceita o modo; teste verifica a alternância. Após a mudança, 16 testes Rust, 4 de visão, 13 Vitest e 6 Node passaram, além de Clippy, ESLint, TypeScript e Vite. Teste de sessão 3D com mouse/controle físico ainda pendente. O build nativo sem bundle mais recente precede essa mudança.

Teste isolado Playwright/Edge abriu o modo deslocamento, observou o canvas WebGL e cancelou a sessão. Usou backend simulado, não salvou resultado e não valida mouse/controle físico, partida real ou performance. O teste também manteve verificações de onboarding, OAuth despachado e avisos de e-mail com fixtures.

O build Tauri Windows x64 sem bundle foi recompilado após os comandos de exclusão e o treino de recuo, com sucesso, em `%LOCALAPPDATA%\clutch-build-alpha\release\clutch.exe`. Não é uma entrega 1.0 validada, nem instalador/portátil empacotado. Nenhum arquivo foi criado em `artifacts/1.0.0`.

Migration PostgreSQL incremental `004_friends_and_blocks.sql` e UI de amigos foram adicionadas: solicitações, aceite/recusa, remoção, bloqueio/desbloqueio, limite de 20 convites pendentes e 20 por dia, leitura RLS restrita aos participantes/ao dono do bloqueio e escrita somente por funções `security definer` com validação de `auth.uid()`. O cliente usa apenas a chave pública. ESLint, TypeScript e Vite passaram. A migration 004 **não foi executada** no Supabase e não há teste remoto de isolamento ou fluxos sociais; 002/003 também continuam pendentes. Portanto a tela social ainda não está operacional na conta remota.

O build Tauri Windows x64 sem bundle passou novamente após a inclusão da UI social. O SQL da migration 004 ainda não foi validado por um servidor PostgreSQL; a sintaxe de `ON CONFLICT` foi conferida na documentação oficial, sem execução. Nenhum instalador ou pacote 1.0 foi criado.
