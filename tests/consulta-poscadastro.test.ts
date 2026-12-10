import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {PGlite} from "@electric-sql/pglite";
import {drizzle} from "drizzle-orm/pglite";
import {applyMigrations} from "../src/lib/db/migrate";
import {systemUserId} from "../src/lib/db/bootstrap";
import {consultarHorarios,reservarConsulta,completarCadastroConsulta,listarConsultas,cancelarConsulta} from "../src/lib/consultas/repository";
import {proximasQuintas} from "../src/lib/consultas/calendario";
import {conduzirCadastro,type CadastroConsulta,type PortaCadastroConsulta} from "../src/lib/consultas/fluxo";
import {ErroDeNegocio} from "../src/lib/acao";
import {montarInstrucoesDoAgente} from "../src/lib/chatbots/prompt-servidor";
import {chatbotSchema} from "../src/lib/chatbots/schema";
import configuracao from "../config/chatbots/dra-juliana-matos.json";

test("reserva sem endereço bloqueia vaga e o complemento preserva a mesma consulta",async()=>{
 const cliente=new PGlite(),banco=drizzle(cliente);
 try{
  await applyMigrations(banco);
  const dia=proximasQuintas(Date.now()+7*86400000)[0],vagas=await consultarHorarios(banco,dia);
  const contexto={instancia:"drjuli",origem:"conversa-teste",identidade:randomUUID(),autor:systemUserId};
  const pedido={horarioId:vagas[0].id,paciente:{nomeCompleto:"Paciente Exemplo",idade:"60"},dadosConferidos:true};
  const reserva=await reservarConsulta(banco,pedido,contexto);
  assert.equal(reserva.rua,"");assert.equal(reserva.status,"confirmada");assert.equal((await consultarHorarios(banco,dia))[0].disponivel,false);
  assert.equal((await reservarConsulta(banco,pedido,contexto)).id,reserva.id);
  await assert.rejects(reservarConsulta(banco,pedido,{...contexto,instancia:"outro",identidade:randomUUID()}),/ocupado/);
  await assert.rejects(cliente.query("UPDATE atendeia_agenda_horarios_reservas SET rua='Rua parcial' WHERE id=$1",[reserva.id]));
  const paciente={...reserva,rua:"Rua Exemplo",numero:"10",bairro:"Centro",cidade:"Salvador",complemento:"",cep:"",uf:""};
  const dados={nomeCompleto:paciente.nomeCompleto,idade:paciente.idade,telefone:paciente.telefone,rua:paciente.rua,numero:paciente.numero,bairro:paciente.bairro,cidade:paciente.cidade,complemento:"",cep:"",uf:""};
  for(const alteracao of [{instancia:"outro"},{origem:"outra-conversa"}])await assert.rejects(completarCadastroConsulta(banco,{id:reserva.id,paciente:dados},{...contexto,...alteracao}),/alterado/);
  await completarCadastroConsulta(banco,{id:reserva.id,paciente:dados},contexto);
  await completarCadastroConsulta(banco,{id:reserva.id,paciente:dados},contexto);
  const lista=await listarConsultas(banco,dia);assert.equal(lista.length,1);assert.equal(lista[0].id,reserva.id);assert.equal(lista[0].inicio,reserva.inicio);assert.equal(lista[0].rua,"Rua Exemplo");
  await assert.rejects(completarCadastroConsulta(banco,{id:reserva.id,paciente:{...dados,rua:"Outra Rua"}},contexto),/alterado/);
  await cancelarConsulta(banco,{id:reserva.id,atualizadoEm:lista[0].atualizadoEm},systemUserId);
  await assert.rejects(completarCadastroConsulta(banco,{id:reserva.id,paciente:dados},contexto),/alterado/);
 }finally{await cliente.close();}
});

test("conversa antiga que aguardava endereço volta à confirmação do horário sem perder identificação",async()=>{
 let estado:CadastroConsulta={id:randomUUID(),etapa:"dados",local:"salvador",horario:{id:randomUUID(),inicio:"2030-01-03T14:20:00Z",fim:"2030-01-03T15:00:00Z",atualizadoEm:new Date().toISOString(),disponivel:true},opcoes:[],paciente:{nomeCompleto:"Paciente Exemplo",idade:"60",rua:"Rua parcial"}};
 const porta:PortaCadastroConsulta={ler:async()=>estado,salvar:async d=>{estado=d;},ativo:async()=>true,vagas:async()=>[],reservar:async()=>{throw Error("Não reservar sem confirmação");},extrair:async()=>{throw Error("Não extrair endereço");}};
 assert.match((await conduzirCadastro(porta,"valor","Qual o valor?"))!,/400,00/);
 const resposta=(await conduzirCadastro(porta,"retomar","podemos continuar"))!;
 assert.match(resposta,/Data da consulta em Salvador/);assert.doesNotMatch(resposta,/Qual é o endereço|Informe rua/);assert.equal(estado.etapa,"conferencia");assert.equal(estado.paciente.nomeCompleto,"Paciente Exemplo");
});

test("vaga ocupada não gera confirmação nem solicita endereço",async()=>{
 const vaga={id:randomUUID(),inicio:"2030-01-03T14:20:00Z",fim:"2030-01-03T15:00:00Z",atualizadoEm:new Date().toISOString(),disponivel:true};
 let estado:CadastroConsulta={id:randomUUID(),etapa:"conferencia",local:"salvador",horario:vaga,opcoes:[vaga],paciente:{nomeCompleto:"Paciente Exemplo",idade:"60"}};
 const porta:PortaCadastroConsulta={ler:async()=>estado,salvar:async d=>{estado=d;},ativo:async()=>true,vagas:async()=>[],reservar:async()=>{throw new ErroDeNegocio("Horário ocupado.");}};
 const resposta=(await conduzirCadastro(porta,"confirmo","confirmo"))!;
 assert.match(resposta,/ocupado/);assert.doesNotMatch(resposta,/Consulta confirmada|Qual é o endereço/);assert.equal(estado.reservaId,undefined);
});

test("instrução efetiva corrige prompts antigos que pedem endereço antes da reserva",()=>{
 const instrucoes=montarInstrucoesDoAgente(chatbotSchema.parse({...configuracao,context:"Peça o endereço antes de agendar.",agendaConsultas:true}));
 assert.match(instrucoes,/SOMENTE DEPOIS da reserva confirmada/);assert.match(instrucoes,/nunca peça data de nascimento/);assert.doesNotMatch(instrucoes,/nascimento juntos/);
});