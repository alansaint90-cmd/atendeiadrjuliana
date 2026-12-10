import { randomUUID } from "node:crypto";
import { ErroDeNegocio } from "../acao";
import { pacienteSchema, pacienteAgendamentoSchema, formatarConsulta, type PacienteConsulta, type HorarioConsulta, type Consulta } from "./schema";
import { interpretarEscolha } from "./escolha";
import { HORARIOS_CONSULTA } from "./calendario";
import { camposPendentes, perguntaDados, perguntaLocal, normalizarCampo, type CampoPaciente } from "./coleta";

export const perguntaCorrecao = "O que você gostaria de corrigir?";
const pedidoCorrecao = (texto: string) => /^(?:(?:eu )?(?:quero|gostaria de|preciso|pode|poderia|vamos)\s+)?(?:cor+igir|alterar|mudar|atualizar)\b|^(?:nao|nao esta correto|os dados estao errados)[.!?]*$/u.test(normalizarPergunta(texto).trim());
type CampoCorrecao = CampoPaciente | "endereco";
function campoSolicitado(texto: string): CampoCorrecao | undefined {
  const t = normalizarPergunta(texto).trim().replace(/[.!?]+$/u, "").replace(/^(?:(?:eu )?(?:quero|gostaria de|preciso|pode|poderia|vamos)\s+)?(?:cor+igir|alterar|mudar|atualizar)\s+/u, "").replace(/^(?:(?:o|a|meu|minha|do paciente)\s+)+/u, "");
  const campos: Record<string,CampoCorrecao> = {nome:"nomeCompleto","nome completo":"nomeCompleto",telefone:"telefone",celular:"telefone",whatsapp:"telefone",idade:"idade",endereco:"endereco",rua:"rua",numero:"numero",bairro:"bairro",cidade:"cidade",complemento:"complemento","ponto de referencia":"complemento",cep:"cep"};
  return Object.hasOwn(campos,t) ? campos[t] : undefined;
}
function perguntaCampo(campo?: CampoCorrecao): string {
  const perguntas: Partial<Record<CampoCorrecao,string>> = { nomeCompleto:"Qual é o nome completo correto do paciente?",telefone:"Qual é o telefone correto, com DDD?",idade:"Qual é a idade correta do paciente?",endereco:"Qual é o endereço correto do paciente? Informe rua, número, bairro e cidade.",rua:"Qual é a rua correta?",numero:"Qual é o número correto?",bairro:"Qual é o bairro correto?",cidade:"Qual é a cidade correta?",complemento:"Qual é o complemento correto?",cep:"Qual é o CEP correto?" };
  return campo ? perguntas[campo] ?? perguntaCorrecao : perguntaCorrecao;
}
export const perguntaInteresse = "Vamos agendar a sua consulta?";
const campos = ["nomeCompleto", "telefone", "idade", "cep", "rua", "numero", "complemento", "bairro", "cidade"] as const;
const normalizarPergunta = (texto: string) => texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
function informacoesSolicitadas(texto: string) {
  const t = normalizarPergunta(texto);
  return {
    valor: /\b(?:valor|preco|custo|investimento|pagamento|pix|cartao|parcelamento)\b|quanto (?:custa|e|fica)/u.test(t),
    endereco: /(?:qual|onde|saber|informa|manda|passa|envia).*(?:endereco|localizacao|clinica|consultorio)|(?:endereco|localizacao).*(?:clinica|consultorio|bonvida|hospital)|como (?:chegar|chego)|\bonde\b|\b(?:qual|em qual) (?:o )?(?:local|unidade|hospital)\b|\b(?:local)\s*[?!.]*$/u.test(t),
    horarios: /(?:horarios?|vagas?).*(?:disponiveis|disponivel|livres?|atendimento)|(?:quais|qual|saber|ver|consultar|tem|informa|manda|passa).*(?:horarios?|vagas?)|dias? de atendimento/u.test(t),
  };
}
const valorConsulta = "O valor da consulta com a Dra. Juliana em Salvador é R$ 400,00 à vista ou no Pix. No cartão, R$ 430,00, em até 2x de R$ 215,00. Inclui retorno em até 30 dias e fornecemos nota fiscal.";
const enderecoClinica = "Clínica Bonvida — Av. Professor Magalhães Neto, nº 1541, Bloco A, 7º andar, sala 7024. Centro Médico do Hospital da Bahia, Pituba, Salvador/BA.";
const avisoChegada = "Chegue 20 minutos antes para fazer o cadastro presencial e agilizar seu atendimento.";
const contatoCamacari = "Em Camaçari, a Dra. Juliana atende no Hospital SEMERGE. Para agendar, fale diretamente pelo WhatsApp: (71) 3621-4575.\nhttps://api.whatsapp.com/send?phone=557136214575\nO hospital confirma os horários e as condições da consulta.";
export interface CadastroConsulta { id: string; etapa: "interesse" | "horario" | "dados" | "local" | "conferencia" | "correcao" | "pos_cadastro" | "encerrado"; opcoes: HorarioConsulta[]; local?: "salvador";
  campoCorrecao?: CampoCorrecao; conferenciaCorrigida?: boolean; reservaId?: string; horario?: HorarioConsulta; paciente: Partial<PacienteConsulta>; ultimaMensagem?: string; ultimaResposta?: string }
export interface PortaCadastroConsulta {
  ler(): Promise<CadastroConsulta | null>; salvar(dados: CadastroConsulta): Promise<void>;
  vagas(dia?: string, depoisDe?: string): Promise<HorarioConsulta[]>; reservar(dados: { horarioId: string; paciente: PacienteConsulta; dadosConferidos: true }, identidade: string): Promise<Consulta>;
  completarCadastro?(id: string, paciente: PacienteConsulta): Promise<void>;
  ativo(): Promise<boolean>;
  agora?(): number;
  extrair?(texto: string, campos: CampoPaciente[]): Promise<Partial<Record<CampoPaciente, string>>>;
}
function menu(opcoes: HorarioConsulta[]) {
  return opcoes.length ? `A Dra. Juliana atende na Clínica Bonvida somente às quintas-feiras, com inícios entre 8h e 11h20. Consultei a agenda e estes são os próximos horários livres (horário de Brasília): 👇\n\n${opcoes.map((v, i) => `${i + 1}. ${formatarConsulta(v.inicio)}`).join("\n")}\n\nQual desses horários você prefere? Responda com o número da opção ou com o horário. Vamos confirmar a data e o horário antes de solicitar o endereço para cadastro.`
    : "Não encontrei vagas disponíveis. A equipe precisa verificar a agenda; nenhuma consulta foi marcada.";
}
export function mensagensDaConsulta(resposta: string): string[] {
  const partes = resposta.split("\n\n");
  if ((partes.length === 2 || partes.length === 3) && partes[0].startsWith("Consulta confirmada:\nDia: ") && partes[1] === avisoChegada) return partes;
  const menuDeVagas = partes[0].endsWith("👇") && /^1\. /u.test(partes[1] ?? "")
    && partes[2]?.startsWith("Qual desses horários você prefere?");
  const conferencia = partes[0] === "Confira os dados antes de agendar."
    && partes[1]?.startsWith("Nome: ") && (partes[2]?.startsWith("Os dados e o horário estão corretos?") || partes[2]?.startsWith("Está tudo certo agora?"));
  return partes.length === 3 && (menuDeVagas || conferencia) ? partes : [resposta];
}
function pacienteParaReserva(p: Partial<PacienteConsulta>) {
  const completo = pacienteSchema.safeParse({ ...p, complemento: p.complemento ?? "" });
  if (completo.success) return completo.data;
  return pacienteAgendamentoSchema.parse({ ...p, rua: "", numero: "", bairro: "", cidade: "", complemento: "", cep: "", uf: "" });
}
function resumo(d: CadastroConsulta) {
  const p = pacienteParaReserva(d.paciente);
  const endereco = [d.paciente.rua, d.paciente.numero, d.paciente.complemento, d.paciente.bairro, d.paciente.cidade, d.paciente.uf, d.paciente.cep].filter(Boolean).join(", ");
  return `Confira os dados antes de agendar.\n\nNome: ${p.nomeCompleto}${p.telefone ? `\nTelefone: ${p.telefone}` : ""}\nIdade: ${p.idade ? p.idade + " anos" : "já registrada no cadastro anterior"}${endereco ? `\nEndereço: ${endereco}` : ""}\nData da consulta em Salvador: ${formatarConsulta(d.horario!.inicio)} (horário de Brasília).\n\n${d.conferenciaCorrigida ? "Está tudo certo agora? Responda confirmo para concluir o agendamento ou corrigir para alterar algum dado." : "Os dados e o horário estão corretos? Confirma pra gente concluir o nosso agendamento? Responda confirmo ou corrigir."}`;
}
export async function conduzirCadastro(porta: PortaCadastroConsulta, mensagemId: string, texto: string, iniciar = false): Promise<string | null> {
  let d = await porta.ler();
  if (d?.ultimaMensagem === mensagemId && d.ultimaResposta) return d.ultimaResposta;
  const corrigir = Boolean(d && (d.etapa === "conferencia" || d.etapa === "correcao") && pedidoCorrecao(texto));
  const duvidas = informacoesSolicitadas(texto);
  const informativa = !corrigir && Object.values(duvidas).some(Boolean);
  if ((!d || d.etapa === "encerrado") && !iniciar && !informativa) return null;
  if (!await porta.ativo()) throw new Error("Cadastro pausado.");
  const identificacaoPendente = () => camposPendentes(d!.paciente).filter(c => c === "nomeCompleto" || c === "idade");
  const perguntaAtual = () => d!.reservaId ? perguntaDados(d!.paciente) : identificacaoPendente().length ? perguntaDados(d!.paciente) : "Vamos confirmar a data e o horário da consulta antes do endereço para cadastro.";
  const responder = async (resposta: string) => {
    if (!await porta.ativo()) throw new Error("Cadastro pausado.");
    await porta.salvar({ ...d!, ultimaMensagem: mensagemId, ultimaResposta: resposta }); return resposta;
  };
  const avancar = async (): Promise<string> => {
    if (!d!.local) { d!.etapa = "local"; return responder(perguntaLocal); }
    if (!d!.horario) { d!.opcoes = (await porta.vagas()).filter(v => v.disponivel).slice(0,6); d!.etapa = d!.opcoes.length ? "horario" : "encerrado"; return responder(menu(d!.opcoes)); }
    if (identificacaoPendente().length) { d!.etapa = "dados"; return responder(perguntaAtual()); }
    d!.etapa = "conferencia"; return responder(resumo(d!));
  };
  // Retoma estados antigos sem continuar exigindo endereço antes da reserva.

  // Dúvidas têm prioridade sobre a coleta, sem apagar os dados já informados.
  if (informativa && /cama[çc]ari|semerge|falta de ar|dor no peito|socorro|urg[eê]ncia|atendente|humano/iu.test(texto)) return null;
  if (informativa) {
    const emAndamento = Boolean(d && d.etapa !== "encerrado");
    d ??= { id: randomUUID(), etapa: "interesse", opcoes: [], paciente: {} };
    const respostas: string[] = [];
    if (duvidas.valor) respostas.push(valorConsulta);
    if (duvidas.endereco) respostas.push(enderecoClinica);
    if (duvidas.horarios) {
      const opcoes = (await porta.vagas()).filter(v => v.disponivel).slice(0, 6);
      // Informar vagas preserva uma escolha anterior e o cadastro em andamento.
      if (d.etapa === "horario") d.opcoes = opcoes;
      else if (!emAndamento && opcoes.length) { d.opcoes = opcoes; d.etapa = "horario"; }
      const informacaoVagas = menu(opcoes);
      respostas.push(emAndamento && d.etapa !== "horario" && opcoes.length
        ? informacaoVagas.slice(0, informacaoVagas.lastIndexOf("\n\n")) : informacaoVagas);
    }
    if (emAndamento && d.etapa !== "interesse") {
      const retomada = d.etapa === "dados" || d.etapa === "pos_cadastro" ? perguntaAtual()
        : d.etapa === "local" ? perguntaLocal
        : d.etapa === "correcao" ? perguntaCampo(d.campoCorrecao)
        : d.etapa === "conferencia" ? "Os dados e o horário apresentados estão corretos? Responda confirmo ou corrigir."
        : d.etapa === "horario" && !duvidas.horarios ? "Qual dos horários apresentados você prefere?" : null;
      if (retomada) respostas.push("Retomando seu agendamento: " + retomada);
    }
    return responder(respostas.join("\n\n"));
  }
  if (!d || d.etapa === "encerrado") {
    d = { id: randomUUID(), etapa: "interesse", opcoes: [], paciente: {} };
    // Pedidos explícitos de disponibilidade continuam recebendo vagas reais imediatamente.
    if (/hor[aá]rio|vaga/iu.test(texto)) {
      d.opcoes = (await porta.vagas()).filter(v => v.disponivel).slice(0, 6);
      d.etapa = d.opcoes.length ? "horario" : "encerrado";
      return responder(menu(d.opcoes));
    }
    return responder(perguntaInteresse);
  }
  const entrada = texto.trim();
  if (/^(cancelar cadastro|parar cadastro|sair do cadastro)$/iu.test(entrada)) {
    d.etapa = "encerrado"; d.paciente = {}; return responder(`${d.reservaId ? "Cadastro complementar interrompido. Sua consulta permanece confirmada." : "Cadastro interrompido. Nenhuma consulta foi marcada por este cadastro."}`);
  }
  // Perguntas e pedidos fora do cadastro continuam no prompt, inclusive urgências e atendimento humano.
  if (/(?:falta de ar|dor no peito|urgência|urgencia|socorro|sintoma|atendente|humano|recepção|recepcao|remarcar|reagendar|cancelar consulta)/iu.test(entrada)) return null;
  if (d.etapa === "dados" && !identificacaoPendente().length) return avancar();
  if (d.etapa === "interesse") {
    const aceite = normalizarPergunta(entrada).trim();
    if (/^(?:nao|agora nao|ainda nao|nao quero|nao quero agendar|so queria informacoes)[.!]*$/u.test(aceite)) {
      d.etapa = "encerrado"; return responder("Tudo bem! Se quiser esclarecer alguma dúvida sobre a consulta, estou à disposição.");
    }
    if (!/^(?:sim|quero|quero sim|vamos|vamos sim|pode|pode sim|pode agendar|pode marcar|quero agendar|quero marcar|confirmo)[.!]*$/u.test(aceite)) return null;
    return avancar();
  }
  if (d.etapa === "local" || (d.etapa === "horario" && /cama[çc]ari|semerge/iu.test(entrada))) {
    const camacari = /cama[çc]ari|semerge/iu.test(entrada); const salvador = /salvador|bonvida/iu.test(entrada);
    if (camacari && !salvador) {
      d.etapa = "encerrado"; d.paciente = {}; d.opcoes = []; d.horario = undefined;
      return responder(contatoCamacari);
    }
    if (!salvador || camacari) return responder(perguntaLocal);
    d.local = "salvador";
    if (d.horario) return avancar();
    d.opcoes = (await porta.vagas()).filter(v => v.disponivel).slice(0, 6);
    d.etapa = d.opcoes.length ? "horario" : "encerrado";
    return responder(menu(d.opcoes));
  }
  if (d.etapa === "horario") {
    const escolha = interpretarEscolha(entrada, porta.agora?.());
    if (escolha.erro) return responder(escolha.erro);
    if ((escolha.dia && new Date(`${escolha.dia}T12:00:00-03:00`).getUTCDay() !== 4)
      || (escolha.hora && !HORARIOS_CONSULTA.some(h => h === escolha.hora))) {
      return responder(`A Dra. Juliana atende em Salvador somente às quintas-feiras, nos horários da agenda abaixo.\n${menu(d.opcoes)}`);
    }
    if (escolha.dia) {
      try { d.opcoes = (await porta.vagas(escolha.dia)).filter(v => v.disponivel).slice(0, 6); }
      catch (erro) { return responder(erro instanceof ErroDeNegocio ? erro.message : "Não consegui consultar essa data. Tente novamente em instantes."); }
    }
    const hora = escolha.hora;
    if (!hora && entrada.includes("?") && !/hor[aá]rio|vaga|quinta|segunda|terça|quarta|sexta|sábado|domingo/iu.test(entrada)) return null;
    const candidatas = hora ? d.opcoes.filter(v => (!escolha.dia || new Date(v.inicio).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }) === escolha.dia) && new Date(v.inicio).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }) === hora) : [];
    const opcao = escolha.opcao ? d.opcoes[escolha.opcao - 1] : candidatas.length === 1 ? candidatas[0] : undefined;
    if (!opcao) return responder(menu(d.opcoes));
    d.horario = opcao; return avancar();
  }
  if ((d.etapa === "conferencia" || d.etapa === "correcao") && corrigir) {
    d.local ??= "salvador";
    d.etapa = "correcao"; d.campoCorrecao = campoSolicitado(entrada);
    return responder(perguntaCampo(d.campoCorrecao));
  }
  if (d.etapa === "correcao") {
    const campo = campoSolicitado(entrada);
    if (campo) { d.campoCorrecao = campo; return responder(perguntaCampo(campo)); }
    if (!porta.extrair) throw new Error("Extração de cadastro indisponível.");
    const permitidos: CampoPaciente[] = d.campoCorrecao === "endereco" ? ["rua", "numero", "bairro", "cidade", "complemento", "cep"] : d.campoCorrecao ? [d.campoCorrecao] : [...campos];
    const extraidos = await porta.extrair(entrada, permitidos);
    const alteracoes: Partial<PacienteConsulta> = {};
    for (const campo of permitidos) {
      if (extraidos[campo] === undefined || extraidos[campo] === "") continue;
      const valor = pacienteSchema.shape[campo].safeParse(normalizarCampo(campo, extraidos[campo]!));
      if (!valor.success) return responder(valor.error.issues[0].message + "\n" + perguntaCampo(d.campoCorrecao));
      Object.assign(alteracoes, { [campo]: valor.data });
    }
    if (!Object.keys(alteracoes).length) return responder(perguntaCampo(d.campoCorrecao));
    d.paciente = { ...d.paciente, ...alteracoes };
    d.etapa = "conferencia"; d.conferenciaCorrigida = true; d.campoCorrecao = undefined;
    return responder(resumo(d));
  }
  if (entrada.includes("?")) return null;
  if (d.etapa === "conferencia") {
    // Cadastros anteriores à escolha de unidade já eram exclusivos de Salvador.
    d.local ??= "salvador";
    if (!/^(?:(?:sim[, ]+)?(?:confirmo|confirmar|est[aá] correto|est[aá] tudo (?:certo|correto)(?: agora)?|os dados est[aã]o corretos|pode (?:agendar|confirmar))|sim)[.!]?$/iu.test(entrada)) return responder(resumo(d));
    const paciente = pacienteParaReserva(d.paciente);
    try {
      if (!await porta.ativo()) throw new Error("Cadastro pausado.");
      const reserva = await porta.reservar({ horarioId: d.horario!.id, paciente, dadosConferidos: true }, d.id);
      d.reservaId = reserva.id; d.paciente = { ...paciente, ...d.paciente }; d.etapa = camposPendentes(d.paciente).length ? "pos_cadastro" : "encerrado";
      const inicio = new Date(reserva.inicio);
      const dia = inicio.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
      const horario = inicio.toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
      return responder(`Consulta confirmada:\nDia: ${dia}\nHorário: ${horario} (horário de Brasília)\nNome do paciente: ${reserva.nomeCompleto}\nProtocolo: ${reserva.id}\n${d.etapa === "pos_cadastro" ? "Agora que sua consulta está confirmada, vamos completar seu cadastro." : "O seu cadastro foi registrado em nosso sistema."}\n\n${avisoChegada}${d.etapa === "pos_cadastro" ? "\n\n" + perguntaDados(d.paciente) : ""}`);
    } catch (erro) {
      if (!(erro instanceof ErroDeNegocio)) throw erro;
      d.opcoes = (await porta.vagas(d.horario!.inicio.slice(0, 10), d.horario!.inicio)).filter(v => v.disponivel).slice(0, 6); d.etapa = d.opcoes.length ? "horario" : "encerrado";
      return responder(`${erro.message}\n${menu(d.opcoes)}`);
    }
  }
  if (!porta.extrair) throw new Error("Extração de cadastro indisponível.");
  const camposAtuais = d.reservaId ? campos.filter(c => !["nomeCompleto", "idade", "telefone"].includes(c)) : ["nomeCompleto", "idade"] as CampoPaciente[];
  const extraidos = await porta.extrair(entrada, [...camposAtuais]);
  if (!Object.values(extraidos).some(valor => valor !== undefined && valor !== "")) return null;
  let erro = "";
  for (const campo of camposAtuais) {
    if (extraidos[campo] === undefined) continue;
    const valor = pacienteSchema.shape[campo].safeParse(normalizarCampo(campo, extraidos[campo]!));
    if (valor.success) d.paciente = { ...d.paciente, [campo]: valor.data };
    else erro ||= valor.error.issues[0].message;
  }
  if (erro) return responder(`${erro}\n${perguntaAtual()}`);
  if (!d.reservaId) return avancar();
  if (camposPendentes(d.paciente).length) return responder(perguntaDados(d.paciente));
  d.paciente = pacienteSchema.parse({ ...d.paciente, complemento: d.paciente.complemento ?? "" });
  if (!porta.completarCadastro) throw new Error("Cadastro complementar indisponível.");
  if (!await porta.ativo()) throw new Error("Cadastro pausado.");
  await porta.completarCadastro(d.reservaId!, d.paciente as PacienteConsulta);
  d.etapa = "encerrado"; return responder("Cadastro completado. Sua consulta permanece confirmada na data e no horário informados.");
}
