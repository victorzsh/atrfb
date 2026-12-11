import { useRef, useState } from 'react';
import { useDados, useLoja } from '../data/store';
import { sigla } from '../data/config';
import { arquivada, dataCurta, deIso, diaCurto, estudadoMin, estudosDe, fmtMin, gruposDeTrilha, hhmm, minDe, nomeDisciplina, nomeTipo, ordenadas, pct, pendentes, revisoesDe, rotulo, rotuloTrilha, tarefa, teoriaRevisada, tipoTarefa } from '../data/logica';
import type { Tipo } from '../data/logica';
import { comecar } from './Agora';
import { Shell } from './Shell';
import { link } from './rota';

const CLASSE: Record<Tipo, string> = { teoria: '', revisao: 'rev', misto: 'misto', resumo: 'resumo-tarefa', exercicio: 'exercicio' };

export function Ciclo({ sel }: { sel?: string }) {
  const d = useDados();
  const { alterar } = useLoja();
  const todas = ordenadas(d);
  const parada = d.preEditalEncerrado && tarefa(d, d.preEditalEncerrado.tarefaKey);
  const mentoria = todas.filter((t) => t.mentoria);
  const preEdital = todas.filter((t) => !t.mentoria);
  const ativas = d.preEditalEncerrado ? mentoria : todas;
  const atual = d.sessao?.tarefaKey ?? pendentes(d)[0]?.key;
  const [selecao, setEscolhida] = useState(sel);
  const detalhe = useRef<HTMLElement>(null);
  const escolhida = selecao ?? atual ?? mentoria[0]?.key ?? parada?.key ?? todas[0]?.key;
  const [filtro, setFiltro] = useState<'tudo' | Tipo>('tudo');
  const t = escolhida ? tarefa(d, escolhida) : undefined;
  const revisada = t ? teoriaRevisada(todas, t) : null;
  const revisoes = t ? revisoesDe(todas, t) : [];
  const pares = new Set([revisada?.key, ...revisoes.map((x) => x.key)]);

  const feitas = ativas.filter((x) => x.feita);
  const proposta = ativas.reduce((s, x) => s + x.chMin, 0);
  const realizada = ativas.reduce((s, x) => s + estudadoMin(x), 0);
  const trechos = t ? estudosDe(t) : [];
  const notas = t ? (t.num === null ? d.notas.filter((n) => {
    const origem = tarefa(d, n.tarefaKey);
    return origem && !origem.mentoria && origem.trilha === t.trilha;
  }) : d.notas.filter((n) => n.tarefaKey === t.key)) : [];

  const selecionar = (key: string) => {
    setEscolhida(key);
    detalhe.current?.scrollIntoView({ block: 'nearest' });
  };

  const linhas = (tarefas: typeof todas) => (
    <div className="ciclo-linhas">
      {[...gruposDeTrilha(tarefas)].map(([chave, ts]) => {
        const daMentoria = !!ts[0].mentoria;
        const normais = ts.filter((x) => x.num !== null).length;
        const concluidas = ts.filter((x) => x.feita).length;
        const arquivadas = ts.filter((x) => arquivada(d, x)).length;
        const revisoesNaLinha = ts.filter((x) => ['revisao', 'misto'].includes(tipoTarefa(x))).length;
        return (
          <div key={chave} className="ciclo-linha">
            <span className="ciclo-linha-nome">{rotuloTrilha(ts[0])}</span>
            <span className={`ciclo-tiles${daMentoria ? ' mentoria-tiles' : ''}`} style={{ ['--n' as string]: normais + (ts.length > normais ? 2 : 0) }}>
              {ts.map((x) => {
                const tipo = tipoTarefa(x);
                const foraDoFiltro = filtro !== 'tudo' && filtro !== tipo && !(tipo === 'misto' && ['teoria', 'revisao'].includes(filtro));
                const estado = arquivada(d, x) ? 'Não farei' : x.feita ? 'feita' : '';
                const ponto = x.key === parada?.key;
                const cls = [x.feita ? 'feito' : x.key === atual ? 'agora' : '', x.key === escolhida ? 'sel' : pares.has(x.key) ? 'par' : '', x.num === null ? 'extra' : '', CLASSE[tipo], foraDoFiltro ? 'apagada' : '', arquivada(d, x) ? 'arquivada' : '', ponto ? 'parada' : ''].join(' ');
                const nome = [rotulo(x), nomeDisciplina(d, x), nomeTipo(x), x.mentoria ? x.descricao : '', estado, ponto ? 'Parei aqui' : ''].filter(Boolean).join(' · ');
                return (
                  <button key={x.key} type="button" className={`tile ${cls}`} title={nome} aria-label={nome} aria-pressed={x.key === escolhida} onClick={() => selecionar(x.key)}>
                    {arquivada(d, x) ? '—' : sigla(x.disciplina)}
                  </button>
                );
              })}
            </span>
            <span className="mono ciclo-linha-total">{concluidas}/{ts.length}<br />
              {arquivadas > 0 && <span className="muted">{arquivadas} fora do plano</span>}
              {!arquivadas && !daMentoria && <span className="muted">{revisoesNaLinha} de revisão</span>}
              {daMentoria && <span className="muted">{fmtMin(ts.reduce((s, x) => s + x.chMin, 0))}</span>}
            </span>
          </div>
        );
      })}
    </div>
  );

  return (
    <Shell secao="ciclo">
      <div className="miolo">
        <section className="cabeca">
          <span className="numerao">{feitas.length}<small>/{ativas.length}</small></span>
          <p>{d.preEditalEncerrado ? 'tarefas concluídas na mentoria.' : 'tarefas feitas no ciclo.'}</p>
          <div className="fim" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 14 }}>
            {!d.preEditalEncerrado && <a className="btn btn-linha btn-peq" href={link('nova-trilha')}>+ Nova trilha da semana</a>}
            <span className="mono muted" style={{ fontSize: 12, textAlign: 'right' }}>{fmtMin(realizada)} de {fmtMin(proposta)} propostas</span>
          </div>
        </section>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px 24px' }}>
          <div className="grupo-seg ciclo-filtros mono" role="group" aria-label="Mostrar">
            {([['tudo', 'Tudo'], ['teoria', mentoria.length ? 'Estudo' : 'Só teoria'], ['revisao', mentoria.length ? 'Revisão' : 'Só revisões'], ...(mentoria.length ? [['resumo', 'Resumo'], ['exercicio', 'Exercício']] as const : [])] as const).map(([k, nome]) => (
              <button key={k} type="button" className={filtro === k ? 'on' : ''} aria-pressed={filtro === k} onClick={() => setFiltro(k)}>{nome}</button>
            ))}
          </div>
          <span className="mono muted" style={{ fontSize: 11 }}>Clique numa revisão para ver a teoria que ela revisa, ou numa teoria para ver as revisões dela.</span>
        </div>

        {mentoria.length > 0 && (
          <section className="ciclo-grupo" aria-label="Trilha de Mentoria">
            <h2 className="sub">Trilha de Mentoria</h2>
            {linhas(mentoria)}
          </section>
        )}

        <section className="ciclo-grupo" aria-label="Trilha Estratégica Pré-edital">
          <header className="ciclo-grupo-cab">
            <h2 className="sub">Trilha Estratégica Pré-edital</h2>
            {parada && d.preEditalEncerrado && (
              <button type="button" className="btn btn-linha btn-peq" onClick={() => selecionar(parada.key)}>
                Parei aqui · {rotulo(parada)} · {dataCurta(d.preEditalEncerrado.dia)}
              </button>
            )}
          </header>
          {linhas(preEdital)}
        </section>

        <div className="mono" style={{ display: 'flex', flexWrap: 'wrap', gap: '12px 24px', alignItems: 'center', fontSize: 11, color: 'var(--text2)' }}>
          {([['', mentoria.length ? 'estudo' : 'teoria'], ['rev', 'revisão'], ['misto', 'estudo + revisão'], ['feito', 'teoria feita'], ['rev feito', 'revisão feita'], ...(mentoria.length ? [['resumo-tarefa', 'resumo/mapa mental'], ['exercicio', 'exercício']] : []), ...(d.preEditalEncerrado ? [['arquivada', 'Não farei']] : [])]).map(([c, nome]) => (
            <span key={nome} style={{ display: 'flex', alignItems: 'center', gap: 8 }}><span className={`tile tile-amostra ${c}`} aria-hidden="true">{c === 'arquivada' ? '—' : ''}</span>{nome}</span>
          ))}
        </div>

        {t && (
          <section ref={detalhe} className="ciclo-detalhe" aria-label="Tarefa selecionada" style={{ display: 'flex', flexWrap: 'wrap', gap: '16px 48px', alignItems: 'flex-start', borderTop: '2px solid var(--ink)', paddingTop: 20 }}>
            <span className="mono" style={{ fontSize: 13, width: 120 }}>{rotulo(t)}<br /><span className="muted">{rotuloTrilha(t)}</span></span>
            <div style={{ flex: '1 1 480px', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <span style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
                <span style={{ fontSize: 24, fontWeight: 600, letterSpacing: '-.02em' }}>{nomeDisciplina(d, t)}</span>
                <span className={`chip-tipo ${CLASSE[tipoTarefa(t)]}`}>{nomeTipo(t).toUpperCase()}</span>
                {arquivada(d, t) && <span className="chip-tipo">— Não farei</span>}
                {t.key === parada?.key && <span className="chip-tipo">Parei aqui</span>}
              </span>
              <span style={{ fontSize: 15, lineHeight: 1.5, color: 'var(--text2)', maxWidth: 760 }}>{t.descricao}</span>
              {revisada && (
                <button type="button" className="ponte" onClick={() => setEscolhida(revisada.key)}>
                  revisa {rotulo(revisada)} · {rotuloTrilha(revisada)} · {arquivada(d, revisada) ? 'Não farei' : revisada.feita ? 'feita' : 'pendente'}
                </button>
              )}
              {revisoes.length > 0 && (
                <span className="mono" style={{ fontSize: 12, color: 'var(--rev)', display: 'flex', flexWrap: 'wrap', gap: '4px 12px' }}>
                  {revisoes.length > 1 ? `${revisoes.length} revisões desta teoria:` : 'revisão desta teoria:'}
                  {revisoes.map((x) => (
                    <button key={x.key} type="button" className="ponte" onClick={() => setEscolhida(x.key)}>{rotulo(x)} · {rotuloTrilha(x)}{x.feita ? ' · feita' : ''}</button>
                  ))}
                </span>
              )}
              {t.feita && (
                <span className="mono" style={{ fontSize: 12, color: 'var(--muted)', marginTop: 6 }}>
                  feita{t.data ? ` em ${dataCurta(t.data)} ${deIso(t.data).getFullYear()}` : ''}
                  {t.chEfetivaMin !== null ? ` · ${fmtMin(t.chEfetivaMin)}` : ''}
                  {t.questoes ? ` · ${t.acertos ?? 0}/${t.questoes} questões (${pct(t.acertos ?? 0, t.questoes)}%)` : ''}
                </span>
              )}
              {!t.feita && trechos.length > 0 && (
                <span className="mono" style={{ fontSize: 12, color: 'var(--muted)', marginTop: 6 }}>
                  {arquivada(d, t) ? 'estudo registrado' : 'em andamento'} · {fmtMin(estudadoMin(t))} estudadas de {fmtMin(t.chMin)}
                </span>
              )}
              {(trechos.length > 1 || trechos.some((e) => e.hora)) && (
                <span className="mono" style={{ fontSize: 12, color: 'var(--muted)', display: 'flex', flexWrap: 'wrap', gap: '2px 14px' }}>
                  {trechos.map((e, i) => (
                    <span key={i}>{diaCurto(e.dia)} {dataCurta(e.dia)}{e.hora ? ` ${e.hora}–${hhmm(minDe(e.hora) + e.min)}` : ''} · {fmtMin(e.min)}</span>
                  ))}
                </span>
              )}
              {notas.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 10 }}>
                  <span className="rotulo">{t.num === null ? 'Anotações da trilha para revisar' : 'Anotações'}</span>
                  {notas.map((n, i) => (
                    <span key={i} style={{ fontSize: 14, lineHeight: 1.4 }}>
                      <span className="mono muted" style={{ fontSize: 11 }}>{rotulo(tarefa(d, n.tarefaKey)!)} · </span>{n.texto}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}>
              <span className="mono muted" style={{ fontSize: 12 }}>proposta {fmtMin(t.chMin)}</span>
              {t.mentoria && t.plano && <span className="mono muted" style={{ fontSize: 12 }}>planejada para {diaCurto(t.plano)} {dataCurta(t.plano)}</span>}
              {!arquivada(d, t) && <>
              {d.sessao?.tarefaKey === t.key ? (
                <a className="btn btn-ink btn-peq" href={link('')}>Abrir sessão</a>
              ) : (
                <button
                  type="button"
                  className={`btn btn-peq ${t.feita ? 'btn-linha' : 'btn-ink'}`}
                  onClick={() => {
                    const outra = d.sessao ? tarefa(d, d.sessao.tarefaKey) : undefined;
                    if (outra && !confirm(`${rotulo(outra)} está no cronômetro. O tempo dela fica guardado (sem concluir) e começa ${rotulo(t)}. Continuar?`)) return;
                    comecar(alterar, t);
                  }}
                  title={t.feita ? 'Abre o cronômetro de novo; o tempo de hoje soma ao que já está registrado, no dia e na hora em que você estudar.' : undefined}
                >
                  {t.feita || estudadoMin(t) > 0 ? 'Continuar estudando' : 'Começar agora'}
                </button>
              )}
              <a className="btn btn-linha btn-peq" href={link('registro/' + t.key)}>{t.feita ? 'Editar registro' : estudadoMin(t) > 0 ? 'Registrar trechos' : 'Registrar sem cronômetro'}</a>
              </>}
            </div>
          </section>
        )}
        <p className="mono muted" style={{ margin: 0, fontSize: 11, lineHeight: 1.7 }}>
          {[...new Map(todas.map((x) => [sigla(x.disciplina), nomeDisciplina(d, x)])).entries()].map(([s, n]) => `${s} ${n.toLowerCase()}`).join(' · ')}
        </p>
      </div>
    </Shell>
  );
}
