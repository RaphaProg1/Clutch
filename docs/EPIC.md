# Limites de uso

A [central de suporte da Epic](https://www.epicgames.com/help/c-35915197/c-37330187/a15028164?lang=en-US) não confirma segurança contra banimento para programas específicos. O consentimento no CLUTCH autoriza a gravação local pelo usuário. Não equivale a homologação da Epic ou autorização de um organizador.

Os [Termos da Epic, seções 3 e 4](https://legal.epicgames.com/epicgames/tos?lang=en-US) restringem automação, trapaças, interferência em proteções, extração de conteúdo e determinados usos para IA generativa. A definição distingue ferramentas de classificação visual. Isso não concede licença geral sobre vídeos, imagens ou dados de terceiros. Use apenas dados autorizados e não use conteúdo extraído do jogo para treinar IA generativa.

O [regulamento da FNCS 2026](https://www.fortnite.com/competitive/rules-guidelines/rules-library/fortnite-championship-series-fncs-2026-official-rules?region=NAC) inclui a gravação de tela entre os meios de observar estado em tempo real cujo uso para obter vantagem competitiva é proibido. Regras variam por evento e podem mudar. Verifique-as antes de jogar. Evite usar a Alpha em competições sem confirmação específica.

## Limites da implementação

- O aplicativo consulta a lista de processos e só obtém classe e título de janelas do executável alvo. Nenhum acesso à memória do jogo, driver próprio, injeção, automação, tráfego de rede ou captura de comandos.
- Captura externa via Windows Graphics Capture com borda solicitada e identificador HWND. Sem substituição por monitor ou região quando o jogo bloqueia a captura. Não eleve privilégios, desative proteções ou tente contornar uma janela indisponível.
- Há apenas informações técnicas e controles de gravação durante a captura. O processamento de vídeo aguarda o fechamento do cliente e é interrompido se ele voltar. Sem overlay de jogo ou estratégia ao vivo.
- Não há suporte a replays proprietários. Verificação documental não substitui um teste real nem assegura compatibilidade futura.