import {processMessage,type DeliveryState} from "../src/lib/agent/processor";
import type {AgentConfig} from "../src/lib/agent/config";
import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {conduzirCadastro,mensagensDaConsulta,perguntaCorrecao,type CadastroConsulta,type PortaCadastroConsulta} from "../src/lib/consultas/fluxo";
import type {CampoPaciente} from "../src/lib/consultas/coleta";
import type {PacienteConsulta} from "../src/lib/consultas/schema";

function ambiente(extrair: NonNullable<PortaCadastroConsulta["extrair"]>) {
 const horario={id:randomUUID(),inicio:"2030-01-03T13:40:00Z",fim:"2030-01-03T14:20:00Z",atualizadoEm:new Date().toISOString(),disponivel:true};
 let estado:CadastroConsulta={id:randomUUID(),etapa:"conferencia",local:"salvador",horario,opcoes:[horario],paciente:{nomeCompleto:"Paciente Exemplo",idade:"49",telefone:"+5571999990001"}};
 const reservas:PacienteConsulta[]=[];
 const porta:PortaCadastroConsulta={ler:async()=>structuredClone(estado),salvar:async d=>{estado=structuredClone(d);},ativo:async()=>true,vagas:async()=>[horario],extrair,reservar:async(dados)=>{reservas.push(dados.paciente);return {...dados.paciente,id:randomUUID(),horarioId:horario.id,instancia:"teste",inicio:horario.inicio,fim:horario.fim,atualizadoEm:new Date().toISOString(),status:"confirmada"};}};
 return {porta,reservas,horario,estado:()=>estado,enviar:(id:string,texto:string)=>conduzirCadastro(porta,id,texto)};
}
for(const pedido of ["Corrigir","Corrrigir","CORRIGIR!","quero corrigir","gostaria de corrigir","não"]){
 test(`pedido ${pedido} abre edição sem apagar dados nem repetir conferência`,async()=>{
  const a=ambiente(async()=>{throw Error("Não extrair comando");});const antes=structuredClone(a.estado());
  assert.equal(await a.enviar("corrigir",pedido),perguntaCorrecao);
  assert.equal(a.estado().etapa,"correcao");assert.deepEqual(a.estado().paciente,antes.paciente);assert.deepEqual(a.estado().horario,antes.horario);assert.equal(a.reservas.length,0);
  assert.equal(await a.enviar("corrigir",pedido),perguntaCorrecao);
 });
}
test("altera nome, preserva idade/telefone/horário e envia três mensagens antes de confirmar",async()=>{
 const a=ambiente(async texto=>texto==="Maria Exemplo"?{nomeCompleto:texto}:{});
 await a.enviar("pedido","corrigir");assert.match((await a.enviar("campo","nome"))!,/nome completo correto/);
 const resposta=(await a.enviar("novo","Maria Exemplo"))!,partes=mensagensDaConsulta(resposta);
 assert.equal(partes.length,3);assert.equal(partes[0],"Confira os dados antes de agendar.");
 assert.match(partes[1],/Nome: Maria Exemplo\nTelefone: \+5571999990001\nIdade: 49 anos/);assert.match(partes[1],/03\/01\/2030, 10:40/);
 assert.match(partes[2],/^Está tudo certo agora\?/);assert.doesNotMatch(partes[1],/Paciente Exemplo|Endereço:/);
 assert.equal(a.reservas.length,0);assert.equal(await a.enviar("novo","Maria Exemplo"),resposta);
 await a.enviar("sim","Sim, está tudo certo agora.");assert.equal(a.reservas.length,1);assert.equal(a.reservas[0].nomeCompleto,"Maria Exemplo");
 await a.enviar("sim","confirmo");assert.equal(a.reservas.length,1);
});
test("telefone sem rótulo é aplicado somente ao campo escolhido",async()=>{
 let camposRecebidos:CampoPaciente[]=[];
 const a=ambiente(async(texto,campos)=>{camposRecebidos=campos;return {telefone:texto};});
 await a.enviar("corrigir","corrigir telefone");
 const resposta=(await a.enviar("valor","71 99999-0002"))!;
 assert.deepEqual(camposRecebidos,["telefone"]);assert.match(resposta,/Telefone: \+5571999990002/);assert.equal(a.estado().paciente.nomeCompleto,"Paciente Exemplo");assert.equal(a.reservas.length,0);
});
test("corrige endereço informado espontaneamente sem criar exigência para quem não informou",async()=>{
 const a=ambiente(async()=>({rua:"Rua Exemplo",numero:"20",bairro:"Centro",cidade:"Salvador"}));
 await a.enviar("pedido","corrigir");assert.match((await a.enviar("campo","endereço"))!,/endereço correto/);
 const resposta=(await a.enviar("valor","Rua Exemplo, 20, Centro, Salvador"))!;
 assert.match(mensagensDaConsulta(resposta)[1],/Endereço: Rua Exemplo, 20, Centro, Salvador/);assert.equal(a.reservas.length,0);
 await a.enviar("sim","sim");assert.equal(a.reservas.length,1);assert.equal(a.reservas[0].rua,"Rua Exemplo");assert.equal(a.reservas[0].numero,"20");
});
test("correção inválida não grava alterações parciais nem conclui consulta",async()=>{
 const a=ambiente(async()=>({nomeCompleto:"Maria Exemplo",idade:"4"}));const antes=structuredClone(a.estado().paciente);
 await a.enviar("pedido","corrigir");assert.match((await a.enviar("valor","Maria Exemplo, 4 anos"))!,/a partir de 5 anos/);
 assert.deepEqual(a.estado().paciente,antes);assert.equal(a.estado().etapa,"correcao");assert.equal(a.reservas.length,0);
});
test("dúvidas e mensagens sem novo dado mantêm a correção aberta",async()=>{
 const a=ambiente(async()=>({}));await a.enviar("pedido","corrigir");
 assert.match((await a.enviar("duvida","Qual o valor?"))!,/400,00/);assert.equal(a.estado().etapa,"correcao");
 assert.equal(await a.enviar("vazio","confirmo"),perguntaCorrecao);assert.equal(a.reservas.length,0);
 assert.equal(await a.enviar("pedido2","corrigir"),perguntaCorrecao);
});
test("várias correções preservam as mudanças anteriores e pedem nova confirmação",async()=>{
 const a=ambiente(async texto=>texto==="Maria Exemplo"?{nomeCompleto:texto}:{idade:"50"});
 await a.enviar("pedido1","corrigir");await a.enviar("nome","Maria Exemplo");
 await a.enviar("pedido2","corrigir");const resposta=(await a.enviar("idade","50"))!;
 assert.match(resposta,/Maria Exemplo/);assert.match(resposta,/Idade: 50 anos/);assert.equal(a.reservas.length,0);
});
test("processador envia a conferência corrigida em três balões e não repete na reentrega",async()=>{
 const a=ambiente(async()=>({nomeCompleto:"Maria Exemplo"}));await a.enviar("pedido","corrigir");
 const config:AgentConfig={AI_ENABLED:"true",AI_SYSTEM_PROMPT:"Gabriela, secretária da Dra. Juliana",agendaConsultas:true,OPENAI_API_KEY:"teste-local",OPENAI_MODEL:"gpt-4.1-mini",EVOLUTION_API_KEY:"teste-local",EVOLUTION_API_URL:"https://example.invalid",EVOLUTION_INSTANCE_NAME:"teste",REDIS_URL:"redis://localhost:6379"};
 let estado:DeliveryState|null=null;const enviadas:string[]=[];
 const mensagem={identity:"nova-correcao",conversation:"teste-correcao",number:"5571999990001",timestamp:Date.now()/1000,text:"Maria Exemplo"};
 const porta={read:async()=>estado,write:async(d:DeliveryState)=>{estado=d;},complete:async(d:DeliveryState)=>{estado=d;},history:async()=>[],enabled:async()=>true,cadastroConsulta:(texto:string)=>a.enviar(mensagem.identity,texto),generate:async()=>{throw Error("Não delegar edição ao texto livre");},send:async(_config:AgentConfig,_numero:string,texto:string)=>{enviadas.push(texto);return `envio-${enviadas.length}`;}};
 assert.equal(await processMessage(mensagem,config,porta),"enviada");
 assert.equal(enviadas.length,3);assert.equal(enviadas[0],"Confira os dados antes de agendar.");assert.match(enviadas[1],/Maria Exemplo/);assert.match(enviadas[2],/^Está tudo certo agora\?/);assert.equal(a.reservas.length,0);
 await processMessage(mensagem,config,porta);assert.equal(enviadas.length,3);
});