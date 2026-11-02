import { existsSync, readFileSync } from 'node:fs';
import { calcular, formatar } from './calculo';
import { avaliar, deslocar, Erro } from './formula';
import { exportarPlanilha, gravarDigitado, lerDigitado, lerPlanilha, preenchimentos } from './planilha';
import { lerLivro } from './visual';

describe('fórmulas', () => {
  const celulas: Record<string, number | string | null> = { A1: 2, A2: 3, A3: 'SIM', A4: null, B1: 'SIM', B2: 'não', B3: 'SIM', C1: 0 };
  const ler = (r: string) => celulas[r] ?? null;

  it('soma, divide e trata erro', () => {
    expect(avaliar('SUM(A1:A4)', ler)).toBe(5);
    expect(avaliar('A1/C1*100', ler)).toBeInstanceOf(Erro);
    expect(avaliar('IFERROR(A1/C1*100,0)', ler)).toBe(0);
    expect(avaliar('IFERROR(A2/A1*100,0)', ler)).toBe(150);
  });

  it('conta como o Excel', () => {
    expect(avaliar(' COUNTIF(B1:B3,A3)/COUNTA(A1:A4)', ler)).toBeCloseTo(2 / 3);
    expect(avaliar('COUNTIF(A1:A3,">2")', ler)).toBe(1);
    expect(avaliar('COUNTIF(A1:A4,Z9)', ler)).toBe(0);
  });

  it('desloca fórmulas compartilhadas sem mexer no que é fixo', () => {
    expect(deslocar('IFERROR(J4/I4*100,0)', 2, 0)).toBe('IFERROR(J6/I6*100,0)');
    expect(deslocar('SUM($A$1:B2)+"A1"', 1, 1)).toBe('SUM($A$1:C3)+"A1"');
  });

  it('formata como a planilha mostra', () => {
    expect(formatar(0.0625, '[h]:mm;@')).toBe('1:30');
    expect(formatar(3.6458333333333335, '[h]:mm;@')).toBe('87:30');
    expect(formatar(0.18181818, '0%')).toBe('18%');
    expect(formatar(10.714285714, '0.00')).toBe('10,71');
    expect(formatar(46325, 'dd/mm/yyyy')).toBe('30/10/2026');
    expect(formatar(1234.5, '_-* #,##0.00_-;\\-* #,##0.00_-;_-* " - "??_-;_-@')).toBe('1.234,50');
    expect(formatar(0, '_-* #,##0.00_-;\\-* #,##0.00_-;_-* " - "??_-;_-@')).toBe('-');
  });
});

const ARQUIVO = 'fixtures/planilha.xlsx';

describe.skipIf(!existsSync(ARQUIVO))('planilha desenhada', () => {
  const buf = () => new Uint8Array(readFileSync(ARQUIVO));

  it('lê as três abas com estilos, mesclas e o gráfico', async () => {
    const livro = await lerLivro(buf());
    expect(livro.folhas.map((f) => f.nome)).toEqual(['MAPA_AT', 'CICLO_REG', 'Instruções']);
    const ciclo = livro.folhas[1];
    expect(ciclo.cor).toBe('#00B050');
    expect(ciclo.mesclas).toContainEqual({ r: 1, c: 8, rs: 1, cs: 4 });
    expect(livro.estilos[ciclo.celulas.get('C1')!.s].fundo).toBe('#2E128E');
    const mapa = livro.folhas[0];
    expect(mapa.desenhos.some((d) => d.grafico?.categorias.length === 22)).toBe(true);
    expect(mapa.condicionais.some((c) => c.igual === 'SIM' && c.refs.has('C42'))).toBe(true);
  });

  it('recalcula com os dados do app', async () => {
    const original = buf();
    const livro = await lerLivro(original);
    const layout = await lerPlanilha(original);
    const tarefas = layout.tarefas.map((t) => (t.key === '0:1' ? { ...t, chEfetivaMin: 100, questoes: 20, acertos: 15 } : t));
    const trocas = new Map(preenchimentos(layout, layout.disciplinas, tarefas).filter((p) => p.aba === 'CICLO').map((p) => [p.ref, p.valor]));
    const ciclo = livro.folhas.find((f) => f.nome === 'CICLO_REG')!;
    const ler = calcular(ciclo, trocas);
    expect(formatar(ler('F2'), '[h]:mm;@')).toBe('1:40');
    expect(ler('K4')).toBe(75);
    expect(ler('I25')).toBe(20);
    const mapa = livro.folhas.find((f) => f.nome === 'MAPA_AT')!;
    expect(calcular(mapa, new Map())('F12')).toBeCloseTo(4 / 22);
    expect(calcular(mapa, new Map())('F28')).toBe(0);
  });

  it('sem dados novos, toda fórmula dá o mesmo valor que o Excel salvou', async () => {
    const livro = await lerLivro(buf());
    const diferentes: string[] = [];
    for (const f of livro.folhas) {
      const ler = calcular(f, new Map());
      for (const [ref, c] of f.celulas) {
        if (!c.formula) continue;
        const v = ler(ref);
        const ok = typeof c.valor === 'number' && typeof v === 'number' ? Math.abs(c.valor - v) < 1e-9 : String(c.valor ?? '') === String(v ?? '');
        if (!ok) diferentes.push(`${f.nome}!${ref} =${c.formula} → ${String(v)} (Excel: ${String(c.valor)})`);
      }
    }
    expect(diferentes).toEqual([]);
  });

  it('o .xlsx baixado mostra a data como data', async () => {
    const original = buf();
    const layout = await lerPlanilha(original);
    const tarefas = layout.tarefas.map((t) => (t.key === '0:1' ? { ...t, data: '2026-10-30', feita: true } : t));
    const livro = await lerLivro(await exportarPlanilha(original, layout.disciplinas, tarefas));
    const ciclo = livro.folhas.find((f) => f.nome === 'CICLO_REG')!;
    const c = ciclo.celulas.get('B4')!;
    expect(formatar(c.valor, livro.estilos[c.s].formato)).toBe('30/10/2026');
    expect(livro.estilos[c.s].fundo).toBe(livro.estilos[ciclo.celulas.get('B5')!.s].fundo);
  });
});

describe('editar pela planilha', () => {
  const data = { tipo: 'tarefa', key: '0:1', campo: 'data' } as const;
  const ch = { tipo: 'tarefa', key: '0:1', campo: 'chEfetivaMin' } as const;
  const tr = { tipo: 'aula', disciplina: 'DC', n: 1, campo: 'tr' } as const;

  it('lê o que foi digitado em cada coluna', () => {
    expect(lerDigitado(data, '30/10/2026')).toEqual({ valor: '2026-10-30' });
    expect(lerDigitado(data, '31/02/2026')).toEqual({ erro: 'Essa data não existe.' });
    expect(lerDigitado(ch, '1:35')).toEqual({ valor: 95 });
    expect(lerDigitado(ch, '')).toEqual({ valor: null });
    expect(lerDigitado(tr, 'sim')).toEqual({ valor: true });
    expect(lerDigitado({ tipo: 'tarefa', key: '0:1', campo: 'questoes' }, '1,5')).toEqual({ erro: 'Use um número inteiro.' });
  });

  it('grava no dado do app e marca a tarefa como feita', () => {
    const d = {
      disciplinas: [{ key: 'DC', nome: 'DC', nomeOriginal: 'DC', modulo: 1 as const, questoes: null, trCol: 'B', aulas: [{ n: 1, tr: false, qtd: null, acertos: null, row: 42 }] }],
      tarefas: [{ key: '0:1', trilha: 0, num: 1, disciplina: 'X', descricao: '', chMin: 90, feita: false, data: null, chEfetivaMin: null, questoes: null, acertos: null, row: 4 }],
    };
    gravarDigitado(d, ch, 95);
    expect(d.tarefas[0]).toMatchObject({ chEfetivaMin: 95, feita: true });
    gravarDigitado(d, ch, null);
    expect(d.tarefas[0].feita).toBe(false);
    gravarDigitado(d, tr, true);
    expect(d.disciplinas[0].aulas[0].tr).toBe(true);
  });
});
