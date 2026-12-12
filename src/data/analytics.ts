import { deIso, domingoDaSemana, estudosDe, isoLocal, minutosPorDia, somarDias } from './logica';
import type { Dados } from './model';

export type JanelaAnalytics = 'hoje' | 'semana' | 'mes' | 4 | 8 | 'tudo';

export function sessoesNoDia(dados: Dados, dia: string) {
  return dados.tarefas.flatMap((tarefa) =>
    estudosDe(tarefa).flatMap((estudo, indice) => estudo.dia === dia ? [{ tarefa, estudo, indice }] : []),
  ).sort((a, b) => (a.estudo.hora ?? '24:00').localeCompare(b.estudo.hora ?? '24:00'));
}

export function medirAnalytics(dados: Dados, janela: JanelaAnalytics, hoje: string, deslocamento = 0) {
  const minPorDia = minutosPorDia(dados);
  const feitas = dados.tarefas.filter((t) => t.feita && t.data);
  const primeira = [...feitas.map((t) => t.data!), ...minPorDia.keys()].reduce((menor, dia) => dia < menor ? dia : menor, hoje);
  const domingo = domingoDaSemana(hoje);

  let inicio = hoje;
  let fim = hoje;
  if (janela === 'semana') {
    inicio = somarDias(domingo, deslocamento * 7);
    fim = somarDias(inicio, 6);
  } else if (janela === 'mes') {
    const data = deIso(hoje);
    data.setDate(1);
    data.setMonth(data.getMonth() + deslocamento);
    inicio = isoLocal(data);
    data.setMonth(data.getMonth() + 1, 0);
    fim = isoLocal(data);
  } else if (janela !== 'hoje') {
    inicio = domingoDaSemana(primeira);
    if (janela !== 'tudo') {
      const limite = somarDias(domingo, (1 - janela) * 7);
      if (inicio < limite) inicio = limite;
    }
  }

  const ate = fim < hoje ? fim : hoje;
  const noPeriodo = (dia: string) => dia >= inicio && dia <= ate;
  const tarefas = feitas.filter((t) => noPeriodo(t.data!));
  const agruparPorSemana = janela === 4 || janela === 8 || janela === 'tudo';
  const passo = agruparPorSemana ? 7 : 1;
  const pontos = new Map<string, { dia: string; min: number; q: number; a: number }>();
  for (let dia = inicio; dia <= fim; dia = somarDias(dia, passo)) {
    pontos.set(dia, { dia, min: 0, q: 0, a: 0 });
  }
  const pontoDe = (dia: string) => pontos.get(agruparPorSemana ? domingoDaSemana(dia) : dia)!;
  let minTotal = 0;
  for (const [dia, minutos] of minPorDia) {
    if (!noPeriodo(dia)) continue;
    pontoDe(dia).min += minutos;
    minTotal += minutos;
  }
  let qTotal = 0;
  let aTotal = 0;
  for (const t of tarefas) {
    const ponto = pontoDe(t.data!);
    const q = t.questoes ?? 0;
    const a = t.acertos ?? 0;
    ponto.q += q;
    ponto.a += a;
    qTotal += q;
    aTotal += a;
  }

  return { inicio, fim, ate, minPorDia, tarefas, pontos: [...pontos.values()], minTotal, qTotal, aTotal, agruparPorSemana };
}
