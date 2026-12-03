import test from "node:test";
import assert from "node:assert/strict";
import { extrairCamposCadastro } from "../src/lib/consultas/extracao";
import { normalizarCampo } from "../src/lib/consultas/coleta";
import { conduzirCadastro, type CadastroConsulta, type PortaCadastroConsulta } from "../src/lib/consultas/fluxo";
import type { AgentConfig } from "../src/lib/agent/config";

const config: AgentConfig = { AI_ENABLED: "true", AI_SYSTEM_PROMPT: "Teste", OPENAI_API_KEY: "sk-test-only",
  OPENAI_MODEL: "gpt-4.1-mini", EVOLUTION_API_KEY: "teste", EVOLUTION_API_URL: "https://example.com",
  EVOLUTION_INSTANCE_NAME: "teste", REDIS_URL: "redis://localhost:6379" };
test("extração estruturada aceita trechos literais e descarta dados inventados", async () => {
  const resultado = await extrairCamposCadastro(config, "Maria Exemplo, 20/02/1990", ["nomeCompleto", "nascimento", "telefone"], async (_url, opcoes) => {
    const corpo = JSON.parse(String(opcoes?.body));
    assert.equal(corpo.store, false); assert.equal(corpo.tools[0].strict, true);
    assert.equal(corpo.tool_choice.name, "extrair_dados_paciente");
    return Response.json({ status: "completed", output: [{ type: "function_call", name: "extrair_dados_paciente",
      arguments: JSON.stringify({ nomeCompleto: "Maria Exemplo", nascimento: "20/02/1990", telefone: "+5571999999999" }) }] });
  });
  assert.deepEqual(resultado, { nomeCompleto: "Maria Exemplo", nascimento: "20/02/1990" });
  assert.equal(normalizarCampo("nascimento", "20 de fevereiro de 1990"), "1990-02-20");
  await assert.rejects(extrairCamposCadastro(config, "teste", ["nomeCompleto"], async () => Response.json({ status: "incomplete" })));
});
test("Camaçari encaminha ao hospital antes de coletar cadastro", async () => {
  let estado: CadastroConsulta | null = null;
  const porta: PortaCadastroConsulta = { ativo: async () => true, ler: async () => estado, salvar: async d => { estado=d; }, vagas: async () => {throw Error("Não consultar Salvador");}, reservar: async () => {throw Error("Não reservar Salvador");}, extrair: async () => {throw Error("Não coletar endereço");} };
  await conduzirCadastro(porta,"inicio","Quero agendar",true);await conduzirCadastro(porta,"sim","sim");
  assert.match((await conduzirCadastro(porta,"unidade","Camaçari"))!,/3621-4575/);
  assert.equal((await porta.ler())?.etapa,"encerrado");
});

test("aceite é obrigatório antes de extrair dados e recusa encerra sem reserva", async () => {
  let estado: CadastroConsulta | null = null;
  const porta: PortaCadastroConsulta = { ativo: async () => true, ler: async () => estado, salvar: async d => { estado = d; },
    vagas: async () => [], reservar: async () => { throw new Error("Não reservar"); },
    extrair: async () => { throw new Error("Não coletar antes do aceite"); } };
  assert.match((await conduzirCadastro(porta, "inicio", "Quero agendar", true))!, /Vamos agendar/);
  assert.equal(await conduzirCadastro(porta, "local", "Salvador"), null);
  assert.match((await conduzirCadastro(porta, "preco", "Qual o valor?"))!, /400,00/);
  assert.equal((await porta.ler())?.etapa, "interesse");
  assert.match((await conduzirCadastro(porta, "nao", "agora não"))!, /Tudo bem/);
  assert.equal((await porta.ler())?.etapa, "encerrado");
  await conduzirCadastro(porta, "novo", "Quero agendar", true);
  assert.match((await conduzirCadastro(porta, "sim", "sim"))!, /Salvador ou em Camaçari/);
  assert.equal((await porta.ler())?.etapa, "local");
});
