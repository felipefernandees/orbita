-- ops_0029 · O que faltava para uma instalação do zero funcionar.
--
-- Esta migration não nasceu de um pedido de funcionalidade. Ela nasceu de uma
-- auditoria de "quem clonar este repositório consegue subir o sistema?". A
-- resposta era não, por quatro motivos, todos silenciosos:
--
--   1. O gatilho que cria o perfil quando alguém se cadastra NUNCA existiu no
--      repositório. A função ops_handle_new_user() estava lá, mas nada em
--      auth.users a disparava. Num banco novo, todo mundo que se cadastrava
--      ficava sem perfil, e portanto sem acesso a nada. O sistema subia e
--      não deixava ninguém entrar.
--
--   2. A comparação de e-mail do convite era sensível a maiúscula
--      (email = new.email), enquanto a checagem que o app faz antes de
--      cadastrar (ops_email_invited) usava lower(). Convite gravado como
--      "Fulano@exemplo.com" passava na porta e não achava nada no gatilho:
--      mesma tela de "sem acesso", causa diferente.
--
--   3. Não existia caminho de primeiro acesso. O papel só vinha de um convite,
--      e o gatilho só roda no CADASTRO, então convidar depois de a conta já
--      existir não conserta. Quem instalava tinha que descobrir isso na marra
--      e ir gravar linha na mão em ops_invite_roles antes de criar a conta.
--
--   4. Os buckets de Storage e as policies deles não estavam em lugar nenhum
--      do repositório (só a policy de leitura anônima do portal, no ops_0017).
--      Anexo, documento do portal e contrato quebravam no primeiro upload.
--
-- Tudo aqui é idempotente e seguro de rodar em banco que já está em produção:
-- criar gatilho que já existe vira substituição, bucket que já existe vira
-- no-op, e o caminho de primeiro acesso só se abre quando NÃO EXISTE nenhum
-- perfil no banco, situação que um sistema em uso nunca volta a ter.


-- ---------------------------------------------------------------------------
-- 1. Primeiro acesso: o primeiro usuário do banco vira dono
-- ---------------------------------------------------------------------------
-- Regra: enquanto ops_profiles estiver VAZIA, qualquer e-mail pode criar conta
-- e nasce owner. Assim que existir um perfil, a porta fecha para sempre e o
-- convite volta a ser o único caminho.
--
-- O preço disso, e é preço de verdade: entre rodar o schema e criar a primeira
-- conta, quem chegar na tela de cadastro vira dono do sistema. Crie a sua
-- conta ANTES de divulgar a URL. Em produção isso significa: publicar, entrar
-- em /login, aba "Primeiro acesso", criar a conta, e só então mandar o
-- endereço para alguém.
--
-- Duas pessoas cadastrando no mesmo instante viram duas donas. É o único
-- desfecho possível de um empate aqui, e é preferível a travar o cadastro.

create or replace function public.ops_email_invited(p_email text)
 returns boolean
 language sql
 stable security definer
 set search_path to ''
as $function$
  select
    exists (
      select 1 from public.ops_invite_roles
      where lower(email) = lower(p_email)
    )
    -- Banco recém-instalado: ninguém para convidar ninguém.
    or not exists (select 1 from public.ops_profiles);
$function$;

create or replace function public.ops_handle_new_user()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_role public.ops_role;
  v_rate numeric;
begin
  -- lower() dos dois lados: é a mesma régua de ops_email_invited. Sem isso,
  -- convite com maiúscula passa na porta e morre aqui.
  select role, hourly_rate into v_role, v_rate
  from public.ops_invite_roles
  where lower(email) = lower(new.email);

  -- Sem convite e banco vazio: este é o primeiro acesso, e ele vira dono.
  if v_role is null and not exists (select 1 from public.ops_profiles) then
    v_role := 'owner';
    v_rate := null;
  end if;

  if v_role is not null then
    insert into public.ops_profiles (user_id, name, email, role, hourly_rate, active)
    values (
      new.id,
      coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)),
      new.email,
      v_role,
      v_rate,
      true
    )
    on conflict (user_id) do nothing;
  end if;

  return new;
end;
$function$;


-- ---------------------------------------------------------------------------
-- 2. O gatilho que nunca esteve no repositório
-- ---------------------------------------------------------------------------
-- Sem esta linha, a função acima é código morto: ninguém a chama. Este é o
-- único objeto do sistema que vive fora do schema public, e é por isso que o
-- dump dos catálogos de public jamais o trouxe.

drop trigger if exists ops_on_auth_user_created on auth.users;
create trigger ops_on_auth_user_created
  after insert on auth.users
  for each row execute function public.ops_handle_new_user();


-- ---------------------------------------------------------------------------
-- 3. Os buckets de arquivo
-- ---------------------------------------------------------------------------
-- Os dois PRIVADOS. O portal do cliente nunca lê o bucket direto: ele recebe
-- um link assinado de curta duração, ou passa pela policy anônima do ops_0017,
-- que só libera objeto marcado como visível para o cliente.

insert into storage.buckets (id, name, public)
values ('ops-attachments', 'ops-attachments', false)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('ops-contracts', 'ops-contracts', false)
on conflict (id) do nothing;


-- ---------------------------------------------------------------------------
-- 4. As policies dos buckets
-- ---------------------------------------------------------------------------
-- Helper: "existe registro para este caminho?", ignorando RLS de propósito.
-- Serve para distinguir "arquivo de outro cliente, que eu não enxergo" de
-- "arquivo órfão, que não é de ninguém". Sem ele, a policy de exclusão não
-- consegue separar as duas coisas e vira um buraco.

create or replace function public.ops_storage_path_registrado(p_path text)
 returns boolean
 language sql
 stable security definer
 set search_path to ''
as $function$
  select exists (
    select 1 from public.ops_attachments where storage_path = p_path
  );
$function$;

revoke all on function public.ops_storage_path_registrado(text) from public;
grant execute on function public.ops_storage_path_registrado(text) to authenticated;

-- 4.1 Anexos: ESCRITA
-- Aqui a policy não tem como ser mais apertada do que "logado". O upload
-- acontece ANTES de existir linha em ops_attachments (o app sobe o arquivo,
-- depois registra, e se o registro falhar ele apaga o arquivo). Não há o que
-- consultar no momento do insert. Quem decide de verdade se aquele anexo
-- existe é a RLS de ops_attachments, no passo seguinte: sem ela, o arquivo
-- é apagado e vira nada.
drop policy if exists ops_attachments_storage_insert on storage.objects;
create policy ops_attachments_storage_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'ops-attachments');

-- 4.2 Anexos: LEITURA
-- Esta sim aperta. Ler um objeto exige enxergar o registro correspondente em
-- ops_attachments, e a RLS daquela tabela é a mesma da tela: dono vê tudo,
-- colaborador vê o que é de tarefa ou cliente dele. O subselect roda com a
-- RLS do chamador de propósito.
--
-- Efeito prático: um colaborador que descubra o caminho exato de um arquivo de
-- um cliente que ele não atende recebe "não encontrado", e não o arquivo.
-- Antes desta migration a recomendação era liberar leitura para qualquer
-- autenticado, o que deixava esse caso aberto.
drop policy if exists ops_attachments_storage_select on storage.objects;
create policy ops_attachments_storage_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'ops-attachments'
    and exists (
      select 1 from public.ops_attachments a
      where a.storage_path = storage.objects.name
    )
  );

-- 4.3 Anexos: EXCLUSÃO
-- Mesma régua da leitura, mais uma saída para o arquivo órfão: quando o
-- registro falha, o app apaga o arquivo que acabou de subir. Nesse instante
-- não existe linha nenhuma, então a primeira condição não cobre.
-- ops_storage_path_registrado ignora RLS, então "órfão" aqui significa
-- órfão de verdade, e não "de alguém que eu não enxergo".
drop policy if exists ops_attachments_storage_delete on storage.objects;
create policy ops_attachments_storage_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'ops-attachments'
    and (
      exists (
        select 1 from public.ops_attachments a
        where a.storage_path = storage.objects.name
      )
      or not public.ops_storage_path_registrado(storage.objects.name)
    )
  );

-- 4.4 Anexos: ATUALIZAÇÃO
-- O app faz upsert em alguns caminhos (upload com o mesmo nome). Mesma régua
-- da exclusão.
drop policy if exists ops_attachments_storage_update on storage.objects;
create policy ops_attachments_storage_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'ops-attachments'
    and (
      exists (
        select 1 from public.ops_attachments a
        where a.storage_path = storage.objects.name
      )
      or not public.ops_storage_path_registrado(storage.objects.name)
    )
  )
  with check (bucket_id = 'ops-attachments');

-- 4.5 Contratos: só o dono, em qualquer operação.
-- Não há tabela espelhando este bucket: a listagem sai direto do storage.
-- Então a policy é a única trava, e ela é a mais simples possível.
drop policy if exists ops_contracts_storage_owner on storage.objects;
create policy ops_contracts_storage_owner on storage.objects
  for all to authenticated
  using (
    bucket_id = 'ops-contracts'
    and public.ops_current_role() = 'owner'
  )
  with check (
    bucket_id = 'ops-contracts'
    and public.ops_current_role() = 'owner'
  );

-- A leitura pelo visitante do portal (papel anon, sem login) já foi criada no
-- ops_0017, na policy ops_portal_attachments_select: ela libera, para anon,
-- só os objetos de ops-attachments que têm registro com visible_to_client.
-- Aquela policy continua valendo e não é tocada aqui.
