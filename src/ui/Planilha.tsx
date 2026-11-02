import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { useDados, useLoja } from '../data/store';
import { calcular, formatar } from '../xlsx/calculo';
import { colNum, Erro, numCol, type Valor } from '../xlsx/formula';
import { exportarPlanilha, gravarDigitado, lerDigitado, lerPlanilha, preenchimentos, type Alvo, type Leitura } from '../xlsx/planilha';
import { lerLivro, type Desenho, type Estilo, type Folha, type Livro } from '../xlsx/visual';
import { baixar } from './baixar';
import { Shell } from './Shell';
import { ir, link } from './rota';

// A planilha da Estratégia, com a mesma cara do Excel, mas com os seus
// dados de agora: o app preenche as colunas do aluno e as fórmulas são
// recalculadas aqui. Dá para editar essas colunas com a senha.

const CAB_ALT = 22;
const CAB_LARG = 40;

const fonte = (f: string) => (/arial/i.test(f) ? 'Arial, Helvetica, sans-serif' : "Calibri, Carlito, 'Segoe UI', Arial, sans-serif");
// Sem a Calibri (Mac sem Office, celular), a Arial ocupa uns 10% a mais:
// diminui a letra para o texto caber nas mesmas células.
const semCalibri = typeof document !== 'undefined' && !!document.fonts?.check && !document.fonts.check('12px Calibri') && !document.fonts.check('12px Carlito');
const escala = (f: string) => (semCalibri && !/arial/i.test(f) ? 0.9 : 1);

type Estado = { tipo: 'carregando' } | { tipo: 'sem' } | { tipo: 'trancado' } | { tipo: 'erro'; txt: string } | { tipo: 'ok'; livro: Livro; layout: Leitura };

export function Planilha({ aba }: { aba?: string }) {
  const d = useDados();
  const loja = useLoja();
  const { alterar, desbloqueado, github } = loja;
  const [estado, setEstado] = useState<Estado>({ tipo: 'carregando' });

  useEffect(() => {
    let vivo = true;
    void (async () => {
      try {
        const buf = await loja.planilha();
        if (!vivo) return;
        if (!buf) return setEstado({ tipo: github && !desbloqueado ? 'trancado' : 'sem' });
        const [livro, layout] = await Promise.all([lerLivro(buf), lerPlanilha(buf)]);
        if (vivo) setEstado({ tipo: 'ok', livro, layout });
      } catch (e) {
        if (vivo) setEstado({ tipo: 'erro', txt: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => {
      vivo = false;
    };
    // Tenta de novo depois de desbloquear: sem a senha não há como ler do GitHub.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [desbloqueado]);

  useEffect(() => {
    if (estado.tipo !== 'ok') return;
    return () => estado.livro.folhas.forEach((f) => f.desenhos.forEach((x) => x.imagem && URL.revokeObjectURL(x.imagem)));
  }, [estado]);

  if (estado.tipo !== 'ok') {
    const msg: Record<string, ReactNode> = {
      carregando: 'Abrindo a planilha…',
      sem: <>Não achei a planilha original. Importe o .xlsx da Estratégia em <a href={link('nova-trilha')}>Ciclo › Nova trilha</a>.</>,
      trancado: <>A planilha original fica no GitHub. <button type="button" className="btn btn-linha btn-peq" onClick={() => void loja.desbloquear('Para abrir a planilha.')}>Desbloquear para abrir</button></>,
      erro: estado.tipo === 'erro' ? `Não consegui abrir a planilha: ${estado.txt}` : '',
    };
    return (
      <Shell secao="planilha">
        <div className="miolo"><p style={{ fontSize: 15 }}>{msg[estado.tipo]}</p></div>
      </Shell>
    );
  }

  const { livro, layout } = estado;
  const folha = livro.folhas.find((f) => f.nome === aba) ?? livro.folhas.find((f) => /^CICLO/i.test(f.nome)) ?? livro.folhas[0];
  return <Grade key={folha.nome} livro={livro} folha={folha} layout={layout} dados={d} alterar={alterar} desbloqueado={desbloqueado} desbloquear={loja.desbloquear} planilhaOriginal={loja.planilha} />;
}

interface Props {
  livro: Livro;
  folha: Folha;
  layout: Leitura;
  dados: ReturnType<typeof useDados>;
  alterar: ReturnType<typeof useLoja>['alterar'];
  desbloqueado: boolean;
  desbloquear: (motivo?: string) => Promise<boolean>;
  planilhaOriginal: () => Promise<Uint8Array | null>;
}

function Grade({ livro, folha, layout, dados, alterar, desbloqueado, desbloquear, planilhaOriginal }: Props) {
  const [zoom, setZoom] = useState(() => (window.innerWidth < 720 ? 55 : 85));
  const [destacar, setDestacar] = useState(true);
  const [sel, setSel] = useState('A1');
  const [editando, setEditando] = useState<{ ref: string; texto: string } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const caixa = useRef<HTMLDivElement>(null);
  const z = zoom / 100;

  // As células que o app preenche nesta aba, e o dado de cada uma.
  const prefixo = /^MAPA/i.test(folha.nome) ? 'MAPA' : /^CICLO/i.test(folha.nome) ? 'CICLO' : null;
  const { trocas, alvos } = useMemo(() => {
    const trocas = new Map<string, string | number | null>();
    const alvos = new Map<string, Alvo>();
    for (const p of preenchimentos(layout, dados.disciplinas, dados.tarefas)) {
      if (p.aba !== prefixo) continue;
      trocas.set(p.ref, p.valor);
      alvos.set(p.ref, p.alvo);
    }
    return { trocas, alvos };
  }, [layout, dados, prefixo]);
  const ler = useMemo(() => calcular(folha, trocas), [folha, trocas]);

  const nLins = folha.alturas.length, nCols = folha.larguras.length;
  const coberta = useMemo(() => {
    const s = new Map<string, string>();
    for (const m of folha.mesclas)
      for (let r = m.r; r < m.r + m.rs; r++) for (let c = m.c; c < m.c + m.cs; c++) if (r !== m.r || c !== m.c) s.set(numCol(c) + r, numCol(m.c) + m.r);
    return s;
  }, [folha]);
  const mescla = useMemo(() => new Map(folha.mesclas.map((m) => [numCol(m.c) + m.r, m])), [folha]);

  const px = (n: number) => Math.round(n * z);
  const xDe = (c: number) => folha.larguras.slice(0, c).reduce((a, b) => a + b, 0);
  const yDe = (r: number) => folha.alturas.slice(0, r).reduce((a, b) => a + b, 0);

  // A coluna DATA é Geral na planilha; o app grava data, então mostra como data.
  const formato = (ref: string, e: Estilo | undefined) => (alvos.get(ref)?.campo === 'data' && !/[dy]/i.test(e?.formato ?? '') ? 'dd/mm/yyyy' : e?.formato ?? 'General');
  const texto = (ref: string): string => formatar(ler(ref), formato(ref, livro.estilos[folha.celulas.get(ref)?.s ?? 0]));

  const celulas = useMemo(() => {
    const out: ReactNode[] = [];
    const vazia = (r: number, c: number) => {
      const v = ler(numCol(c) + r);
      return v === null || v === '';
    };
    for (let r = 1; r <= nLins; r++) {
      if (!folha.alturas[r - 1]) continue;
      for (let c = 1; c <= nCols; c++) {
        if (!folha.larguras[c - 1]) continue;
        const ref = numCol(c) + r;
        if (coberta.has(ref)) continue;
        const cel = folha.celulas.get(ref);
        const e: Estilo = livro.estilos[cel?.s ?? 0] ?? livro.estilos[0];
        const v = ler(ref);
        const m = mescla.get(ref);
        let fundo = e.fundo, cor = e.cor;
        for (const cf of folha.condicionais) {
          if (!cf.refs.has(ref)) continue;
          const igual = typeof cf.igual === 'string' ? typeof v === 'string' && v.toUpperCase() === cf.igual.toUpperCase() : v === cf.igual;
          if (igual) {
            fundo = cf.fundo ?? fundo;
            cor = cf.cor ?? cor;
          }
        }
        const t = formatar(v, formato(ref, e));
        const numero = typeof v === 'number' || v instanceof Erro;
        const h = e.h === 'center' || e.h === 'centerContinuous' || typeof v === 'boolean' ? 'center' : e.h === 'right' || (!e.h && numero) ? 'right' : 'left';
        const vaza = !e.quebra && !m && h === 'left' && t !== '' && c < nCols && vazia(r, c + 1);
        const grade = fundo ? 'none' : '1px solid #E1E1E1';
        const estilo: CSSProperties = {
          gridRow: `${r + 1} / span ${m?.rs ?? 1}`,
          gridColumn: `${c + 1} / span ${m?.cs ?? 1}`,
          background: fundo ?? undefined,
          color: cor ?? '#000000',
          fontFamily: fonte(e.fonte),
          fontSize: (e.tamanho * 4 / 3) * z * escala(e.fonte),
          fontWeight: e.negrito ? 700 : 400,
          fontStyle: e.italico ? 'italic' : undefined,
          textDecoration: e.sublinhado ? 'underline' : undefined,
          justifyContent: h === 'center' ? 'center' : h === 'right' ? 'flex-end' : 'flex-start',
          textAlign: h,
          alignItems: e.v === 'center' ? 'center' : e.v === 'top' ? 'flex-start' : 'flex-end',
          whiteSpace: e.quebra ? 'normal' : 'nowrap',
          overflow: vaza ? 'visible' : 'hidden',
          zIndex: vaza ? 1 : undefined,
          borderTop: e.bordas[0] ?? undefined,
          borderRight: e.bordas[1] ?? grade,
          borderBottom: e.bordas[2] ?? grade,
          borderLeft: e.bordas[3] ?? undefined,
        };
        // Texto girado: 255 empilha as letras; 1–90 sobe; 91–180 desce.
        if (e.rotacao === 255) Object.assign(estilo, { writingMode: 'vertical-rl', textOrientation: 'upright', whiteSpace: 'nowrap', letterSpacing: '-.1em', justifyContent: 'center', alignItems: 'center' });
        else if (e.rotacao === 90) Object.assign(estilo, { writingMode: 'vertical-rl', transform: 'rotate(180deg)', justifyContent: 'center' });
        else if (e.rotacao > 90 && e.rotacao <= 180) Object.assign(estilo, { writingMode: 'vertical-rl', justifyContent: 'center' });
        const app = destacar && alvos.has(ref) && trocas.get(ref) !== null && trocas.get(ref) !== undefined;
        out.push(
          <span key={ref} data-ref={ref} className={`xl-c${app ? ' xl-app' : ''}${alvos.has(ref) ? ' xl-ed' : ''}`} style={estilo}>
            {t}
          </span>,
        );
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [folha, ler, z, destacar, alvos, trocas]);

  const selC = colNum(sel.replace(/\d+/g, ''));
  const selR = Number(sel.replace(/\D+/g, ''));
  const selM = mescla.get(sel);
  const selCel = folha.celulas.get(sel);
  const alvo = alvos.get(sel);

  const mover = (dr: number, dc: number) => {
    let r = selR + (dr > 0 ? selM?.rs ?? 1 : dr), c = selC + (dc > 0 ? selM?.cs ?? 1 : dc);
    while (r >= 1 && r <= nLins && !folha.alturas[r - 1]) r += dr || 1;
    while (c >= 1 && c <= nCols && !folha.larguras[c - 1]) c += dc || 1;
    if (r < 1 || r > nLins || c < 1 || c > nCols) return;
    const ref = numCol(c) + r;
    setSel(coberta.get(ref) ?? ref);
  };

  const editar = async (ref: string) => {
    if (!alvos.has(ref)) {
      setAviso(folha.celulas.get(ref)?.formula ? 'Esta célula é uma fórmula da planilha: ela se recalcula sozinha.' : 'Só as colunas de preenchimento mudam (data, CH efetiva, questões, acertos, T+R).');
      return;
    }
    if (!desbloqueado && !(await desbloquear('Para alterar a planilha.'))) return;
    setAviso(null);
    setEditando({ ref, texto: texto(ref) });
  };

  const salvar = () => {
    if (!editando) return;
    const a = alvos.get(editando.ref);
    if (!a) return setEditando(null);
    const r = lerDigitado(a, editando.texto);
    if ('erro' in r) return setAviso(r.erro);
    alterar(`Planilha: ${folha.nome} ${editando.ref} = ${editando.texto.trim() || 'vazio'}`, (x) => gravarDigitado(x, a, r.valor));
    setEditando(null);
    setAviso(null);
    caixa.current?.focus();
  };

  const tecla = (e: KeyboardEvent) => {
    if (editando) return;
    const k: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], Tab: [0, 1] };
    if (k[e.key]) {
      e.preventDefault();
      mover(...k[e.key]);
    } else if (e.key === 'Enter' || e.key === 'F2') {
      e.preventDefault();
      void editar(sel);
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && alvos.has(sel)) {
      e.preventDefault();
      if (desbloqueado) {
        const a = alvos.get(sel)!;
        alterar(`Planilha: ${folha.nome} ${sel} apagada`, (x) => gravarDigitado(x, a, a.campo === 'tr' ? false : null));
      } else void editar(sel);
    }
  };

  useEffect(() => {
    caixa.current?.focus({ preventScroll: true });
  }, []);

  const baixarXlsx = async () => {
    if (!(await desbloquear('Para baixar a planilha.'))) return;
    const original = await planilhaOriginal();
    if (!original) return setAviso('Não achei a planilha original.');
    const bytes = await exportarPlanilha(original, dados.disciplinas, dados.tarefas);
    baixar(`ATRFB_Planilha_${new Date().toISOString().slice(0, 10)}.xlsx`, bytes as BlobPart, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  };

  const conteudo = selCel?.formula ? '=' + selCel.formula : texto(sel);
  const dica = selCel?.formula ? 'fórmula · recalculada com os seus dados' : alvo ? (desbloqueado ? 'coluna de preenchimento · Enter ou dois cliques para editar' : 'coluna de preenchimento · dois cliques para editar (pede a senha)') : '';
  const nApp = [...trocas.values()].filter((v) => v !== null).length;

  const selBox: CSSProperties = {
    left: px(CAB_LARG + xDe(selC - 1)),
    top: px(CAB_ALT + yDe(selR - 1)),
    width: px(xDe(selC - 1 + (selM?.cs ?? 1)) - xDe(selC - 1)),
    height: px(yDe(selR - 1 + (selM?.rs ?? 1)) - yDe(selR - 1)),
  };

  return (
    <Shell secao="planilha">
      <div className="xl">
        <div className="xl-barra">
          <span style={{ fontSize: 14, fontWeight: 500 }}>Planilha da Estratégia</span>
          <span className={`xl-modo${desbloqueado ? ' livre' : ''}`}>{desbloqueado ? 'EDITÁVEL' : 'SOMENTE LEITURA'}</span>
          <span className="grupo-seg mono" role="group" aria-label="Zoom">
            <button type="button" aria-label="Diminuir zoom" onClick={() => setZoom(Math.max(50, zoom - 10))}>−</button>
            <button type="button" disabled style={{ minWidth: 56 }}>{zoom}%</button>
            <button type="button" aria-label="Aumentar zoom" onClick={() => setZoom(Math.min(150, zoom + 10))}>+</button>
          </span>
          <button type="button" className={`btn btn-linha btn-peq${destacar ? ' xl-ligado' : ''}`} aria-pressed={destacar} onClick={() => setDestacar(!destacar)}>
            <i className="xl-amostra" aria-hidden="true" />Destacar o que veio do app
          </button>
          <span className="mono muted xl-conta" style={{ fontSize: 11 }}>{nApp} células preenchidas pelo app nesta aba</span>
          <button type="button" className="btn btn-ink btn-peq" style={{ marginLeft: 'auto' }} onClick={() => void baixarXlsx()}>Baixar .xlsx</button>
        </div>

        <div className="xl-formula">
          <span className="mono xl-nome">{sel}</span>
          <span className="xl-fx">fx</span>
          {editando ? (
            <input
              autoFocus
              aria-label={`Valor de ${editando.ref}`}
              value={editando.texto}
              onChange={(e) => setEditando({ ...editando, texto: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === 'Enter') salvar();
                if (e.key === 'Escape') {
                  setEditando(null);
                  setAviso(null);
                  caixa.current?.focus();
                }
              }}
            />
          ) : (
            <span className="xl-conteudo">
              <span style={{ color: selCel?.formula ? '#1E7145' : undefined }}>{conteudo}</span>
              {dica && <span className="mono muted" style={{ fontSize: 10.5 }}>{dica}</span>}
            </span>
          )}
        </div>

        <div
          ref={caixa}
          className="xl-caixa"
          tabIndex={0}
          aria-label={`Aba ${folha.nome}. Setas movem a seleção, Enter edita.`}
          onKeyDown={tecla}
          onClick={(e) => {
            const ref = (e.target as HTMLElement).closest<HTMLElement>('[data-ref]')?.dataset.ref;
            if (ref) {
              setSel(ref);
              setEditando(null);
              setAviso(null);
            }
          }}
          onDoubleClick={(e) => {
            const ref = (e.target as HTMLElement).closest<HTMLElement>('[data-ref]')?.dataset.ref;
            if (ref) void editar(ref);
          }}
        >
          <div className="xl-grade" style={{ gridTemplateColumns: `${px(CAB_LARG)}px ${folha.larguras.map((w) => px(w) + 'px').join(' ')}`, gridTemplateRows: `${px(CAB_ALT)}px ${folha.alturas.map((h) => px(h) + 'px').join(' ')}` }}>
            <span className="xl-h xl-canto" style={{ gridRow: 1, gridColumn: 1 }} />
            {folha.larguras.map((w, i) =>
              w ? (
                <span key={'c' + i} className={`xl-h xl-hc${i + 1 >= selC && i + 1 < selC + (selM?.cs ?? 1) ? ' on' : ''}`} style={{ gridRow: 1, gridColumn: i + 2, fontSize: 11 * z }}>{numCol(i + 1)}</span>
              ) : null,
            )}
            {folha.alturas.map((h, i) =>
              h ? (
                <span key={'r' + i} className={`xl-h xl-hl${i + 1 >= selR && i + 1 < selR + (selM?.rs ?? 1) ? ' on' : ''}`} style={{ gridRow: i + 2, gridColumn: 1, fontSize: 11 * z }}>{i + 1}</span>
              ) : null,
            )}
            {celulas}
            {folha.desenhos.map((x, i) => (
              <Desenhado key={i} d={x} z={z} ler={ler} folha={folha} livro={livro} />
            ))}
            <span className="xl-sel" style={selBox} aria-hidden="true" />
          </div>
        </div>

        <div className="xl-rodape">
          <nav className="xl-abas" aria-label="Abas da planilha">
            {livro.folhas.map((f) => (
              <a key={f.nome} href={link('planilha/' + encodeURIComponent(f.nome))} className={f.nome === folha.nome ? 'on' : ''} style={{ borderBottomColor: f.cor ?? 'transparent' }} onClick={(e) => { e.preventDefault(); ir('planilha/' + encodeURIComponent(f.nome)); }}>
                {f.nome}
              </a>
            ))}
          </nav>
          <span className="mono muted xl-status" role="status">
            {aviso ?? (editando ? 'Enter salva no dados.json · Esc cancela' : desbloqueado ? 'Editável: Enter ou dois cliques numa célula de preenchimento' : 'Somente leitura')}
          </span>
        </div>
      </div>
    </Shell>
  );
}

function Desenhado({ d, z, ler, folha, livro }: { d: Desenho; z: number; ler: (ref: string) => Valor; folha: Folha; livro: Livro }) {
  const pos: CSSProperties = { left: Math.round((CAB_LARG + d.x) * z), top: Math.round((CAB_ALT + d.y) * z), width: Math.round(d.w * z), height: Math.round(d.h * z) };
  if (d.imagem) return <img className="xl-desenho" src={d.imagem} alt="" style={pos} />;
  const g = d.grafico;
  if (!g) return null;
  const nomes = g.categorias.map((r) => String(ler(r) ?? '').trim());
  const series = g.series.map((s) => ({ ...s, nums: s.valores.map((r) => ler(r)).map((v) => (typeof v === 'number' ? v : 0)) })).filter((s) => s.nums.some((n) => n !== 0) || g.series.length === 1);
  const max = Math.max(...series.flatMap((s) => s.nums), 0);
  const passo = max <= 0 ? 0.2 : 10 ** Math.floor(Math.log10(max / 5)) * ([1, 2, 2.5, 5, 10].find((k) => (max / 5) / 10 ** Math.floor(Math.log10(max / 5)) <= k) ?? 10);
  const topo = max <= 0 ? 1 : Math.ceil(max / passo) * passo;
  const fmt = livro.estilos[folha.celulas.get(g.series[0]?.valores[0] ?? '')?.s ?? 0]?.formato ?? 'General';
  const marcas = Array.from({ length: Math.round(topo / passo) + 1 }, (_, i) => i * passo);
  return (
    <figure className="xl-desenho xl-grafico" style={pos} role="img" aria-label={`${g.titulo ?? 'Gráfico'}: ${nomes.map((n, i) => `${n} ${formatar(series[0]?.nums[i] ?? 0, fmt)}`).join(', ')}`}>
      {g.titulo && <figcaption style={{ fontSize: 14 * z }}>{g.titulo}</figcaption>}
      <div className="xl-plot">
        <div className="xl-eixo" style={{ fontSize: 9 * z }}>
          {marcas.slice().reverse().map((m) => <span key={m}>{formatar(m, fmt)}</span>)}
        </div>
        <div className="xl-area">
          {marcas.map((m) => <i key={m} style={{ bottom: `${(m / topo) * 100}%` }} />)}
          {nomes.map((n, i) => (
            <span key={i} className="xl-grupo" title={`${n}: ${series.map((s) => formatar(s.nums[i], fmt)).join(' · ')}`}>
              {series.map((s) => <b key={s.nome} style={{ height: `${(s.nums[i] / topo) * 100}%`, background: s.cor }} />)}
            </span>
          ))}
        </div>
      </div>
      <div className="xl-cats" style={{ fontSize: 8.5 * z, height: 96 * z }}>
        {nomes.map((n, i) => <span key={i}>{n}</span>)}
      </div>
    </figure>
  );
}
