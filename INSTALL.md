# Instalação do Órbita

Passo a passo real, do zero até publicado. Leve uns 40 minutos na primeira vez.

O que você vai precisar:

- Node.js 20 ou mais novo, e npm
- Uma conta no [Supabase](https://supabase.com) (o plano gratuito dá conta)
- Uma conta na [Vercel](https://vercel.com), se for publicar (opcional para rodar local)
- `openssl` na máquina, para gerar chaves (já vem no macOS e no Linux)

Nesta ordem: banco primeiro, app depois, sua conta por último. O banco reconhece o primeiro usuário que se cadastrar como dono, então **crie a sua conta antes de dar o endereço para qualquer outra pessoa**. Isso está explicado em detalhe no passo 5.

---

## 1. Baixar e instalar as dependências

```bash
git clone <url-do-repositorio> orbita
cd orbita/app
npm install
```

Tudo neste guia acontece dentro da pasta `app/`.

---

## 2. Criar o projeto no Supabase

1. Painel do Supabase, **New project**.
2. Escolha uma região perto de você e guarde a senha do banco que ele pedir.
3. Espere terminar de provisionar (leva 1 ou 2 minutos).

Anote, em **Project Settings > API**:

- **Project URL**
- **anon / publishable key**

Você **não** precisa da service role key. O app inteiro foi feito para não usar service role: quem decide quem pode o quê é o Postgres, através de RLS e funções `SECURITY DEFINER`. Se algum dia você achar que precisa da service role, pare e leia de novo, provavelmente é outro o problema.

Todas as tabelas usam o prefixo `ops_`. Se você já tem outro projeto nesse mesmo Supabase, dá para conviver, desde que o outro não use esse prefixo.

---

## 3. Rodar o schema

No painel do Supabase, abra o **SQL Editor**.

**3.1.** Cole e execute o conteúdo de `supabase/schema.sql` inteiro. **É o único SQL que você precisa rodar.**

Ele cria, nesta ordem: enums, tabelas, constraints, índices, funções, triggers, RLS, policies, grants, os dois buckets de arquivo com as policies deles, e o gatilho em `auth.users` que dá perfil a quem se cadastra.

O arquivo é grande (perto de 3.700 linhas). Cole tudo de uma vez: o Postgres analisa o lote inteiro antes de executar qualquer coisa, então ou passa tudo ou não passa nada. Não existe meio caminho, e é por isso que dá para repetir sem medo se algo der errado.

**3.2. Sobre a pasta `supabase/migrations/`: você não precisa dela.**

Ela é o histórico de como o banco chegou até aqui, uma migration por decisão, com o raciocínio escrito em cima. Serve para duas coisas: entender por que algo é do jeito que é, e atualizar uma instalação antiga. Para instalar do zero, o `schema.sql` já contém tudo o que elas fazem, na ordem certa.

Se você rodar as migrations mesmo assim, não quebra nada: todas são idempotentes (`create table if not exists`, `create or replace function`, `add column if not exists`, `drop policy if exists` antes de cada `create policy`).

**3.3.** Confira que deu certo. No SQL Editor:

```sql
-- 1. As tabelas. Tem que devolver 28.
select count(*) from information_schema.tables
where table_schema = 'public' and table_name like 'ops_%';

-- 2. O gatilho que cria o perfil de quem se cadastra. UMA linha.
-- Sem ele o sistema sobe e não deixa ninguém entrar, sem dar erro nenhum.
select tgname from pg_trigger where tgname = 'ops_on_auth_user_created';

-- 3. A coluna que o cálculo de horas usa. UMA linha.
select column_name from information_schema.columns
where table_name = 'ops_tickets' and column_name = 'discount_from_package';

-- 4. A função de cancelar chamado pelo portal. UMA linha.
select proname from pg_proc where proname = 'ops_portal_ticket_cancel';

-- 5. Os dois buckets. DUAS linhas, as duas com public = false.
select id, public from storage.buckets where id like 'ops-%';
```

As cinco precisam responder. Se alguma vier vazia, o `schema.sql` não rodou inteiro: role o resultado do SQL Editor até achar o erro e rode de novo.

---

## 4. Os buckets de arquivos

**Não há nada a fazer aqui.** O `schema.sql` já criou os dois buckets, os dois privados, com as policies. Esta seção existe só para você saber o que ficou de pé.

| Bucket | Para que serve | Quem alcança |
|---|---|---|
| `ops-attachments` | Anexos de tarefa e de cliente. É daqui que sai o documento que o cliente baixa no portal. | Quem enxerga o anexo correspondente na tela |
| `ops-contracts` | Contratos. | Só o dono |

As policies de `ops-attachments` são amarradas à tabela `ops_attachments`:

- **subir** é liberado para qualquer pessoa logada, e não tem como ser diferente: o arquivo sobe antes de existir o registro dele, então não há o que consultar no momento do upload. Se o registro falhar em seguida (por RLS), o app apaga o arquivo que acabou de subir;
- **ler e apagar** exigem enxergar o registro em `ops_attachments`, e a RLS daquela tabela é a mesma da tela: dono vê tudo, colaborador vê o que é de tarefa ou cliente dele.

Efeito prático: um colaborador que descubra o caminho exato de um arquivo de um cliente que ele não atende recebe "não encontrado", e não o arquivo. Não é a tela escondendo, é o banco recusando.

A leitura pelo visitante do portal (sem login) é uma policy à parte, criada na migration 0017 e presente no schema: ela libera, para `anon`, apenas os objetos de `ops-attachments` que têm registro com `visible_to_client = true`.

---

## 5. Criar o primeiro usuário dono

**O primeiro usuário a se cadastrar vira dono.** Enquanto não existir nenhum perfil no banco, a tela de "Primeiro acesso" aceita qualquer e-mail e cria a conta como `owner`. Assim que existir um perfil, essa porta fecha para sempre e o convite passa a ser o único caminho.

> **O preço disso, e é preço de verdade:** entre rodar o schema e criar a sua conta, quem chegar na tela de cadastro vira dono do seu sistema. Se você já publicou o app antes de criar a conta, o endereço está exposto nesse intervalo. Duas maneiras de não se machucar:
>
> 1. rode local primeiro (passo 7), crie a sua conta em `http://localhost:3000/login` e só depois publique; ou
> 2. publique e crie a sua conta **imediatamente**, antes de mandar a URL para qualquer pessoa.
>
> Se duas pessoas se cadastrarem no mesmo instante, as duas viram donas. É o único desfecho possível de um empate aqui.

**5.1.** Confira, em **Authentication > Providers > Email**, se a confirmação de e-mail está ligada ou desligada. Se estiver ligada, você vai receber um e-mail e precisa clicar no link antes de conseguir entrar. Enquanto testa, o mais prático é desligar.

**5.2.** Suba o app (passo 7) e vá em `/login`, aba **Primeiro acesso**. Informe o seu e-mail e uma senha de pelo menos 8 caracteres.

O que acontece por baixo: o app pergunta ao banco se aquele e-mail pode criar conta (por uma função, a tabela de convites nunca fica exposta). O banco responde sim se o e-mail estiver convidado **ou** se ainda não existir nenhum perfil. O Supabase cria o usuário, e o gatilho `ops_on_auth_user_created` cria o perfil, copiando papel e valor/hora do convite, ou marcando `owner` no caso do primeiro acesso.

**5.3.** Confirme que você é dono:

```sql
select email, role, active from public.ops_profiles;
```

Tem que aparecer uma linha, com `owner` e `active = true`. Se aparecer vazio, a conta foi criada no Auth mas não ganhou perfil: veja a seção "Onde você pode travar".

**5.4.** Daí em diante, todo mundo é convidado pela tela: **Admin > Convites**. O convite tem que existir **antes** de a pessoa criar a conta, porque o gatilho só roda no cadastro.

Se você preferir gravar um convite direto no banco (para preparar o acesso de alguém antes de a tela existir):

```sql
insert into public.ops_invite_roles (email, role, hourly_rate)
values ('pessoa@exemplo.com', 'collaborator', 80)
on conflict (email) do update set role = excluded.role;
```

O e-mail é comparado sem diferenciar maiúscula de minúscula, dos dois lados.

---

## 6. Variáveis de ambiente

```bash
cp .env.example .env.local
```

### Obrigatórias

| Variável | O que é | Onde pegar |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Endereço da API do seu projeto Supabase | Project Settings > API |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Chave anônima (publishable) | Project Settings > API |
| `VAULT_MASTER_KEY` | Chave AES-256-GCM do cofre de credenciais. 32 bytes em hexadecimal (64 caracteres) | Gere com `openssl rand -hex 32` |

Sobre a `VAULT_MASTER_KEY`, três avisos que valem dinheiro:

1. **Perder essa chave é perder todas as credenciais guardadas.** Não existe recuperação. Guarde uma cópia em gerenciador de senhas, fora do repositório.
2. Ela precisa ser **a mesma** em desenvolvimento e em produção se você quiser ler no local o que foi cifrado em produção.
3. Trocar a chave depois não redecifra o que já está gravado. Os segredos antigos viram lixo.

Sem essas três variáveis o app não sobe.

### Opcionais (o app funciona sem elas)

| Variável | O que é |
|---|---|
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Chave pública das notificações push. Vai para o navegador, é assim mesmo que a Web Push funciona |
| `VAPID_PRIVATE_KEY` | Chave privada do push. **Só nas variáveis de ambiente**, nunca em arquivo versionado |
| `VAPID_SUBJECT` | Um `mailto:` seu, exigido pelo protocolo. Ex: `mailto:voce@exemplo.com` |
| `PUSH_DISPATCH_SECRET` | Segredo que autoriza o servidor a perguntar ao banco quem deve receber push. Tem que ser igual ao valor gravado em `ops_app_config` (passo 6.2) |
| `CRON_SECRET` | Protege a rota do cron diário de aviso de horas. A Vercel manda em `Authorization: Bearer` |
| `EVOLUTION_API_URL` | Endereço da sua instância da Evolution API (aviso no WhatsApp) |
| `EVOLUTION_INSTANCE` | Nome da instância |
| `EVOLUTION_API_KEY` | Chave da instância |
| `OPS_WHATSAPP_NUMBER` | Número que recebe os avisos, com código do país |

Faltando qualquer bloco opcional, a funcionalidade correspondente é pulada com um aviso no log do servidor e o resto continua funcionando normalmente. Chamado abre sem push, credencial revela sem aviso no WhatsApp.

### 6.1. Gerar as chaves de push (se quiser push)

```bash
node -e "console.log(require('web-push').generateVAPIDKeys())"
```

Ele imprime `publicKey` e `privateKey`. A pública vai em `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, a privada em `VAPID_PRIVATE_KEY`.

### 6.2. Gravar os segredos que vivem no banco

Duas funcionalidades pedem um segredo dos dois lados: uma cópia no ambiente do app e outra dentro da tabela `ops_app_config`. É assim que o banco confere quem está chamando sem que o app precise de service role.

No SQL Editor:

```sql
-- Segredo do disparo de push. Use o MESMO valor de PUSH_DISPATCH_SECRET.
insert into public.ops_app_config (key, value)
values ('push_dispatch_secret', 'cole-aqui-o-mesmo-valor')
on conflict (key) do update set value = excluded.value;

-- Segredo das automações. Vale para /api/alertas/ingest E /api/chamados/ingest.
-- Este NÃO tem par no .env: só existe aqui, e é ele que sua automação envia.
insert into public.ops_app_config (key, value)
values ('alert_ingest_secret', 'cole-aqui-outro-valor-aleatorio')
on conflict (key) do update set value = excluded.value;
```

Gere os dois valores com `openssl rand -hex 32`. A tabela `ops_app_config` tem RLS ligado e nenhuma policy, ou seja: ninguém lê por consulta comum, nem você pela aplicação. Só as funções internas do banco alcançam.

Como sua automação usa esses endpoints:

- **Alerta:** `POST /api/alertas/ingest` com JSON `{ "secret": "...", "title": "...", "client_id": "...", "flow_name": "...", "description": "..." }`. O segredo vai no **corpo**.
- **Chamado:** `POST /api/chamados/ingest` com header `Authorization: Bearer <alert_ingest_secret>` (ou `x-ops-secret`) e JSON `{ "cliente": "slug-do-cliente", "titulo": "...", "descricao": "...", "workflow": "...", "execucao_url": "...", "tecnico": "..." }`. O segredo vai no **cabeçalho**. Limite de 64 KB por chamada. O cliente lê `titulo` e `descricao`; `workflow`, `execucao_url` e `tecnico` ficam só com a equipe.

---

## 7. Rodar local

```bash
npm run dev
```

Abre em `http://localhost:3000`. A raiz redireciona para `/dashboard`, e sem sessão você cai em `/login`.

Faça agora o primeiro acesso do passo 5.2. **Antes de publicar**: quem cria a conta primeiro vira dono, e localhost é o lugar mais seguro para isso acontecer.

Um teste que vale fazer antes de qualquer coisa: abra `/portal/00000000-0000-0000-0000-000000000000`. Tem que aparecer "Link inválido ou expirado", sem vazar nada.

---

## 8. Publicar

O projeto já traz um `vercel.json` com região `gru1` e o cron diário do aviso de horas.

```bash
npm i -g vercel     # se ainda não tiver
vercel link         # aponta esta pasta para um projeto
```

Cadastre as variáveis em produção (só as que você for usar):

```bash
vercel env add NEXT_PUBLIC_SUPABASE_URL production
vercel env add NEXT_PUBLIC_SUPABASE_ANON_KEY production
vercel env add VAULT_MASTER_KEY production
vercel env add NEXT_PUBLIC_VAPID_PUBLIC_KEY production
vercel env add VAPID_PRIVATE_KEY production
vercel env add VAPID_SUBJECT production
vercel env add PUSH_DISPATCH_SECRET production
vercel env add CRON_SECRET production
```

E publique:

```bash
vercel --prod
```

Depois do deploy, confira:

- `/` redireciona para `/login`
- `/login` abre normalmente
- `/portal/<uuid-qualquer>` mostra "Link inválido ou expirado"
- nenhuma variável secreta aparece no HTML (veja o código-fonte da página)

**Sobre o cron:** o plano gratuito da Vercel só permite cron diário, e a execução das 12h UTC acontece em qualquer minuto daquela hora. Se você colocar uma expressão mais frequente, o deploy falha. O cron é o que dispara o aviso de "suas horas estão acabando" para os clientes. Sem `CRON_SECRET` configurado, a rota recusa a chamada e o aviso simplesmente não sai.

Se publicar em outro lugar que não a Vercel, você precisa agendar por fora um `GET` diário em `/api/push/horas` com o header `Authorization: Bearer <CRON_SECRET>`.

---

## 9. O modelo de permissões (leia antes de convidar alguém)

Esta é a parte em que dá para se machucar. Leia inteira.

### Dois papéis, e só

- **Dono (`owner`)**: enxerga tudo, faz tudo.
- **Colaborador (`collaborator`)**: enxerga o trabalho, não enxerga dinheiro nem segredo.

Não existe papel intermediário, nem permissão granular por tela. Se a pessoa precisa ver valor de contrato, ela vira dono, com tudo que isso implica.

### O que o colaborador nunca vê

| Coisa | Como é barrado |
|---|---|
| Valor de contrato, recorrência, custo mensal, horas contratadas | Policy RLS `owner-only` na tabela `ops_client_financials`. Não é a tela escondendo: a linha não chega no servidor |
| Valor/hora das outras pessoas | O servidor só pede essa coluna ao banco quando quem está olhando é dono. O colaborador vê apenas o próprio valor/hora, no CSV das horas dele |
| Segredo de credencial | Duas travas: RLS (só vê credencial que foi liberada para ele) e privilégio de coluna no Postgres (a coluna cifrada não sai por consulta comum, nem para o dono) |
| Lista e ficha de clientes, chamados, alertas, admin | A rota redireciona para o dashboard, e a policy do banco devolveria zero linhas de qualquer jeito |
| Entregas de clientes em que não é membro | Ele só vê boards em que foi adicionado como membro, em Gerenciar membros |
| Horas dos outros | RLS: cada um vê as próprias. Vale também para a exportação em CSV, que força o filtro no servidor, não só na tela |

O ponto importante: **as regras vivem no banco**. Mesmo que alguém chame a API direto, por fora da interface, a resposta é a mesma. A tela só evita mostrar botão que daria erro.

### O portal do cliente é acesso por link, sem senha

O cliente entra em `/portal/<token>`, onde o token é um UUID aleatório. **Quem tiver o link entra.** Não há login, não há senha, não há segundo fator.

Isso foi decisão de projeto, para que o cliente não precise criar conta para abrir um chamado. O que você precisa saber:

- Mande o link por canal direto (WhatsApp, e-mail para a pessoa certa). Ele vale como uma chave.
- Se vazar, **regenere**. Na ficha do cliente, aba Portal, botão Regenerar: o link antigo morre na hora.
- Dá para desativar o portal de um cliente sem apagar nada.
- O sistema registra o último acesso, então dá para perceber movimento estranho.
- O link **não** dá acesso ao painel interno. O que ele expõe é só o que você marcou como visível: tarefas com "visível para o cliente", itens de checklist visíveis, anexos com o olho ligado e credenciais liberadas explicitamente para o portal.
- A escrita pública é estreita de propósito: abrir chamado, responder e cancelar o próprio chamado. Nada disso passa por acesso direto à tabela, e tudo tem limite de frequência no banco (5 chamados por hora, 30 mensagens por hora, 20 chamados abertos no total).

### Credenciais liberadas no portal

Este é o item mais sensível do sistema. Liberar uma credencial para o portal significa que **qualquer pessoa com o link consegue revelar aquela senha**.

Por isso, por padrão, nada é liberado. É opt-in por credencial. E toda revelação:

- é gravada em um log de acesso do portal, com data e token usado;
- dispara um aviso no seu WhatsApp, se você tiver configurado a Evolution API;
- some da tela em 30 segundos;
- tem limite de 20 revelações por cliente por hora.

Antes de liberar a primeira, decida se aquela senha pode viver atrás de um link.

### Removendo alguém da equipe

Remover não apaga. A pessoa é desativada, perde o acesso na próxima requisição, sai de todos os boards e perde todos os grants de credencial. As horas apontadas e as tarefas que ela criou permanecem no histórico com o nome dela.

O sistema não deixa você se desativar, se rebaixar de dono para colaborador, nem remover o último dono ativo.

**Se alguém saiu da equipe e tinha acesso a credenciais, desativar não basta: troque as senhas dos clientes.** O log te diz o que ela revelou.

---

## 10. Onde você pode travar

**"Sem acesso" logo depois de criar a conta.**
A conta existe no Auth mas não ganhou perfil. Duas causas possíveis, e a primeira é a que mais acontece:

1. **O gatilho não existe.** Rode a checagem 2 do passo 3.3. Se vier vazio, o `schema.sql` não rodou até o fim, e nenhum usuário vai ganhar perfil nunca.
2. **O e-mail não estava convidado** no momento do cadastro, e já existia outro perfil no banco (então o caminho de primeiro acesso estava fechado). O gatilho só roda no cadastro, então convidar depois não conserta sozinho.

Para consertar sem apagar a conta, insira o perfil na mão:

```sql
insert into public.ops_profiles (user_id, name, email, role, active)
select id, split_part(email, '@', 1), email, 'owner', true
from auth.users where email = 'seu-email@exemplo.com'
on conflict (user_id) do nothing;
```

A outra saída é apagar o usuário em **Authentication > Users**, gravar o convite e refazer o cadastro.

**O cadastro diz que enviou um e-mail e nada acontece.**
A confirmação de e-mail está ligada no Supabase e o e-mail caiu no spam, ou o SMTP padrão do Supabase está com limite. Em Authentication > Providers > Email, desligue a confirmação enquanto testa.

**A tela de horas do cliente está vazia ou dá erro.**
Falta a coluna `discount_from_package` e a função de consumo quebra. Rode a checagem 3 do passo 3.3.

**O cliente não consegue cancelar um chamado no portal.**
Falta a função `ops_portal_ticket_cancel`. Checagem 4 do passo 3.3.

**Upload de arquivo dá erro.**
Rode a checagem 5 do passo 3.3: os buckets têm que existir. Se existirem e o erro persistir, confira se as policies foram criadas:

```sql
select policyname from pg_policies
where schemaname = 'storage' and tablename = 'objects'
  and policyname like 'ops_%';
```

Tem que devolver seis: quatro de `ops-attachments` (insert, select, delete, update), uma de `ops-contracts` e a de leitura do portal.

O limite de tamanho é 20 MB por arquivo (e o Next está configurado para aceitar até 25 MB no corpo da Server Action).

**O download do anexo diz "não encontrado" para um colaborador.**
É o comportamento esperado se o anexo for de um cliente ou de uma tarefa que ele não alcança. A policy de leitura do Storage exige enxergar o registro em `ops_attachments`. Se for um anexo que ele deveria ver, o problema está na tabela (board em que ele não é membro), não no Storage.

**Erro "Erro ao descriptografar o segredo. Verifique a VAULT_MASTER_KEY."**
A chave em uso não é a mesma com que aquele segredo foi cifrado. Costuma acontecer entre local e produção. Não adianta gerar outra: recupere a original ou recadastre as credenciais.

**Notificação push não chega.**
Cheque na ordem: as três variáveis VAPID estão preenchidas; `PUSH_DISPATCH_SECRET` no ambiente é igual ao valor em `ops_app_config`; a pessoa clicou no sino e ativou naquele aparelho (inscrição é por aparelho); a preferência daquele tipo está ligada (preferência é por conta). E lembre: **hoje só donos recebem push da equipe**.

**No iPhone o sino diz que precisa instalar.**
O iOS só entrega push para site adicionado à Tela de Início. Compartilhar, Adicionar à Tela de Início, abrir pelo ícone, e só então ativar. A permissão precisa ser pedida dentro de um clique, por isso existe o diálogo em vez de pedir sozinho.

**O aviso de horas nunca sai.**
Ele roda uma vez por dia, por cron. Cada cliente recebe no máximo um aviso por faixa (80% e 100%) por mês, e só se tiver pelo menos um aparelho inscrito no portal e um pacote mensal cadastrado. Sem `CRON_SECRET`, a rota recusa a chamada.

**A automação recebe 404 ao abrir chamado.**
O campo `cliente` precisa ser o **slug** do cliente, não o nome. O slug aparece na URL da ficha: `/clientes/<slug>`.

**A automação manda vários erros e só aparece um chamado.**
É o comportamento esperado. Mesmo cliente, mesmo título e mesmo fluxo, nas últimas 24 horas, agrupam num chamado só, com contador de ocorrências. Chamado já resolvido não agrupa: aí nasce um novo.

**O service worker ou o manifest voltam 307 para o login.**
Alguma alteração no `proxy.ts` tirou a extensão do arquivo da lista de exclusão do matcher. Sem isso, o navegador registra o service worker e ele falha em silêncio.

**Rodei o schema num Supabase que já tinha outro projeto e algo colidiu.**
Confira o prefixo. O Órbita só cria objetos `ops_*`. As exceções são três, todas nomeadas com o mesmo prefixo para não colidir: as policies em `storage.objects` (`ops_attachments_storage_*`, `ops_contracts_storage_owner`, `ops_portal_attachments_select`), as duas linhas em `storage.buckets` (`ops-attachments` e `ops-contracts`) e o gatilho `ops_on_auth_user_created` em `auth.users`. Nenhuma delas apaga ou substitui o que já existir ali.

---

## 11. Manutenção

- Toda mudança nova de banco deve nascer como migration numerada em `supabase/migrations/`, e não ser aplicada só pelo painel. Depois de aplicada, o mesmo DDL entra no `supabase/schema.sql`, na posição cronológica certa. As duas coisas juntas: a migration conta a história, o schema instala do zero.
- **Cuidado com a ordem ao mexer no `schema.sql`.** Os blocos do fim do arquivo (`ops_0023` em diante) são cópias das migrations, e várias delas substituem a mesma função. Jogar um bloco novo para o fim sem olhar pode desfazer o que um bloco anterior corrigiu. Cada bloco diz, no cabeçalho, por que está onde está.
- Antes de publicar uma alteração no `schema.sql`, vale conferir se ele ainda é válido inteiro. Um `;` faltando no fim de uma função derruba o arquivo todo, e o sintoma é um erro de sintaxe apontando para uma linha muito depois da causa. Um jeito rápido de verificar sem subir banco:

  ```bash
  pip install pglast
  python3 -c "import pglast, sys; print(len(pglast.parse_sql(open('supabase/schema.sql').read())), 'statements OK')"
  ```

- Nunca versione `.env.local` nem a cópia da `VAULT_MASTER_KEY`. O `.gitignore` cobre `.env` e `.env.*`, com exceção do `.env.example`. Confira mesmo assim antes do primeiro `git push`: `git status --short` não pode listar nada com `.env` fora do exemplo.
