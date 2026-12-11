// Formato do arquivo dados.json salvo no GitHub.

export interface Aula {
  n: number;
  tr: boolean; // teoria + revisão ("SIM" na coluna T+R)
  qtd: number | null;
  acertos: number | null;
  row: number; // linha na aba MAPA da planilha
}

export interface Disciplina {
  key: string; // nome normalizado, estável entre planilhas
  nome: string; // nome para exibir
  nomeOriginal: string; // como está na planilha
  modulo: 0 | 1 | 2; // 0 = complementar
  questoes: number | null; // questões na prova (último edital)
  trCol: string; // coluna T+R do bloco na aba MAPA
  aulas: Aula[];
}

export type TipoMentoria = 'estudo' | 'revisao' | 'resumo' | 'exercicio';

export interface Tarefa {
  key: string; // "1:24", "1:EXTRA" ou "mentoria:2026-12-06:1"
  trilha: number;
  num: number | null; // null = EXTRA (limpe os erros)
  disciplina: string;
  descricao: string;
  chMin: number; // carga horária proposta, em minutos
  feita: boolean;
  data: string | null; // AAAA-MM-DD
  chEfetivaMin: number | null;
  questoes: number | null;
  acertos: number | null;
  row: number; // linha na aba CICLO ou posição na semana da mentoria
  mentoria?: { semana: string; tipo: TipoMentoria }; // domingo de origem, mesmo após mover a tarefa
  plano?: string | null; // dia em que você colocou a tarefa na Semana (AAAA-MM-DD)
  hora?: string | null; // início no dia ("08:00"), quando encaixada na agenda
  partes?: Parte[] | null; // quando a tarefa foi dividida entre janelas ou dias; a primeira é plano/hora
  estudos?: Estudo[] | null; // quando você estudou de fato (pode ser em vários dias, mesmo depois de concluída)
}

// Um trecho de estudo real: dia, hora de início (null = não sei) e minutos.
export interface Estudo {
  dia: string;
  hora: string | null;
  min: number;
}

// Um pedaço de uma tarefa dividida: continua no próximo horário livre.
export interface Parte {
  dia: string;
  hora: string;
  min: number;
}

// Horários de estudo de um dia da semana, ex.: [{ inicio: '08:00', fim: '11:00' }].
export interface Intervalo {
  inicio: string;
  fim: string;
}

export interface Sessao {
  tarefaKey: string;
  acumuladoMs: number;
  rodandoDesde: number | null;
  trechos?: { ini: number; fim: number }[]; // cada vez que o cronômetro rodou (ms), para saber quando você estudou
}

export interface Nota {
  tarefaKey: string;
  texto: string;
  em: string;
}

export interface Dados {
  versao: 1;
  atualizadoEm: string;
  minutosPorDia: number; // não usado mais; mantido para dados antigos
  agenda?: Intervalo[][]; // 7 dias, 0 = segunda
  folgas?: string[]; // datas sem estudo por imprevisto ("2026-11-03")
  disciplinas: Disciplina[];
  tarefas: Tarefa[];
  preEditalEncerrado?: { tarefaKey: string; dia: string };
  sessao: Sessao | null;
  notas: Nota[];
}

export function normalizar(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}
