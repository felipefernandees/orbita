# Órbita

Sistema de gestão de clientes e operação para quem presta serviço. Substitui o ClickUp (e o combo planilha + grupo de WhatsApp) por uma coisa só: cliente, entregas, horas, chamados, credenciais e um portal para o cliente acompanhar.

Roda no seu próprio Supabase e na sua própria Vercel. Sem mensalidade de ferramenta.

---

## Para quem serve

Agência pequena, freelancer ou dev que:

- atende vários clientes ao mesmo tempo e precisa saber o que está aberto em cada um;
- vende hora ou pacote de horas mensal e hoje conta isso no olho;
- tem gente ajudando (colaborador, estagiário, sócio operacional) e **não** quer que essa pessoa veja valor de contrato nem senha de cliente;
- responde suporte no WhatsApp e perde o histórico;
- guarda credencial de cliente em bloco de notas.

Se você atende um cliente só ou trabalha sozinho sem cobrar por hora, o Órbita é maior do que o seu problema.

---

## O que ele faz

### Clientes
- Ficha por cliente com dados cadastrais, status no pipeline (de "aguardando assinatura" até "finalizado"), produto, data de início e endereço.
- Aba **Financeiro** com valor do contrato, recorrência mensal, custo mensal e horas contratadas por mês. Só o dono vê.
- Aba **Arquivos** com upload de anexos e um bucket separado só de contratos (esse último, exclusivo do dono). Cada anexo tem um interruptor de "visível para o cliente".
- Checklist por cliente, com item marcado como responsabilidade da equipe ou do cliente.
- Cliente pode ser desativado sem ser apagado: some do dia a dia, o histórico fica.
- **Seletor de contexto no topo da barra lateral**: você escolhe um cliente e a navegação inteira passa a falar só dele (entregas, horas, chamados, cofre). Escolhe "Visão geral" e volta ao todo.

### Entregas
- Quadro Kanban por cliente, com colunas (status) que você cria e reordena, arraste e solte entre colunas, e alternância entre Kanban e lista ordenável.
- Tarefa com descrição em markdown, prioridade, responsável, data de início, prazo, subtarefas, checklist, anexos e comentários.
- Cada tarefa tem um interruptor de "visível para o cliente" que controla o que aparece no portal.
- Filtro por texto, por responsável e por prioridade.
- Board com membros: quem não é membro não enxerga aquela entrega.

### Horas
- Timer que inicia e para direto do card da tarefa, da lista, do modal ou de dentro de um chamado. Um timer por pessoa, garantido no banco.
- Ao parar, você aceita o tempo do cronômetro ou corrige a duração em minutos (para o timer esquecido ligado). O horário de início nunca é reescrito.
- Entrada manual, por horário de início e fim ou por duração direta.
- Edição e remoção de apontamento: você mexe nos seus, o dono mexe em todos.
- Relatório por período com grade de pessoa por dia, detalhamento por tarefa e filtro de faturável.
- Exportação em CSV (separador `;` e BOM UTF-8, abre no Excel em português) com pessoa, data, tarefa, board, descrição, início, fim, duração e valor calculado pelo valor/hora.

### Pacote de horas
Dois tipos de hora, com regras diferentes de propósito:

- **Pacote mensal contratado**: quantidade fixa por mês, cadastrada no financeiro do cliente. **Não é cumulativo**: o que sobrou não passa para o mês seguinte.
- **Crédito de horas extras avulsas**: horas lançadas fora do contrato. **Não expiram**.

O consumo tira primeiro do pacote mensal. O que passar do pacote é o que come o crédito extra. Estorno de crédito é apagar o lançamento (não existe hora negativa).

O que conta como consumo: tempo apontado em tarefas dos boards daquele cliente, mais tempo apontado em chamados marcados para descontar. Todo chamado nasce descontando; o dono pode marcar como cortesia (o trabalho continua registrado e visível para o cliente, só não desconta).

O mês vira no dia 1, no fuso de São Paulo.

### Chamados
- Aberto pelo cliente no portal, pela sua equipe (chamado interno) ou por uma automação via endpoint.
- Conversa em thread entre cliente e equipe, com status (recebido, em andamento, aguardando cliente, resolvido, cancelado).
- Tempo apontado dentro do próprio chamado, por timer ou lançamento em minutos. O cliente vê "resolvido em 1h20".
- Chamado interno aparece para o cliente só como linha de tempo consumido, sem a descrição nem a conversa da equipe.
- Cancelar é diferente de apagar. Chamado com tempo apontado não pode ser apagado, só cancelado.
- Teto e limite de frequência ficam no banco, não na tela: 20 chamados abertos por cliente, 5 chamados por hora, 30 mensagens por hora.

### Portal do cliente
Uma página pública por link, **sem login e sem senha**. O cliente entra pelo endereço `/portal/<token>` e vê:

- botão para abrir chamado, com acompanhamento e resposta na thread;
- quanto do pacote do mês já foi usado, quanto resta e qual o saldo de horas extras;
- status do projeto: barra de progresso, entregas e tarefas que você marcou como visíveis;
- "o que você precisa fazer": itens de checklist sob responsabilidade dele;
- documentos liberados, com download por link assinado de curta duração;
- credenciais liberadas, reveladas uma por vez e escondidas de novo em 30 segundos.

O link pode ser desativado ou regenerado a qualquer momento (o antigo morre na hora). O sistema registra o último acesso.

### Cofre de credenciais
- Senha e token guardados cifrados em AES-256-GCM, com chave que só existe nas suas variáveis de ambiente.
- O texto cifrado é bloqueado por privilégio de coluna no Postgres: nem o dono lê essa coluna por consulta comum.
- Revelar mostra o segredo por 30 segundos; copiar copia sem exibir. **As duas ações ficam gravadas no log de acesso**, porque quem grava é o próprio banco, na mesma transação que devolve o segredo.
- Liberação seletiva por colaborador: cada credencial é liberada individualmente para quem você escolher.
- Liberação seletiva para o portal do cliente: caminho separado, opt-in por credencial, com limite de 20 revelações por hora e aviso no WhatsApp a cada revelação (se você configurar).

### Alertas e entrada de automação
- Painel de alertas por cliente, com aberto e resolvido, e visão de saúde por cliente.
- `POST /api/alertas/ingest`: sua automação (n8n, script, o que for) manda um erro e ele vira alerta.
- `POST /api/chamados/ingest`: sua automação manda um erro e ele **abre um chamado sozinho**, identificando o cliente pelo slug. Erro repetido nas últimas 24 horas não cria chamado novo, só incrementa o contador de ocorrências. Chamado de automação nasce como cortesia (não desconta do pacote do cliente) e o detalhe técnico fica só com a equipe.

### PWA e notificações push
- Instalável no celular e no desktop, com ícone, tela cheia e manifest.
- Notificação push por Web Push (VAPID), com preferências por tipo, salvas na conta e não no aparelho.
- Para a equipe: chamado novo, cliente respondeu, alerta de automação.
- Para o cliente, no portal: andamento dos chamados e aviso de horas acabando (80% e 100% do pacote, uma vez por mês por faixa, disparado por cron diário).
- Se você não configurar as chaves de push, o app funciona igual e o aviso é simplesmente pulado.

### Controle de acesso
Dois papéis: **dono** (owner) e **colaborador**.

| | Dono | Colaborador |
|---|---|---|
| Ficha e lista de clientes | sim | não |
| Valores, contrato, custo | sim | **nunca** |
| Entregas | todas | só os boards em que é membro |
| Horas | de todo mundo | só as próprias |
| Valor/hora | o de todos | só o próprio |
| Chamados | sim | não |
| Alertas | sim | não |
| Cofre | tudo | só as credenciais liberadas para ele |
| Portal do cliente | gera e revoga | não |
| Admin (membros, convites, log) | sim | não |

Isso não é só a tela escondendo botão: as regras vivem em Row Level Security no Postgres e em funções `SECURITY DEFINER`. O app nunca usa chave de service role.

### Admin
- Convites: só e-mail liberado por você consegue criar conta.
- Membros: papel, valor/hora, ativar e desativar. Remover não apaga histórico, desativa o acesso e desvincula de boards e credenciais.
- Travas: você não consegue se desativar, se rebaixar, nem remover o último dono ativo.
- Log de atividade com filtro por pessoa, entidade e período.

---

## O que ele NÃO faz

Para não perder seu tempo:

- **Não é multiempresa.** Uma instalação atende uma operação (uma agência). Não há separação por workspace.
- **Não emite nota fiscal, não cobra e não integra com meio de pagamento.** Financeiro aqui é registro de contrato, não faturamento.
- **Não manda e-mail.** O único canal de aviso externo é push e, opcionalmente, um aviso no seu WhatsApp via Evolution API.
- **Não tem chat interno.** Comentário existe dentro da tarefa e dentro do chamado, só.
- **Não tem gráfico nem relatório de BI.** Tem números somados e listas.
- **Não funciona offline.** É PWA para instalar e receber push, não para trabalhar sem internet.
- **Não tem app nativo** para iOS ou Android.
- **Não importa dados do ClickUp, Trello, Asana ou Jira.** Não existe importador no repositório.
- **Não tem calendário, timeline nem Gantt.** Prazo é campo de data, com destaque quando atrasa.
- **Não tem campos personalizados** nem automações internas do tipo "quando mudar de status, faça X".
- **Não tem recuperação de senha customizada.** Quem cuida disso é o Supabase Auth.
- **O portal não tem login.** Quem tem o link entra. Isso é decisão de projeto, não bug. Leia a seção de permissões no INSTALL antes de mandar o primeiro link.
- **Push da equipe hoje chega só para donos.** Colaborador não recebe notificação.
- **Não guarda histórico do pacote de horas.** A conta de meses passados usa o valor de horas contratadas que está cadastrado hoje.
- **Não tem testes automatizados** cobrindo o sistema.

---

## Stack

- **Next.js 16** (App Router, Server Actions, Turbopack) + **TypeScript**
- **React 19**
- **Tailwind CSS v4** + **shadcn/ui** sobre Base UI
- **Supabase**: Postgres com Row Level Security, Auth e Storage
- **dnd-kit** para o Kanban, **web-push** para as notificações, **zod** para validação
- Deploy pensado para **Vercel** (inclui um cron diário), mas roda em qualquer lugar que sirva Next.js
- Todas as tabelas usam o prefixo `ops_`, então o banco pode ser compartilhado com outros projetos seus

---

## Instalação

Passo a passo completo em **[INSTALL.md](./INSTALL.md)**: criar o projeto no Supabase, rodar o schema (um arquivo só, que já cria os buckets e o gatilho de cadastro), preencher as variáveis de ambiente, rodar local, criar o primeiro usuário e publicar.

Uma coisa que vale saber antes de começar: **o primeiro usuário a se cadastrar vira dono**. Depois disso a porta fecha e todo mundo entra por convite. Crie a sua conta antes de dar o endereço para qualquer pessoa.

Leia até o fim antes de convidar a primeira pessoa. A seção sobre o modelo de permissões é a parte que você não pode pular.
