import type { Dados, Tarefa } from './model';
import { desempenhoPorAssunto, historicoPorTarefa, medirAnalytics, sessoesNoDia } from './analytics';
import { aPlanejar, atrasada, colocar, domingoDaSemana, encaixar, estudosDaSessao, gruposDeTrilha, guardarSessao, hoje, horarios, juntar, minutosPorDia, nomeTipo, ordenadas, pendentes, plano, replanejar, restanteMin, revisoesDe, simularFolgas, somarDias, teoriaRevisada, tipoTarefa, trilhasNovas, ultimoDiaDe } from './logica';

function tarefa(n: number, extra: Partial<Tarefa> = {}): Tarefa {
  return { key: `1:${n}`, trilha: 1, num: n, disciplina: 'PORTUGUÊS', descricao: '', chMin: 90, feita: false, data: null, chEfetivaMin: null, questoes: null, acertos: null, row: n, ...extra };
}

function dados(tarefas: Tarefa[]): Dados {
  return { versao: 1, atualizadoEm: '', minutosPorDia: 270, disciplinas: [], tarefas, sessao: null, notas: [] };
}

const nums = (m: Map<string, Tarefa[]>, dia: string) => (m.get(dia) ?? []).map((t) => t.num);

describe('filtros do Analytics', () => {
  const h = '2026-01-04'; // domingo
  const d = dados([
    tarefa(1, { feita: true, data: '2025-12-31', chEfetivaMin: 60, questoes: 10, acertos: 9 }),
    tarefa(2, { feita: true, data: '2026-01-03', chEfetivaMin: 30, questoes: 5, acertos: 4 }),
    tarefa(3, { feita: true, data: h, questoes: 20, acertos: 12, estudos: [
      { dia: '2026-01-03', hora: '23:30', min: 30 },
      { dia: h, hora: '00:00', min: 20 },
    ] }),
    tarefa(4, { estudos: [{ dia: h, hora: null, min: 10 }] }),
    tarefa(5, { feita: true, data: '2026-01-05', chEfetivaMin: 90, questoes: 15, acertos: 15 }),
  ]);

  it('filtra hoje pelo dia dos trechos e das questões registradas', () => {
    expect(medirAnalytics(d, 'hoje', h)).toMatchObject({
      inicio: h, fim: h, minTotal: 30, qTotal: 20, aTotal: 12,
      pontos: [{ dia: h, min: 30, q: 20, a: 12 }],
    });
  });

  it('vira a semana no domingo e agrupa o histórico pela mesma regra', () => {
    expect(medirAnalytics(d, 'semana', h)).toMatchObject({ inicio: h, fim: '2026-01-10', minTotal: 30, qTotal: 20 });
    expect(medirAnalytics(d, 'semana', h, -1)).toMatchObject({
      inicio: '2025-12-28', fim: '2026-01-03', minTotal: 120, qTotal: 15,
    });
    expect(medirAnalytics(d, 4, h).pontos).toEqual([
      { dia: '2025-12-28', min: 120, q: 15, a: 13 },
      { dia: h, min: 30, q: 20, a: 12 },
    ]);
  });

  it('usa meses do calendário, inclusive dezembro e fevereiro bissexto', () => {
    expect(medirAnalytics(d, 'mes', h)).toMatchObject({ inicio: '2026-01-01', fim: '2026-01-31', minTotal: 90, qTotal: 25 });
    expect(medirAnalytics(d, 'mes', h, -1)).toMatchObject({ inicio: '2025-12-01', fim: '2025-12-31', minTotal: 60, qTotal: 10 });
    expect(medirAnalytics(dados([]), 'mes', '2024-03-31', -1)).toMatchObject({ inicio: '2024-02-01', fim: '2024-02-29', minTotal: 0, qTotal: 0 });
  });

  it('lista cada trecho no dia estudado, com horários em ordem e registros antigos sem hora', () => {
    const comSessoes = dados([
      ...d.tarefas,
      tarefa(6, { estudos: [{ dia: h, hora: '15:00', min: 55 }, { dia: h, hora: '08:00', min: 35 }] }),
      tarefa(7, { plano: h }),
    ]);
    const registros = (dia: string) => sessoesNoDia(comSessoes, dia)
      .map(({ tarefa, estudo }) => [tarefa.num, estudo.hora, estudo.min]);
    expect(registros(h)).toEqual([[3, '00:00', 20], [6, '08:00', 35], [6, '15:00', 55], [4, null, 10]]);
    expect(registros('2026-01-03')).toEqual([[3, '23:30', 30], [2, null, 30]]);
    expect(registros('2026-01-02')).toEqual([]);
  });
});

describe('acertos por assunto', () => {
  const h = '2026-01-04';
  const concluida = (n: number, descricao: string, questoes: number, acertos: number | null, extra: Partial<Tarefa> = {}) =>
    tarefa(n, { feita: true, data: h, descricao, questoes, acertos, ...extra });

  it('soma resultados por título e disciplina dentro do período, incluindo a mentoria', () => {
    const d = dados([
      concluida(1, 'Estudo da Teoria do Capítulo “Ortografia e Acentuação”, até o item “Hiato”.', 5, 4),
      concluida(2, 'Revisão do Capítulo "ORTOGRAFIA E ACENTUACAO" e resolução de questões.', 15, 11),
      concluida(3, 'Ortografia e Acentuação', 10, 7, { mentoria: { semana: h, tipo: 'exercicio' } }),
      concluida(4, 'Revisão do Capítulo “Ortografia e Acentuação”.', 7, 1, { disciplina: 'Outra disciplina' }),
      concluida(5, 'Revisão do Capítulo “Ortografia e Acentuação”.', 20, 20, { data: '2026-01-03' }),
    ]);
    expect(desempenhoPorAssunto(d, medirAnalytics(d, 'hoje', h).tarefas)).toEqual([
      { chave: 'OUTRA DISCIPLINA:ORTOGRAFIA E ACENTUACAO', nome: 'Ortografia e Acentuação', disciplina: 'Outra disciplina', questoes: 7, questoesComResultado: 7, acertos: 1 },
      { chave: 'PORTUGUES:ORTOGRAFIA E ACENTUACAO', nome: 'Ortografia e Acentuação', disciplina: 'Português', questoes: 30, questoesComResultado: 30, acertos: 22 },
    ]);
  });

  it('recupera o título da aula numerada e mantém questões sem resultado fora do percentual', () => {
    const d = dados([
      tarefa(1, { descricao: 'Estudo da aula 01 (Aspectos Introdutórios) toda a teoria.', data: '2026-01-03', feita: true }),
      concluida(2, 'Revisão da aula 1 e resolução de questões.', 5, 0),
      concluida(3, 'Revisão da aula 01 e resolução de questões.', 10, null),
      concluida(4, 'Revisão das questões erradas da Trilha.', 3, 1, { num: null, key: '1:EXTRA' }),
    ]);
    expect(desempenhoPorAssunto(d, medirAnalytics(d, 'hoje', h).tarefas)).toMatchObject([
      { nome: 'Aspectos Introdutórios', questoes: 15, questoesComResultado: 5, acertos: 0 },
      { nome: 'Sem assunto identificado', questoes: 3, questoesComResultado: 3, acertos: 1 },
    ]);
  });

  it('agrupa partes de um capítulo e reconhece títulos com uma aspa faltando na planilha', () => {
    const d = dados([
      concluida(1, 'Revisão do Capítulo “Atos administrativos (Parte 1)” e resolução de questões.', 9, 6),
      concluida(2, 'Revisão do Capítulo “Atos administrativos (Parte 2)” e resolução de questões.', 11, 9),
      concluida(3, 'Estudo/Revisão do Capítulo “conceito de tributos - toda a teoria.', 3, 2),
      concluida(4, 'Revisão do Capítulo “Conceito de tributos” e resolução de questões.', 7, 6),
    ]);
    expect(desempenhoPorAssunto(d, d.tarefas)).toMatchObject([
      { nome: 'Atos administrativos', questoes: 20, acertos: 15 },
      { nome: 'conceito de tributos', questoes: 10, acertos: 8 },
    ]);
  });

  it('mostra o histórico do assunto em uma tarefa planejada, contando só os resultados dela por disciplina', () => {
    const disciplina = 'DIREITO CONSTITUCIONAL';
    const mentoria = { semana: h, tipo: 'exercicio' as const };
    const planejada = tarefa(1, { disciplina, mentoria, plano: h, descricao: 'Direitos e Garantias Fundamentais - Direito Social' });
    const antiga = concluida(2, 'Revisão do Capítulo “Direitos Sociais”.', 20, 15, {
      disciplina, data: '2025-11-12', estudos: [
        { dia: '2025-11-10', hora: null, min: 20 },
        { dia: '2025-11-12', hora: null, min: 25 },
      ],
    });
    const recente = concluida(3, 'Direito Social', 5, 0, { disciplina, mentoria, data: '2026-01-02' });
    const semData = concluida(4, 'Direitos Sociais', 5, null, { disciplina, mentoria, data: null });
    const d = dados([
      planejada, antiga, recente, semData,
      concluida(5, 'Direitos e Garantias Fundamentais', 40, 39, { disciplina, mentoria }),
      concluida(6, 'Direito Social', 40, 39, { disciplina: 'Outra disciplina', mentoria }),
      tarefa(7, { disciplina, mentoria, descricao: 'Direitos Sociais', questoes: 40, acertos: 39 }),
      tarefa(8, { disciplina, mentoria, descricao: 'Nacionalidade' }),
      tarefa(9, { disciplina, num: null, descricao: 'Revisão das questões erradas da Trilha.' }),
    ]);
    const historicos = historicoPorTarefa(d);
    const sociais = historicos.get(planejada.key);
    expect(sociais).toMatchObject({ nome: 'Direitos Sociais', questoes: 30, acertos: 15, questoesComResultado: 25 });
    expect(sociais?.registros.map(({ tarefa }) => tarefa.key)).toEqual([recente.key, antiga.key, semData.key]);
    expect(historicos.get('1:8')).toMatchObject({ questoes: 0, registros: [] });
    expect(historicos.has('1:9')).toBe(false);
  });
});

describe('plano da semana', () => {
  const h = hoje();
  const amanha = somarDias(h, 1);
  const ontem = somarDias(h, -1);

  it.each([
    ['2026-12-27', '2026-12-27'],
    ['2027-01-02', '2026-12-27'],
    ['2027-01-03', '2027-01-03'],
  ])('começa no domingo para %s', (dia, domingo) => {
    expect(domingoDaSemana(dia)).toBe(domingo);
  });

  it('só coloca nos dias o que foi planejado ou feito; nada é distribuído sozinho', () => {
    const d = dados([tarefa(1, { feita: true, data: ontem }), tarefa(2, { plano: amanha }), tarefa(3), tarefa(4)]);
    const p = plano(d, ontem, amanha);
    expect(nums(p, ontem)).toEqual([1]);
    expect(nums(p, h)).toEqual([]);
    expect(nums(p, amanha)).toEqual([2]);
    expect(aPlanejar(d).map((t) => t.num)).toEqual([3, 4]);
  });

  it('mover uma tarefa não mexe nas outras', () => {
    const d = dados([tarefa(1, { plano: h }), tarefa(2, { plano: h }), tarefa(3, { plano: h })]);
    d.tarefas[0].plano = amanha;
    const p = plano(d, h, amanha);
    expect(nums(p, h)).toEqual([2, 3]);
    expect(nums(p, amanha)).toEqual([1]);
  });

  it('a tarefa planejada para um dia que passou continua lá, atrasada', () => {
    const d = dados([tarefa(1, { plano: ontem })]);
    expect(nums(plano(d, ontem, h), ontem)).toEqual([1]);
    expect(atrasada(d, d.tarefas[0])).toBe(true);
    expect(aPlanejar(d)).toEqual([]);
  });
});

describe('transição para a mentoria', () => {
  const sexta = '2026-12-11';
  const sabado = '2026-12-12';
  const marco = tarefa(78, { feita: true, data: '2026-12-10', chEfetivaMin: 50 });
  const antigaComDia = tarefa(79, { plano: sexta, hora: '08:00', estudos: [{ dia: '2026-12-10', hora: '18:00', min: 20 }] });
  const antigaSemDia = tarefa(80);
  const mentoria = (num: number, extra: Partial<Tarefa> = {}) => tarefa(num, {
    key: `mentoria:2026-12-06:${num}`,
    mentoria: { semana: '2026-12-06', tipo: 'estudo' },
    descricao: 'Crase',
    ...extra,
  });
  const primeiro = mentoria(1, { plano: sexta });
  const segundo = mentoria(2, { plano: sexta });
  const terceiro = mentoria(3);
  const d: Dados = {
    ...dados([segundo, antigaComDia, terceiro, marco, antigaSemDia, primeiro]),
    preEditalEncerrado: { tarefaKey: marco.key, dia: marco.data! },
    agenda: [[], [], [], [], [{ inicio: '08:00', fim: '09:30' }], [], []],
  };

  it('mantém o estudo real e tira só as antigas pendências das filas e dos horários', () => {
    const semana = plano(d, '2026-12-10', sabado);
    expect(semana.get('2026-12-10')!.map((t) => t.key)).toEqual([antigaComDia.key, marco.key]);
    expect(semana.get(sexta)!.map((t) => t.key)).toEqual([primeiro.key, segundo.key]);
    expect(minutosPorDia(d).get('2026-12-10')).toBe(70);
    expect(pendentes(d)).toEqual([primeiro, segundo, terceiro]);
    expect(aPlanejar(d)).toEqual([terceiro]);
    expect(atrasada(d, antigaComDia, sabado)).toBe(false);
    expect(atrasada(d, primeiro, sabado)).toBe(true);
    expect(ultimoDiaDe(d, antigaComDia)).toBeNull();
    expect(replanejar(d, sexta, true, null, sabado).antes.map((p) => p.key)).toEqual([primeiro.key, segundo.key]);
    const semNovasMarcadas = { ...d, tarefas: [marco, antigaComDia, antigaSemDia, terceiro] };
    expect(encaixar(semNovasMarcadas, [antigaSemDia.key, terceiro.key], sexta, null, sexta).colocadas).toMatchObject([
      { key: terceiro.key, dia: sexta, hora: '08:00' },
    ]);
  });

  it('reaproveita o edital sem misturar grupos, revisões ou importação da planilha', () => {
    const revisao = mentoria(4, { mentoria: { semana: '2026-12-06', tipo: 'revisao' } });
    const outroAssunto = mentoria(3, { descricao: 'Regência' });
    const resumo = mentoria(5, { mentoria: { semana: '2026-12-06', tipo: 'resumo' } });
    const tarefas = ordenadas({ ...d, tarefas: [marco, primeiro, outroAssunto, revisao, resumo] });
    expect(teoriaRevisada(tarefas, revisao)).toBe(primeiro);
    expect(nomeTipo(resumo)).toBe('resumo/mapa mental');
    expect([...gruposDeTrilha(tarefas).values()].map((ts) => ts.length)).toEqual([1, 4]);
    const nova = { disciplinas: [], tarefas: [tarefa(1)] };
    expect(trilhasNovas(dados([primeiro]), nova)).toEqual([1]);
    const atualizada = juntar(d, nova);
    expect(atualizada.preEditalEncerrado).toEqual(d.preEditalEncerrado);
    expect(atualizada.tarefas.find((t) => t.key === primeiro.key)).toEqual(primeiro);
  });
});

describe('encaixe na agenda', () => {
  const seg = '2026-11-02'; // uma segunda-feira no futuro
  const ter = '2026-11-03';
  const agenda = [[{ inicio: '08:00', fim: '11:00' }, { inicio: '14:00', fim: '17:00' }], [], [{ inicio: '19:00', fim: '20:00' }], [], [], [], []];
  const base = (ts: Tarefa[]) => ({ ...dados(ts), agenda });

  it('encaixa na ordem da trilha nos horários de cada dia e pula dias de folga', () => {
    const d = base([1, 2, 3, 4, 5].map((n) => tarefa(n)));
    const r = encaixar(d, d.tarefas.map((t) => t.key), seg, null, seg);
    expect(r.colocadas.map((c) => `${c.dia} ${c.hora}`)).toEqual([
      `${seg} 08:00`, `${seg} 09:30`, `${seg} 14:00`, `${seg} 15:30`, '2026-11-04 19:00',
    ]);
    // A 5ª tem 1h na quarta e continua na segunda seguinte.
    expect(r.colocadas[4].partes).toEqual([{ dia: '2026-11-04', hora: '19:00', min: 60 }, { dia: '2026-11-09', hora: '08:00', min: 30 }]);
    expect(r.colocadas.some((c) => c.dia === ter)).toBe(false);
  });

  it('a sobra da janela recebe o começo da próxima tarefa, que continua no próximo horário', () => {
    // Segunda 08:00–11:20 e 14:00–17:00: três de 1h30 → a terceira fica 20 min de manhã e 1h10 à tarde.
    const d = { ...dados([1, 2, 3].map((n) => tarefa(n))), agenda: [[{ inicio: '08:00', fim: '11:20' }, { inicio: '14:00', fim: '17:00' }], [], [], [], [], [], []] };
    const r = encaixar(d, d.tarefas.map((t) => t.key), seg, null, seg);
    expect(r.colocadas[2].partes).toEqual([{ dia: seg, hora: '11:00', min: 20 }, { dia: seg, hora: '14:00', min: 70 }]);
    for (const c of r.colocadas) colocar(d.tarefas.find((t) => t.key === c.key)!, c);
    const p = plano(d, seg, seg).get(seg)!;
    expect(p.map((t) => `${t.hora} ${t.num} ${t.chMin}`)).toEqual(['08:00 1 90', '09:30 2 90', '11:00 3 20', '14:00 3 70']);
    expect(p[3].parte).toEqual({ i: 1, n: 2 });
  });

  it('sobra menor que 15 min fica livre; tarefa já dividida ocupa os pedaços dela', () => {
    const d = { ...dados([tarefa(1, { chMin: 170 }), tarefa(2)]), agenda: [[{ inicio: '08:00', fim: '11:00' }], [{ inicio: '08:00', fim: '11:00' }], [], [], [], [], []] };
    const r = encaixar(d, ['1:1', '1:2'], seg, null, seg);
    expect(r.colocadas[1].partes).toEqual([{ dia: ter, hora: '08:00', min: 90 }]);
    colocar(d.tarefas[0], { dia: seg, hora: '08:00', partes: [{ dia: seg, hora: '08:00', min: 100 }, { dia: ter, hora: '08:00', min: 70 }] });
    expect(encaixar(d, ['1:2'], seg, null, seg).colocadas[0].partes).toEqual([{ dia: seg, hora: '09:40', min: 80 }, { dia: ter, hora: '09:10', min: 10 }]);
  });

  it('não usa horário já ocupado e nunca mexe nas tarefas que já têm dia', () => {
    const d = base([tarefa(1, { plano: seg, hora: '08:00' }), tarefa(2), tarefa(3)]);
    const r = encaixar(d, ['1:2', '1:3'], seg, null, seg);
    expect(r.colocadas.map((c) => c.hora)).toEqual(['09:30', '14:00']);
    expect(r.colocadas.some((c) => c.key === '1:1')).toBe(false);
  });

  it('hoje, só depois da hora atual', () => {
    const d = base([tarefa(1)]);
    const r = encaixar(d, ['1:1'], seg, 9 * 60, seg);
    expect(r.colocadas[0]).toMatchObject({ dia: seg, hora: '09:00' });
  });

  it('tarefa maior que qualquer janela é dividida; sem agenda nenhuma, avisa', () => {
    const d = base([tarefa(1, { chMin: 240 })]);
    expect(encaixar(d, ['1:1'], seg, null, seg).colocadas[0].partes).toEqual([{ dia: seg, hora: '08:00', min: 180 }, { dia: seg, hora: '14:00', min: 60 }]);
    expect(encaixar(dados([tarefa(1)]), ['1:1'], seg, null, seg).semEspaco).toEqual(['1:1']);
  });
});

describe('replanejar depois de um imprevisto', () => {
  const seg = '2026-11-02';
  const qua = '2026-11-04';
  const manha = [{ inicio: '08:00', fim: '11:00' }];
  const tarde = [{ inicio: '14:00', fim: '15:30' }];
  const semana = (dia: typeof manha) => [dia, dia, dia, dia, dia, [], []];

  it('concluídas e o que vem antes da data não mudam; o resto vai para os horários novos, na mesma ordem', () => {
    const d = { ...dados([
      tarefa(1, { feita: true, data: seg }),
      tarefa(2, { plano: seg, hora: '09:30' }),
      tarefa(3, { plano: qua, hora: '08:00' }),
      tarefa(4, { plano: qua, hora: '09:30' }),
      tarefa(5, { plano: '2026-11-05', hora: '08:00' }),
      tarefa(6),
    ]), agenda: semana(tarde) };
    const r = replanejar(d, qua, false, null, seg);
    expect(r.colocadas.map((c) => `${c.key} ${c.dia} ${c.hora}`)).toEqual([
      `1:3 ${qua} 14:00`, '1:4 2026-11-05 14:00', '1:5 2026-11-06 14:00',
    ]);
    expect(r.antes.map((a) => a.key)).toEqual(['1:3', '1:4', '1:5']);
  });

  it('respeita a ordem que você arrumou, mesmo fora da ordem da trilha', () => {
    const d = { ...dados([tarefa(1, { plano: qua, hora: '09:30' }), tarefa(2, { plano: qua, hora: '08:00' })]), agenda: semana(tarde) };
    expect(replanejar(d, qua, false, null, seg).colocadas.map((c) => c.key)).toEqual(['1:2', '1:1']);
  });

  it('dia de imprevisto fica vazio e as atrasadas entram se você pedir', () => {
    const d = { ...dados([tarefa(1, { plano: seg, hora: '08:00' }), tarefa(2, { plano: qua, hora: '08:00' })]), agenda: semana(manha), folgas: [qua] };
    const sem = replanejar(d, qua, false, null, '2026-11-03');
    expect(sem.colocadas.map((c) => `${c.key} ${c.dia}`)).toEqual(['1:2 2026-11-05']);
    const com = replanejar(d, qua, true, null, '2026-11-03');
    expect(com.colocadas.map((c) => `${c.key} ${c.dia} ${c.hora}`)).toEqual(['1:1 2026-11-05 08:00', '1:2 2026-11-05 09:30']);
  });
});

describe('vistas da semana', () => {
  const seg = '2026-11-02';
  const ter = '2026-11-03';
  const qua = '2026-11-04';
  const agenda = [[{ inicio: '08:00', fim: '11:00' }, { inicio: '14:00', fim: '17:00' }], [{ inicio: '08:00', fim: '11:00' }], [{ inicio: '08:00', fim: '11:00' }], [], [], [], []];

  it('horário: quem tem hora fica nela; o resto ocupa os vãos a partir do começo da agenda', () => {
    const d = { ...dados([tarefa(1, { feita: true, data: seg, chEfetivaMin: 60 }), tarefa(2, { plano: seg, hora: '08:30' }), tarefa(3, { plano: seg })]), agenda };
    const p = horarios(d, seg, plano(d, seg, seg).get(seg)!);
    expect(p.map((x) => `${x.t.num} ${x.ini}-${x.fim}`)).toEqual(['2 510-600', '1 600-660', '3 660-750']);
  });

  it('simular imprevisto não altera os dados e mostra o novo fim do plano', () => {
    const d = { ...dados([tarefa(1, { plano: seg, hora: '08:00' }), tarefa(2, { plano: ter, hora: '08:00' }), tarefa(3, { plano: qua, hora: '08:00' })]), agenda };
    const s = simularFolgas(d, [ter], null, seg)!;
    expect(s.folgas).toEqual([ter]);
    expect(s.colocadas.map((c) => `${c.key} ${c.dia}`)).toEqual([`1:2 ${qua}`, `1:3 ${qua}`]);
    expect(s.fimAntes).toBe(qua);
    expect(s.fimDepois).toBe(qua);
    expect(d.folgas).toBeUndefined();
    expect(d.tarefas[1].plano).toBe(ter);
    expect(simularFolgas(d, ['2026-11-01'], null, seg)).toBeNull();
  });
});

test('revisão aponta para a última teoria da mesma disciplina', () => {
  const todas = [
    tarefa(1, { descricao: 'Estudo da Teoria do Capítulo “Ortografia”.' }),
    tarefa(2, { disciplina: 'DIREITO TRIBUTÁRIO', descricao: 'Estudo/Revisão do Capítulo “Conceito de tributos” - toda a teoria.' }),
    tarefa(3, { descricao: 'Estudo da Teoria do Capítulo “Classes”.' }),
    tarefa(4, { disciplina: 'DIREITO TRIBUTÁRIO', descricao: 'Revisão do Capítulo “Conceito de tributos” e resolução de questões.' }),
    tarefa(5, { descricao: 'Revisão do Capítulo “Classes” e resolução de 30 questões.' }),
    tarefa(6, { num: null, key: '1:EXTRA', disciplina: 'LIMPE OS ERROS', descricao: 'Revisão das questões erradas da Trilha.' }),
  ];
  expect(todas.map(tipoTarefa)).toEqual(['teoria', 'misto', 'teoria', 'revisao', 'revisao', 'revisao']);
  expect(teoriaRevisada(todas, todas[3])?.num).toBe(2);
  expect(teoriaRevisada(todas, todas[4])?.num).toBe(3);
  expect(teoriaRevisada(todas, todas[5])).toBeNull();
  expect(revisoesDe(todas, todas[2]).map((t) => t.num)).toEqual([5]);
  expect(revisoesDe(todas, todas[0])).toEqual([]);
});

describe('estudo real (trechos)', () => {
  const seg = '2026-11-09';
  const ter = '2026-11-10';
  const agenda = [[{ inicio: '08:00', fim: '11:00' }, { inicio: '14:00', fim: '17:00' }], [{ inicio: '08:00', fim: '11:00' }, { inicio: '14:00', fim: '17:00' }], [], [], [], [], []];
  const ms = (dia: string, hm: string) => new Date(`${dia}T${hm}:00`).getTime();

  it('a sessão vira um trecho por período, juntando pausas curtas e partindo à meia-noite', () => {
    const s = {
      tarefaKey: '1:1',
      acumuladoMs: 0,
      rodandoDesde: null,
      trechos: [
        { ini: ms(seg, '11:30'), fim: ms(seg, '12:00') },
        { ini: ms(seg, '12:03'), fim: ms(seg, '12:10') }, // pausa de 3 min: mesmo trecho
        { ini: ms(seg, '23:40'), fim: ms(ter, '00:20') }, // passa da meia-noite
        { ini: ms(ter, '14:00'), fim: ms(ter, '15:00') },
      ],
    };
    s.acumuladoMs = s.trechos.reduce((x, t) => x + t.fim - t.ini, 0);
    expect(estudosDaSessao(s, ms(ter, '16:00'))).toEqual([
      { dia: seg, hora: '11:30', min: 37 },
      { dia: seg, hora: '23:40', min: 20 },
      { dia: ter, hora: '00:00', min: 20 },
      { dia: ter, hora: '14:00', min: 60 },
    ]);
  });

  it('sessão antiga, sem trechos, entra sem hora; o que está rodando entra com hora', () => {
    const s = { tarefaKey: '1:1', acumuladoMs: 30 * 60_000, rodandoDesde: ms(ter, '14:00') };
    expect(estudosDaSessao(s, ms(ter, '14:45'))).toEqual([{ dia: ter, hora: null, min: 30 }, { dia: ter, hora: '14:00', min: 45 }]);
  });

  it('concluída e continuada em outro dia: cada trecho fica no seu dia e hora', () => {
    const d = { ...dados([tarefa(1, { num: null, key: '1:EXTRA', feita: true, data: seg, chEfetivaMin: 30 })]), agenda };
    d.sessao = { tarefaKey: '1:EXTRA', acumuladoMs: 60 * 60_000, rodandoDesde: null, trechos: [{ ini: ms(ter, '14:00'), fim: ms(ter, '15:00') }] };
    guardarSessao(d, ms(ter, '15:10'));
    const t = d.tarefas[0];
    expect(t.estudos).toEqual([{ dia: seg, hora: null, min: 30 }, { dia: ter, hora: '14:00', min: 60 }]);
    expect(t).toMatchObject({ feita: true, chEfetivaMin: 90, data: ter });
    expect(d.sessao).toBeNull();
    const p = plano(d, seg, ter);
    expect(p.get(seg)!.map((x) => x.chEfetivaMin)).toEqual([30]);
    expect(horarios(d, ter, p.get(ter)!).map((x) => `${x.ini}-${x.fim}`)).toEqual(['840-900']);
    expect(minutosPorDia(d).get(ter)).toBe(60);
  });

  it('pendente começada: o estudado fica onde foi feito e o plano mostra só o que falta', () => {
    const d = { ...dados([tarefa(1, { plano: ter, hora: '14:00', estudos: [{ dia: seg, hora: '11:30', min: 30 }] }), tarefa(2)]), agenda: [[], [{ inicio: '14:00', fim: '17:00' }], [], [], [], [], []] };
    expect(restanteMin(d.tarefas[0])).toBe(60);
    const p = plano(d, seg, ter);
    expect(p.get(seg)!.map((x) => [x.num, x.feita, x.hora, x.trecho?.parcial])).toEqual([[1, true, '11:30', true]]);
    expect(p.get(ter)!.map((x) => [x.num, x.feita, x.hora, x.chMin])).toEqual([[1, false, '14:00', 60]]);
    // O encaixe conta só o que falta: a 2 entra às 15:00, logo depois.
    expect(encaixar(d, ['1:2'], ter, null, ter).colocadas[0]).toMatchObject({ dia: ter, hora: '15:00' });
  });
});
