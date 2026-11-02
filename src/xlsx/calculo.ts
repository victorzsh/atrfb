import { avaliar, Erro, type Valor } from './formula';
import type { Folha } from './visual';

// Valores de uma aba com as fórmulas recalculadas. `trocas` são os valores
// que vêm do app (null apaga a célula), por cima do que está no arquivo.
export function calcular(folha: Folha, trocas: Map<string, string | number | null>): (ref: string) => Valor {
  const memo = new Map<string, Valor>();
  const emCurso = new Set<string>();
  const ler = (ref: string): Valor => {
    const m = memo.get(ref);
    if (m !== undefined) return m;
    if (trocas.has(ref)) {
      const v = trocas.get(ref) ?? null;
      memo.set(ref, v);
      return v;
    }
    const c = folha.celulas.get(ref);
    if (!c) return null;
    if (!c.formula) {
      memo.set(ref, c.valor);
      return c.valor;
    }
    if (emCurso.has(ref)) return new Erro('#REF!');
    emCurso.add(ref);
    const v = avaliar(c.formula, ler);
    emCurso.delete(ref);
    memo.set(ref, v);
    return v;
  };
  return ler;
}

const sep = (s: string) => s.replace(/\./g, '#').replace(/,/g, '.').replace(/#/g, ',');

function numero(x: number, casas: number, milhar: boolean): string {
  const s = x.toLocaleString('en-US', { minimumFractionDigits: casas, maximumFractionDigits: casas, useGrouping: milhar });
  return sep(s);
}

function geral(x: number): string {
  if (Number.isInteger(x)) return String(x);
  const a = Math.abs(x);
  const casas = Math.max(0, 9 - Math.max(1, Math.floor(Math.log10(a)) + 1));
  return sep(String(Number(x.toFixed(casas))));
}

const semAspas = (s: string) => s.replace(/"[^"]*"/g, '').replace(/\\./g, '').replace(/\[[^\]]*\]/g, (m) => (/^\[h+\]$|^\[m+\]$/i.test(m) ? m : ''));

function data(serial: number, codigo: string): string {
  const d = new Date(Date.UTC(1899, 11, 30) + Math.round(serial * 86400000));
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const ano = /yyyy/i.test(codigo) || !/y/i.test(codigo) ? String(d.getUTCFullYear()) : String(d.getUTCFullYear()).slice(2);
  const h = /h/i.test(codigo) ? ` ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}` : '';
  return `${dd}/${mm}/${ano}${h}`;
}

function hora(x: number, codigo: string): string {
  const totalMin = Math.round(x * 24 * 60);
  const total = /\[h+\]/i.test(codigo);
  const h = total ? Math.floor(totalMin / 60) : Math.floor(totalMin / 60) % 24;
  const m = totalMin % 60;
  const seg = /:ss/.test(codigo) ? ':00' : '';
  return `${h}:${String(m).padStart(2, '0')}${seg}`;
}

// Texto da célula como o Excel mostraria, com vírgula decimal.
export function formatar(v: Valor, codigo: string): string {
  if (v === null) return '';
  if (v instanceof Erro) return v.codigo;
  if (typeof v === 'boolean') return v ? 'VERDADEIRO' : 'FALSO';
  if (typeof v === 'string') return v;
  if (!Number.isFinite(v)) return '#NUM!';
  const secoes = codigo.split(';');
  let sec = secoes[0];
  let x = v;
  if (v < 0 && secoes[1] !== undefined) { sec = secoes[1]; x = -v; }
  else if (v === 0 && secoes[2] !== undefined) sec = secoes[2];
  const limpo = semAspas(sec);
  if (/^general$/i.test(sec.trim()) || sec.trim() === '' || sec.trim() === '@') return geral(v);
  if (v === 0 && secoes[2] !== undefined && !/0/.test(limpo)) {
    const lit = /"([^"]*)"/.exec(sec);
    return lit ? lit[1].trim() : '';
  }
  if (/h|s/i.test(limpo) && /:/.test(limpo)) return /d|y/i.test(limpo) ? data(x, limpo) : hora(x, limpo);
  if (/[dy]/i.test(limpo) || /m{3,}/i.test(limpo) || /^m+[/-]/i.test(limpo)) return data(x, limpo);
  const dec = /\.([0#?]+)/.exec(limpo)?.[1].length ?? 0;
  const milhar = /#,##|0,0/.test(limpo);
  if (limpo.includes('%')) return numero(x * 100, dec, milhar) + '%';
  if (/E\+/i.test(limpo)) return sep(x.toExponential(dec).toUpperCase().replace('E+', 'E+'));
  const s = numero(x, dec, milhar);
  return v < 0 && secoes[1] === undefined ? s : (v < 0 ? '-' : '') + s;
}
