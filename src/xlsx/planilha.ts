import type { Aula, Disciplina, Tarefa } from '../data/model';
import { normalizar } from '../data/model';
import { nomeBonito, prova } from '../data/config';
import { abrir, acharAba, colParaNum, escrever, formatar, gerar, linhas, numParaCol, numero, texto, type Aba } from './sheet';

// Converte a planilha de controle da Estratégia (abas MAPA e CICLO)
// no modelo do app, e de volta.

export interface Leitura {
  disciplinas: Disciplina[];
  tarefas: Tarefa[];
}

const DIA_MIN = 24 * 60;
export const FORMATO_DATA = 14; // dd/mm/aaaa no Excel em português

export function serialParaData(serial: number): string {
  const ms = Date.UTC(1899, 11, 30) + Math.round(serial) * 86400000;
  return new Date(ms).toISOString().slice(0, 10);
}

export function dataParaSerial(iso: string): number {
  const [a, m, d] = iso.split('-').map(Number);
  return Math.round((Date.UTC(a, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000);
}

function lerMapa(aba: Aba): Disciplina[] {
  const rows = linhas(aba);
  const titulo = rows.find((r) => texto(aba, 'B' + r).toUpperCase().startsWith('MATÉRIAS TRABALHADAS'));
  if (titulo === undefined) throw new Error('Não achei a lista de matérias na aba MAPA.');

  const out: Disciplina[] = [];
  for (const r of rows.filter((x) => x > titulo)) {
    const nome = texto(aba, 'B' + r);
    if (!nome) continue;
    if (nome.toUpperCase().startsWith('TOTAL')) break;
    // A coluna F aponta para a célula "MÉDIA" do bloco da disciplina (ex.: =B67).
    const m = /^\s*\$?([A-Z]+)\$?(\d+)\s*$/.exec(aba.celulas.get('F' + r)?.formula ?? '');
    if (!m) continue;
    const trCol = m[1];
    const qtdAulas = numero(aba, 'E' + r);
    const mediaRow = Number(m[2]);
    const capCol = numParaCol(colParaNum(trCol) - 1);
    const qtdCol = numParaCol(colParaNum(trCol) + 1);
    const acCol = numParaCol(colParaNum(trCol) + 2);

    let cabecalho = mediaRow - 1;
    while (cabecalho > titulo && !texto(aba, capCol + cabecalho).toUpperCase().startsWith('CAPÍTULOS')) cabecalho--;

    const aulas: Aula[] = [];
    for (let row = cabecalho + 1; row < mediaRow; row++) {
      const n = numero(aba, capCol + row);
      if (n === null || (qtdAulas !== null && n > qtdAulas)) continue;
      aulas.push({
        n,
        row,
        tr: texto(aba, trCol + row).toUpperCase() === 'SIM',
        qtd: numero(aba, qtdCol + row),
        acertos: numero(aba, acCol + row),
      });
    }
    const p = prova(nome);
    out.push({ key: normalizar(nome), nome: nomeBonito(nome), nomeOriginal: nome.trim(), modulo: p.modulo, questoes: p.questoes, trCol, aulas });
  }
  return out;
}

function lerCiclo(aba: Aba): Tarefa[] {
  const out: Tarefa[] = [];
  let trilha: number | null = null;
  for (const r of linhas(aba)) {
    const a = texto(aba, 'A' + r);
    const mt = /^TRILHA\s*(\d+)/i.exec(a);
    if (mt) trilha = Number(mt[1]);
    if (trilha === null) continue;
    const c = texto(aba, 'C' + r);
    const disciplina = texto(aba, 'D' + r);
    if (!c || !disciplina || c.toUpperCase() === 'TAREFA') continue;
    const extra = c.toUpperCase() === 'EXTRA';
    const num = extra ? null : numero(aba, 'C' + r);
    if (!extra && num === null) continue;
    const ch = numero(aba, 'E' + r);
    const efetiva = numero(aba, 'F' + r);
    const serial = numero(aba, 'B' + r);
    const questoes = numero(aba, 'I' + r);
    const acertos = numero(aba, 'J' + r);
    const data = serial !== null && serial > 30000 ? serialParaData(serial) : null;
    const chEfetivaMin = efetiva !== null && efetiva > 0 ? Math.round(efetiva * DIA_MIN) : null;
    out.push({
      key: `${trilha}:${extra ? 'EXTRA' : num}`,
      trilha,
      num,
      disciplina,
      descricao: texto(aba, 'H' + r),
      chMin: ch !== null ? Math.round(ch * DIA_MIN) : 90,
      feita: data !== null || chEfetivaMin !== null || questoes !== null,
      data,
      chEfetivaMin,
      questoes,
      acertos,
      row: r,
    });
  }
  return out;
}

export async function lerPlanilha(buf: ArrayBuffer | Uint8Array): Promise<Leitura> {
  const p = await abrir(buf);
  return { disciplinas: lerMapa(acharAba(p, 'MAPA')), tarefas: lerCiclo(acharAba(p, 'CICLO')) };
}

// Uma célula de preenchimento do aluno e o dado do app que ela guarda.
export type Alvo =
  | { tipo: 'tarefa'; key: string; campo: 'data' | 'chEfetivaMin' | 'questoes' | 'acertos' }
  | { tipo: 'aula'; disciplina: string; n: number; campo: 'tr' | 'qtd' | 'acertos' };

export interface Preenchimento {
  aba: 'MAPA' | 'CICLO';
  ref: string;
  valor: string | number | null;
  alvo: Alvo;
}

// Onde cada dado do app entra na planilha original. Só as colunas de
// preenchimento do aluno; o resto fica como a Estratégia fez.
export function preenchimentos(layout: Leitura, disciplinas: Disciplina[], tarefas: Tarefa[]): Preenchimento[] {
  const out: Preenchimento[] = [];
  const atuais = new Map(disciplinas.map((d) => [d.key, d]));
  for (const alvo of layout.disciplinas) {
    const d = atuais.get(alvo.key);
    const qtdCol = numParaCol(colParaNum(alvo.trCol) + 1);
    const acCol = numParaCol(colParaNum(alvo.trCol) + 2);
    const aulas = new Map(d?.aulas.map((a) => [a.n, a]) ?? []);
    for (const base of alvo.aulas) {
      const a = d ? aulas.get(base.n) : base;
      if (!a) continue;
      const de = (campo: 'tr' | 'qtd' | 'acertos'): Alvo => ({ tipo: 'aula', disciplina: alvo.key, n: base.n, campo });
      out.push({ aba: 'MAPA', ref: alvo.trCol + base.row, valor: a.tr ? 'SIM' : null, alvo: de('tr') });
      out.push({ aba: 'MAPA', ref: qtdCol + base.row, valor: a.qtd, alvo: de('qtd') });
      out.push({ aba: 'MAPA', ref: acCol + base.row, valor: a.acertos, alvo: de('acertos') });
    }
  }
  const atuaisT = new Map(tarefas.map((t) => [t.key, t]));
  for (const base of layout.tarefas) {
    const t = atuaisT.get(base.key);
    if (!t) continue;
    const de = (campo: 'data' | 'chEfetivaMin' | 'questoes' | 'acertos'): Alvo => ({ tipo: 'tarefa', key: t.key, campo });
    out.push({ aba: 'CICLO', ref: 'B' + base.row, valor: t.data ? dataParaSerial(t.data) : null, alvo: de('data') });
    out.push({ aba: 'CICLO', ref: 'F' + base.row, valor: t.chEfetivaMin !== null ? t.chEfetivaMin / DIA_MIN : null, alvo: de('chEfetivaMin') });
    out.push({ aba: 'CICLO', ref: 'I' + base.row, valor: t.questoes, alvo: de('questoes') });
    out.push({ aba: 'CICLO', ref: 'J' + base.row, valor: t.acertos, alvo: de('acertos') });
  }
  return out;
}

// Escreve o progresso do app na planilha original e devolve o arquivo novo.
// Só toca nas colunas de preenchimento do aluno; o resto fica intacto.
export async function exportarPlanilha(original: ArrayBuffer | Uint8Array, disciplinas: Disciplina[], tarefas: Tarefa[]): Promise<Uint8Array> {
  const p = await abrir(original);
  const abas = { MAPA: acharAba(p, 'MAPA'), CICLO: acharAba(p, 'CICLO') };
  const layout = await lerPlanilha(original);
  for (const x of preenchimentos(layout, disciplinas, tarefas)) {
    escrever(abas[x.aba], x.ref, x.valor);
    // A coluna DATA vem em formato Geral: sem isso o Excel mostraria 46321.
    if (x.alvo.campo === 'data' && x.valor !== null) formatar(p, abas[x.aba], x.ref, FORMATO_DATA);
  }
  return gerar(p);
}

// Lê o que foi digitado numa célula de preenchimento e grava no dado do app.
// Devolve o motivo quando o texto não serve para aquela coluna.
export function lerDigitado(alvo: Alvo, texto: string): { valor: string | number | boolean | null } | { erro: string } {
  const t = texto.trim();
  const inteiro = () => (t === '' ? { valor: null } : /^\d+$/.test(t) ? { valor: Number(t) } : { erro: 'Use um número inteiro.' });
  switch (alvo.campo) {
    case 'data': {
      if (t === '') return { valor: null };
      const m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/.exec(t);
      if (!m) return { erro: 'Use a data como 30/10/2026.' };
      const ano = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : new Date().getFullYear();
      const iso = `${ano}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
      const d = new Date(iso + 'T12:00:00Z');
      return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso ? { erro: 'Essa data não existe.' } : { valor: iso };
    }
    case 'chEfetivaMin': {
      if (t === '') return { valor: null };
      const m = /^(\d+):(\d{1,2})$/.exec(t) ?? /^(\d+)h(\d{1,2})?$/i.exec(t);
      if (m) return { valor: Number(m[1]) * 60 + Number(m[2] ?? 0) };
      return /^\d+$/.test(t) ? { valor: Number(t) } : { erro: 'Use horas como 1:30.' };
    }
    case 'tr':
      if (t === '') return { valor: false };
      return /^(sim|s|x)$/i.test(t) ? { valor: true } : { erro: 'Escreva SIM ou deixe vazio.' };
    default:
      return inteiro();
  }
}

export function gravarDigitado(d: { disciplinas: Disciplina[]; tarefas: Tarefa[] }, alvo: Alvo, valor: string | number | boolean | null) {
  if (alvo.tipo === 'tarefa') {
    const t = d.tarefas.find((x) => x.key === alvo.key);
    if (!t) return;
    if (alvo.campo === 'data') t.data = valor as string | null;
    else if (alvo.campo === 'chEfetivaMin') t.chEfetivaMin = valor as number | null;
    else t[alvo.campo] = valor as number | null;
    // Data ou tempo digitados na planilha valem mais que os trechos guardados.
    if (alvo.campo === 'data' || alvo.campo === 'chEfetivaMin') t.estudos = null;
    // Como na leitura da planilha: qualquer coisa preenchida conta como feita.
    t.feita = t.data !== null || t.chEfetivaMin !== null || t.questoes !== null;
    return;
  }
  const a = d.disciplinas.find((x) => x.key === alvo.disciplina)?.aulas.find((x) => x.n === alvo.n);
  if (!a) return;
  if (alvo.campo === 'tr') a.tr = valor === true;
  else a[alvo.campo] = valor as number | null;
}
