import type { Dados, Disciplina, Estudo, Intervalo, Parte, Sessao, Tarefa } from './model';
import { normalizar } from './model';
import type { Leitura } from '../xlsx/planilha';

// ---------- datas ----------

export function hoje(): string {
  return isoLocal(new Date());
}

export function isoLocal(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function deIso(iso: string): Date {
  const [a, m, d] = iso.split('-').map(Number);
  return new Date(a, m - 1, d);
}

export function somarDias(iso: string, n: number): string {
  const d = deIso(iso);
  d.setDate(d.getDate() + n);
  return isoLocal(d);
}

export function segundaDaSemana(iso: string): string {
  const d = deIso(iso);
  const dow = (d.getDay() + 6) % 7; // 0 = segunda
  return somarDias(iso, -dow);
}

export function domingoDaSemana(iso: string): string {
  return somarDias(iso, -deIso(iso).getDay());
}

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

export function diaCurto(iso: string): string {
  return DIAS[deIso(iso).getDay()];
}

export function dataCurta(iso: string): string {
  const d = deIso(iso);
  return `${d.getDate()} ${MESES[d.getMonth()]}`;
}

// ---------- horas ----------

export function fmtMin(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return `${h}h${String(m).padStart(2, '0')}`;
}

export function fmtRelogio(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  const p = (n: number) => String(n).padStart(2, '0');
  return `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`;
}

// "1h45", "1:45", "105", "1h" -> minutos
export function lerMin(s: string): number | null {
  const t = s.trim().toLowerCase().replace(/\s/g, '');
  if (!t) return null;
  let m = /^(\d+)h(\d{1,2})?m?(in)?$/.exec(t);
  if (m) return Number(m[1]) * 60 + Number(m[2] ?? 0);
  m = /^(\d+):(\d{1,2})$/.exec(t);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  m = /^(\d+)(m|min)?$/.exec(t);
  if (m) return Number(m[1]);
  return null;
}

export function pct(acertos: number, total: number): number {
  return total > 0 ? Math.round((acertos / total) * 100) : 0;
}

// ---------- tarefas ----------

export function rotulo(t: Tarefa): string {
  if (t.mentoria) return `M-${t.num}`;
  return t.num === null ? 'EXTRA' : `T-${t.num}`;
}

export function ordenadas(d: Dados): Tarefa[] {
  return [...d.tarefas].sort((a, b) => {
    const semanaA = a.mentoria?.semana ?? '';
    const semanaB = b.mentoria?.semana ?? '';
    return semanaA.localeCompare(semanaB) || a.trilha - b.trilha || a.row - b.row;
  });
}

export function arquivada(d: Dados, t: Tarefa): boolean {
  return !!d.preEditalEncerrado && !t.mentoria && !t.feita;
}

export function pendente(d: Dados, t: Tarefa): boolean {
  return !t.feita && !arquivada(d, t);
}

export function pendentes(d: Dados): Tarefa[] {
  return ordenadas(d).filter((t) => pendente(d, t));
}

export function chaveTrilha(t: Tarefa): string {
  return t.mentoria ? `mentoria:${t.mentoria.semana}` : `pre-edital:${t.trilha}`;
}

export function rotuloTrilha(t: Tarefa): string {
  if (!t.mentoria) return `Trilha ${t.trilha}`;
  const inicio = t.mentoria.semana;
  return `${dataCurta(inicio)} a ${dataCurta(somarDias(inicio, 6))}`;
}

export function gruposDeTrilha(tarefas: Tarefa[]): Map<string, Tarefa[]> {
  const grupos = new Map<string, Tarefa[]>();
  for (const t of tarefas) {
    const chave = chaveTrilha(t);
    const grupo = grupos.get(chave);
    if (grupo) grupo.push(t);
    else grupos.set(chave, [t]);
  }
  return grupos;
}

export function tarefa(d: Dados, key: string): Tarefa | undefined {
  return d.tarefas.find((t) => t.key === key);
}

// A disciplina da aba MAPA que corresponde à disciplina de uma tarefa do CICLO
// ("CONTABILIDADE GERAL" -> "CONTABILIDADE GERAL E AVANÇADA").
export function disciplinaDaTarefa(d: Dados, t: Tarefa): Disciplina | undefined {
  const n = normalizar(t.disciplina);
  let melhor: Disciplina | undefined;
  for (const disc of d.disciplinas) {
    if (disc.key === n) return disc;
    if (disc.key.startsWith(n) || n.startsWith(disc.key)) {
      if (!melhor || disc.key.length > melhor.key.length) melhor = disc;
    }
  }
  return melhor;
}

export function nomeDisciplina(d: Dados, t: Tarefa): string {
  if (normalizar(t.disciplina) === 'LIMPE OS ERROS') return 'Limpe os erros';
  return disciplinaDaTarefa(d, t)?.nome ?? t.disciplina.charAt(0) + t.disciplina.slice(1).toLowerCase();
}

export function ehRevisao(t: Tarefa): boolean {
  if (t.mentoria) return t.mentoria.tipo === 'revisao';
  return /revis/i.test(t.descricao);
}

// "Estudo/Revisão do Capítulo…" é teoria e revisão na mesma tarefa; o EXTRA
// (limpe os erros) é revisão das questões erradas da trilha.
export type Tipo = 'teoria' | 'revisao' | 'misto' | 'resumo' | 'exercicio';

export const NOME_TIPO: Record<Tipo, string> = {
  teoria: 'teoria', revisao: 'revisão', misto: 'estudo + revisão', resumo: 'resumo/mapa mental', exercicio: 'exercício',
};

export function nomeTipo(t: Tarefa): string {
  if (t.num === null) return 'revisão dos erros';
  return t.mentoria?.tipo === 'estudo' ? 'estudo' : NOME_TIPO[tipoTarefa(t)];
}

export function tipoTarefa(t: Tarefa): Tipo {
  if (t.mentoria) return t.mentoria.tipo === 'estudo' ? 'teoria' : t.mentoria.tipo;
  if (t.num === null) return 'revisao';
  if (/^\s*estudo\s*\/\s*revis/i.test(t.descricao)) return 'misto';
  return ehRevisao(t) ? 'revisao' : 'teoria';
}

// A teoria que uma revisão revisa: a última tarefa da mesma disciplina, antes
// dela no ciclo, que não seja revisão. `todas` vem de ordenadas().
export function teoriaRevisada(todas: Tarefa[], t: Tarefa): Tarefa | null {
  if (t.num === null || tipoTarefa(t) !== 'revisao') return null;
  const disc = normalizar(t.disciplina);
  const assunto = t.mentoria ? normalizar(t.descricao) : null;
  for (let i = todas.indexOf(t) - 1; i >= 0; i--) {
    const x = todas[i];
    if (!!x.mentoria !== !!t.mentoria || normalizar(x.disciplina) !== disc) continue;
    if (t.mentoria) {
      if (x.mentoria?.tipo === 'estudo' && normalizar(x.descricao) === assunto) return x;
    } else if (tipoTarefa(x) !== 'revisao') return x;
  }
  return null;
}

export function revisoesDe(todas: Tarefa[], t: Tarefa): Tarefa[] {
  if (t.mentoria ? t.mentoria.tipo !== 'estudo' : tipoTarefa(t) === 'revisao') return [];
  return todas.filter((x) => teoriaRevisada(todas, x) === t);
}

export function proximaAula(disc: Disciplina): number | null {
  return disc.aulas.find((a) => !a.tr)?.n ?? null;
}

// Plano da semana: só o que você decidiu. A tarefa feita fica no dia em que
// foi feita; a pendente fica no dia em que você a colocou. Nada é distribuído
// sozinho: o que não tem dia fica em "A planejar".
export function plano(d: Dados, desde: string, ate: string): Map<string, TarefaNoDia[]> {
  const dias = new Map<string, TarefaNoDia[]>();
  for (let x = desde; x <= ate; x = somarDias(x, 1)) dias.set(x, []);
  for (const t of ordenadas(d)) {
    // O que você estudou fica no dia e na hora em que estudou, mesmo que a tarefa não esteja concluída.
    const es = estudosDe(t);
    es.forEach((e, i) => dias.get(e.dia)?.push({ ...t, feita: true, data: e.dia, hora: e.hora, chEfetivaMin: t.estudos?.length ? e.min : t.chEfetivaMin, trecho: { i, n: es.length, parcial: !t.feita } }));
    if (!pendente(d, t)) continue;
    // O que falta fica onde você planejou.
    const ps = pedacos(t);
    if (ps.length > 1) for (const p of pedacosNoDia(t, ps as Parte[])) dias.get(p.plano!)?.push(p);
    else if (ps.length === 1) dias.get(ps[0].dia)?.push({ ...t, plano: ps[0].dia, hora: ps[0].hora, chMin: ps[0].min });
  }
  // Dentro do dia: primeiro as que têm horário, pela hora; depois as outras, na ordem da trilha.
  for (const ts of dias.values()) {
    const ordem = new Map(ts.map((t, i) => [t, i]));
    ts.sort((a, b) => {
      const ha = a.hora ? minDe(a.hora) : Infinity;
      const hb = b.hora ? minDe(b.hora) : Infinity;
      return ha - hb || ordem.get(a)! - ordem.get(b)!;
    });
  }
  return dias;
}

// ---------- tarefa dividida ----------

// Uma tarefa como aparece num dia: se foi dividida, cada pedaço vira uma
// entrada com o dia, a hora e os minutos daquele pedaço. Cada trecho em que
// você estudou também vira uma entrada (feita, com os minutos do trecho);
// `parcial` quando a tarefa ainda não foi concluída.
export type TarefaNoDia = Tarefa & { parte?: { i: number; n: number }; trecho?: { i: number; n: number; parcial: boolean } };

export function pedacosNoDia(t: Tarefa, partes: Parte[]): TarefaNoDia[] {
  if (partes.length < 2) return [{ ...t, plano: partes[0]?.dia ?? null, hora: partes[0]?.hora ?? null }];
  return partes.map((p, i) => ({ ...t, plano: p.dia, hora: p.hora, chMin: p.min, parte: { i, n: partes.length } }));
}

// Chave única do bloco na tela (uma tarefa dividida tem vários).
export function chaveBloco(t: TarefaNoDia): string {
  return t.trecho ? `${t.key}@${t.trecho.i}` : t.parte ? `${t.key}#${t.parte.i}` : t.key;
}

// Onde cada pedaço pendente está: [dia, hora, minutos]. O que você já
// estudou sai dos primeiros pedaços.
function pedacos(t: Tarefa): { dia: string; hora: string | null; min: number }[] {
  if (t.feita || !t.plano) return [];
  const base = t.partes?.length ? t.partes : [{ dia: t.plano, hora: t.hora ?? null, min: t.chMin }];
  let feito = estudadoMin(t);
  if (!feito) return base;
  const out: { dia: string; hora: string | null; min: number }[] = [];
  for (const p of base) {
    const corta = Math.min(feito, p.min);
    feito -= corta;
    if (p.min > corta) out.push({ ...p, min: p.min - corta });
  }
  return out.length ? out : [{ ...base[base.length - 1], min: restanteMin(t) }];
}

// ---------- estudo real ----------

// Quando você estudou a tarefa. Registro antigo (só data e tempo) vira um trecho sem hora.
export function estudosDe(t: Tarefa): Estudo[] {
  if (t.estudos?.length) return t.estudos;
  if (t.feita && t.data) return [{ dia: t.data, hora: null, min: t.chEfetivaMin ?? 0 }];
  return [];
}

export function estudadoMin(t: Tarefa): number {
  return estudosDe(t).reduce((s, e) => s + e.min, 0);
}

// O que falta de uma tarefa que você já começou (nunca menos que um pedaço).
export function restanteMin(t: Tarefa): number {
  const e = estudadoMin(t);
  return e ? Math.max(MIN_PEDACO, t.chMin - e) : t.chMin;
}

export function ordenarEstudos(es: Estudo[]): Estudo[] {
  return [...es].sort((a, b) => (a.dia < b.dia ? -1 : a.dia > b.dia ? 1 : (a.hora ? minDe(a.hora) : -1) - (b.hora ? minDe(b.hora) : -1)));
}

// Minutos estudados em cada dia, somando todas as tarefas (concluídas ou não).
export function minutosPorDia(d: Dados): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of d.tarefas) for (const e of estudosDe(t)) m.set(e.dia, (m.get(e.dia) ?? 0) + e.min);
  return m;
}

// Pausas curtas (até 5 min) não quebram o trecho.
const EMENDA_MS = 5 * 60_000;

// Os trechos em que o cronômetro rodou, como estudo: um por período
// contínuo, partido à meia-noite. Tempo de uma sessão antiga, de antes de
// guardar os trechos, entra sem hora no dia de hoje.
export function estudosDaSessao(s: Sessao, agora = Date.now()): Estudo[] {
  const brutos = [...(s.trechos ?? [])];
  if (s.rodandoDesde) brutos.push({ ini: s.rodandoDesde, fim: agora });
  brutos.sort((a, b) => a.ini - b.ini);
  const juntos: { ini: number; fim: number; ms: number }[] = [];
  for (const b of brutos) {
    if (b.fim <= b.ini) continue;
    // Partido à meia-noite.
    for (let ini = b.ini; ini < b.fim; ) {
      const meia = new Date(ini);
      meia.setHours(24, 0, 0, 0);
      const fim = Math.min(b.fim, meia.getTime());
      const u = juntos[juntos.length - 1];
      if (u && ini - u.fim <= EMENDA_MS && isoLocal(new Date(u.ini)) === isoLocal(new Date(ini))) {
        u.fim = fim;
        u.ms += fim - ini;
      } else juntos.push({ ini, fim, ms: fim - ini });
      ini = fim;
    }
  }
  const out: Estudo[] = [];
  for (const j of juntos) {
    const min = Math.round(j.ms / 60_000);
    if (min < 1) continue;
    const d = new Date(j.ini);
    out.push({ dia: isoLocal(d), hora: hhmm(d.getHours() * 60 + d.getMinutes()), min });
  }
  const contado = brutos.reduce((x, b) => x + Math.max(0, b.fim - b.ini), 0) - (s.rodandoDesde ? agora - s.rodandoDesde : 0);
  const semHora = Math.round((s.acumuladoMs - contado) / 60_000);
  if (semHora >= 1) out.unshift({ dia: isoLocal(new Date(agora)), hora: null, min: semHora });
  return ordenarEstudos(out);
}

// Grava o que a sessão marcou como estudo da tarefa, sem concluir nem
// desconcluir. Usado ao trocar de tarefa no meio de uma sessão.
export function guardarSessao(d: Dados, agora = Date.now()) {
  const s = d.sessao;
  if (!s) return;
  const t = d.tarefas.find((x) => x.key === s.tarefaKey);
  if (t) {
    const novos = estudosDaSessao(s, agora);
    if (novos.length) {
      t.estudos = ordenarEstudos([...estudosDe(t), ...novos]);
      if (t.feita) {
        t.chEfetivaMin = estudadoMin(t);
        t.data = t.estudos[t.estudos.length - 1].dia;
      }
    }
  }
  d.sessao = null;
}

// Último dia em que a tarefa pendente tem estudo.
export function ultimoDiaDe(d: Dados, t: Tarefa): string | null {
  if (!pendente(d, t)) return null;
  const ps = pedacos(t);
  return ps.length ? ps[ps.length - 1].dia : null;
}

export interface Posicao {
  key: string;
  plano: string | null;
  hora: string | null;
  partes: Parte[] | null;
}

export function posicao(t: Tarefa): Posicao {
  return { key: t.key, plano: t.plano ?? null, hora: t.hora ?? null, partes: t.partes ?? null };
}

// Grava onde a tarefa fica (null = sem dia). Mover à mão junta os pedaços num bloco só.
export function colocar(t: Tarefa, c: { dia: string; hora: string | null; partes?: Parte[] } | null) {
  if (!c) Object.assign(t, { plano: null, hora: null, partes: null });
  else Object.assign(t, { plano: c.dia, hora: c.hora, partes: c.partes && c.partes.length > 1 ? c.partes : null });
}

export function restaurar(t: Tarefa, a: Posicao) {
  Object.assign(t, { plano: a.plano, hora: a.hora, partes: a.partes });
}

// ---------- agenda ----------

export const DIAS_SEMANA = ['Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado', 'Domingo'];

export function minDe(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + (m || 0);
}

export function hhmm(min: number): string {
  return `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
}

export function diaDaSemana(iso: string): number {
  return (deIso(iso).getDay() + 6) % 7; // 0 = segunda
}

export function ehFolga(d: Dados, iso: string): boolean {
  return (d.folgas ?? []).includes(iso);
}

export function intervalosDoDia(d: Dados, iso: string): Intervalo[] {
  if (ehFolga(d, iso)) return [];
  return [...(d.agenda?.[diaDaSemana(iso)] ?? [])].filter((i) => minDe(i.fim) > minDe(i.inicio)).sort((a, b) => minDe(a.inicio) - minDe(b.inicio));
}

export function minutosDisponiveis(d: Dados, iso: string): number {
  return intervalosDoDia(d, iso).reduce((s, i) => s + minDe(i.fim) - minDe(i.inicio), 0);
}

export function temAgenda(d: Dados): boolean {
  return (d.agenda ?? []).some((dia) => dia.some((i) => minDe(i.fim) > minDe(i.inicio)));
}

interface Vao {
  ini: number;
  fim: number;
}

// Tira um trecho [a, b) dos vãos livres.
function ocupar(vaos: Vao[], a: number, b: number): Vao[] {
  const out: Vao[] = [];
  for (const v of vaos) {
    if (b <= v.ini || a >= v.fim) out.push(v);
    else {
      if (a > v.ini) out.push({ ini: v.ini, fim: a });
      if (b < v.fim) out.push({ ini: b, fim: v.fim });
    }
  }
  return out;
}

export interface Colocada {
  key: string;
  dia: string; // do primeiro pedaço
  hora: string;
  partes: Parte[]; // um só quando a tarefa coube inteira
}

export interface Encaixe {
  colocadas: Colocada[];
  semEspaco: string[];
}

// Pedaço mínimo: uma sobra menor que isso na janela fica livre.
export const MIN_PEDACO = 15;

// Encaixa as tarefas pedidas, na ordem dada, nos horários livres da agenda a
// partir de `desde`. Quando a janela acaba no meio de uma tarefa, ela é
// dividida e continua no próximo horário livre (no mesmo dia ou nos
// seguintes). Não mexe em nenhuma tarefa que já tem dia: os horários delas
// contam como ocupados. Hoje, só depois de `agoraMin`.
export function encaixar(d: Dados, keys: string[], desde: string, agoraMin: number | null = null, h = hoje()): Encaixe {
  const res: Encaixe = { colocadas: [], semEspaco: [] };
  const fila = keys.map((k) => tarefa(d, k)).filter((t): t is Tarefa => !!t && pendente(d, t));
  if (!fila.length) return res;
  if (!temAgenda(d)) {
    res.semEspaco = fila.map((t) => t.key);
    return res;
  }
  const naFila = new Set(keys);

  let i = 0;
  let partes: Parte[] = [];
  let resta = restanteMin(fila[0]);
  const fechar = () => {
    res.colocadas.push({ key: fila[i].key, dia: partes[0].dia, hora: partes[0].hora, partes });
    i++;
    partes = [];
    resta = fila[i] ? restanteMin(fila[i]) : 0;
  };
  for (let dia = desde < h ? h : desde, n = 0; i < fila.length && n < 730; dia = somarDias(dia, 1), n++) {
    let vaos: Vao[] = intervalosDoDia(d, dia).map((x) => ({ ini: minDe(x.inicio), fim: minDe(x.fim) }));
    if (!vaos.length) continue;
    if (dia === h && agoraMin !== null) vaos = ocupar(vaos, 0, agoraMin);
    // O que você já colocou neste dia ocupa o horário dele (ou, sem horário, o começo do dia).
    const doDia = d.tarefas.filter((t) => !naFila.has(t.key) && pendente(d, t)).flatMap((t) => pedacos(t).filter((p) => p.dia === dia));
    for (const p of doDia.filter((x) => x.hora)) vaos = ocupar(vaos, minDe(p.hora!), minDe(p.hora!) + p.min);
    for (const p of doDia.filter((x) => !x.hora)) {
      let sobra = p.min;
      while (sobra > 0 && vaos.length) {
        const v = vaos[0];
        const usa = Math.min(sobra, v.fim - v.ini);
        vaos = ocupar(vaos, v.ini, v.ini + usa);
        sobra -= usa;
      }
    }
    // A ordem da trilha vale: cada vão é preenchido de ponta a ponta, e a
    // tarefa que não cabe inteira continua no vão seguinte.
    for (const v of vaos) {
      let ini = v.ini;
      while (i < fila.length) {
        if (resta <= 0) {
          if (!partes.length) partes.push({ dia, hora: hhmm(ini), min: 0 });
          fechar();
          continue;
        }
        const livre = v.fim - ini;
        if (livre < Math.min(MIN_PEDACO, resta)) break;
        const usa = Math.min(resta, livre);
        const ult = partes[partes.length - 1];
        if (ult && ult.dia === dia && minDe(ult.hora) + ult.min === ini) ult.min += usa;
        else partes.push({ dia, hora: hhmm(ini), min: usa });
        ini += usa;
        resta -= usa;
        if (resta <= 0) fechar();
      }
    }
  }
  res.semEspaco.push(...fila.slice(i).map((t) => t.key));
  return res;
}

// O que o replanejamento mexe: só tarefas pendentes que já têm dia a partir de
// `desde` (e, se pedir, as atrasadas). Concluídas nunca entram. A ordem é a do
// seu plano atual (dia, hora, trilha), não a da trilha: o que você arrumou
// à mão continua na mesma sequência.
export function aReplanejar(d: Dados, desde: string, comAtrasadas: boolean, h = hoje()): Tarefa[] {
  const ordem = new Map(ordenadas(d).map((t, i) => [t.key, i]));
  return d.tarefas
    .filter((t) => pendente(d, t) && t.plano && (t.plano >= desde || (comAtrasadas && t.plano < h)))
    .sort((a, b) => (a.plano! < b.plano! ? -1 : a.plano! > b.plano! ? 1 : 0)
      || (a.hora ? minDe(a.hora) : Infinity) - (b.hora ? minDe(b.hora) : Infinity)
      || ordem.get(a.key)! - ordem.get(b.key)!);
}

export interface Replano extends Encaixe {
  antes: Posicao[];
}

// Reorganiza as tarefas planejadas nos horários atuais da agenda, a partir de
// `desde`. Concluídas, atrasadas (se não pedir) e o que está antes de `desde`
// ficam onde estão. Guarda o "antes" para desfazer.
export function replanejar(d: Dados, desde: string, comAtrasadas: boolean, agoraMin: number | null = null, h = hoje()): Replano {
  const alvo = aReplanejar(d, desde, comAtrasadas, h);
  const r = encaixar(d, alvo.map((t) => t.key), desde, agoraMin, h);
  return { ...r, antes: alvo.map(posicao) };
}

export function aPlanejar(d: Dados): Tarefa[] {
  return pendentes(d).filter((t) => !t.plano);
}

export function atrasada(d: Dados, t: Tarefa, h = hoje()): boolean {
  return pendente(d, t) && !!t.plano && t.plano < h;
}

export function planoDeHoje(d: Dados): TarefaNoDia[] {
  const h = hoje();
  return plano(d, h, h).get(h) ?? [];
}

// ---------- mapa ----------

export function contagemMapa(d: Dados) {
  let feitas = 0;
  let total = 0;
  for (const disc of d.disciplinas) {
    total += disc.aulas.length;
    feitas += disc.aulas.filter((a) => a.tr).length;
  }
  return { feitas, total };
}

// ---------- importação ----------

// Junta uma planilha lida com os dados que já existem: o que o aluno já
// registrou no app vence; o que é novo na planilha entra.
export function juntar(atual: Dados | null, lida: Leitura): Dados {
  const base: Dados = atual ?? {
    versao: 1,
    atualizadoEm: new Date().toISOString(),
    minutosPorDia: 270,
    disciplinas: [],
    tarefas: [],
    sessao: null,
    notas: [],
  };
  const discAtuais = new Map(base.disciplinas.map((x) => [x.key, x]));
  const disciplinas = lida.disciplinas.map((nova) => {
    const velha = discAtuais.get(nova.key);
    if (!velha) return nova;
    const aulasVelhas = new Map(velha.aulas.map((a) => [a.n, a]));
    return { ...nova, aulas: nova.aulas.map((a) => ({ ...(aulasVelhas.get(a.n) ?? a), row: a.row })) };
  });
  const tarefasAtuais = new Map(base.tarefas.map((t) => [t.key, t]));
  const tarefas = lida.tarefas.map((nova) => {
    const velha = tarefasAtuais.get(nova.key);
    return velha ? { ...nova, feita: velha.feita, data: velha.data, chEfetivaMin: velha.chEfetivaMin, questoes: velha.questoes, acertos: velha.acertos, plano: velha.plano ?? null, hora: velha.hora ?? null, partes: velha.partes ?? null, estudos: velha.estudos ?? null } : nova;
  });
  // Tarefas que só existem no app (planilha antiga) continuam.
  for (const t of base.tarefas) if (!tarefas.some((x) => x.key === t.key)) tarefas.push(t);
  return { ...base, disciplinas, tarefas };
}

export function trilhasNovas(atual: Dados | null, lida: Leitura): number[] {
  const tem = new Set(atual?.tarefas.filter((t) => !t.mentoria).map((t) => t.trilha) ?? []);
  return [...new Set(lida.tarefas.map((t) => t.trilha))].filter((n) => !tem.has(n)).sort((a, b) => a - b);
}

// ---------- semana: horário e simulação ----------

export interface NoHorario {
  t: TarefaNoDia;
  ini: number; // minutos do dia
  fim: number;
}

// Onde cada tarefa do dia aparece na grade de horário: quem tem hora fica nela;
// quem não tem (feitas e as soltas no dia) entra no primeiro vão livre a partir
// do começo da agenda, na ordem do plano.
export function horarios(d: Dados, dia: string, ts: TarefaNoDia[]): NoHorario[] {
  const dur = (t: Tarefa) => (t.feita ? t.chEfetivaMin ?? t.chMin : t.chMin);
  const res: NoHorario[] = [];
  for (const t of ts) if (t.hora) res.push({ t, ini: minDe(t.hora), fim: minDe(t.hora) + dur(t) });
  const jan = intervalosDoDia(d, dia);
  let cursor = jan.length ? minDe(jan[0].inicio) : 8 * 60;
  for (const t of ts) {
    if (t.hora) continue;
    for (let mudou = true; mudou; ) {
      mudou = false;
      for (const o of res) if (cursor < o.fim && cursor + dur(t) > o.ini) { cursor = o.fim; mudou = true; }
    }
    res.push({ t, ini: cursor, fim: cursor + dur(t) });
    cursor += dur(t);
  }
  return res.sort((a, b) => a.ini - b.ini);
}

export interface Simulacao extends Replano {
  folgas: string[];
  fimAntes: string | null;
  fimDepois: string | null;
}

// "E se eu não estudar nesses dias?": replaneja numa cópia, sem tocar nos dados.
export function simularFolgas(d: Dados, dias: string[], agoraMin: number | null = null, h = hoje()): Simulacao | null {
  const novas = dias.filter((x) => x >= h && !ehFolga(d, x)).sort();
  if (!novas.length) return null;
  const copia: Dados = { ...d, folgas: [...(d.folgas ?? []), ...novas] };
  const desde = novas[0];
  const r = replanejar(copia, desde, false, desde <= h ? agoraMin : null, h);
  const fim = (xs: (string | null)[]) => xs.reduce<string | null>((m, x) => (x && (!m || x > m) ? x : m), null);
  return { ...r, folgas: novas, fimAntes: fim(r.antes.map((a) => a.partes?.[a.partes.length - 1].dia ?? a.plano)), fimDepois: fim(r.colocadas.map((c) => c.partes[c.partes.length - 1].dia)) };
}
