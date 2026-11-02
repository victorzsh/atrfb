// Calculadora pequena de fórmulas do Excel, para mostrar a planilha com os
// seus dados sem abrir o Excel. Cobre o que a planilha da Estratégia usa
// (SUM, IFERROR, COUNTIF, COUNTA) e um pouco mais, com aritmética e comparações.

export class Erro {
  constructor(public codigo: string) {}
  toString() {
    return this.codigo;
  }
}

export type Valor = number | string | boolean | null | Erro;

type Faixa = { faixa: Valor[] };
type Res = Valor | Faixa;

const ehFaixa = (v: Res): v is Faixa => typeof v === 'object' && v !== null && 'faixa' in v;

export function colNum(col: string): number {
  let n = 0;
  for (const ch of col) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

export function numCol(n: number): string {
  let s = '';
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

const REF = /^\$?([A-Z]{1,3})\$?(\d+)$/;

export function refs(de: string, ate: string): string[] {
  const a = REF.exec(de), b = REF.exec(ate);
  if (!a || !b) return [];
  const [c1, c2] = [colNum(a[1]), colNum(b[1])].sort((x, y) => x - y);
  const [r1, r2] = [Number(a[2]), Number(b[2])].sort((x, y) => x - y);
  const out: string[] = [];
  for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) out.push(numCol(c) + r);
  return out;
}

// Fórmula compartilhada: o Excel guarda o texto só na primeira célula; as
// outras deslocam as referências relativas.
export function deslocar(f: string, dLin: number, dCol: number): string {
  let out = '';
  let i = 0;
  while (i < f.length) {
    if (f[i] === '"') {
      const fim = f.indexOf('"', i + 1);
      const j = fim < 0 ? f.length : fim + 1;
      out += f.slice(i, j);
      i = j;
      continue;
    }
    const m = /^(\$?)([A-Z]{1,3})(\$?)(\d+)(?![\d(A-Z])/.exec(f.slice(i));
    const antes = i > 0 ? f[i - 1] : '';
    if (m && !/[A-Z0-9_.]/.test(antes)) {
      const col = m[1] ? m[2] : numCol(colNum(m[2]) + dCol);
      const lin = m[3] ? m[4] : String(Number(m[4]) + dLin);
      out += m[1] + col + m[3] + lin;
      i += m[0].length;
      continue;
    }
    out += f[i];
    i++;
  }
  return out;
}

type Tok = { t: 'num'; v: number } | { t: 'str'; v: string } | { t: 'ref'; v: string } | { t: 'faixa'; de: string; ate: string } | { t: 'fn'; v: string } | { t: 'bool'; v: boolean } | { t: 'op'; v: string };

function tokens(f: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < f.length) {
    const s = f.slice(i);
    let m: RegExpExecArray | null;
    if (/^\s/.test(s)) { i++; continue; }
    if (s[0] === '"') {
      let v = '';
      let j = 1;
      for (; j < s.length; j++) {
        if (s[j] === '"') {
          if (s[j + 1] === '"') { v += '"'; j++; continue; }
          break;
        }
        v += s[j];
      }
      out.push({ t: 'str', v });
      i += j + 1;
      continue;
    }
    if ((m = /^(\$?[A-Z]{1,3}\$?\d+):(\$?[A-Z]{1,3}\$?\d+)/.exec(s))) { out.push({ t: 'faixa', de: m[1], ate: m[2] }); i += m[0].length; continue; }
    if ((m = /^([A-Z][A-Z0-9.]*)\s*\(/.exec(s))) { out.push({ t: 'fn', v: m[1] }); i += m[0].length; continue; }
    if ((m = /^\$?[A-Z]{1,3}\$?\d+/.exec(s))) { out.push({ t: 'ref', v: m[0].replace(/\$/g, '') }); i += m[0].length; continue; }
    if ((m = /^(TRUE|FALSE)\b/.exec(s))) { out.push({ t: 'bool', v: m[1] === 'TRUE' }); i += m[0].length; continue; }
    if ((m = /^\d+(\.\d+)?(E[+-]?\d+)?/i.exec(s)) || (m = /^\.\d+/.exec(s))) { out.push({ t: 'num', v: Number(m[0]) }); i += m[0].length; continue; }
    if ((m = /^(<>|<=|>=|[-+*/^&=<>%(),;])/.exec(s))) { out.push({ t: 'op', v: m[1] === ';' ? ',' : m[1] }); i += m[0].length; continue; }
    throw new Erro('#NAME?');
  }
  return out;
}

function num(v: Valor): number | Erro {
  if (v instanceof Erro) return v;
  if (v === null || v === '') return 0;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number') return v;
  const n = Number(v.replace(',', '.'));
  return Number.isFinite(n) ? n : new Erro('#VALUE!');
}

function escalar(r: Res): Valor {
  return ehFaixa(r) ? (r.faixa[0] ?? null) : r;
}

function plano(args: Res[]): Valor[] {
  return args.flatMap((a) => (ehFaixa(a) ? a.faixa : [a]));
}

function compara(a: Valor, b: Valor): number {
  if (typeof a === 'string' && typeof b === 'string') return a.toUpperCase().localeCompare(b.toUpperCase());
  const x = num(a), y = num(b);
  if (x instanceof Erro || y instanceof Erro) return String(a ?? '').localeCompare(String(b ?? ''));
  return x - y;
}

function criterio(c: Valor): (v: Valor) => boolean {
  // Critério numa célula vazia: o Excel procura o número 0, não as vazias.
  if (c === null) return (v) => v === 0;
  if (typeof c === 'number' || typeof c === 'boolean') return (v) => v !== null && v !== '' && compara(v, c) === 0;
  const s = String(c ?? '');
  const m = /^(<>|<=|>=|=|<|>)?(.*)$/.exec(s)!;
  const op = m[1] ?? '=';
  const alvo: Valor = m[2] !== '' && Number.isFinite(Number(m[2])) ? Number(m[2]) : m[2];
  return (v) => {
    if (v instanceof Erro) return false;
    if (alvo === '' && op === '=') return v === null || v === '';
    if (v === null || v === '') return op === '<>';
    if (typeof alvo === 'string' && typeof v !== 'string') return op === '<>';
    if (typeof alvo === 'number' && typeof v !== 'number') return op === '<>';
    const d = compara(v, alvo);
    return { '=': d === 0, '<>': d !== 0, '<': d < 0, '>': d > 0, '<=': d <= 0, '>=': d >= 0 }[op]!;
  };
}

const FUNCOES: Record<string, (args: Res[]) => Valor> = {
  SUM: (a) => {
    let s = 0;
    for (const r of a) {
      for (const v of ehFaixa(r) ? r.faixa : [r]) {
        if (v instanceof Erro) return v;
        if (ehFaixa(r) && typeof v !== 'number') continue;
        const n = num(v);
        if (n instanceof Erro) return n;
        s += n;
      }
    }
    return s;
  },
  IFERROR: (a) => {
    const v = escalar(a[0]);
    return v instanceof Erro ? escalar(a[1] ?? '') : v;
  },
  IF: (a) => {
    const c = escalar(a[0]);
    if (c instanceof Erro) return c;
    const n = num(c);
    const sim = n instanceof Erro ? Boolean(c) : n !== 0;
    return sim ? escalar(a[1] ?? true) : escalar(a[2] ?? false);
  },
  COUNTIF: (a) => {
    const teste = criterio(escalar(a[1]));
    return plano([a[0]]).filter(teste).length;
  },
  COUNTA: (a) => plano(a).filter((v) => v !== null && v !== '').length,
  COUNT: (a) => plano(a).filter((v) => typeof v === 'number').length,
  AVERAGE: (a) => {
    const ns = plano(a).filter((v): v is number => typeof v === 'number');
    return ns.length ? ns.reduce((s, x) => s + x, 0) / ns.length : new Erro('#DIV/0!');
  },
  MIN: (a) => {
    const ns = plano(a).filter((v): v is number => typeof v === 'number');
    return ns.length ? Math.min(...ns) : 0;
  },
  MAX: (a) => {
    const ns = plano(a).filter((v): v is number => typeof v === 'number');
    return ns.length ? Math.max(...ns) : 0;
  },
  ROUND: (a) => {
    const x = num(escalar(a[0])), d = num(escalar(a[1] ?? 0));
    if (x instanceof Erro) return x;
    if (d instanceof Erro) return d;
    const f = 10 ** d;
    return Math.round(x * f) / f;
  },
};

export function avaliar(f: string, ler: (ref: string) => Valor): Valor {
  let ts: Tok[];
  try {
    ts = tokens(f.replace(/^=/, ''));
  } catch (e) {
    return e instanceof Erro ? e : new Erro('#NAME?');
  }
  let i = 0;
  const ver = () => ts[i];
  const op = (v: string) => ts[i]?.t === 'op' && (ts[i] as { v: string }).v === v;

  const arit = (a: Res, b: Res, fn: (x: number, y: number) => Valor): Valor => {
    const x = num(escalar(a)), y = num(escalar(b));
    if (x instanceof Erro) return x;
    if (y instanceof Erro) return y;
    return fn(x, y);
  };

  function primario(): Res {
    const t = ts[i++];
    if (!t) return new Erro('#VALUE!');
    switch (t.t) {
      case 'num': case 'str': case 'bool': return t.v;
      case 'ref': return ler(t.v);
      case 'faixa': return { faixa: refs(t.de, t.ate).map(ler) };
      case 'fn': {
        const args: Res[] = [];
        if (!op(')')) {
          for (;;) {
            args.push(op(',') || op(')') ? null : comparacao());
            if (!op(',')) break;
            i++;
          }
        }
        i++; // )
        const fn = FUNCOES[t.v.replace(/^_XLFN\./, '')];
        return fn ? fn(args) : new Erro('#NAME?');
      }
      case 'op':
        if (t.v === '(') {
          const v = comparacao();
          i++;
          return v;
        }
        if (t.v === '-') return arit(0, potencia(), (_, y) => -y);
        if (t.v === '+') return potencia();
        return new Erro('#VALUE!');
    }
  }
  function porcento(): Res {
    let v = primario();
    while (op('%')) {
      i++;
      v = arit(v, 100, (x, y) => x / y);
    }
    return v;
  }
  function potencia(): Res {
    let v = porcento();
    while (op('^')) {
      i++;
      v = arit(v, porcento(), (x, y) => x ** y);
    }
    return v;
  }
  function produto(): Res {
    let v = potencia();
    while (op('*') || op('/')) {
      const o = (ts[i++] as { v: string }).v;
      v = arit(v, potencia(), (x, y) => (o === '*' ? x * y : y === 0 ? new Erro('#DIV/0!') : x / y));
    }
    return v;
  }
  function soma(): Res {
    let v = produto();
    while (op('+') || op('-')) {
      const o = (ts[i++] as { v: string }).v;
      v = arit(v, produto(), (x, y) => (o === '+' ? x + y : x - y));
    }
    return v;
  }
  function concat(): Res {
    let v = soma();
    while (op('&')) {
      i++;
      const a = escalar(v), b = escalar(soma());
      v = a instanceof Erro ? a : b instanceof Erro ? b : String(a ?? '') + String(b ?? '');
    }
    return v;
  }
  function comparacao(): Res {
    const v = concat();
    const t = ver();
    if (t?.t === 'op' && ['=', '<>', '<', '>', '<=', '>='].includes(t.v)) {
      i++;
      const a = escalar(v), b = escalar(concat());
      if (a instanceof Erro) return a;
      if (b instanceof Erro) return b;
      const d = compara(a, b);
      return { '=': d === 0, '<>': d !== 0, '<': d < 0, '>': d > 0, '<=': d <= 0, '>=': d >= 0 }[t.v]!;
    }
    return v;
  }

  const r = escalar(comparacao());
  return i < ts.length ? new Erro('#VALUE!') : r;
}
