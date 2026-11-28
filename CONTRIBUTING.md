# Como contribuir

Que bom que você quer ajudar! Toda contribuição é bem-vinda: relatar um problema, sugerir uma ideia, melhorar a documentação ou mandar código.

## Relatar um problema

1. Veja antes se ele já está em [Problemas comuns](docs/problemas.md) ou nas [issues abertas](https://github.com/Fabio-araujo-silva/maestro/issues).
2. Abra uma issue com o modelo **Algo não funciona** e cole o **diagnóstico** (Configurações do Maestro → Sobre → *Copiar diagnóstico*).
3. Diga o sistema (Windows/Mac/Linux), o navegador e o site onde aconteceu.

## Sugerir uma ideia

Use o modelo **Ideia** nas issues. Conte o problema que você quer resolver, não só a solução — às vezes existe um jeito mais simples.

## Mandar código

1. Leia o [guia de desenvolvimento](docs/desenvolvimento.md).
2. Crie um branch a partir do `main`.
3. Escreva testes para o comportamento novo (regras de quando pausar/voltar vão em `tests/unit/motor.test.js`).
4. Rode antes de abrir o pull request:
   ```bash
   npm run lint
   npm test
   npm run test:e2e
   ```
5. Textos novos na interface precisam existir em `extensao/_locales/pt_BR` **e** `extensao/_locales/en`.
6. Abra o pull request explicando o que muda e por quê.

## Princípios do projeto

- **Simples para quem não é técnico.** Se uma mudança deixa a instalação ou o uso mais difícil, ela precisa de um ótimo motivo.
- **Nunca surpreender.** O Maestro só devolve a música que ele mesmo pausou e respeita quando a pessoa age.
- **Fluidez acima de tudo.** Nada de cortes secos, travadas ou música "pipocando".
- **Privacidade.** Nada de rede, analytics ou coleta de dados.
- **Sem dependências** na extensão e no ajudante.
