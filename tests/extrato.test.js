import test from "node:test";
import assert from "node:assert/strict";
import { normalizarData, parseOfx, parseCsv, parseExtrato, filtrarJaExistentes } from "../js/extrato.js";

test("normalizarData: OFX, ISO e BR", () => {
  assert.equal(normalizarData("20261205"), "2026-12-05");
  assert.equal(normalizarData("2026-12-05"), "2026-12-05");
  assert.equal(normalizarData("05/12/2026"), "2026-12-05");
  assert.equal(normalizarData("5/12/26"), "2026-12-05");
  assert.equal(normalizarData(""), null);
  assert.equal(normalizarData("sem data"), null);
});

const OFX = `OFXHEADER:100
<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261205<TRNAMT>-150.00<FITID>1<NAME>MERCADO CENTRAL<MEMO>compras
<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261206<TRNAMT>80.00<FITID>2<NAME>UBER
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261201<TRNAMT>6000.00<FITID>3<NAME>SALARIO JP
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;

test("parseOfx: débito com e sem sinal, crédito e MEMO", () => {
  const t = parseOfx(OFX);
  assert.equal(t.length, 3);
  assert.equal(t[0].data, "2026-12-05");
  assert.equal(t[0].descricao, "MERCADO CENTRAL - compras");
  assert.equal(t[0].valor, 150);
  assert.equal(t[0].tipo, "despesa");
  assert.equal(t[0].tipoGasto, "Mercado");
  assert.equal(t[1].tipo, "despesa"); // DEBIT sem sinal negativo ainda é saída
  assert.equal(t[1].valor, 80);
  assert.equal(t[2].tipo, "receita");
  assert.equal(t[2].valor, 6000);
});

test("parseCsv: ponto e vírgula, BR e cabeçalho", () => {
  const t = parseCsv(`Data;Descrição;Valor
05/12/2026;Mercado Central;-150,00
06/12/2026;Uber;-80,00
01/12/2026;Salário JP;6000,00`);
  assert.equal(t.length, 3);
  assert.equal(t[0].mes, "2026-12");
  assert.equal(t[0].valor, 150);
  assert.equal(t[0].tipo, "despesa");
  assert.equal(t[2].tipo, "receita");
});

test("parseCsv: vírgula, aspas e valor americano", () => {
  const t = parseCsv(`date,description,amount
2026-12-05,"Mercado, Central",-1234.56`);
  assert.equal(t.length, 1);
  assert.equal(t[0].descricao, "Mercado, Central");
  assert.equal(t[0].valor, 1234.56);
});

test("parseExtrato detecta OFX e CSV", () => {
  assert.equal(parseExtrato(OFX).formato, "OFX");
  assert.equal(parseExtrato("Data;Descrição;Valor\n05/12/2026;Mercado;-10,00").formato, "CSV");
  assert.deepEqual(parseExtrato("nada aqui").transacoes, []);
});

test("filtrarJaExistentes: não importa o mesmo lançamento duas vezes", () => {
  const t = parseCsv(`05/12/2026;Mercado Central;-150,00
06/12/2026;Uber;-80,00`);
  const existentes = [{ mes: "2026-12", descricao: "Mercado Central", valor: 150 }];
  const novas = filtrarJaExistentes(t, existentes);
  assert.equal(novas.length, 1);
  assert.equal(novas[0].descricao, "Uber");
  assert.equal(filtrarJaExistentes(t, []).length, 2);
});
