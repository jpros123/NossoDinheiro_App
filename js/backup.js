// Backup: montar, validar e guardar cópias automáticas.
// Lógica pura, sem tela nem Firebase: pode ser testada no Node (`npm test`).
// O app usa este módulo em js/app.js; o armazenamento é injetado (localStorage
// no navegador, um objeto simples nos testes) para nada aqui depender do DOM.
import { COLECOES } from "./store.js";

export const BACKUP_VERSAO = 2;
export const BACKUP_VERSOES_ACEITAS = [1, 2];
// Cópia automática no máximo 1x por dia (24h), guardando as 3 mais recentes.
export const BACKUP_AUTO_INTERVALO_HORAS = 24;
export const BACKUP_AUTO_MANTER = 3;
export const CHAVE_BACKUP_AUTO = "fc_backup_auto";
export const CHAVE_BACKUP_AUTO_DATA = "fc_backup_auto_data";
const PREFIXO_COPIA = "fc_backup_auto_";

// Monta o objeto do backup a partir dos dados do app.
// dados = { ajustes, despesas, cartoes, rendas, faturas, metas, aportes, acertos }
export function montarBackup(dados, agora = new Date()) {
  const b = { versao: BACKUP_VERSAO, exportadoEm: agora.toISOString(), ajustes: dados.ajustes ?? null };
  for (const col of COLECOES) b[col] = Array.isArray(dados[col]) ? dados[col] : [];
  return b;
}

export const contarItensBackup = (b) => COLECOES.reduce((s, c) => s + (Array.isArray(b[c]) ? b[c].length : 0), 0);

// Valida um backup já lido do JSON. Devolve { ok, erros } com mensagens em
// português, para o app mostrar exatamente o que está errado em vez de um
// "arquivo inválido" genérico. Um backup vazio (tudo zerado) é válido.
export function validarBackup(b) {
  const erros = [];
  if (!b || typeof b !== "object" || Array.isArray(b)) {
    return { ok: false, erros: ["O arquivo não é um backup válido: esperava um objeto JSON."] };
  }
  if (b.versao == null) erros.push("Falta o campo \"versao\" — este arquivo não parece ser um backup do Nosso Dinheiro.");
  else if (!BACKUP_VERSOES_ACEITAS.includes(b.versao)) erros.push(`Versão ${b.versao} não suportada (este app lê as versões ${BACKUP_VERSOES_ACEITAS.join(" e ")}).`);
  if (b.ajustes !== undefined && b.ajustes !== null && typeof b.ajustes !== "object") erros.push("O campo \"ajustes\" está corrompido (não é um objeto).");
  for (const col of COLECOES) {
    const lista = b[col];
    if (lista === undefined) continue; // coleção ausente = vazia (backups antigos podem não ter metas/aportes)
    if (!Array.isArray(lista)) { erros.push(`A coleção "${col}" está corrompida (não é uma lista).`); continue; }
    lista.forEach((item, i) => {
      if (!item || typeof item !== "object" || Array.isArray(item)) { erros.push(`"${col}"[${i}] está corrompido (não é um lançamento).`); return; }
      if (item.id !== undefined && (typeof item.id !== "string" || !item.id)) erros.push(`"${col}"[${i}] tem um identificador inválido.`);
      if (item.mes !== undefined && item.mes !== null && !/^\d{4}-\d{2}$/.test(String(item.mes))) erros.push(`"${col}"[${i}] tem mês inválido: "${item.mes}".`);
      if (item.valor !== undefined && item.valor !== null && (typeof item.valor !== "number" || !Number.isFinite(item.valor))) erros.push(`"${col}"[${i}] tem valor inválido.`);
    });
  }
  return { ok: erros.length === 0, erros };
}

// Já passou o intervalo mínimo desde o último backup automático?
export function deveFazerBackup(ultimoISO, agora = new Date(), intervaloHoras = BACKUP_AUTO_INTERVALO_HORAS) {
  if (!ultimoISO) return true;
  const ultimo = new Date(ultimoISO).getTime();
  if (Number.isNaN(ultimo)) return true;
  return agora.getTime() - ultimo >= intervaloHoras * 3600000;
}

export const chaveCopiaBackup = (dataISO) => PREFIXO_COPIA + String(dataISO).slice(0, 10);

// Guarda uma cópia automática (a mais recente + uma cópia com a data) e apaga
// as cópias datadas mais antigas, mantendo no máximo `manter`.
// `armazenamento` precisa de getItem/setItem/removeItem e chaves enumeráveis
// (localStorage no navegador). Devolve { feito, motivo, chave }.
export function salvarBackupAutomatico(armazenamento, dados, agora = new Date(), { intervaloHoras = BACKUP_AUTO_INTERVALO_HORAS, manter = BACKUP_AUTO_MANTER } = {}) {
  const backup = montarBackup(dados, agora);
  // Nada para guardar (app recém-aberto antes dos dados chegarem, ou conta
  // vazia): não grava e NÃO atualiza a data, senão o intervalo de 24h
  // bloquearia a primeira cópia de verdade quando os dados chegassem.
  if (contarItensBackup(backup) === 0 && !backup.ajustes) return { feito: false, motivo: "vazio", chave: null };
  const ultimo = armazenamento.getItem(CHAVE_BACKUP_AUTO_DATA);
  if (!deveFazerBackup(ultimo, agora, intervaloHoras)) return { feito: false, motivo: "intervalo", chave: null };
  const texto = JSON.stringify(backup);
  const chave = chaveCopiaBackup(agora.toISOString());
  try {
    armazenamento.setItem(CHAVE_BACKUP_AUTO, texto);
    armazenamento.setItem(chave, texto);
    armazenamento.setItem(CHAVE_BACKUP_AUTO_DATA, agora.toISOString());
  } catch (e) {
    return { feito: false, motivo: "armazenamento", chave: null, erro: String(e?.message || e) };
  }
  podarCopiasBackup(armazenamento, manter);
  return { feito: true, motivo: "ok", chave };
}

// Apaga cópias datadas além das `manter` mais recentes. Devolve quantas apagou.
export function podarCopiasBackup(armazenamento, manter = BACKUP_AUTO_MANTER) {
  const chaves = Object.keys(armazenamento)
    .filter((k) => k.startsWith(PREFIXO_COPIA) && k !== CHAVE_BACKUP_AUTO && k !== CHAVE_BACKUP_AUTO_DATA)
    .sort();
  const apagar = chaves.slice(0, Math.max(0, chaves.length - manter));
  apagar.forEach((k) => armazenamento.removeItem(k));
  return apagar.length;
}

// Lê a cópia automática mais recente (ou null se não houver / estiver corrompida).
export function lerBackupAutomatico(armazenamento) {
  const texto = armazenamento.getItem(CHAVE_BACKUP_AUTO);
  if (!texto) return null;
  try {
    const b = JSON.parse(texto);
    return validarBackup(b).ok ? b : null;
  } catch { return null; }
}
