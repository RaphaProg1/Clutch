# Estado do desenvolvimento
Atualização de 30/12/2026: esta tabela registra a primeira iteração experimental. Para o estado mais recente, incluindo conta opcional Supabase, e-mails, integração de comunidade e validações desta sessão, leia `IMPLEMENTATION_STATUS.md`. As migrations incrementais 002 e 003 continuam pendentes no servidor. A Release 1.0 ainda não foi atingida.
Build experimental 0.2.0-alpha.1. A Release 1.0 permanece como objetivo e não foi atingida.
Nenhuma publicação externa foi realizada. As etapas abaixo não são marcos concluídos.

| Etapa | Implementado | Pendente ou bloqueado |
| --- | --- | --- |
| Consolidação 0.1 | Instalação FFmpeg iniciada no app por WinGet, detecção também no diretório WinGet, cota com aritmética saturada, migração preservando banco anterior | Máquina limpa, suspensão robusta de processos bloqueados, captura em partida real, detecção automática de partidas |
| 0.2 | Intervalos de partidas revisados, anotações cronológicas por categoria, gravidade e confiança manual, vídeo associado, exportação de até 10 s com validação de duração | OCR, HUD, combate, dano, inventário, mapas, análise automática, highlights automáticos |
| 0.3 | Perfis por modalidade e periférico, habilitação após sete partidas revisadas, meia-vida de 30 dias, prioridades por evidências manuais, backup SQLite | Perfil automático, classificação CLUTCH, comparação de sessões, detecção de regressão, importação/restauração na interface |
| 0.4 | Registro persistente de sensibilidade, ADS, construção, edição, DPI, deadzone, curva e notas de binds, carregar configuração anterior no formulário | Recomendações validadas, detecção de overshoot/undershoot, ergonomia, fontes profissionais atualizadas |
| 0.5 | Pesquisa inicial de Qwen3 GGUF Apache-2.0 documentada | Runtime local, modelos, gerenciador, RAG, conversas e personalidades |
| 0.6 | Arena 3D Three.js carregada sob demanda, flick/tracking/reação, movimentação, mouse e Gamepad API, histórico persistente | Validação com controle físico, reação em ms, construção, edição, adaptação, equivalência de sensibilidade |
| 0.7 | Classificação manual de modalidades e tamanhos de equipe no diário | Análise coletiva, funções, replays e integração de formações |
| 0.8 | Migration Supabase inicial de perfis, relatórios, backup e denúncias com RLS | SQL não executado, autenticação, sincronização, amigos, equipes, moderação, rankings, credenciais e provedores OAuth |
| 0.9 | Proteção de arquivos durante exportação, interrupção do recorte se o jogo abrir, backup consistente, carregamento tardio do motor 3D | Auditoria Rust, assinatura, atualizador, rollback, telemetria avançada e benchmark em jogo |
| 1.0 | Build Windows e NSIS experimentais, documentação incremental, fonte MIT | Essenciais incompletos e sem validação, sem designação stable |

## Evidências
- Rust e visão, 12 testes aprovados incluindo migração para schema 2, decaimento, captura sintética, detector e recorte com duração e proteção de arquivo existente.
- Frontend, 4 testes aprovados. ESLint, TypeScript e build passaram.
- Python, 1 teste aprovado. npm audit informou zero vulnerabilidades.
- Clippy executado com -D warnings.
- Executável novo aberto, SQLite atualizado e navegação nova identificada na acessibilidade.
- Novos fluxos completos de formulário e treino não validados pela UI. Automação interrompida por entrada concorrente do usuário.
- Instalação automática via WinGet não testada numa máquina sem FFmpeg. A instalação existente foi preservada.
- Nenhum dataset real, modelo neural ou resultado de partida foi inventado.
- Não há certificação anti-cheat. O método externo original permanece.

## Dependências e dados
Three.js MIT, React/Tauri, SQLite, FFmpeg externo pelo distribuidor Gyan via WinGet. Código próprio MIT.
FFmpeg não foi embutido sem uma revisão de distribuição completa. A opção implementada elimina comandos manuais quando WinGet está disponível e exige internet na primeira instalação.
Treinos e notas ficam no SQLite local. Backup contém caminhos locais. Nada é enviado a Supabase.
A base 0.1 é migrada para schema 2. Não execute o binário 0.1 contra o banco migrado. Faça backup antes de usar uma versão anterior.

## Patch experimental: treinador estatistico
- Nova pagina AI Coach baseada exclusivamente nas anotacoes revisadas, separada por modo e periferico. Minimo de sete partidas e evidencias de tres partidas por categoria; nao e LLM.
- Indexacao em memoria das observacoes no journal, evitando percorrer todas as observacoes para cada partida.
- Cinco testes independentes do motor TypeScript aprovados via Node 22 --experimental-strip-types.
- Build Tauri/Windows e testes de interface nao executados neste ambiente Linux. npm ci offline falhou por dependencia ausente no cache. Rust nao instalado.
- HUD automatico, LLM, replay e integracoes online continuam pendentes.
