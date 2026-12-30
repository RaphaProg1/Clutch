# Infraestrutura online não ativada
A migration inicial prepara perfis, relatórios compartilháveis, backup privado e denúncias com RLS. Não representa a comunidade completa. Não houve execução em projeto Supabase ou teste multitenant.
Ativação exige URL do projeto, chave publicável, provedores Google/Discord configurados e teste de separação entre usuários.
A chave service_role deve permanecer exclusivamente em um serviço de backend confiável. O cliente de autenticação e armazenamento DPAPI, exclusão via RPC e backup com revisão já estão no código, mas as migrations 002/003 ainda não foram aplicadas remotamente nem testadas com duas contas. Permanecem pendentes 2FA, quotas, proteção operacional contra abuso, moderação e sincronização incremental completa.
Nada é enviado automaticamente. Nenhum ranking competitivo é baseado em dados fornecidos pelo desktop.
