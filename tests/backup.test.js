import test from "node:test";
import assert from "node:assert/strict";
import {
  BACKUP_VERSAO, montarBackup, validarBackup, contarItensBackup,
  deveFazerBackup, salvarBackupAutomatico, lerBackupAutomatico,
  podarCopiasBackup, chaveCopiaBackup, CHAVE_BACKUP_AUTO, CHAVE_BACKUP_AUTO_DATA
} from "../js/backup.js";

// Armazenamento fake com a mesma interface usada no app (get/set/remove +
// chaves enumeráveis, como o localStorage do navegador).
function armazenamentoFake() {
  return {
    getItem(k) { return Object.prototype.hasOwnProperty.call(this, k) ? this[k] : null; },
    setItem(k, v) { this[k] = String(v); },
    removeItem(k) { delete this[k]; }
  };
}

const dados = () => ({
  ajustes: { cartoes: ["Itau"] },
  despesas: [{ id: "d1", mes: "2026-12", descricao: "Aluguel", valor: 3000 }],
  cartoes: [{ id: "c1", mes: "2026-12", cartao: "Itau", descricao: "Mercado", valor: 100 }],
  rendas: [{ id: "r1", mes: "2026-12", tipo: "salario", descricao: "Salário", valor: 8000 }],
  faturas: [], metas: [], aportes: []
});

test("montarBackup: versão, data e as 8 coleções", () => {
  const b = montarBackup(dados(), new Date("2026-12-10T10:00:00Z"));
  assert.equal(b.versao, BACKUP_VERSAO);
  assert.equal(b.exportadoEm, "2026-12-10T10:00:00.000Z");
  assert.deepEqual(Object.keys(b).sort(), ["acertos", "ajustes", "aportes", "cartoes", "despesas", "exportadoEm", "faturas", "metas", "patrimonio", "rendas", "versao"]);
  assert.equal(contarItensBackup(b), 3);
  assert.equal(montarBackup({}).despesas.length, 0); // dados ausentes viram listas vazias
});

test("validarBackup aceita backup válido e backup vazio", () => {
  assert.deepEqual(validarBackup(montarBackup(dados())), { ok: true, erros: [] });
  assert.equal(validarBackup(montarBackup({})).ok, true);
  assert.equal(validarBackup({ versao: 1, despesas: [] }).ok, true); // formato antigo ainda lê
});

test("validarBackup rejeita arquivo corrompido e diz o que está errado", () => {
  assert.equal(validarBackup(null).ok, false);
  assert.equal(validarBackup("texto").ok, false);
  assert.equal(validarBackup([]).ok, false);
  const semVersao = validarBackup({ despesas: [] });
  assert.equal(semVersao.ok, false);
  assert.match(semVersao.erros.join(" "), /versao/);
  const versaoNova = validarBackup({ versao: 99, despesas: [] });
  assert.equal(versaoNova.ok, false);
  assert.match(versaoNova.erros.join(" "), /99/);
  const colecaoQuebrada = validarBackup({ versao: 2, despesas: "não é lista", rendas: [{ id: 5 }] });
  assert.equal(colecaoQuebrada.ok, false);
  assert.ok(colecaoQuebrada.erros.some((e) => e.includes('"despesas"')));
  assert.ok(colecaoQuebrada.erros.some((e) => e.includes("identificador")));
  const mesEValor = validarBackup({ versao: 2, cartoes: [{ mes: "dez/26", valor: "cem" }] });
  assert.equal(mesEValor.ok, false);
  assert.equal(mesEValor.erros.length, 2); // mês inválido + valor inválido
});

test("deveFazerBackup respeita o intervalo mínimo de 24h", () => {
  const agora = new Date("2026-12-10T12:00:00Z");
  assert.equal(deveFazerBackup(null, agora), true);
  assert.equal(deveFazerBackup("lixo", agora), true);
  assert.equal(deveFazerBackup("2026-12-10T11:00:00Z", agora), false); // 1h atrás
  assert.equal(deveFazerBackup("2026-12-09T12:00:00Z", agora), true);  // 24h atrás
  assert.equal(deveFazerBackup("2026-12-09T12:00:01Z", agora), false);
  assert.equal(deveFazerBackup("2026-12-10T11:00:00Z", agora, 1), true); // intervalo de 1h
});

test("backup automático: não grava cópia vazia nem trava o intervalo por causa dela", () => {
  const arm = armazenamentoFake();
  const r = salvarBackupAutomatico(arm, {}, new Date("2026-12-08T10:00:00Z"));
  assert.deepEqual(r, { feito: false, motivo: "vazio", chave: null });
  assert.equal(arm.getItem(CHAVE_BACKUP_AUTO_DATA), null); // sem data: a próxima cópia real não é bloqueada
  const r2 = salvarBackupAutomatico(arm, dados(), new Date("2026-12-08T10:00:00Z"));
  assert.equal(r2.feito, true);
});

test("backup automático: salva cópia datada, respeita o intervalo e poda as antigas", () => {
  const arm = armazenamentoFake();
  const d1 = new Date("2026-12-08T10:00:00Z");
  const r1 = salvarBackupAutomatico(arm, dados(), d1);
  assert.equal(r1.feito, true);
  assert.equal(r1.chave, chaveCopiaBackup("2026-12-08"));
  assert.equal(lerBackupAutomatico(arm).despesas[0].descricao, "Aluguel");
  assert.equal(arm.getItem(CHAVE_BACKUP_AUTO_DATA), d1.toISOString());

  // 1h depois: dentro do intervalo, nada muda
  const r2 = salvarBackupAutomatico(arm, dados(), new Date("2026-12-08T11:00:00Z"));
  assert.deepEqual(r2, { feito: false, motivo: "intervalo", chave: null });

  // dias seguintes: novas cópias; só as 3 mais recentes ficam
  salvarBackupAutomatico(arm, dados(), new Date("2026-12-09T10:00:00Z"));
  salvarBackupAutomatico(arm, dados(), new Date("2026-12-10T10:00:00Z"));
  salvarBackupAutomatico(arm, dados(), new Date("2026-12-11T10:00:00Z"));
  assert.equal(arm.getItem("fc_backup_auto_2026-12-08"), null); // podada
  assert.ok(arm.getItem("fc_backup_auto_2026-12-09"));
  assert.ok(arm.getItem("fc_backup_auto_2026-12-11"));
  assert.equal(arm.getItem(CHAVE_BACKUP_AUTO).includes("Aluguel"), true); // cópia mais recente intacta
});

test("lerBackupAutomatico devolve null sem cópia ou com cópia corrompida", () => {
  const arm = armazenamentoFake();
  assert.equal(lerBackupAutomatico(arm), null);
  arm.setItem(CHAVE_BACKUP_AUTO, "{json quebrado");
  assert.equal(lerBackupAutomatico(arm), null);
  arm.setItem(CHAVE_BACKUP_AUTO, JSON.stringify({ versao: 99 }));
  assert.equal(lerBackupAutomatico(arm), null);
});

test("podarCopiasBackup mantém só as N mais recentes", () => {
  const arm = armazenamentoFake();
  for (const dia of ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]) arm.setItem(chaveCopiaBackup(dia), "{}");
  assert.equal(podarCopiasBackup(arm, 3), 2);
  assert.equal(arm.getItem("fc_backup_auto_2026-12-01"), null);
  assert.equal(arm.getItem("fc_backup_auto_2026-12-02"), null);
  assert.ok(arm.getItem("fc_backup_auto_2026-12-05"));
});
