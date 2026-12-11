// Fluxo do dinheiro: como a renda do mês se divide nas categorias e na sobra.
// Puro e testável: recebe o resumo do mês (calcularMes) e devolve os blocos
// do fluxo e os segmentos da barra, em fração da renda (0 a 1).
export function calcularFluxo({ totalRendas = 0, porCategoria = [], sobra = 0 } = {}) {
  const renda = Math.max(totalRendas || 0, 0);
  const blocos = (porCategoria || [])
    .filter((p) => (p.real || 0) > 0)
    .map((p) => {
      const pctIdeal = p.ideal > 0 ? p.real / p.ideal : null;
      return {
        nome: p.nome,
        real: p.real,
        ideal: p.ideal,
        pctRenda: renda > 0 ? p.real / renda : 0,
        pctIdeal,
        estouro: pctIdeal !== null && pctIdeal > 1,
      };
    });
  const sobraPositiva = Math.max(sobra || 0, 0);
  const segmentos = [
    ...blocos.map((b) => ({ nome: b.nome, pct: b.pctRenda })),
    ...(sobraPositiva > 0 && renda > 0 ? [{ nome: "Sobra", pct: sobraPositiva / renda }] : []),
  ].filter((s) => s.pct > 0); // sem renda, não há barra: as fatias seriam 0%
  return { renda, blocos, sobra: sobraPositiva, segmentos };
}
