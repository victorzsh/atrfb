import JSZip from 'jszip';
import { colNum, deslocar, refs } from './formula';

// Lê o .xlsx com a aparência: cores, fontes, bordas, mesclagens, larguras,
// alturas, imagens e gráficos. É o que a página Planilha desenha.

export interface Estilo {
  fundo: string | null;
  cor: string | null;
  negrito: boolean;
  italico: boolean;
  sublinhado: boolean;
  tamanho: number; // pt
  fonte: string;
  h: string | null;
  v: string | null;
  quebra: boolean;
  rotacao: number; // 0, 1–180 (graus do Excel) ou 255 = letras empilhadas
  bordas: [string | null, string | null, string | null, string | null]; // CSS de cima, direita, baixo, esquerda
  formato: string;
}

export interface CelulaV {
  valor: string | number | boolean | null;
  formula: string | null;
  s: number;
}

export interface Mescla {
  r: number;
  c: number;
  rs: number;
  cs: number;
}

export interface Condicional {
  refs: Set<string>;
  igual: string | number;
  fundo: string | null;
  cor: string | null;
}

export interface Serie {
  nome: string;
  valores: string[]; // refs
  cor: string;
}

export interface Grafico {
  titulo: string | null;
  deitado: boolean;
  categorias: string[]; // refs
  series: Serie[];
}

export interface Desenho {
  x: number; // px a partir do canto da área de células
  y: number;
  w: number;
  h: number;
  imagem?: string; // object URL
  grafico?: Grafico;
}

export interface Folha {
  nome: string;
  cor: string | null;
  larguras: number[]; // px, índice 0 = coluna A
  alturas: number[]; // px, índice 0 = linha 1
  mesclas: Mescla[];
  celulas: Map<string, CelulaV>;
  condicionais: Condicional[];
  desenhos: Desenho[];
}

export interface Livro {
  folhas: Folha[];
  estilos: Estilo[];
}

const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const EMU = 9525;

const xml = (s: string) => new DOMParser().parseFromString(s, 'application/xml');
const els = (el: Element | Document, nome: string) => Array.from(el.getElementsByTagNameNS('*', nome));
const el = (e: Element | Document | null | undefined, nome: string) => (e ? els(e, nome)[0] ?? null : null);
const filhos = (e: Element, nome?: string) => Array.from(e.children).filter((x) => !nome || x.localName === nome);
const rid = (e: Element | null) => e?.getAttributeNS(NS_R, 'embed') || e?.getAttributeNS(NS_R, 'id') || e?.getAttribute('r:embed') || e?.getAttribute('r:id') || '';

function resolver(base: string, alvo: string): string {
  if (alvo.startsWith('/')) return alvo.slice(1);
  const partes = base.split('/').slice(0, -1);
  for (const p of alvo.split('/')) {
    if (p === '..') partes.pop();
    else if (p !== '.') partes.push(p);
  }
  return partes.join('/');
}

async function relacoes(zip: JSZip, parte: string): Promise<Map<string, string>> {
  const i = parte.lastIndexOf('/');
  const f = zip.file(parte.slice(0, i) + '/_rels/' + parte.slice(i + 1) + '.rels');
  const m = new Map<string, string>();
  if (!f) return m;
  for (const r of els(xml(await f.async('string')), 'Relationship')) m.set(r.getAttribute('Id') ?? '', resolver(parte, r.getAttribute('Target') ?? ''));
  return m;
}

function hex(n: number) {
  return Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, '0').toUpperCase();
}

function aplicarTint(rgb: string, tint: number): string {
  if (!tint) return '#' + rgb;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(rgb.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0, l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h /= 6;
  }
  l = tint < 0 ? l * (1 + tint) : l * (1 - tint) + tint;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t: number) => {
    t = (t + 1) % 1;
    return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p;
  };
  return '#' + (s === 0 ? hex(l * 255).repeat(3) : hex(f(h + 1 / 3) * 255) + hex(f(h) * 255) + hex(f(h - 1 / 3) * 255));
}

const INDEXADAS = ['000000', 'FFFFFF', 'FF0000', '00FF00', '0000FF', 'FFFF00', 'FF00FF', '00FFFF'];

function cores(tema: string[]) {
  return (c: Element | null): string | null => {
    if (!c) return null;
    const tint = Number(c.getAttribute('tint') ?? 0);
    const rgb = c.getAttribute('rgb');
    if (rgb) return aplicarTint(rgb.slice(-6), tint);
    const t = c.getAttribute('theme');
    if (t !== null) return tema[Number(t)] ? aplicarTint(tema[Number(t)], tint) : null;
    const i = c.getAttribute('indexed');
    if (i !== null) {
      const n = Number(i);
      return n === 64 ? '#000000' : n === 65 ? null : '#' + INDEXADAS[n % 8];
    }
    return null;
  };
}

// lt1, dk1, lt2, dk2 e os acentos, na ordem dos índices de tema do Excel.
function lerTema(doc: Document | null): string[] {
  const esquema = el(doc, 'clrScheme');
  if (!esquema) return ['FFFFFF', '000000', 'E7E6E6', '44546A', '4472C4', 'ED7D31', 'A5A5A5', 'FFC000', '5B9BD5', '70AD47'];
  const v = filhos(esquema).map((e) => {
    const c = e.firstElementChild;
    return (c?.getAttribute('lastClr') || c?.getAttribute('val') || '000000').slice(-6);
  });
  return [v[1], v[0], v[3], v[2], ...v.slice(4)];
}

const FORMATOS: Record<number, string> = {
  0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00',
  14: 'dd/mm/yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss',
  22: 'dd/mm/yyyy h:mm', 37: '#,##0 ;(#,##0)', 38: '#,##0 ;[Red](#,##0)', 39: '#,##0.00;(#,##0.00)', 40: '#,##0.00;[Red](#,##0.00)',
  45: 'mm:ss', 46: '[h]:mm:ss', 47: 'mm:ss.0', 49: '@',
};

const BORDA: Record<string, string> = {
  thin: '1px solid', hair: '1px solid', medium: '2px solid', thick: '3px solid', double: '3px double',
  dotted: '1px dotted', dashed: '1px dashed', mediumDashed: '2px dashed', dashDot: '1px dashed', mediumDashDot: '2px dashed', dashDotDot: '1px dotted', slantDashDot: '2px dashed',
};

function lerEstilos(doc: Document, cor: (c: Element | null) => string | null): { estilos: Estilo[]; dxfs: { fundo: string | null; cor: string | null }[] } {
  const fmts = new Map(Object.entries(FORMATOS).map(([k, v]) => [Number(k), v]));
  for (const n of els(doc, 'numFmt')) fmts.set(Number(n.getAttribute('numFmtId')), n.getAttribute('formatCode') ?? 'General');
  const fonte = (f: Element) => ({
    negrito: !!el(f, 'b') && el(f, 'b')!.getAttribute('val') !== '0',
    italico: !!el(f, 'i') && el(f, 'i')!.getAttribute('val') !== '0',
    sublinhado: !!el(f, 'u'),
    tamanho: Number(el(f, 'sz')?.getAttribute('val') ?? 11),
    fonte: el(f, 'name')?.getAttribute('val') ?? 'Calibri',
    cor: cor(el(f, 'color')),
  });
  const preenchimento = (f: Element) => {
    const p = el(f, 'patternFill');
    if (!p || (p.getAttribute('patternType') ?? 'none') === 'none') return null;
    return cor(el(p, 'fgColor')) ?? cor(el(p, 'bgColor'));
  };
  const fontes = filhos(el(doc, 'fonts')!).map(fonte);
  const fundos = filhos(el(doc, 'fills')!).map(preenchimento);
  const bordas = filhos(el(doc, 'borders')!).map((b) =>
    (['top', 'right', 'bottom', 'left'] as const).map((lado) => {
      const e = filhos(b, lado)[0];
      const st = e?.getAttribute('style');
      return st ? `${BORDA[st] ?? '1px solid'} ${cor(el(e, 'color')) ?? '#000000'}` : null;
    }) as Estilo['bordas'],
  );
  const estilos = filhos(el(doc, 'cellXfs')!).map((x): Estilo => {
    const f = fontes[Number(x.getAttribute('fontId') ?? 0)] ?? fontes[0];
    const al = filhos(x, 'alignment')[0];
    return {
      fundo: fundos[Number(x.getAttribute('fillId') ?? 0)] ?? null,
      cor: f.cor,
      negrito: f.negrito,
      italico: f.italico,
      sublinhado: f.sublinhado,
      tamanho: f.tamanho,
      fonte: f.fonte,
      h: al?.getAttribute('horizontal') ?? null,
      v: al?.getAttribute('vertical') ?? null,
      quebra: al?.getAttribute('wrapText') === '1',
      rotacao: Number(al?.getAttribute('textRotation') ?? 0),
      bordas: bordas[Number(x.getAttribute('borderId') ?? 0)] ?? [null, null, null, null],
      formato: fmts.get(Number(x.getAttribute('numFmtId') ?? 0)) ?? 'General',
    };
  });
  const dxfs = els(doc, 'dxf').map((d) => ({ fundo: d.getElementsByTagNameNS('*', 'fill').length ? preenchimento(el(d, 'fill')!) : null, cor: cor(el(el(d, 'font'), 'color')) }));
  return { estilos, dxfs };
}

const larguraPx = (w: number) => Math.trunc(((256 * w + Math.trunc(128 / 7)) / 256) * 7);

async function lerGrafico(zip: JSZip, parte: string, cor: (c: Element | null) => string | null, tema: string[]): Promise<Grafico | null> {
  const f = zip.file(parte);
  if (!f) return null;
  const doc = xml(await f.async('string'));
  const barras = el(doc, 'barChart') ?? el(doc, 'bar3DChart');
  if (!barras) return null;
  const faixa = (e: Element | null) => {
    const t = el(e, 'f')?.textContent ?? '';
    const m = /([A-Z$]+\d+)(?::([A-Z$]+\d+))?$/.exec(t.replace(/\$/g, ''));
    if (!m) return [];
    if (!m[2]) return [m[1]];
    // Categorias em células mescladas (B11:D32): vale a primeira coluna.
    const col = /^[A-Z]+/.exec(m[1])![0];
    const linhas = m[1].slice(col.length) === m[2].replace(/^[A-Z]+/, '') ? null : col;
    return refs(m[1], linhas ? linhas + m[2].replace(/^[A-Z]+/, '') : m[2]);
  };
  const series = els(barras, 'ser').map((s, i): Serie => {
    const sp = filhos(s, 'spPr')[0];
    const solido = el(sp, 'solidFill');
    const esquema = el(solido, 'schemeClr')?.getAttribute('val');
    const acento = esquema && /^accent(\d)$/.exec(esquema);
    const c = el(solido, 'srgbClr')?.getAttribute('val');
    return {
      nome: el(filhos(s, 'tx')[0], 'v')?.textContent ?? '',
      valores: faixa(filhos(s, 'val')[0]),
      cor: c ? '#' + c : acento ? '#' + tema[3 + Number(acento[1])] : cor(null) ?? '#' + tema[4 + (i % 6)],
    };
  });
  const titulo = el(doc, 'title');
  return {
    titulo: titulo ? els(titulo, 't').map((t) => t.textContent).join('') || null : null,
    deitado: el(barras, 'barDir')?.getAttribute('val') === 'bar',
    categorias: faixa(filhos(els(barras, 'ser')[0] ?? barras, 'cat')[0]),
    series,
  };
}

async function lerDesenhos(zip: JSZip, parte: string, posX: (c: number) => number, posY: (r: number) => number, cor: (c: Element | null) => string | null, tema: string[]): Promise<Desenho[]> {
  const f = zip.file(parte);
  if (!f) return [];
  const doc = xml(await f.async('string'));
  const rels = await relacoes(zip, parte);
  const out: Desenho[] = [];
  const ponto = (e: Element) => {
    const n = (k: string) => Number(el(e, k)?.textContent ?? 0);
    return { x: posX(n('col')) + n('colOff') / EMU, y: posY(n('row')) + n('rowOff') / EMU };
  };
  // Âncoras dentro de mc:AlternateContent: vale a primeira opção (Choice).
  const ancoras = filhos(doc.documentElement).flatMap((a) => (a.localName === 'AlternateContent' ? filhos(filhos(a)[0] ?? a) : [a]));
  for (const a of ancoras) {
    if (!['twoCellAnchor', 'oneCellAnchor', 'absoluteAnchor'].includes(a.localName)) continue;
    const de = filhos(a, 'from')[0];
    const ate = filhos(a, 'to')[0];
    const ext = filhos(a, 'ext')[0];
    const p = de ? ponto(de) : { x: Number(el(a, 'off')?.getAttribute('x') ?? 0) / EMU, y: Number(el(a, 'off')?.getAttribute('y') ?? 0) / EMU };
    const q = ate ? ponto(ate) : { x: p.x + Number(ext?.getAttribute('cx') ?? 0) / EMU, y: p.y + Number(ext?.getAttribute('cy') ?? 0) / EMU };
    const d: Desenho = { x: p.x, y: p.y, w: q.x - p.x, h: q.y - p.y };
    const blip = el(a, 'blip');
    const chart = el(a, 'chart');
    if (blip) {
      const caminho = rels.get(rid(blip));
      const arq = caminho ? zip.file(caminho) : null;
      if (!arq) continue;
      const tipo = caminho!.endsWith('.png') ? 'image/png' : caminho!.endsWith('.gif') ? 'image/gif' : 'image/jpeg';
      const bytes = await arq.async('uint8array');
      d.imagem = typeof URL.createObjectURL === 'function' ? URL.createObjectURL(new Blob([bytes as BlobPart], { type: tipo })) : '';
    } else if (chart) {
      const g = await lerGrafico(zip, rels.get(rid(chart)) ?? '', cor, tema);
      if (!g) continue;
      d.grafico = g;
    } else continue;
    out.push(d);
  }
  return out;
}

export async function lerLivro(buf: ArrayBuffer | Uint8Array): Promise<Livro> {
  const zip = await JSZip.loadAsync(buf);
  const ler = async (p: string) => {
    const f = zip.file(p);
    return f ? xml(await f.async('string')) : null;
  };
  const tema = lerTema(await ler('xl/theme/theme1.xml'));
  const cor = cores(tema);
  const { estilos, dxfs } = lerEstilos((await ler('xl/styles.xml'))!, cor);
  const strings = els((await ler('xl/sharedStrings.xml')) ?? xml('<sst/>'), 'si').map((si) => els(si, 't').map((t) => t.textContent ?? '').join(''));
  const wb = (await ler('xl/workbook.xml'))!;
  const relsWb = await relacoes(zip, 'xl/workbook.xml');

  const folhas: Folha[] = [];
  for (const s of els(wb, 'sheet')) {
    if (s.getAttribute('state') === 'hidden' || s.getAttribute('state') === 'veryHidden') continue;
    const parte = relsWb.get(rid(s));
    const doc = parte ? await ler(parte) : null;
    if (!parte || !doc) continue;

    const fmt = el(doc, 'sheetFormatPr');
    const larguraPadrao = larguraPx(Number(fmt?.getAttribute('defaultColWidth') ?? (Number(fmt?.getAttribute('baseColWidth') ?? 8) + 0.71)));
    const alturaPadrao = Math.round(Number(fmt?.getAttribute('defaultRowHeight') ?? 15) * 4 / 3);
    const dim = el(doc, 'dimension')?.getAttribute('ref')?.split(':').pop() ?? 'A1';
    const md = /^([A-Z]+)(\d+)$/.exec(dim);
    let nCols = md ? colNum(md[1]) : 1;
    let nLins = md ? Number(md[2]) : 1;

    const celulas = new Map<string, CelulaV>();
    const compartilhadas = new Map<string, { f: string; r: number; c: number }>();
    const alturasLidas = new Map<number, number>();
    for (const row of els(doc, 'row')) {
      const r = Number(row.getAttribute('r'));
      if (row.getAttribute('hidden') === '1') alturasLidas.set(r, 0);
      else if (row.getAttribute('ht')) alturasLidas.set(r, Math.round(Number(row.getAttribute('ht')) * 4 / 3));
      nLins = Math.max(nLins, r);
      for (const c of filhos(row, 'c')) {
        const ref = c.getAttribute('r') ?? '';
        const m = /^([A-Z]+)(\d+)$/.exec(ref);
        if (!m) continue;
        const cn = colNum(m[1]);
        nCols = Math.max(nCols, cn);
        const t = c.getAttribute('t');
        const v = filhos(c, 'v')[0]?.textContent ?? null;
        const fe = filhos(c, 'f')[0];
        let formula: string | null = fe?.textContent?.trim() || null;
        if (fe?.getAttribute('t') === 'shared') {
          const si = fe.getAttribute('si') ?? '';
          if (formula) compartilhadas.set(si, { f: formula, r, c: cn });
          else {
            const base = compartilhadas.get(si);
            if (base) formula = deslocar(base.f, r - base.r, cn - base.c);
          }
        }
        let valor: CelulaV['valor'] = null;
        if (t === 's' && v !== null) valor = strings[Number(v)] ?? '';
        else if (t === 'inlineStr') valor = els(c, 't').map((x) => x.textContent ?? '').join('');
        else if (t === 'b') valor = v === '1';
        else if (t === 'str' || t === 'e') valor = v;
        else if (v !== null && v !== '') valor = Number(v);
        celulas.set(ref, { valor, formula, s: Number(c.getAttribute('s') ?? 0) });
      }
    }

    const larguras = Array.from({ length: nCols }, () => larguraPadrao);
    for (const c of els(doc, 'col')) {
      const w = c.getAttribute('hidden') === '1' ? 0 : c.getAttribute('width') ? larguraPx(Number(c.getAttribute('width'))) : larguraPadrao;
      for (let i = Number(c.getAttribute('min')); i <= Math.min(Number(c.getAttribute('max')), nCols); i++) larguras[i - 1] = w;
    }
    const alturas = Array.from({ length: nLins }, (_, i) => alturasLidas.get(i + 1) ?? alturaPadrao);

    const mesclas: Mescla[] = els(doc, 'mergeCell').flatMap((m) => {
      const [a, b] = (m.getAttribute('ref') ?? '').split(':');
      const x = /^([A-Z]+)(\d+)$/.exec(a ?? ''), y = /^([A-Z]+)(\d+)$/.exec(b ?? '');
      if (!x || !y) return [];
      const r = Number(x[2]), c = colNum(x[1]);
      return [{ r, c, rs: Number(y[2]) - r + 1, cs: colNum(y[1]) - c + 1 }];
    });

    const condicionais: Condicional[] = [];
    for (const cf of els(doc, 'conditionalFormatting')) {
      const alvo = new Set((cf.getAttribute('sqref') ?? '').split(/\s+/).flatMap((p) => (p.includes(':') ? refs(...(p.split(':') as [string, string])) : [p])));
      for (const regra of filhos(cf, 'cfRule')) {
        if (regra.getAttribute('type') !== 'cellIs' || regra.getAttribute('operator') !== 'equal') continue;
        const f = el(regra, 'formula')?.textContent ?? '';
        const igual = /^".*"$/.test(f) ? f.slice(1, -1) : Number(f);
        const dxf = dxfs[Number(regra.getAttribute('dxfId'))];
        if (dxf && (typeof igual === 'string' || Number.isFinite(igual))) condicionais.push({ refs: alvo, igual, ...dxf });
      }
    }

    const posX = (c: number) => larguras.slice(0, c).reduce((a, b) => a + b, 0);
    const posY = (r: number) => alturas.slice(0, r).reduce((a, b) => a + b, 0);
    const relsFolha = await relacoes(zip, parte);
    const desenhos: Desenho[] = [];
    for (const d of els(doc, 'drawing')) {
      const caminho = relsFolha.get(rid(d));
      if (caminho) desenhos.push(...(await lerDesenhos(zip, caminho, posX, posY, cor, tema)));
    }

    folhas.push({
      nome: s.getAttribute('name') ?? parte,
      cor: cor(el(el(doc, 'sheetPr'), 'tabColor')),
      larguras,
      alturas,
      mesclas,
      celulas,
      condicionais,
      desenhos,
    });
  }
  return { folhas, estilos };
}
