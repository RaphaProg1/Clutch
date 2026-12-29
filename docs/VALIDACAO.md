# Validação da Alpha 0.1

## Executado localmente

Windows 11 Pro x64, GTX 1660 Ti, FFmpeg full 8.1.2, Node 24.15, Rust MSVC estável, Python 3.14, OpenCV 5. O Fortnite permaneceu fechado.

| Verificação | Resultado |
| --- | --- |
| Rust release, cargo fmt e Clippy com warnings como erros | Aprovados |
| cargo test --workspace --release --locked -- --include-ignored | 10 passaram, incluindo SQLite, recuperação, telemetria, limites, classificação e vídeo H.264 real de padrão sintético |
| Vitest, ESLint, TypeScript e build Vite | 4 testes passaram e as três verificações concluíram |
| Python unittest | 1 teste de treino e separação dos conjuntos passou |
| npm audit | Nenhuma vulnerabilidade informada no momento da consulta. Cargo audit configurado no CI, não executado localmente |
| Executável Tauri e instalador NSIS x64 | Gerados em release. Arquivo NSIS conferido com 7-Zip e avisos de licença incluídos. Não foi feita instalação no sistema |
| Interface nativa | Verificados PT-BR, inglês, retorno a PT-BR, persistência dos padrões, painel com telemetria real, estado vazio e bloqueio quando não há janela |
| Captura WGC e NVENC | O script scripts/wgc-smoke.ps1 criou uma janela de cores própria e gravou apenas seu HWND. FFprobe confirmou H.264, 1280 × 720 e 4 s. Não houve gameplay |
| Recuperação, análise, player e revisão | Em um perfil de teste separado, uma linha marcada como interrompida voltou à fila. O arquivo de teste completo foi decodificado e a revisão gravada no SQLite. A mudança para preto começou em 1,533 s. Após correção de arredondamento, o marcador em 1,750 s abriu no quadro escuro |
| Coleta opcional | O script Python extraiu 8 amostras do padrão de teste com intervalo solicitado de 500 ms. Os dados foram ignorados pelo Git |

O teste de recuperação simulou o estado do banco após interrupção. Não demonstra recuperação completa de arquivos truncados. O teste WGC exercita a fonte externa diretamente. Ele não substitui a validação completa dos botões de captura do cliente real. Não se mediu a precisão dos eventos de jogo e nenhum modelo foi treinado com dados do Fortnite.

## Medições

Em três amostras do painel aberto, os sete processos do CLUTCH e WebView2 consumiram entre 241,5 e 268,8 MB de memória privada comprometida. A soma dos conjuntos de trabalho ficou entre 418,9 e 419,7 MB e pode contar páginas compartilhadas mais de uma vez. As unidades são decimais. Em amostra anterior na página de configurações foram 223,9 MB privados e 444,2 MB de conjuntos de trabalho. Nenhuma dessas medições inclui gravação de partida. Não foi comprovado consumo de até 300 MB durante gravação nem impacto inferior a 3% no FPS.

Para repetir, abra o CLUTCH e execute `./scripts/memory.ps1 -Samples 60`. A árvore inclui processos filhos como FFmpeg enquanto existirem. Repita com o painel minimizado durante captura normal. O script não acessa a memória do jogo. Compare três execuções com gravação e três sem, com mesmo percurso, resolução, limite de FPS e opções gráficas. Use estatísticas permitidas pelo jogo. Registre a média, dispersão e quedas antes de estimar o impacto relativo.

## Roteiro pendente com o Fortnite

1. Rever as regras aplicáveis em [EPIC.md](EPIC.md). Usar sessão casual autorizada. Abrir o jogo normalmente em janela sem bordas. Verificar se a classe, o título e o executável correspondem ao filtro. Se necessário, conferir a identificação pública da janela. Não desativar proteções.
2. Confirmar que o launcher, outras janelas e o jogo minimizado não aparecem como alvos selecionáveis. Selecionar o jogo, autorizar e iniciar em 720p30. Conferir indicador, crescimento do arquivo e ausência de áudio, cursor, outras janelas e assistência em tempo real.
3. Pausar e retomar. Verificar dois trechos, mesma sessão, pausa sem aumento de arquivo. Trocar foco. Testar fechamento natural do jogo e parada manual. Em caso de tela preta não recorrer a captura de monitor.
4. Verificar se o vídeo é reproduzível, se a fila aguarda o fim do cliente e se relançar o jogo interrompe a análise. Comparar marcadores com frames originais. Revisar e reabrir, exportar JSON e conferir os campos. Excluir exclusivamente uma sessão descartável de teste, com confirmação.
5. Em volume descartável, verificar cota e baixa disponibilidade sem encher o disco do sistema. Interromper somente uma gravação de teste e validar o reaproveitamento de fragmentos completos após reiniciar.
6. Repetir com CPU e hardwares Intel e AMD disponíveis. Confirmar a qualidade real em 1080p60 e 1440p. A prova rápida de encoder não assegura que o adaptador da janela e o codec cooperem em todas as configurações.
7. Testar a instalação e desinstalação numa máquina limpa com e sem FFmpeg e com WebView2 disponível. A Alpha não é assinada.

## Limitações conhecidas

O modo de retenção disponível mantém a gravação completa. Os horários são relativos a cada trecho e não há costura automática entre pausas. Um vídeo ativo pode ter taxa de quadros variável. Uma troca ou minimização do jogo pode interromper a entrega de quadros. Vídeos removidos ou alterados fora do CLUTCH podem deixar tamanho e duração do catálogo desatualizados. A análise e os resultados reais dependem dos quadros visíveis, não há validação de HUD, início de partida, combate, reconhecimento de modos ou perfil de jogador. Nenhuma chave de publicação, canal de doação ou servidor externo acompanha a Alpha.