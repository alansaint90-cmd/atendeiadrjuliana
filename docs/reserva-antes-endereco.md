# Reserva antes do endereço para cadastro

A agenda integrada de Salvador segue a ordem: unidade, vagas reais, escolha de data e horário, identificação mínima (nome completo e idade), conferência explícita, gravação da reserva e confirmação. Somente depois de reservar com sucesso é solicitado endereço para cadastro complementar. Data de nascimento não é solicitada.

`src/lib/consultas/fluxo.ts` mantém a etapa `pos_cadastro` e a identificação da reserva confirmada. O endereço preenchido depois é salvo na mesma consulta por `completarCadastroConsulta`, em `src/lib/consultas/repository.ts`. O complemento exige correspondência de instância, conversa de origem, reserva viva e confirmada. Não altera horário, paciente ou cria nova reserva. Endereço ausente não cancela nem libera uma vaga já confirmada.

Consultas antigas com cadastro completo continuam válidas. Conversas que estavam na antiga etapa de dados voltam para unidade/horário/conferência sem exigir endereço. Perguntas sobre preço, endereço da clínica e horários continuam tendo prioridade sobre o roteiro. Camaçari continua encaminhando ao Hospital SEMERGE.

`src/lib/chatbots/prompt-servidor.ts` aplica esta ordem à instrução efetiva mesmo quando o prompt salvo contém exemplos antigos. A configuração versionada em `config/chatbots/dra-juliana-matos.json` também registra a nova regra.

A migração `0017_slippery_callisto.sql` substitui somente a restrição de cadastro para aceitar endereço todo vazio na reserva inicial ou endereço completo. Mantém identificação, idade mínima, unicidade de vaga, auditoria e dados antigos. Não apaga registros, tabelas ou colunas. O formulário administrativo continua validando cadastro completo. Antes de aplicar em produção, confirme backup íntegro e recuperável; a migração é executada pelo fluxo normal de inicialização após o deploy.

Testes em `tests/consulta-poscadastro.test.ts` verificam a reserva sem endereço, bloqueio da vaga, idempotência, complemento na mesma consulta, isolamento por origem/instância, cadastro antigo, cancelamento e conflito de horários.
## Correção durante a conferência

Quando a pessoa diz `corrigir`, `Corrrigir`, `quero corrigir` ou nega a conferência, a etapa `correcao` pergunta "O que você gostaria de corrigir?". Mantém a identificação e o horário escolhidos. A pessoa pode informar o dado novo diretamente ou indicar o campo (nome, idade, telefone, endereço) e depois o valor. Valores inválidos não substituem dados já válidos.

Depois de aplicar a correção, a Gabriela envia três balões: "Confira os dados antes de agendar.", os dados atualizados com data e horário, e "Está tudo certo agora?" com orientação para confirmar ou corrigir novamente. A consulta só é reservada após nova confirmação explícita. Endereço não se torna obrigatório antes da reserva; se a pessoa já o informou ou pediu para corrigi-lo, o resumo o exibe e o cadastro completo é preservado na reserva.

`tests/consulta-correcao.test.ts` cobre erros de digitação, troca de campo, validação, várias correções, preservação do horário, divisão real no processador e reentregas sem duplicação. Esta alteração não exige nova migração de banco.
