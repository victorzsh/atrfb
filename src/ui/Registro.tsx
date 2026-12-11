import { useRef, useState } from 'react';
import { useDados, useLoja } from '../data/store';
import type { Estudo } from '../data/model';
import {
  arquivada, dataCurta, diaCurto, disciplinaDaTarefa, ehRevisao, estudosDaSessao, estudosDe, fmtMin, hhmm, hoje, lerMin, minDe, nomeDisciplina, nomeTipo, ordenarEstudos, pct,
  pendente, planoDeHoje, proximaAula, restanteMin, rotulo, tarefa,
} from '../data/logica';
import { comecar } from './Agora';
import { Shell } from './Shell';
import { ir, link } from './rota';

// Um trecho de estudo na tela: início e fim são opcionais; sem eles vale o tempo.
interface Linha {
  id: number;
  dia: string;
  ini: string;
  fim: string;
  dur: string;
}

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

function linhaDe(e: Estudo, id: number): Linha {
  return { id, dia: e.dia, ini: e.hora ?? '', fim: e.hora ? hhmm(Math.min(minDe(e.hora) + e.min, 24 * 60 - 1)) : '', dur: fmtMin(e.min) };
}

function minutosDa(l: Linha): number | null {
  if (HORA.test(l.ini) && HORA.test(l.fim)) {
    const m = minDe(l.fim) - minDe(l.ini);
    return m > 0 ? m : null;
  }
  const m = lerMin(l.dur);
  return m !== null && m > 0 ? m : null;
}

export function Registro({ tarefaKey }: { tarefaKey: string }) {
  const d = useDados();
  const { alterar, desbloquear } = useLoja();
  const t = tarefa(d, tarefaKey);
  const daSessao = d.sessao?.tarefaKey === tarefaKey;
  const disc = t ? disciplinaDaTarefa(d, t) : undefined;
  const proxId = useRef(0);

  // O que já estava registrado + o que o cronômetro marcou nesta sessão. Sem
  // cronômetro, numa tarefa ainda não concluída, entra um trecho de hoje.
  const [linhas, setLinhas] = useState<Linha[]>(() => {
    if (!t) return [];
    const es = [...estudosDe(t), ...(daSessao ? estudosDaSessao(d.sessao!) : [])];
    if (!t.feita && !daSessao) es.push({ dia: hoje(), hora: null, min: restanteMin(t) });
    return ordenarEstudos(es).map((e) => linhaDe(e, proxId.current++));
  });
  const [q, setQ] = useState(t?.questoes ?? 0);
  const [a, setA] = useState(t?.acertos ?? 0);
  const proxAula = disc ? proximaAula(disc) : null;
  const [marcar, setMarcar] = useState(!!t && !t.mentoria && !t.feita && ehRevisao(t) && proxAula !== null);
  const [aula, setAula] = useState<number | null>(proxAula ?? disc?.aulas[0]?.n ?? null);

  if (!t) {
    return (
      <Shell secao="agora" noite>
        <div className="miolo"><p>Tarefa não encontrada. <a href={link('')}>Voltar</a></p></div>
      </Shell>
    );
  }
  if (arquivada(d, t)) {
    return (
      <Shell secao="ciclo">
        <div className="miolo"><p>— Não farei · <a href={link('ciclo/' + t.key)}>Ver tarefa no histórico</a></p></div>
      </Shell>
    );
  }

  const mins = linhas.map(minutosDa);
  const valido = linhas.length > 0 && mins.every((m) => m !== null) && linhas.every((l) => !!l.dia);
  const minutos = valido ? mins.reduce<number>((s, m) => s + (m ?? 0), 0) : null;
  const estudos = (): Estudo[] => ordenarEstudos(linhas.map((l, i) => ({ dia: l.dia, hora: HORA.test(l.ini) ? l.ini : null, min: mins[i]! })));
  const p = pct(a, q);
  const proposta = t.chMin;
  // A próxima só se você a planejou para hoje.
  const seguinte = planoDeHoje(d).find((x) => !x.feita && x.key !== t.key);
  const continuarHoje = !!seguinte;

  const mudar = (id: number, campo: 'dia' | 'ini' | 'fim' | 'dur', v: string) =>
    setLinhas((ls) => ls.map((l) => {
      if (l.id !== id) return l;
      const n = { ...l, [campo]: v };
      // Início e fim mandam no tempo; o tempo, com início, empurra o fim.
      if ((campo === 'ini' || campo === 'fim') && HORA.test(n.ini) && HORA.test(n.fim) && minDe(n.fim) > minDe(n.ini)) n.dur = fmtMin(minDe(n.fim) - minDe(n.ini));
      else if (campo === 'ini' && HORA.test(n.ini) && !n.fim && lerMin(n.dur)) n.fim = hhmm(Math.min(minDe(n.ini) + lerMin(n.dur)!, 24 * 60 - 1));
      else if (campo === 'dur' && HORA.test(n.ini) && lerMin(v)) n.fim = hhmm(Math.min(minDe(n.ini) + lerMin(v)!, 24 * 60 - 1));
      return n;
    }));
  const adicionar = () => setLinhas((ls) => [...ls, { id: proxId.current++, dia: hoje(), ini: '', fim: '', dur: fmtMin(t.feita ? 30 : Math.max(15, t.chMin - (minutos ?? 0))) }]);
  const remover = (id: number) => setLinhas((ls) => ls.filter((l) => l.id !== id));

  // Guarda os trechos sem concluir: a tarefa continua pendente e o que falta diminui.
  const guardar = async () => {
    if (minutos === null) return;
    if (!(await desbloquear('Para salvar o registro.'))) return;
    const es = estudos();
    alterar(`${rotulo(t)}: ${fmtMin(minutos)} estudadas, sem concluir`, (x) => {
      const tt = tarefa(x, t.key);
      if (!tt || arquivada(x, tt)) return;
      tt.estudos = es;
      if (x.sessao?.tarefaKey === t.key) x.sessao = null;
    });
    ir(daSessao ? '' : 'ciclo/' + t.key);
  };

  const salvar = async (depois: 'seguir' | 'parar') => {
    if (minutos === null) return;
    if (!(await desbloquear('Para salvar o registro.'))) return;
    const resumo = q > 0 ? ` · ${q} questões, ${a} acertos` : '';
    const es = estudos();
    const data = es[es.length - 1].dia;
    alterar(`${rotulo(t)} ${t.feita ? 'registro atualizado' : 'concluída'} · ${fmtMin(minutos)}${resumo}`, (x) => {
      const tt = tarefa(x, t.key);
      if (!tt || arquivada(x, tt)) return;
      Object.assign(tt, { feita: true, data, estudos: es, chEfetivaMin: minutos, questoes: q > 0 ? q : null, acertos: q > 0 ? a : null });
      if (x.sessao?.tarefaKey === t.key) x.sessao = null;
      if (marcar && disc && aula !== null) {
        const au = x.disciplinas.find((y) => y.key === disc.key)?.aulas.find((y) => y.n === aula);
        if (au) {
          au.tr = true;
          if (q > 0) {
            au.qtd = (au.qtd ?? 0) + q;
            au.acertos = (au.acertos ?? 0) + a;
          }
        }
      }
      const proxima = seguinte && tarefa(x, seguinte.key);
      if (depois === 'seguir' && proxima && pendente(x, proxima)) x.sessao = { tarefaKey: proxima.key, acumuladoMs: 0, rodandoDesde: Date.now() };
    });
    ir('');
  };

  const desfazer = () =>
    alterar(`${rotulo(t)} marcada como não feita`, (x) => {
      Object.assign(x.tarefas.find((y) => y.key === t.key)!, { feita: false, data: null, chEfetivaMin: null, questoes: null, acertos: null, estudos: null });
    });

  const passo = (set: (n: number) => void, v: number, dv: number, max?: number) => () => set(Math.max(0, Math.min(max ?? Infinity, v + dv)));

  return (
    <Shell secao="agora" noite semTopo>
      <div className="tela-agora">
        <div className="miolo">
          <header style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center' }}>
            <span className="rotulo">{rotulo(t)} · {nomeDisciplina(d, t)} · {t.feita ? 'editar registro' : daSessao ? 'concluída' : 'registrar'}</span>
            <a className="btn btn-texto btn-peq" style={{ marginLeft: 'auto' }} href={link(daSessao ? '' : 'ciclo')}>Voltar</a>
          </header>

          <main style={{ display: 'flex', flexWrap: 'wrap', gap: '48px 96px', alignItems: 'flex-start' }}>
            <div style={{ flex: '1 1 440px', display: 'flex', flexDirection: 'column', gap: 36, maxWidth: 620 }}>
              <h1 style={{ fontSize: 44, lineHeight: 1.05 }}>Como foi?</h1>
              {t.mentoria && <p style={{ margin: 0 }}>{nomeTipo(t)} · {t.descricao}</p>}
              <section aria-label="Quando você estudou" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <span className="rotulo">QUANDO VOCÊ ESTUDOU</span>
                <div className="trechos">
                  <span className="rotulo">dia</span><span className="rotulo">início</span><span className="rotulo">fim</span><span className="rotulo">tempo</span><span />
                  {linhas.map((l, i) => (
                    <div key={l.id} className="trecho" style={{ display: 'contents' }}>
                      <input type="date" className="campo" aria-label={`Dia do trecho ${i + 1}`} value={l.dia} max={hoje()} onChange={(e) => mudar(l.id, 'dia', e.target.value)} aria-invalid={!l.dia} />
                      <input type="time" className="campo" aria-label={`Início do trecho ${i + 1}`} value={l.ini} onChange={(e) => mudar(l.id, 'ini', e.target.value)} />
                      <input type="time" className="campo" aria-label={`Fim do trecho ${i + 1}`} value={l.fim} onChange={(e) => mudar(l.id, 'fim', e.target.value)} aria-invalid={HORA.test(l.ini) && HORA.test(l.fim) && minDe(l.fim) <= minDe(l.ini)} />
                      <input className="campo" aria-label={`Tempo do trecho ${i + 1}`} value={l.dur} onChange={(e) => mudar(l.id, 'dur', e.target.value)} aria-invalid={mins[i] === null} />
                      <button type="button" className="btn btn-texto btn-peq" aria-label={`Tirar o trecho ${i + 1}`} onClick={() => remover(l.id)} disabled={linhas.length === 1}>×</button>
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'baseline', gap: '6px 20px' }}>
                  <button type="button" className="btn btn-linha btn-peq" onClick={adicionar}>+ Outro trecho</button>
                  <span style={{ fontSize: 14, color: 'var(--muted)' }}>
                    {minutos === null
                      ? 'Confira os trechos: início antes do fim, ou o tempo como 1h45, 1:45 ou 105.'
                      : <>Total <b style={{ color: 'var(--ink)', fontWeight: 500 }}>{fmtMin(minutos)}</b> · {minutos > proposta ? `+${minutos - proposta} min da proposta` : minutos < proposta ? `${proposta - minutos} min a menos que a proposta` : 'igual à proposta'}</>}
                  </span>
                </div>
                <span style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.45 }}>
                  Cada trecho aparece na Semana no dia e no horário em que você estudou. Sem início, entra no começo do dia.
                  {linhas.length > 1 && minutos !== null && ` Dias: ${[...new Set(linhas.map((l) => l.dia))].sort().map((x) => `${diaCurto(x)} ${dataCurta(x)}`).join(', ')}.`}
                </span>
              </section>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 32 }}>
                {([['QUESTÕES FEITAS', q, (n: number) => { setQ(n); if (a > n) setA(n); }, undefined], ['ACERTOS', a, setA, q]] as const).map(([nome, v, set, max]) => (
                  <div key={nome} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <span className="rotulo">{nome}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <button type="button" className="passo" aria-label={`Menos ${nome.toLowerCase()}`} onClick={passo(set, v, -1, max)}>−</button>
                      <input
                        className="campo mono"
                        style={{ width: 80, fontSize: 36, height: 52, textAlign: 'center', fontWeight: 300 }}
                        inputMode="numeric"
                        aria-label={nome}
                        value={v}
                        onChange={(e) => set(Math.max(0, Math.min(max ?? Infinity, Number(e.target.value.replace(/\D/g, '')) || 0)))}
                      />
                      <button type="button" className="passo" aria-label={`Mais ${nome.toLowerCase()}`} onClick={passo(set, v, 1, max)}>+</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ flex: '1 1 360px', display: 'flex', flexDirection: 'column', gap: 32, maxWidth: 520 }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span className="relogio grande" style={{ fontSize: 152, color: q > 0 && p >= 70 ? 'var(--mark)' : q > 0 ? 'var(--ink)' : '#3A3833' }}>{q > 0 ? `${p}%` : '—'}</span>
                <span style={{ fontSize: 15, color: 'var(--muted)' }}>{q > 0 ? 'de acerto' : 'sem questões nesta tarefa'}</span>
              </div>
              {disc && (
                <div style={{ borderTop: '1px solid #2E2C28', paddingTop: 24, display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <label style={{ display: 'flex', alignItems: 'flex-start', gap: 12, fontSize: 16, lineHeight: 1.4, cursor: 'pointer' }}>
                    <input type="checkbox" checked={marcar} onChange={(e) => setMarcar(e.target.checked)} style={{ width: 20, height: 20, margin: '2px 0 0', accentColor: 'var(--mark)' }} />
                    <span>
                      Marcar a aula{' '}
                      <select
                        value={aula ?? ''}
                        onChange={(e) => setAula(Number(e.target.value))}
                        style={{ background: 'transparent', border: 0, borderBottom: '1px solid var(--line)', fontFamily: 'var(--mono)' }}
                        aria-label="Aula"
                      >
                        {disc.aulas.map((x) => (
                          <option key={x.n} value={x.n} style={{ color: '#111' }}>{String(x.n).padStart(2, '0')}{x.tr ? ' (já feita)' : ''}</option>
                        ))}
                      </select>{' '}
                      de {disc.nome} como teoria + revisão no Mapa{q > 0 ? ', somando as questões a ela' : ''}
                    </span>
                  </label>
                  <div aria-hidden="true" style={{ display: 'flex', flexWrap: 'wrap', gap: 4, paddingLeft: 32 }}>
                    {disc.aulas.map((x) => (
                      <span key={x.n} style={{ width: 16, height: 16, background: x.tr ? 'var(--done)' : marcar && x.n === aula ? 'var(--mark)' : 'transparent', border: `1px solid ${x.tr ? 'var(--done)' : marcar && x.n === aula ? 'var(--mark)' : '#3A3833'}` }} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          </main>

          <footer style={{ marginTop: 'auto', display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
            {seguinte && continuarHoje && !t.feita ? (
              <>
                <button type="button" className="btn btn-mark" disabled={minutos === null} onClick={() => void salvar('seguir')}>
                  Concluir e seguir para {nomeDisciplina(d, seguinte)}
                </button>
                <button type="button" className="btn btn-linha" disabled={minutos === null} onClick={() => void salvar('parar')}>Concluir e parar por hoje</button>
              </>
            ) : (
              <button type="button" className="btn btn-mark" disabled={minutos === null} onClick={() => void salvar('parar')}>{t.feita ? 'Salvar' : 'Concluir'}</button>
            )}
            {!t.feita && (
              <button type="button" className="btn btn-linha" disabled={minutos === null} onClick={() => void guardar()} title="Guarda o tempo nos dias e horários acima; a tarefa continua pendente.">
                Salvar sem concluir
              </button>
            )}
            {t.feita && !daSessao && <button type="button" className="btn btn-linha" onClick={() => comecar(alterar, t)}>Continuar estudando</button>}
            {t.feita && <button type="button" className="btn btn-texto" onClick={desfazer}>Marcar como não feita</button>}
          </footer>
        </div>
      </div>
    </Shell>
  );
}
