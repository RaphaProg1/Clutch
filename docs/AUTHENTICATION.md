# Conta e autenticação experimental

O cliente usa exclusivamente a URL e a chave publicável fornecidas pelo mantenedor. A senha é enviada ao Supabase por HTTPS e não é persistida pelo aplicativo. A sessão e o verificador PKCE são armazenados em arquivos DPAPI ligados ao usuário Windows, em app.clutchcoach.desktop/auth. Idioma e contagem de reenvio ficam no armazenamento local da WebView. Nenhum token é incluído em logs do CLUTCH.

O login é opcional. A tela Conta oferece cadastro, e-mail e senha, Google, Discord, recuperação, alteração de senha/e-mail, perfil, logout e exclusão da conta online. A exclusão depende da migration 002. A opção de backup remoto depende da migration 003 e exige consentimento explícito.

## Fluxos de callback

OAuth abre o navegador padrão pelo endpoint de autorização do Supabase. PKCE fica a cargo do SDK oficial. O backend aceita somente o endpoint e provedores configurados, com callback exato e desafio S256. O protocolo clutch é registrado para o executável atual ao iniciar um fluxo. NSIS também registra o protocolo na instalação.

Somente clutch://auth/callback?code=... é aceito. Credenciais, fragmentos, parâmetros extras e callback sem solicitação local recente são rejeitados. A solicitação expira em 15 minutos. Os tokens chegam na resposta HTTPS da troca de código. O plugin single-instance entrega o callback à instância aberta. Com o app fechado o plugin deep-link lê a inicialização. Estas duas integrações ainda precisam de teste OAuth completo com conta autorizada.

O site atual rejeita códigos PKCE e aceita token_hash ou sessões de fluxo implícito. Por isso o OAuth nativo usa diretamente clutch://auth/callback. Não se deve usar o callback web para trocar o código criado pelo desktop. Templates de confirmação e recuperação podem sobrepor redirectTo e precisam de teste real. Se o template confirmar no site, pode ser necessário retornar ao app e entrar com e-mail e senha. A entrega de e-mail não é garantida.

## Avisos de e-mail

Após resposta de sucesso do SDK, o aplicativo informa solicitação aceita, sem confirmar entrega ou existência da conta. Exibe os textos literais pedidos em PT-BR e EN. Há edição de endereço e reenvio após 60 segundos. O prazo é aplicado também após falhas para evitar repetição rápida. Erros de rede e limites são exibidos sem detalhar existência de usuários. O prazo local não substitui os limites do servidor.

## SQL incremental

- 002_account_operations.sql adiciona índices e delete_own_account. A função usa auth.uid(), exige confirmação literal DELETE e só tem execução concedida a authenticated.
- 003_backup_revisions.sql adiciona revisão e write_own_backup. A função verifica usuário, limite de tamanho e revisão esperada, recusando conflito. Escrita direta de backups é revogada.
- Não reaplicar 001. Não foi executado SQL remoto nesta sessão.
- Antes de produção, validar em um projeto de testes as permissões com dois usuários, função de exclusão, concorrência e restauração. A função de exclusão requer que o responsável pela migration tenha permissão para configurar a operação no servidor. Nenhum segredo administrativo é necessário no desktop.

## Testes que exigem participação

Use duas contas de teste que você controla. Na tela Conta, crie ou entre com uma delas, abra o e-mail e verifique a pasta spam. Repita reenvio após o contador. Faça OAuth com o app aberto e depois fechado, recuperação e alteração de e-mail. Teste a segunda conta para garantir que o backup privado da primeira não é lido ou substituído. Só teste exclusão com uma conta descartável.

A verificação pública já confirmou /auth/v1/settings HTTP 200 com email, Google e Discord habilitados. As quatro tabelas responderam 401 com permission denied para anon. Isso não prova isolamento autenticado.

## Limitações

Teste autorizado em 30/12/2026: os e-mails foram recebidos, mas o clique abriu uma página vazia por um redirecionamento de rastreamento do provedor SMTP. O protocolo `clutch` ainda não constava no registro do Windows naquele momento, pois o novo instalador não havia sido instalado. O aplicativo agora registra o protocolo também ao iniciar. Retestar após instalar o build atualizado, iniciar o app e solicitar um novo e-mail pela tela Conta. Se o rastreamento continuar impedindo o redirecionamento, é necessária uma alteração na configuração do provedor/template ou um callback HTTPS intermediário compatível com PKCE. Não abra nem registre links de autenticação em ferramentas de diagnóstico; eles podem conter credenciais temporárias.

MFA, avatar, exclusão da sessão offline, restauração e sincronização incremental completa ainda não estão implementados. O backup remoto é manual, com detecção de conflito e download JSON. A leitura local retorna os 100 registros recentes de treinos e configurações, além do diário. Nenhuma gravação ou caminho de vídeo é enviado.
