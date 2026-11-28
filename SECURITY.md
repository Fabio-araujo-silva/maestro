# Segurança

## Versões cobertas

Só a versão mais recente do Maestro recebe correções.

## Como relatar uma vulnerabilidade

Por favor, **não abra uma issue pública** para falhas de segurança. Use o relato privado do GitHub: aba **Security** → **Report a vulnerability** neste repositório.

Inclua, se possível: o que está vulnerável (extensão ou ajudante, e o arquivo), como reproduzir e qual o impacto.

## O que já é levado em conta

- **Ajudante só fala com o Maestro:** o manifesto do Native Messaging autoriza apenas a extensão com o ID `dkmoimkkieiklgncfmbiofbkekanbmjm` (fixado pela chave pública em `manifest.json`).
- **Ajudante faz pouco:** ele só aceita os comandos documentados em [como-funciona.md](docs/como-funciona.md#o-ajudante-native-messaging) e só age sobre apps de mídia. Mensagens com tamanho inválido encerram o ajudante.
- **Sem administrador:** tudo é instalado no perfil do usuário (`HKEY_CURRENT_USER` / `~/Library`).
- **Sem rede:** nem a extensão nem o ajudante fazem requisições de rede.
- **Páginas não controlam a extensão:** o gancho da página conversa com a ponte por eventos no `document`, que uma página poderia imitar. O pior que uma página maliciosa consegue com isso é fingir que está tocando algo (pausando sua música) ou pausar a própria mídia — ela não tem acesso a outras abas, ao ajudante nem às configurações.
