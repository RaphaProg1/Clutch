# Segurança

Use builds de origem verificável e FFmpeg atualizado de origem confiável. Confira os executáveis resolvidos com `Get-Command ffmpeg,ffprobe`. O aplicativo confia no PATH, no perfil local e em sua pasta de gravação. Não execute como administrador. A lista de processos não é uma defesa contra programas maliciosos que imitam o cliente. Não abra bancos substituídos ou diretórios manipulados por terceiros.

Não publique dados sensíveis em issues. Ao habilitar um repositório público, use o canal privado de avisos de segurança do GitHub para relatos com versão, impacto e reprodução mínima usando material sintético. Nenhum endereço de contato foi presumido.

Para revisar dependências, execute `npm audit` em apps/desktop e `cargo audit` na raiz com cargo-audit instalado. Mantenha os dois lockfiles. Não inclua tokens, chaves privadas ou certificados. A Alpha é unsigned e não baixa atualizações. Antes de habilitar atualizações, exigir assinatura e rollback testado.