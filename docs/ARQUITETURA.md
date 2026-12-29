# Arquitetura da Alpha

## Desktop

A WebView2 carrega uma interface local. O frontend consulta o backend a cada 1,5 s. Métricas de CPU e RAM são do sistema e o gráfico retém as últimas 60 amostras em memória. Uma mudança de versão do estado invalida o histórico. O protocolo asset recebe permissão para arquivos individuais do acervo ao abrir o player. Não há servidor HTTP, autenticação ou binário Python no aplicativo.

## Captura e persistência

1. O módulo windows.rs enumera processos por ToolHelp e janelas visíveis não minimizadas por EnumWindows. A seleção exige nome exato FortniteClient-Win64-Shipping.exe, classe UnrealWindow e título iniciado por Fortnite. PID e HWND são revalidados antes de iniciar ou retomar. Não é uma verificação criptográfica da identidade do executável.
2. media.rs localiza as ferramentas no PATH absoluto. Um teste de codificação de dois quadros tenta NVENC, QSV, AMF e libx264 nessa ordem. NVENC recebe superfícies D3D11 diretamente. Os demais caminhos baixam frames para memória e convertem BGRA para YUV420p. O controle CPU força libx264. O limite de FPS é um teto. Quadros dependem da apresentação real do jogo.
3. A opção por FFmpeg externo reutiliza Windows Graphics Capture, H.264 e decodificação com um único contrato de processo. Evita distribuir um runtime Python ou uma build de codecs sem revisão de licenças. Media Foundation e ONNX Runtime não são necessários para os dois detectores atuais. Comandos usam argumentos separados, sem shell. Um Job Object encerra os processos de captura e análise se o host morrer.
4. O SQLite cria a linha antes de iniciar a gravação. Cada trecho recebe MP4 fragmentado exclusivo sem sobrescrita. O supervisor verifica a cada segundo se o HWND pertence ao PID, se o gravador está ativo e se há espaço. A margem é de 1 GB livre e 64 MB abaixo da cota decimal. Não há exclusão automática. A cota usa tamanhos registrados mais o tamanho do trecho ativo. Alterações externas podem deixar a contagem desatualizada.
5. Ao encerrar o trecho, o backend pede finalização ao FFmpeg, com limite de quatro segundos antes de forçar a saída. FFprobe mede a duração. A fila passa de recording a pending, scanning e ready ou failed. Ao reiniciar, recording e scanning voltam para pending. O índice e os eventos são recuperáveis quando o vídeo ainda é decodificável. Uma interrupção pode perder o último fragmento. Arquivos danificados permanecem no disco.
6. Uma única tarefa de baixa prioridade analisa por vez, com duas threads de decodificação. Enquanto o cliente estiver aberto a fila aguarda. Se o cliente reaparecer, a análise é cancelada na próxima verificação de quadros e recomeça do início depois. Os eventos são gravados em transação. Um mutex de sessão do Windows evita duas instâncias.

## Evidência temporal

O FFmpeg reamostra o vídeo a 4 Hz em tons de cinza, 96 × 54 pixels. Os instantes em ms são relativos ao trecho reproduzido. Arredondamento para cima evita antecipar o quadro de transição. A resolução temporal é 250 ms.

- Tela escura exige três amostras consecutivas com pelo menos 97% dos pixels abaixo de 22/255. O horário é o da primeira amostra e a confiança é a menor cobertura nas três.
- Mudança visual exige média absoluta de diferenças de luminância de pelo menos 40% da escala, excetuando transições de tela escura. Há intervalo mínimo de 1,5 s entre marcações. A confiança é a fração de pixels com diferença de pelo menos 102/255.
- O campo SQLite score é exportado como confidence, entre 0 e 1. É uma medida heurística de suporte visual, sem calibração probabilística. review igual a 1 confirma, 0 deixa em aberto e −1 rejeita. Uma tela de carregamento ou giro de câmera pode disparar um sinal sem relevância competitiva.

## Evolução

Reconhecimento do HUD e classificação de combate exigem dados rotulados, testes independentes por modalidade, periférico e resolução e limiares validados. Uma etapa posterior pode consumir eventos confirmados para gerar características e relatórios. O perfil de aprendizado, as recomendações e o chat consultarão dados estruturados, separados da captura. Nenhum desses componentes é ativado nesta versão.