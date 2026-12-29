# Privacidade

O CLUTCH funciona em modo visitante. Não envia vídeos, métricas, logs ou dados de uso. Não vende dados e não inclui rastreadores. A escolha de idioma fica no armazenamento local da WebView. Preferências e eventos ficam em SQLite. Os dados técnicos de CPU e RAM exibidos no gráfico são voláteis.

A captura só começa mediante seleção e autorização da janela do jogo. Não coleta teclado, áudio ou monitor completo. A imagem da janela pode conter nomes, chat, mensagens e informações de terceiros. Grave apenas gameplay, pause antes de abrir menus de conta ou digitar dados sensíveis e obtenha autorizações necessárias. Escolha uma pasta privada fora de sincronizadores.

- Vídeos ficam em Vídeos/CLUTCH ou na pasta escolhida. Metadados e logs ficam em `%LOCALAPPDATA%\app.clutchcoach.desktop`. O log registra data em milissegundos e códigos de diagnóstico. Rotação em cerca de 512 KB com um arquivo anterior.
- Exporte metadados em JSON nas configurações e copie os MP4 na pasta selecionada. Para backup consistente, feche o aplicativo e copie também o SQLite. O banco contém caminhos absolutos.
- Exclua uma gravação pelos controles do histórico. Para apagar os dados restantes, feche o aplicativo, confira seus backups e remova somente o diretório de dados do CLUTCH e seus vídeos, inclusive em destinos antigos. Desinstalar não garante remoção de todos os dados. Não há garantia de eliminação forense.
- MP4, SQLite, exportações e logs são arquivos locais sem criptografia própria. Use permissões privadas da conta e criptografia de volume do Windows conforme o risco. Não armazene em equipamento compartilhado sem proteção. Não há credenciais nem tokens no aplicativo.

Sincronização, compartilhamento e aprendizado coletivo exigirão opções separadas, revisão de privacidade e consentimento explícito. Esta política não equivale a certificação de conformidade jurídica.