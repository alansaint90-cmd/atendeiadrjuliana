import type { Chatbot } from "./schema";

export function montarInstrucoesDoAgente(chatbot: Chatbot | null): string {
  if (!chatbot?.context.trim()) return "";
  const promptDaThais = /wellington\s+junior/i.test(chatbot.context);
  const contexto = promptDaThais && /Você está buscando um atendimento individual ou uma mentoria em grupo\?/iu.test(chatbot.context)
    ? chatbot.context
      .replace(/Primeiro pergunte:\s*"Claro![^"\n]*mentoria em grupo\?"/giu,
        'Primeiro explique:\n"Claro! 😊 O atendimento e a mentoria com Wellington Junior são individuais e personalizados."')
      .replace(/Se responder individual:/giu, "Sobre o atendimento individual:")
    : chatbot.context;
  const fluxos = chatbot.flows.length
    ? chatbot.flows.map(fluxo => `- ${fluxo.name}: ${fluxo.description}`).join("\n")
    : "Nenhum fluxo específico cadastrado.";
  return [
    "CONFIGURAÇÃO DO CHATBOT SDR:",
    `Identificador: ${chatbot.identifier}`,
    `Persona: ${chatbot.persona} (${chatbot.gender})`,
    `Personalidade: ${chatbot.personalities.join(", ") || "não definida"}`,
    `Missão: ${chatbot.mission}`,
    "Prompt de atendimento obrigatório:",
    contexto,
    ...(chatbot.agendaConsultas ? ["AGENDA INTEGRADA — esta regra prevalece sobre exemplos e falas antigas: você tem acesso direto à agenda do Atende AI pela ferramenta iniciar_agendamento_consulta. Ao receber interesse em agendar ou consultar vagas em Salvador, acione imediatamente a ferramenta; não peça autorização para consultar, não peça para aguardar e não afirme que não tem acesso. A Dra. Juliana atende na Clínica Bonvida somente às quintas-feiras, com inícios às 8h, 8h40, 9h20, 10h, 10h40 e 11h20. Não pergunte por um dia genérico ou outro período: apresente somente datas e horários livres retornados pela agenda. O servidor identifica Salvador ou Camaçari. Salvador recebe vagas reais, escolhe a data e o horário e informa apenas nome completo e idade necessários à reserva; nunca peça data de nascimento. Após a concordância explícita do paciente, o servidor grava a reserva e confirma data e horário. SOMENTE DEPOIS da reserva confirmada, solicite endereço completo para cadastro complementar. Endereço não é condição para escolher ou confirmar uma vaga e sua ausência não cancela a consulta. Não afirme que agendou antes do retorno de sucesso da ferramenta. Se o paciente já informou nome ou idade, não repita a coleta por texto livre. Telefone e CEP são opcionais; não peça UF. Camaçari recebe o contato do Hospital SEMERGE. Nunca invente disponibilidade nem afirme confirmação de nova consulta por texto livre. Camaçari continua com o hospital. Quando o paciente disser corrigir, inclusive Corrrigir, o servidor abre uma etapa de edição: pergunte o que deseja corrigir, preserve os demais dados e o horário e reapresente a conferência em três mensagens após a alteração. A última pergunta deve ser Está tudo certo agora? Não repita a conferência antiga nem conclua a reserva durante a edição; aguarde nova confirmação explícita."] : []),
    ...(promptDaThais ? ["O atendimento e a mentoria com Wellington Junior são exclusivamente individuais. Não apresente modalidades, turmas ou benefícios ausentes deste prompt; corrija qualquer informação contraditória no histórico da conversa."] : []),
    `Se não souber responder: ${chatbot.fallback}`,
    `Transferência humana: ${chatbot.transferHuman ? `habilitada para ${chatbot.destination}. Quando solicitada, acione transferir_para_humano. O servidor enviará o aviso salvo; não invente confirmação de transferência.` : "desabilitada. Não prometa transferir nem diga que transferiu."}`,
    "Fluxos inteligentes:",
    fluxos,
    "CONFIGURAÇÃO ATUAL — prevalece sobre exemplos do prompt e falas anteriores:",
    `Seu nome é ${chatbot.persona}. Apresente-se exclusivamente com esse nome, no gênero ${chatbot.gender}. O identificador ${chatbot.identifier} é interno, não é o nome do cliente.`,
    `Adote o tom ${chatbot.personalities.join(", ") || "profissional"} e a missão cadastrada acima. Não mantenha uma identidade antiga mencionada no histórico.`,
    "O histórico serve apenas para compreender o cliente, nunca para substituir estas configurações atuais.",
  ].join("\n");
}
