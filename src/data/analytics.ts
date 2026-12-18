import { deIso, domingoDaSemana, estudosDe, isoLocal, minutosPorDia, nomeDisciplina, somarDias } from './logica';
import { normalizar, type Dados, type Tarefa } from './model';

export type JanelaAnalytics = 'hoje' | 'semana' | 'mes' | 4 | 8 | 'tudo';

export function sessoesNoDia(dados: Dados, dia: string) {
  return dados.tarefas.flatMap((tarefa) =>
    estudosDe(tarefa).flatMap((estudo, indice) => estudo.dia === dia ? [{ tarefa, estudo, indice }] : []),
  ).sort((a, b) => (a.estudo.hora ?? '24:00').localeCompare(b.estudo.hora ?? '24:00'));
}

function limparTitulo(titulo: string) {
  return titulo.trim().replace(/\.+$/, '').replace(/\s*(?:[–—-]\s*parte\s+\d+|\(parte\s+\d+\))$/iu, '').trim();
}

function assuntoDaTarefa(tarefa: Tarefa): { nome: string; referencia?: string } {
  const descricao = tarefa.descricao.trim().replace(/\s+/g, ' ');
  if (tarefa.mentoria) return { nome: limparTitulo(descricao) };
  if (tarefa.num === null) return { nome: '' };

  const capitulo = /^(?:estudo|revis[aã]o)\b.*?\b(aula|cap[ií]tulo)\s+(.+)/iu.exec(descricao);
  if (!capitulo) return { nome: '' };
  const [, tipo, detalhe] = capitulo;
  const numerado = /^(\d+)\b(?:\s*\(([^)]+)\))?/u.exec(detalhe);
  if (numerado) {
    const referencia = `${normalizar(tipo) === 'AULA' ? 'Aula' : 'Capítulo'} ${Number(numerado[1])}`;
    return { nome: limparTitulo(numerado[2] ?? ''), referencia };
  }

  // Na planilha, o capítulo pode vir antes de um item entre aspas ou estar entre as próprias aspas.
  const citado = /^[“"]([^”"]+)[”"]/u.exec(detalhe);
  if (citado) return { nome: limparTitulo(citado[1]) };
  const titulo = detalhe.replace(/^[“"]/u, '').split(/[“"]/u, 1)[0];
  const [semInstrucao] = titulo.split(/,?\s+(?:[-–—]\s+)?(?:toda a teoria|e resolu[cç][aã]o)(?=[\s.,]|$)/iu, 1);
  return { nome: limparTitulo(semInstrucao) };
}

interface Assunto {
  chave: string;
  nome: string;
  disciplina: string;
}

interface DesempenhoAssunto extends Assunto {
  questoes: number;
  questoesComResultado: number;
  acertos: number;
}

export interface HistoricoAssunto extends DesempenhoAssunto {
  registros: { tarefa: Tarefa; questoes: number; acertos: number | null }[];
}

function assuntosDasTarefas(dados: Dados) {
  const tarefas = dados.tarefas.map((tarefa) => {
    const disciplina = nomeDisciplina(dados, tarefa);
    return { tarefa, disciplina, disc: normalizar(disciplina), ...assuntoDaTarefa(tarefa) };
  });
  const titulos = new Map<string, string | null>();
  for (const { disc, referencia, nome } of tarefas) {
    if (!referencia || !nome) continue;
    const chave = `${disc}:${referencia}`;
    const anterior = titulos.get(chave);
    // Um número de aula só identifica o assunto quando há um único título associado a ele.
    if (anterior === undefined) titulos.set(chave, nome);
    else if (anterior !== null && normalizar(anterior) !== normalizar(nome)) titulos.set(chave, null);
  }

  const assuntos = new Map<string, Assunto>();
  for (const { tarefa, disc, disciplina, referencia, nome } of tarefas) {
    let titulo = nome || (referencia ? titulos.get(`${disc}:${referencia}`) ?? referencia : '');
    if (disc === 'DIREITO CONSTITUCIONAL' && /^(?:DIREITOS E GARANTIAS FUNDAMENTAIS )?DIREITOS? SOCIA(?:L|IS)$/.test(normalizar(titulo))) {
      titulo = 'Direitos Sociais';
    }
    assuntos.set(tarefa.key, { chave: `${disc}:${normalizar(titulo)}`, nome: titulo, disciplina });
  }
  return assuntos;
}

function historicoVazio(assunto: Assunto): HistoricoAssunto {
  return { ...assunto, questoes: 0, questoesComResultado: 0, acertos: 0, registros: [] };
}

function agruparQuestoes(assuntos: Map<string, Assunto>, tarefas: readonly Tarefa[]) {
  const porAssunto = new Map<string, HistoricoAssunto>();
  for (const tarefa of tarefas) {
    const questoes = tarefa.questoes ?? 0;
    const assunto = assuntos.get(tarefa.key);
    if (questoes <= 0 || !assunto) continue;
    const total = porAssunto.get(assunto.chave) ?? historicoVazio(assunto);
    const acertos = tarefa.acertos != null && tarefa.acertos >= 0 && tarefa.acertos <= questoes ? tarefa.acertos : null;
    total.registros.push({ tarefa, questoes, acertos });
    total.questoes += questoes;
    if (acertos !== null) {
      total.questoesComResultado += questoes;
      total.acertos += acertos;
    }
    porAssunto.set(assunto.chave, total);
  }
  return porAssunto;
}

export function desempenhoPorAssunto(dados: Dados, tarefasDoPeriodo: Tarefa[]): DesempenhoAssunto[] {
  const porAssunto = agruparQuestoes(assuntosDasTarefas(dados), tarefasDoPeriodo);
  return [...porAssunto.values()]
    .map(({ registros, nome, ...total }) => ({ ...total, nome: nome || 'Sem assunto identificado' }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR') || a.disciplina.localeCompare(b.disciplina, 'pt-BR'));
}

export function historicoPorTarefa(dados: Dados): Map<string, HistoricoAssunto> {
  const assuntos = assuntosDasTarefas(dados);
  const concluidas = dados.tarefas.filter((tarefa) => tarefa.feita);
  const historicos = agruparQuestoes(assuntos, concluidas);
  for (const historico of historicos.values()) {
    historico.registros.sort((a, b) => (b.tarefa.data ?? '').localeCompare(a.tarefa.data ?? ''));
  }

  const porTarefa = new Map<string, HistoricoAssunto>();
  for (const [chave, assunto] of assuntos) {
    if (assunto.nome) porTarefa.set(chave, historicos.get(assunto.chave) ?? historicoVazio(assunto));
  }
  return porTarefa;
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
