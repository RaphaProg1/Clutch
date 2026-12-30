# Continuação experimental
A build 0.2.0-alpha.1 adiciona partidas delimitadas manualmente, evidências revisadas, prioridades temporais, registros de sensibilidade, exercícios 3D e exportação de clipes.

Partidas e perfil
- Escolha uma gravação já analisada. Informe início e fim em segundos relativos ao trecho, modo e periférico.
- Marque como revisada somente depois de conferir toda a partida. O sistema rejeita intervalos sobrepostos.
- Registre erros e acertos com timestamp, categoria, gravidade, confiança pessoal e descrição.
- Há separação por modalidade e periférico. Após sete partidas revisadas, as categorias com evidência podem produzir prioridades. A ponderação cai à metade a cada 30 dias, sem limite de histórico.
- As sugestões derivam de avaliações manuais e não constituem nota objetiva de habilidade ou diagnóstico automático de gameplay.

Treinamento
- A arena 3D usa geometrias próprias e Three.js MIT, carregado sob demanda.
- Flick e reação contam acertos e tentativas. Tracking calcula proporção de amostras de renderização sobre o alvo. Resultados dependem do ambiente e não devem ser comparados como ranking público.
- Mouse usa captura de ponteiro dentro da arena. WASD move. Controle usa analógicos e RT. Esc ou perda de foco cancela sem salvar.
- Um exercício completo dura 30 segundos e salva resultados no SQLite. O treino é interrompido se o Fortnite for detectado.
- Ainda faltam latência de reação, construção, edição, dificuldade adaptativa e equivalência de sensibilidade validada.

Sensitivity Lab registra valores informados e permite carregar uma configuração anterior no formulário. Não altera Fortnite e não oferece recomendação automática de DPI, keybinds ou regressão.

No player, a exportação cria até 10 segundos ao redor do instante atual, sem áudio, valida a duração e preserva o original. Não é seleção automática de highlights. O arquivo de saída deve ser novo.

Configurações oferece backup consistente do SQLite por VACUUM INTO. O backup contém caminhos locais, partidas, anotações, treinos e configurações. Vídeos permanecem na pasta original. Restauração pela interface ainda não foi implementada.

Se os componentes de vídeo estiverem ausentes, o botão usa WinGet para instalar Gyan.FFmpeg para o usuário. Há internet e aceitação dos termos do pacote. O download vem do distribuidor e o WinGet verifica a integridade. O CLUTCH não redistribui esses binários GPL neste pacote. A instalação automática em máquina limpa ainda precisa ser testada.
