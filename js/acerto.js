// Acerto de contas do casal: quem gastou mais no mês e quem deve a quem.
// Lógica pura, sem tela nem banco: pode ser testada no Node (`npm test`).
//
// A regra, combinada para o casal (vale para JP e Duda, e para qualquer dupla
// em `A.pessoas` sem o "Casal"):
//  - o total do mês é fixas + cartões (fatura informada, quando houver);
//  - cada um deveria ter gasto metade desse total;
//  - gasto de cada um = itens do cartão com o nome dele + metade dos itens
//    "Casal" + metade da fatura não detalhada + metade das fixas
//    (as fixas não têm "quem": são da casa, então dividem meio a meio);
//  - quem gastou acima da metade deve a diferença para o outro:
//    deve = |gastoJP - gastoDuda| / 2.
//
// Tudo em CENTAVOS inteiros. Quando um valor dividido meio a meio tem um
// centavo ímpar, o centavo fica com a primeira pessoa da lista — e o acerto
// registra esse `restoCentavo` (0 ou 1), para o valor a transferir nunca
// prometer um centavo que não existe.
//
// Um acerto é um registro { mes, de, para, valor, criadoEm, id } na coleção
// "acertos": é o botão "acertei" da tela. Só contam os registros do mês e
// na direção certa (devedor -> credor); acerto de outro mês ou ao contrário
// aparece no histórico, mas não abate o restante deste mês.
import { calcularMes, mesesComDados, paraCentavos, deCentavos } from "./calculos.js";

export const PESSOA_COMPARTILHADA = "Casal";

// As duas pessoas do acerto: as de A.pessoas sem o "Casal".
export function duasPessoas(A) {
  const pessoas = (A.pessoas || []).filter((p) => p !== PESSOA_COMPARTILHADA);
  if (pessoas.length >= 2) return [pessoas[0], pessoas[1]];
  return ["JP", "Duda"];
}

// Divide `centavos` meio a meio sem perder centavo: [maior parte, menor parte].
// O centavo ímpar vai para a primeira parte.
export function dividirMeio(centavos) {
  const primeira = Math.ceil(centavos / 2);
  return [primeira, centavos - primeira];
}

export function calcularAcerto(dados, A, mes, acertos = []) {
  const [p1, p2] = duasPessoas(A);
  const c = calcularMes(dados, A, mes);
  const totalC = paraCentavos(c.totalDespesas);

  // Gasto de cada um no cartão, em centavos.
  const gastoCartao = { [p1]: 0, [p2]: 0 };
  let casalC = 0;
  for (const i of c.itens) {
    const v = paraCentavos(i.valor);
    if (i.quem === p1) gastoCartao[p1] += v;
    else if (i.quem === p2) gastoCartao[p2] += v;
    else casalC += v; // "Casal", sem quem ou outro nome: dividido meio a meio
  }
  // Parte da fatura informada que não foi detalhada: também é do casal.
  let naoDetalhadaC = 0;
  for (const f of c.faturas) {
    if (f.informado != null && f.informado - f.somaItens > 0.009) naoDetalhadaC += paraCentavos(f.informado - f.somaItens);
  }
  const [fixasP1, fixasP2] = dividirMeio(paraCentavos(c.totalFixas));
  const [casalP1, casalP2] = dividirMeio(casalC);
  const [ndP1, ndP2] = dividirMeio(naoDetalhadaC);
  const gastoP1 = gastoCartao[p1] + fixasP1 + casalP1 + ndP1;
  const gastoP2 = gastoCartao[p2] + fixasP2 + casalP2 + ndP2;
  const [parteP1, parteP2] = dividirMeio(totalC);

  const diffC = gastoP1 - gastoP2; // > 0: p1 gastou mais; < 0: p2 gastou mais
  const devedor = diffC > 0 ? p1 : diffC < 0 ? p2 : null;
  const credor = devedor === p1 ? p2 : devedor === p2 ? p1 : null;
  const transferenciaC = Math.floor(Math.abs(diffC) / 2);
  const restoCentavo = Math.abs(diffC) % 2;

  const doMes = (acertos || []).filter((a) => a.mes === mes);
  const jaAcertadoC = doMes
    .filter((a) => a.de === devedor && a.para === credor)
    .reduce((s, a) => s + paraCentavos(a.valor), 0);
  const restanteC = Math.max(0, transferenciaC - jaAcertadoC);

  return {
    mes, pessoas: [p1, p2], total: c.totalDespesas,
    fixas: c.totalFixas, cartoes: c.totalCartoes, naoDetalhada: deCentavos(naoDetalhadaC),
    gasto: { [p1]: deCentavos(gastoP1), [p2]: deCentavos(gastoP2) },
    parteJusta: { [p1]: deCentavos(parteP1), [p2]: deCentavos(parteP2) },
    detalhe: {
      [p1]: { fixas: deCentavos(fixasP1), cartaoProprio: deCentavos(gastoCartao[p1]), casal: deCentavos(casalP1), naoDetalhada: deCentavos(ndP1) },
      [p2]: { fixas: deCentavos(fixasP2), cartaoProprio: deCentavos(gastoCartao[p2]), casal: deCentavos(casalP2), naoDetalhada: deCentavos(ndP2) }
    },
    devedor, credor,
    valor: deCentavos(transferenciaC),
    restoCentavo,
    jaAcertado: deCentavos(jaAcertadoC),
    restante: deCentavos(restanteC),
    acertado: transferenciaC === 0 || restanteC <= 0,
    acertos: [...doMes].sort((a, b) => (b.criadoEm || 0) - (a.criadoEm || 0))
  };
}

// Histórico mês a mês, do mais recente ao mais antigo, só dos meses com gasto.
export function historicoAcertos(dados, A, acertos = []) {
  return mesesComDados(dados)
    .map((mes) => calcularAcerto(dados, A, mes, acertos))
    .filter((a) => a.total > 0)
    .sort((a, b) => b.mes.localeCompare(a.mes));
}
