import { useMemo, useState, type CSSProperties } from 'react';
import { desempenhoPorAssunto, medirAnalytics, sessoesNoDia, type JanelaAnalytics } from '../data/analytics';
import { useDados } from '../data/store';
import { contagemMapa, dataCurta, deIso, diaCurto, domingoDaSemana, fmtMin, hhmm, hoje, minDe, nomeDisciplina, nomeTipo, pct, somarDias } from '../data/logica';
import { normalizar, type Dados, type Tarefa } from '../data/model';
import { Shell } from './Shell';
import { link } from './rota';

const JANELAS: [JanelaAnalytics, string][] = [
  ['hoje', 'Hoje'], ['semana', 'Semana'], ['mes', 'Mês'], [4, '4 sem'], [8, '8 sem'], ['tudo', 'Tudo'],
];
const MES_ANO = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' });
const DATA_DIA = new Intl.DateTimeFormat('pt-BR', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });

function dataComAno(dia: string) {
  return `${dataCurta(dia)} ${deIso(dia).getFullYear()}`;
}

function rotuloPeriodo(inicio: string, fim: string, janela: JanelaAnalytics) {
  if (janela === 'mes') return MES_ANO.format(deIso(inicio));
  if (inicio === fim) return dataComAno(inicio);
  const primeiro = deIso(inicio).getFullYear() === deIso(fim).getFullYear() ? dataCurta(inicio) : dataComAno(inicio);
  return `${primeiro} a ${dataComAno(fim)}`;
}

function HistoricoDiario({ dados, inicio, ate, minPorDia }: {
  dados: Dados; inicio: string; ate: string; minPorDia: Map<string, number>;
}) {
  const dias: string[] = [];
  for (let dia = ate; dia >= inicio; dia = somarDias(dia, -1)) dias.push(dia);
  const [dia, setDia] = useState(() => dias.find((data) => minPorDia.has(data)) ?? ate);
  const sessoes = sessoesNoDia(dados, dia);

  return (
    <section className="analytics-diario" aria-labelledby="analytics-diario">
      <header>
        <h2 id="analytics-diario" className="sub">Histórico diário</h2>
        <label className="analytics-dia">
          Dia
          <select className="campo" value={dia} onChange={(e) => setDia(e.target.value)}>
            {dias.map((data) => (
              <option key={data} value={data}>{DATA_DIA.format(deIso(data))} · {fmtMin(minPorDia.get(data) ?? 0)}</option>
            ))}
          </select>
        </label>
      </header>
      <p className="analytics-dia-total" aria-live="polite">
        <strong className="mono">{fmtMin(minPorDia.get(dia) ?? 0)}</strong> de estudo
        <span className="muted"> · {sessoes.length} {sessoes.length === 1 ? 'sessão' : 'sessões'}</span>
      </p>
      {sessoes.length ? (
        <ol className="analytics-sessoes">
          {sessoes.map(({ tarefa, estudo, indice }) => (
            <li key={`${tarefa.key}:${indice}`}>
              <span className="mono muted analytics-sessao-hora">
                {estudo.hora ? `${estudo.hora}–${hhmm(minDe(estudo.hora) + estudo.min)}` : 'Sem horário'}
              </span>
              <div className="analytics-sessao-assunto">
                <a href={link(`ciclo/${tarefa.key}`)}>{nomeDisciplina(dados, tarefa)}</a>
                {tarefa.mentoria && <span className="muted"> · {nomeTipo(tarefa)}</span>}
                {tarefa.descricao && <p>{tarefa.descricao}</p>}
              </div>
              <span className="mono analytics-sessao-duracao">{estudo.min > 0 ? fmtMin(estudo.min) : 'Tempo não informado'}</span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="muted">Nenhuma sessão registrada neste dia.</p>
      )}
    </section>
  );
}

function AcertoPorAssunto({ dados, tarefas }: { dados: Dados; tarefas: Tarefa[] }) {
  const [busca, setBusca] = useState('');
  const [disciplina, setDisciplina] = useState('');
  const assuntos = useMemo(() => desempenhoPorAssunto(dados, tarefas), [dados, tarefas]);
  const disciplinas = useMemo(() => {
    const nomes = new Map<string, string>();
    for (const tarefa of dados.tarefas) {
      if (!tarefa.feita || (tarefa.questoes ?? 0) <= 0) continue;
      const nome = nomeDisciplina(dados, tarefa);
      nomes.set(normalizar(nome), nome);
    }
    return [...nomes].sort(([, a], [, b]) => a.localeCompare(b, 'pt-BR'));
  }, [dados]);
  const selecionada = disciplinas.some(([chave]) => chave === disciplina) ? disciplina : '';
  const consulta = normalizar(busca);
  const daDisciplina = selecionada ? assuntos.filter((assunto) => normalizar(assunto.disciplina) === selecionada) : assuntos;
  const filtrados = daDisciplina.filter((assunto) => normalizar(assunto.nome).includes(consulta));
  const mensagemVazia = daDisciplina.length ? 'Nenhum assunto corresponde ao filtro.'
    : selecionada ? 'Sem questões registradas para esta disciplina no período.' : 'Sem questões registradas neste período.';

  return (
    <section className="analytics-painel" aria-labelledby="analytics-assuntos">
      <header className="analytics-assuntos-cab">
        <h2 id="analytics-assuntos" className="sub">Acerto por assunto</h2>
        <div className="analytics-assuntos-filtros">
          <label className="analytics-dia analytics-assuntos-filtro">
            Disciplina
            <select className="campo campo-largo" value={selecionada} onChange={(e) => setDisciplina(e.target.value)}>
              <option value="">Todas as disciplinas</option>
              {disciplinas.map(([chave, nome]) => <option key={chave} value={chave}>{nome}</option>)}
            </select>
          </label>
          <label className="analytics-dia analytics-assuntos-filtro">
            Filtrar por assunto
            <input type="search" className="campo campo-largo" value={busca} onChange={(e) => setBusca(e.target.value)} />
          </label>
        </div>
      </header>
      {filtrados.length === 0 ? (
        <p className="vazio" role="status">{mensagemVazia}</p>
      ) : (
        <ul className="analytics-assuntos-lista">
          {filtrados.map((assunto) => {
            const p = assunto.questoesComResultado ? pct(assunto.acertos, assunto.questoesComResultado) : null;
            const semResultado = assunto.questoes - assunto.questoesComResultado;
            return (
              <li className="analytics-assunto" key={assunto.chave}>
                <div className="analytics-assunto-nome">
                  <strong>{assunto.nome}</strong>
                  <span className="muted">{assunto.disciplina}</span>
                </div>
                <div className="analytics-progresso" aria-hidden="true">
                  {p !== null && <span style={{ width: `${p}%`, background: p >= 70 ? 'var(--mark)' : 'var(--chart)' }} />}
                </div>
                <div className="analytics-assunto-resultado mono">
                  {p !== null && <strong>{p}%</strong>}
                  {p !== null && <span>{assunto.acertos} {assunto.acertos === 1 ? 'acerto' : 'acertos'}</span>}
                  <span>{assunto.questoes} {assunto.questoes === 1 ? 'questão' : 'questões'}</span>
                  {semResultado > 0 && <span className="muted">{semResultado} sem resultado</span>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function Analytics() {
  const d = useDados();
  const [janela, setJanela] = useState<JanelaAnalytics>(8);
  const [deslocamento, setDeslocamento] = useState(0);
  const h = hoje();
  const { inicio, fim, ate, minPorDia, tarefas, pontos, minTotal, qTotal, aTotal, agruparPorSemana } = medirAnalytics(d, janela, h, deslocamento);
  const maxMin = Math.max(60, ...pontos.map((x) => x.min)) * 1.1;
  const { feitas: aulasFeitas, total: aulasTotal } = contagemMapa(d);
  const navegavel = janela === 'semana' || janela === 'mes';

  const comEstudo = new Set([...minPorDia].filter(([, m]) => m > 0).map(([dia]) => dia));
  let seq = 0;
  for (let x = comEstudo.has(h) ? h : somarDias(h, -1); comEstudo.has(x); x = somarDias(x, -1)) seq++;

  const porDisc = new Map<string, { q: number; a: number }>();
  for (const t of tarefas) {
    if (!t.questoes) continue;
    const nome = nomeDisciplina(d, t);
    const total = porDisc.get(nome) ?? { q: 0, a: 0 };
    total.q += t.questoes;
    total.a += t.acertos ?? 0;
    porDisc.set(nome, total);
  }
  const discs = [...porDisc].map(([nome, v]) => ({ nome, ...v, p: pct(v.a, v.q) })).sort((x, y) => x.p - y.p);

  const comQuestoes = pontos.map((ponto, i) => ({ ...ponto, x: (i + 0.5) / pontos.length })).filter((x) => x.q > 0);
  const y = (p: number) => (1 - p / 100) * 220;
  const gradeGrafico = { '--pontos': pontos.length } as CSSProperties;
  const passoEixo = pontos.length <= 8 ? 1 : Math.ceil(pontos.length / 6);
  const eixo = (
    <div className="eixo" style={gradeGrafico} aria-hidden="true">
      {pontos.map(({ dia }, i) => i % passoEixo === 0
        && <span key={dia} style={{ gridColumn: i + 1 }}>{janela === 'semana' ? diaCurto(dia) : dataCurta(dia)}</span>)}
    </div>
  );
  const pontoAtual = agruparPorSemana ? domingoDaSemana(h) : h;

  const limiteCalor = somarDias(domingoDaSemana(ate), -77);
  const semanasCalor: string[] = [];
  for (let dia = domingoDaSemana(inicio > limiteCalor ? inicio : limiteCalor); dia <= ate; dia = somarDias(dia, 7)) {
    semanasCalor.push(dia);
  }
  const cores = ['transparent', 'var(--mark-1)', 'var(--mark-2)', 'var(--mark)'];

  return (
    <Shell secao="analytics">
      <div className="miolo" style={{ gap: 40 }}>
        <header className="analytics-cab">
          <h1 className="titulo" style={{ fontSize: 44 }}>Analytics</h1>
          <div className="grupo-seg mono analytics-filtros" role="group" aria-label="Período">
            {JANELAS.map(([k, rotulo]) => (
              <button key={k} type="button" className={janela === k ? 'on' : ''} aria-pressed={janela === k}
                onClick={() => { setJanela(k); setDeslocamento(0); }}>{rotulo}</button>
            ))}
          </div>
          <div className="analytics-periodo" role="group" aria-label="Intervalo de datas">
            {navegavel && (
              <button type="button" className="btn btn-linha btn-peq" aria-label={janela === 'semana' ? 'Semana anterior' : 'Mês anterior'}
                onClick={() => setDeslocamento((n) => n - 1)}>←</button>
            )}
            <span aria-live="polite">{rotuloPeriodo(inicio, fim, janela)}</span>
            {navegavel && (
              <button type="button" className="btn btn-linha btn-peq" aria-label={janela === 'semana' ? 'Próxima semana' : 'Próximo mês'}
                disabled={deslocamento === 0} onClick={() => setDeslocamento((n) => Math.min(0, n + 1))}>→</button>
            )}
          </div>
        </header>

        <section className="resumo" aria-label="Resumo">
          <div><strong>{fmtMin(minTotal).replace(/h00$/, 'h')}</strong><span>{janela === 'hoje' ? 'estudadas hoje' : 'estudadas no período'}</span></div>
          <div><strong>{qTotal ? pct(aTotal, qTotal) : '—'}<small>{qTotal ? '%' : ''}</small></strong><span>{qTotal ? `de acerto em ${qTotal} questões` : 'nenhuma questão registrada'}</span></div>
          <div><strong>{aulasFeitas}<small>/{aulasTotal}</small></strong><span>aulas com teoria + revisão no Mapa (total)</span></div>
          <div><strong>{seq}<small> {seq === 1 ? 'dia' : 'dias'}</small></strong><span>{seq === 1 ? 'seguido' : 'seguidos'} estudando (sequência atual)</span></div>
        </section>

        <HistoricoDiario key={`${janela}:${inicio}:${ate}`} dados={d} inicio={inicio} ate={ate} minPorDia={minPorDia} />

        {minTotal === 0 && qTotal === 0 ? (
          <div className="vazio">Nenhum tempo de estudo ou questão registrada neste período.</div>
        ) : (
          <div className="duas">
            <section className="analytics-painel">
              <div className="analytics-titulo">
                <h2 className="sub">{janela === 'hoje' ? 'Tempo de estudo hoje' : agruparPorSemana ? 'Horas por semana' : 'Horas por dia'}</h2>
                <span className="muted">tempo efetivo registrado</span>
              </div>
              <div className="grafico-barras" style={gradeGrafico}>
                {pontos.map((ponto) => (
                  <div key={ponto.dia} className="barra"
                    title={ponto.dia <= ate ? `${dataComAno(ponto.dia)} · ${fmtMin(ponto.min)}` : undefined}
                    style={{
                      height: `${(ponto.min / maxMin) * 100}%`,
                      background: ponto.dia > ate ? 'transparent' : ponto.dia === pontoAtual ? 'var(--mark)' : 'var(--chart)',
                    }} />
                ))}
              </div>
              {eixo}
            </section>

            <section className="analytics-painel">
              <div className="analytics-titulo">
                <h2 className="sub">{janela === 'hoje' ? 'Acerto hoje' : 'Acerto ao longo do tempo'}</h2>
                <span className="muted">linha de referência em 70%</span>
              </div>
              {comQuestoes.length === 0 ? (
                <div className="vazio">Sem questões registradas neste período.</div>
              ) : (
                <>
                  <div className="analytics-acerto">
                    <svg viewBox="0 0 600 220" preserveAspectRatio="none" role="img" aria-label={agruparPorSemana ? 'Acerto por semana' : 'Acerto por dia'}>
                      <line x1="0" x2="600" y1={y(70)} y2={y(70)} stroke="currentColor" strokeWidth="1" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" />
                      {comQuestoes.length > 1 && (
                        <polyline fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke"
                          points={comQuestoes.map((x) => `${x.x * 600},${y(pct(x.a, x.q))}`).join(' ')} />
                      )}
                    </svg>
                    {comQuestoes.map((x) => {
                      const p = pct(x.a, x.q);
                      return (
                        <span key={x.dia} className="ponto" title={`${dataComAno(x.dia)} · ${p}% em ${x.q} questões`}
                          style={{ left: `${x.x * 100}%`, top: `${(y(p) / 220) * 100}%`, background: p >= 70 ? 'var(--mark)' : 'var(--chart)' }} />
                      );
                    })}
                  </div>
                  {eixo}
                </>
              )}
            </section>

            <section className="analytics-painel">
              <h2 className="sub">Acerto por disciplina</h2>
              {discs.length === 0 && <div className="vazio">Sem questões registradas neste período.</div>}
              {discs.map((x) => (
                <div key={x.nome} className="hit analytics-disciplina" title={`${x.nome} · ${x.p}% em ${x.q} questões`}>
                  <span>{x.nome}</span>
                  <span className="analytics-progresso">
                    <span style={{ width: `${x.p}%`, background: x.p >= 70 ? 'var(--mark)' : 'var(--chart)' }} />
                  </span>
                  <span className="mono" style={{ color: x.p >= 70 ? 'var(--ink)' : 'var(--muted)' }}>{x.p}%</span>
                  <span className="mono muted">{x.q} q</span>
                </div>
              ))}
            </section>

            {janela !== 'hoje' && (
              <section className="analytics-painel">
                <div className="analytics-titulo">
                  <h2 className="sub">Constância</h2>
                  <span className="muted">{janela === 'tudo' ? 'até 12 semanas, um quadrado por dia' : 'um quadrado por dia'}</span>
                </div>
                <div className="calor" style={{ '--semanas': semanasCalor.length } as CSSProperties}>
                  {Array.from({ length: 7 }, (_, r) => {
                    const nome = diaCurto(somarDias(semanasCalor[0], r));
                    return [
                      <span key={nome}>{nome}</span>,
                      ...semanasCalor.map((domingo) => {
                        const dia = somarDias(domingo, r);
                        const m = minPorDia.get(dia) ?? 0;
                        const nivel = m <= 0 ? 0 : m < 120 ? 1 : m < 240 ? 2 : 3;
                        const fora = dia < inicio || dia > ate;
                        return (
                          <span key={dia} className={fora ? '' : 'hit'}
                            title={fora ? undefined : `${dataComAno(dia)} · ${m ? fmtMin(m) : 'sem estudo'}`}
                            style={{ background: fora ? 'transparent' : cores[nivel], borderColor: nivel || fora ? 'transparent' : 'var(--line)' }} />
                        );
                      }),
                    ];
                  })}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, fontSize: 12, color: 'var(--text2)' }}>
                  {['sem estudo', 'menos de 2 h', '2 a 4 h', '4 h ou mais'].map((t, i) => (
                    <span key={t} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ width: 12, height: 12, background: cores[i], border: `1px solid ${i ? 'transparent' : 'var(--line)'}` }} />
                      {t}
                    </span>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
        <AcertoPorAssunto dados={d} tarefas={tarefas} />
      </div>
    </Shell>
  );
}
