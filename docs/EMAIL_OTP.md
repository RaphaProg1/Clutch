# Confirmação por código de e-mail

O cliente oferece um campo para código de uso único para cadastro, recuperação de senha e alteração de endereço. Isso evita depender do clique em um link reescrito pelo provedor de SMTP. O código é enviado e validado pelo Supabase; o aplicativo não gera nem registra códigos.

**Configuração externa necessária:** em Supabase Authentication > Email Templates, incluir `{{ .Token }}` no corpo dos templates **Confirm signup**, **Reset password** e **Change email address**. O texto pode explicar que o usuário deve digitar o código no CLUTCH. O código tem seis dígitos por padrão; o cliente aceita seis a oito. Não colocar códigos, links recebidos ou credenciais em tickets e logs. Não reaplicar a migration inicial para isso.

O usuário solicita o e-mail na tela inicial ou na Conta, aguarda o prazo de reenvio e informa o endereço e o código recebidos. Após validar uma recuperação, define a nova senha na seção Conta. Se o servidor rejeitar o código, a mensagem é genérica e não revela se existe conta para o endereço.

O fluxo de link por `clutch://` continua disponível para OAuth e quando os redirecionamentos do e-mail funcionarem. O usuário já confirmou que o protocolo abre o aplicativo; a conclusão de sessão por OAuth e e-mail ainda exige teste separado. A documentação do Supabase descreve `{{ .Token }}` e `verifyOtp` em [Email templates](https://supabase.com/docs/guides/auth/auth-email-templates). Ela também adverte que rastreamento de cliques externo pode quebrar links de autenticação.
