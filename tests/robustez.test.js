import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { COLECOES } from "../js/store.js";
import { EMAILS_PERMITIDOS, CASA_ID } from "../js/config.js";

const regras = readFileSync(new URL("../firestore.rules", import.meta.url), "utf8");
const configJs = readFileSync(new URL("../js/config.js", import.meta.url), "utf8");
const extrairEmails = (texto) => [...new Set((texto.match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi) || []).map((e) => e.toLowerCase()))].sort();

test("firestore.rules: e-mails idênticos aos de js/config.js (fonte única de verdade)", () => {
  assert.deepEqual(extrairEmails(regras), [...EMAILS_PERMITIDOS].map((e) => e.toLowerCase()).sort());
  assert.deepEqual(extrairEmails(configJs), [...EMAILS_PERMITIDOS].map((e) => e.toLowerCase()).sort());
  assert.equal(EMAILS_PERMITIDOS.length, 2);
});

test("firestore.rules: só a casa 'casal', sem curingas de casa ou coleção", () => {
  assert.equal(CASA_ID, "casal");
  assert.ok(regras.includes("match /casas/casal"), "a regra tem que mirar a casa casal");
  assert.ok(!regras.includes("{casaId}"), "nenhum curinga de casa: outra casa não pode passar");
  assert.ok(!regras.includes("{colecao}"), "nenhum curinga de coleção: só as coleções listadas passam");
  assert.ok(!regras.includes("match /{document=**}"), "sem acesso recursivo a tudo");
});

test("firestore.rules: exatamente as 8 coleções do app, cada uma com regra própria", () => {
  assert.deepEqual([...COLECOES].sort(), ["acertos", "aportes", "cartoes", "despesas", "faturas", "metas", "patrimonio", "rendas"]);
  for (const col of COLECOES) {
    assert.ok(regras.includes(`match /${col}/{docId}`), `falta a regra da coleção ${col}`);
  }
  assert.ok(regras.includes("email_verified"), "só conta Google com e-mail verificado");
  assert.ok(!/allow read, write: if true/.test(regras), "nenhuma regra aberta");
});
