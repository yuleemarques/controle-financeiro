/* App de controle financeiro. Sem dados no código: o endereço e a chave ficam só no aparelho. */
'use strict';
const $ = s => document.querySelector(s);
const tela = $('#tela'), nav = $('#nav');
const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const CORES = ['#8a6a55', '#c7988c', '#93a283', '#d9925f', '#b4a596', '#8b97a3'];
const ICONES = {
  inicio: '<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>',
  despesas: '<path d="M5 7h13a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h10v3 M16 13.500h.01"/>',
  parcelas: '<path d="M4 7h16 M4 12h11 M4 17h7"/>',
  receitas: '<path d="M12 19V5 M6 11l6-6 6 6 M5 21h14"/>',
  mais: '<path d="M12 5v14 M5 12h14"/>',
  claude: '<path d="M12 3v18 M3 12h18 M5.600 5.600l12.800 12.800 M18.400 5.600L5.600 18.400"/>',
  atualizar: '<path d="M20 11a8 8 0 1 0-2.300 6.300 M20 4v7h-7"/>',
  sino: '<path d="M6 17V11a6 6 0 0 1 12 0v6z M4 17h16 M10 20.500h4"/>',
  aplicacoes: '<path d="M4 17l6-6 4 4 6-7 M15 8h5v5"/>',
  funil: '<path d="M4 5h16l-6 7.500V19l-4 -2v-4.500z"/>',
};
const svg = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONES[n]}</svg>`;

// mascote: gotinha de leite com cafezinho (desenho aprovado pela Yu)
const GOTINHA = `<svg class="gotinha" viewBox="-20 -21 42 42" aria-hidden="true">
<path d="M-5 -20C0 -11 9 -3 9 6C9 14 3 19 -5 19C-13 19 -19 14 -19 6C-19 -3 -10 -11 -5 -20Z" fill="#fdfaf4"/><path d="M-5 19C3 19 9 14 9 6C9 1 6 -4 3 -8C5 -2 6 3 5 8C4 15 0 18 -5 19Z" fill="#e9dfcf"/><path d="M-10 -8C-13 -4 -15.5 0 -15.5 4" stroke="#fff" stroke-width="2.5"/>
<g class="olhos" fill="#5a483c"><circle cx="-10" cy="5" r="1.5"/><circle cx="-1" cy="5" r="1.5"/></g><path d="M-8.2 10q2.7 2.6 5.4 0" stroke="#5a483c" stroke-width="1.1"/>
<path d="M11 10.5C6 9.5 5.5 16 11.5 15.5" stroke="#b9825a" stroke-width="1.4"/><path d="M11 8.5h10v4.5c0 3.5-2 5.5-5 5.5s-5-2-5-5.5z" fill="#c28c62"/><ellipse cx="16" cy="8.7" rx="4" ry="1" fill="#6b4632"/><ellipse cx="8" cy="12.5" rx="3" ry="2.3" fill="#fdfaf4" stroke="#ddcfba" stroke-width=".6"/>
<g stroke="#bcaa9a" stroke-width=".7"><path class="vapor" d="M15 5C13.5 3 17 1.5 15.5 -1C14.5 -2.5 15.5 -4 16 -5"/><path class="vapor v2" d="M17.5 5C19 3 16 1 18 -1.5C19 -3 18 -4 17.5 -5.5"/></g></svg>`;

const guardar = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const ler = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };

let acesso = ler('acesso');
let dados = ler('dados');
const semFiltro = () => ({ categoria: 'Todas', status: 'Todas', pessoa: 'Todas', busca: '', pbanco: 'Todos', ppessoa: 'Todas' });
let filtro = semFiltro(), resultado = () => '', filtrosAbertos = false;
// cada aba conta só os filtros dela
const CHAVES = { despesas: ['categoria', 'status', 'pessoa', 'busca'] };
let filtrosParc = false;
const botaoFunil = (chaves = CHAVES[aba]) => { const n = chaves.filter(k => filtro[k] !== semFiltro()[k]).length; return `${svg('funil')}${n ? `<b class="num">${n}</b>` : ''}`; };
const funil = () => `<button class="funil" data-funil aria-label="Filtrar" aria-expanded="${filtrosAbertos}">${botaoFunil()}</button>`;
// lista própria: a do sistema não segue o visual do app
const opcoes = (rotulo, chave, lista) => `<details class="opcao" name="filtro"><summary><span class="rotulo">${rotulo}</span><span class="valor">${esc(filtro[chave])}</span></summary><div>${lista.map(o => `<button type="button" class="${o === filtro[chave] ? 'on' : ''}" data-op="${chave}" data-valor="${esc(o)}">${esc(o)}</button>`).join('')}</div></details>`;
let aba = 'inicio', mesCaixa = null, mes = null, erro = '', aviso = '', carregando = false;

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const brl = n => (n < 0 ? '-' : '') + 'R$ ' + Math.abs(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const soma = (l, f) => l.reduce((s, i) => s + f(i), 0);
const valorDe = i => i.valorContado;

/* ---------- Datas e faturas ("aaaa-mm" é o mês do vencimento) ---------- */
const idx = f => Number(f.slice(0, 4)) * 12 + Number(f.slice(5, 7)) - 1;
const deIdx = n => `${Math.floor(n / 12)}-${String(n % 12 + 1).padStart(2, '0')}`;
const nomeMes = f => MESES[Number(f.slice(5, 7)) - 1];
const diaMes = d => `${Number(d.slice(8, 10))} ${MESES[Number(d.slice(5, 7)) - 1].toLowerCase()}`;
const hojeLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const faturaDe = data => deIdx(idx(data) + 1);
const aberta = () => faturaDe(hojeLocal());

/* ---------- Cálculos ---------- */
const daFatura = f => dados.itens.filter(i => i.fatura === f && i.conferencia !== 'Conferido');
/** Meses que só existem nas abas antigas (sem data nem categoria). */
const antigo = f => (daFatura(f).length || f >= aberta() ? null : (dados.historico || []).find(h => h.mes === f && h.nubankTotal));
const total = f => { const h = antigo(f); return h ? h.nubankTotal : soma(daFatura(f), valorDe); };
const semParcela = d => d.replace(/\s*-?\s*(parcela\s*)?\d+\/\d+\s*$/i, '').trim();

/** Uma linha por compra parcelada (a ocorrência mais recente de cada uma). */
function series(lista = dados.itens) {
  const m = new Map();
  lista.forEach(i => {
    if (!i.totalParcelas || !i.fatura || i.conferencia === 'Conferido') return;
    const chave = [i.banco || 'Nubank', semParcela(i.descricao).toLowerCase(), i.totalParcelas, idx(i.fatura) - i.parcelaAtual].join('|');
    const atual = m.get(chave);
    if (!atual || i.parcelaAtual > atual.parcelaAtual) m.set(chave, i);
  });
  return [...m.values()];
}
/** Parcelas que vão cair na fatura f e ainda não têm linha na planilha. */
const previstas = (f, lista) => series(lista).filter(s => { const k = idx(f) - idx(s.fatura); return k > 0 && k <= s.totalParcelas - s.parcelaAtual; });

function projecao(f) {
  const l = daFatura(f), fixo = soma(l.filter(i => i.totalParcelas), valorDe) + soma(previstas(f), valorDe);
  const d = new Date(), dias = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return fixo + soma(l.filter(i => !i.totalParcelas), valorDe) / d.getDate() * dias;
}

const BANCOS = ['Nubank', 'Riachuelo', 'Mercado Pago', 'Inter', 'Débito', 'Pix'];
// sai da conta na hora, sem fatura
const aVista = b => b === 'Débito' || b === 'Pix';
const outros = () => dados.outros || [];
const todas = () => dados.itens.concat(outros());
const aplicacoes = () => dados.aplicacoes || [];
const aplicado = () => soma(aplicacoes(), a => a.valor);
const dataCurta = d => `${diaMes(d)} ${d.slice(0, 4)}`;
// aceita "1.234,56", "1234,56" e "1234.56"
const emNumero = t => { const s = String(t).trim().replace(/[R$%\s]/g, ''); return s ? Number(s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s) : NaN; };
const paraCampo = n => n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const CARTOES = BANCOS.filter(b => !aVista(b));
// linha "C. Riachuelo" etc. na aba do mês
const linhaDoCartao = (d, b) => d.nome.replace(/^C\.\s*/i, '').trim().toLowerCase() === b.toLowerCase() && /^C\./i.test(d.nome);
/** Soma de todos os cartões na fatura f. Se a aba do mês tiver a linha do cartão, ela vale; senão, o que foi lançado no app. */
function faturasDe(f) {
  const h = (dados.historico || []).find(x => x.mes === f);
  const doApp = outros().filter(i => i.fatura === f).concat(previstas(f, outros()));
  return soma(CARTOES.slice(1), b => {
    const l = h ? h.despesas.filter(d => linhaDoCartao(d, b)) : [];
    return l.length ? soma(l, d => d.valor) : soma(doApp.filter(i => i.banco === b), i => i.valor);
  }) + total(f);
}

/** Quanto sobra no fim do próximo mês, pela mesma conta da previsão. */
function sobra() {
  const [a, p] = previsao();
  return { linhas: [['Na conta', a.inicio], [`Falta pagar em ${nomeMes(a.mes)}`, -a.saida], [`Entrada de ${nomeMes(p.mes)}`, p.entrada], [`Saída de ${nomeMes(p.mes)}`, -p.saida]], final: p.fim };
}

function cartaoConta() {
  const c = dados.conta, topoConta = `<div class="linha cabeca"><span class="peq">Na conta</span><button class="acao" data-saldo>${c ? 'Atualizar saldo' : 'Informar saldo'}</button></div>`;
  if (!c) return `<div class="card">${topoConta}<div class="grande">R$ --</div><div class="peq">Digite quanto tem na conta hoje</div></div>`;
  const s = sobra();
  return `<div class="card">${topoConta}<div class="grande">${brl(c.saldo)}</div>
    <details class="sobra"><summary class="linha peq"><span>Informado em ${diaMes(c.em)}</span><span class="previsto">Saldo em ${nomeMes(previsao()[1].mes)} <b class="${s.final < 0 ? 'negativo' : ''}">${brl(s.final)}</b></span></summary>${s.linhas.map(([n, v]) => `<div class="linha sub"><span>${n}</span><span>${brl(v)}</span></div>`).join('')}</details></div>`;
}

/* ---------- Blocos da Análise ---------- */
const abaDoMes = f => (dados.historico || []).find(h => h.mes === f);
const linhaValor = (rotulo, v, classe) => `<div class="linha sub"><span>${rotulo}</span><strong class="${classe || ''}">${brl(v)}</strong></div>`;
// cards da Análise que abrem e fecham; o aparelho lembra quais ficaram fechados
const bloco = (chave, titulo, corpo, extra) => `<details class="card bloco" data-bloco="${chave}"${(ler('fechados') || []).includes(chave) ? '' : ' open'}><summary class="linha cabeca"><span class="peq">${titulo}</span>${extra || ''}</summary>${corpo}</details>`;
function blocoParcelas() {
  const f = aberta();
  const l = series(todas()).map(s => {
    // pagas até a fatura aberta: a linha mais recente mais os meses que já passaram
    const atual = Math.min(s.totalParcelas, s.parcelaAtual + Math.max(0, idx(f) - idx(s.fatura)));
    return { s, atual, resta: s.totalParcelas - atual, fim: deIdx(idx(s.fatura) + s.totalParcelas - s.parcelaAtual) };
  }).filter(x => x.fim >= f).sort((a, b) => b.resta - a.resta);
  const bancoDe = x => x.s.banco || 'Nubank';
  const bancos = [...new Set(l.map(bancoDe))], pessoas = [...new Set(l.map(x => x.s.responsavel))];
  if (!bancos.includes(filtro.pbanco)) filtro.pbanco = 'Todos';
  if (!pessoas.includes(filtro.ppessoa)) filtro.ppessoa = 'Todas';
  const vistas = l.filter(x => (filtro.pbanco === 'Todos' || bancoDe(x) === filtro.pbanco) && (filtro.ppessoa === 'Todas' || x.s.responsavel === filtro.ppessoa));
  const falta = soma(vistas, x => x.resta * x.s.valor), ultima = vistas.map(x => x.fim).sort().pop();
  if (!l.length) return '';
  return bloco('parc-despesas', 'Parcelas dos cartões', `<div class="grande">${brl(falta)}</div>
    <div class="linha rodape"><span class="peq">Falta depois da fatura de ${nomeMes(f)}${ultima ? ` · última em ${nomeMes(ultima)} de ${ultima.slice(0, 4)}` : ''}</span><button class="funil" data-funil="parc" aria-label="Filtrar parcelas" aria-expanded="${filtrosParc}">${botaoFunil(['pbanco', 'ppessoa'])}</button></div>
    <div class="filtros"${filtrosParc ? '' : ' hidden'}>${opcoes('Cartão ou banco', 'pbanco', ['Todos', ...bancos])}${opcoes('Pessoa', 'ppessoa', ['Todas', ...pessoas])}</div>` +
    vistas.map(x => `<div class="parcela"><div class="linha"><strong>${esc(semParcela(x.s.descricao))}</strong><span class="selo">${x.atual}/${x.s.totalParcelas}</span></div>${barra(x.atual / x.s.totalParcelas * 100)}<div class="linha peq"><span>${brl(x.s.valor)} por mês · ${esc(x.s.banco || 'Nubank')} · ${esc(x.s.responsavel)}</span><span>${x.resta ? 'faltam ' + x.resta : 'última'}</span></div></div>`).join(''));
}

const divisoes = () => dados.divisoes || [];
/** Linha que tira do mês o que é dos outros num cartão (ou no débito e Pix). */
function parteDosOutros(m, b) {
  const v = soma(divisoes().filter(d => d.mes === m && d.banco === b), d => d.valor);
  return v ? [{ nome: 'Parte de outras pessoas', valor: -v, parcela: '' }] : [];
}

/** Mês sem aba: contas fixas repetidas, parcelas que faltam e assinaturas do último mês com aba. */
function estimativa(m) {
  const base = (dados.historico || []).filter(h => h.mes < m).pop();
  const cartoes = CARTOES.map(b => {
    const nu = b === 'Nubank';
    const lancado = (nu ? daFatura(m) : outros().filter(i => i.fatura === m && i.banco === b)).map(i => ({ nome: i.descricao, valor: nu ? valorDe(i) : i.valor, parcela: '' }));
    const parcelas = previstas(m, nu ? dados.itens : outros()).filter(i => nu || i.banco === b).map(i => ({ nome: semParcela(i.descricao), valor: nu ? valorDe(i) : i.valor, parcela: 'parcela' }));
    const fixos = !base ? [] : base.despesas.filter(d => linhaDoCartao(d, b)).flatMap(d => d.itens || (nu ? base.nubank : []))
      .filter(x => /recorr/i.test(x.parcela) || /anuidade/i.test(x.nome))
      .filter(x => !lancado.some(l => Math.abs(l.valor - x.valor) < 0.005));
    const itens = lancado.concat(parcelas, fixos.map(x => ({ nome: x.nome, valor: x.valor, parcela: x.parcela })), parteDosOutros(m, b));
    return { nome: 'C. ' + b, banco: b, grupo: 'Variáveis', valor: soma(itens, i => i.valor), itens };
  }).filter(c => c.itens.length);
  return fixasPrevistas(m).concat(cartoes);
}

/** A sobra passa de um mês para o outro, começando pelo que está na conta hoje. */
function previsao() {
  const atual = hojeLocal().slice(0, 7);
  let caixa = dados.conta ? dados.conta.saldo : 0;
  return Array.from({ length: 6 }, (_, i) => {
    const mes = deIdx(idx(atual) + i), h = abaDoMes(mes), inicio = caixa;
    const contas = h ? h.despesas : estimativa(mes);
    // o que já foi pago já saiu do saldo; no mês atual o salário já entrou
    const base = (dados.historico || []).filter(x => x.mes <= mes).pop();
    // no mês atual, entra o que ainda me devem; a fatura em aberto sai inteira, com a parte dos outros
    const devem = i ? [] : divisoes().filter(d => !d.recebido && d.mes <= mes);
    const doCartao = i ? 0 : soma(contas.filter(d => /^C\./i.test(d.nome) && !estaPago(mes, d)), c => soma(divisoes().filter(d => d.mes === mes && !aVista(d.banco) && linhaDoCartao(c, d.banco === 'Mercado Pago' && /livre/i.test(c.nome) ? 'Mercado Livre' : d.banco)), d => d.valor));
    const entrada = i && base ? base.totalReceitas : soma(devem, d => d.valor);
    const saida = !i ? doCartao + soma(contas.filter(d => !aVista(d.nome) && !estaPago(mes, d)), d => d.valor)
      : (h ? h.totalDespesas : soma(contas, d => d.valor)) - soma(contas.filter(d => estaPago(mes, d)), d => d.valor);
    caixa = Math.round((inicio + entrada - saida) * 100) / 100;
    return { mes, inicio, entrada, saida, fim: caixa, aba: !!h };
  });
}

const corSaldo = v => (v < 0 ? 'negativo' : '');
/** Alto de Despesas: o total do mês e o caminho do dinheiro até o saldo. */
function resumoDespesas(mes, total, h, prev) {
  const p = prev.find(x => x.mes === mes), atual = mes === hojeLocal().slice(0, 7);
  const linhas = p
    ? [linhaValor(atual ? 'Na conta hoje' : 'Saldo do mês anterior', p.inicio), atual ? '' : linhaValor('Entrada', p.entrada), linhaValor(atual ? 'Falta pagar' : 'Saída', -p.saida), linhaValor('Saldo do mês atual', p.fim, corSaldo(p.fim))]
    : h ? [linhaValor('Entrada', h.totalReceitas), linhaValor('Saída', -h.totalDespesas), linhaValor('Saldo do mês', h.saldo, corSaldo(h.saldo))] : [];
  return `<div class="card total"><div class="peq">Total de despesas${h ? '' : ' (previsão)'}</div><div class="grande">${brl(total)}</div>${linhas.join('')}</div>`;
}

function graficoMeses(prev, mes) {
  const valor = m => { const h = abaDoMes(m); return h ? h.totalDespesas : soma(estimativa(m), d => d.valor); };
  const l = prev.map(p => [p.mes, valor(p.mes)]), max = Math.max(1, ...l.map(x => x[1]));
  return bloco('meses', 'Despesas mês a mês', `<div class="col">${l.map(([m, v]) => `<div class="${m === mes ? 'on' : ''}">${Math.round(v).toLocaleString('pt-BR')}<i style="height:${Math.max(3, v / max * 90)}px"></i>${nomeMes(m)}</div>`).join('')}</div>`);
}

/* ---------- Categorias das despesas ---------- */
const COR_CATEGORIA = { Casa: '#8a6a55', Transporte: '#8b97a3', 'Alimentação': '#d9925f', 'Saúde': '#93a283', Estudos: '#a58fb0', 'Religião': '#c9a24d', 'Doações': '#c7988c', Reserva: '#6f9a9a', 'Cartões': '#b4634d', Outros: '#b4a596' };
// o que for específico da Yu fica na aba Categorias da planilha, que vale antes desta lista
const REGRAS = [['aluguel', 'Casa'], ['água', 'Casa'], ['luz', 'Casa'], ['internet', 'Casa'], ['claro', 'Casa'], ['seguro carro', 'Transporte'], ['seguro moto', 'Transporte'], ['carro', 'Transporte'], ['gasolina', 'Transporte'], ['óleo', 'Transporte'], ['uber', 'Transporte'], ['aliment', 'Alimentação'], ['mercado', 'Alimentação'], ['dentista', 'Saúde'], ['droga', 'Saúde'], ['farm', 'Saúde'], ['tecn', 'Estudos'], ['curso', 'Estudos'], ['reserva', 'Reserva']];
const simples_ = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
function categoriaDe(nome) {
  if (/^C\./i.test(nome)) return 'Cartões';
  const n = simples_(nome);
  const r = (dados.categorias || []).find(x => n.includes(simples_(x[0]))) || REGRAS.find(x => n.includes(simples_(x[0])));
  return r ? r[1] : 'Outros';
}
const corDe = c => COR_CATEGORIA[c] || corCategoria(c);

/* ---------- Contas pagas ---------- */
const marcas = {}; // o que acabou de ser tocado e ainda está indo para a planilha
let versao = 0;
const chavePago = (m, d) => `${m}|${d.nome}|${d.linha || 0}`;
const estaPago = (m, d) => marcas[chavePago(m, d)] ?? (!!d.pago || (dados.pagamentos || []).some(p => p[0] === m && p[1] === d.nome));

/** Contas fixas de um mês sem aba: repete as do último mês que tem, andando as parcelas. */
function fixasPrevistas(m) {
  const base = (dados.historico || []).filter(h => h.mes < m).pop();
  if (!base) return [];
  return base.despesas.filter(d => d.grupo === 'Fixas' && !/^C\./i.test(d.nome)).flatMap(d => {
    const p = String(d.parcela || '').match(/^(\d+)\/(\d+)$/);
    const n = p ? Number(p[1]) + idx(m) - idx(base.mes) : 0;
    if (p && n > Number(p[2])) return [];
    return [{ nome: d.nome, valor: d.valor, grupo: 'Fixas', parcela: p ? `${n}/${p[2]}` : d.parcela }];
  });
}

async function pagar(nome, linha) {
  const h = abaDoMes(mesCaixa);
  const d = h ? h.despesas.find(x => x.linha === linha) : fixasPrevistas(mesCaixa).find(x => x.nome === nome) || { nome, valor: 0 };
  if (!d) return;
  const k = chavePago(mesCaixa, d), pago = !estaPago(mesCaixa, d), valor = Number($(`[data-pagar="${CSS.escape(nome)}"][data-linha="${linha}"]`).dataset.valor);
  marcas[k] = pago; versao++; aviso = ''; erro = '';
  desenhar();
  try {
    await api('pagar', { item: { mes: mesCaixa, nome, linha, pago, valor } });
    dados = await api('list'); guardar('dados', dados);
  } catch (e) { erro = e.message; }
  delete marcas[k];
  if (!nav.hidden) desenhar();
}

/* ---------- Pedaços de tela ---------- */
const topo = (titulo, extra) => `<div class="topo"><h2>${titulo}</h2>${extra || ''}</div>`;
const barra = (p, cor, marcas) => `<div class="barra"><i style="width:${Math.max(0, Math.min(100, p))}%;background:${cor || 'var(--marrom)'}"></i>${marcas ? marcas.map(m => `<b style="left:${m}%"></b>`).join('') : ''}</div>`;
const corCategoria = c => { let n = 0; for (const x of String(c)) n += x.charCodeAt(0); return CORES[n % CORES.length]; };
const linhaItem = i => `<div class="card item"><em style="background:${corCategoria(i.categoria)}"></em><div><strong>${esc(i.descricao)}</strong><div class="peq">${diaMes(i.data)} · ${esc(i.categoria)} · ${esc(i.responsavel)}${i.obs ? ' · ' + esc(i.obs) : ''}${i.conferencia === 'Conferido' ? ' · conferida' : ''}</div></div><span>${brl(i.valor)}</span></div>`;
// na planilha o cartão se chama "C. Nubank"; na tela, "Cartão Nubank"
const nomeTela = n => String(n).replace(/^C\.\s*/i, 'Cartão ');
// dois toques abrem o ajuste: só vale para o que tem linha na aba do mês
const ajuste = (tipo, x) => (x && x.linha ? ` data-edit="${tipo}" data-linha="${x.linha}" data-nome="${esc(x.nome)}" data-valor="${x.valor}"` : '');
const linhaSimples = (x, info, cor, marca, attrs = '', classe = '') => `<div class="card item${classe}"${attrs}>${marca || `<em style="background:${cor || 'var(--marrom)'}"></em>`}<div><strong>${esc(nomeTela(x.nome))}</strong><div class="peq">${esc([info, x.parcela].filter(Boolean).join(' · '))}</div></div><span>${brl(x.valor)}</span></div>`;
const lista = l => l.length ? [...l].sort((a, b) => b.data.localeCompare(a.data) || b.linha - a.linha).map(linhaItem).join('') : '<p class="vazio">Nenhuma compra aqui.</p>';
const chips = (opcoes, atual, acao) => `<div class="chips">${opcoes.map(o => `<button type="button" class="${o === atual ? 'on' : ''}" data-${acao}="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
const faturas = () => [...new Set([aberta(), ...dados.itens.map(i => i.fatura), ...(dados.historico || []).filter(h => h.nubankTotal && h.mes < aberta()).map(h => h.mes)].filter(Boolean))].sort();
const seletorMes = (meses = faturas(), atual = mes, acao = 'mes') => `<div class="meses">${meses.map(f => `<button class="${f === atual ? 'on' : ''}" data-${acao}="${f}">${f.slice(0, 4)}<b>${nomeMes(f)}</b></button>`).join('')}</div>`;

function situacao(gasto) {
  const c = dados.config, uso = c.teto ? gasto / c.teto : 0;
  if (uso >= 1) return { uso, texto: 'Teto ultrapassado', cor: 'var(--alerta)', classe: 'alerta' };
  if (uso >= c.vermelho) return { uso, texto: `Passou de ${Math.round(c.vermelho * 100)}%`, cor: 'var(--alerta)', classe: 'alerta' };
  if (uso >= c.amarelo) return { uso, texto: `Passou de ${Math.round(c.amarelo * 100)}%`, cor: 'var(--laranja)', classe: '' };
  return { uso, texto: 'Dentro do teto', cor: 'var(--marrom)', classe: '' };
}

/* ---------- Avisos (calculados no aparelho, sem IA) ---------- */
function avisos() {
  const f = aberta(), gasto = faturasDe(f), s = situacao(gasto), teto = dados.config.teto, hoje = hojeLocal(), r = [];
  const novo = (id, titulo, texto, alerta) => r.push({ id, titulo, texto, alerta });
  if (teto && s.uso >= dados.config.amarelo) {
    novo(`teto|${f}|${s.texto}`, s.texto, `A fatura de ${nomeMes(f)} está em ${brl(gasto)}, ${Math.round(s.uso * 100)}% do teto de ${brl(teto)}.`, true);
  } else if (teto && projecao(f) + gasto - total(f) > teto) {
    novo(`previsao|${f}`, 'Ritmo acima do teto', `Nesse ritmo a fatura de ${nomeMes(f)} fecha em ${brl(projecao(f) + gasto - total(f))}.`);
  }
  // a fatura fechada vence no dia 8 do próprio mês
  const atual = hoje.slice(0, 7);
  if (Number(hoje.slice(8)) <= 8 && total(atual) > 0) novo(`vence|${atual}`, 'Fatura vence dia 8', `A fatura de ${nomeMes(atual)} é de ${brl(total(atual))}.`, true);
  const caixa = (dados.historico || []).find(h => h.mes === atual);
  const abertas = caixa ? caixa.despesas.filter(d => !d.pago && d.valor > 0) : [];
  if (abertas.length) novo(`contas|${atual}|${abertas.length}`, `${abertas.length} conta(s) em aberto`, `${abertas.map(d => nomeTela(d.nome)).join(', ')}: ${brl(soma(abertas, d => d.valor))}.`);
  const pend = previstas(f);
  if (pend.length) novo(`parcelas|${f}|${pend.length}`, 'Parcelas para entrar', `${pend.length} parcela(s) ainda não estão na fatura de ${nomeMes(f)}: ${brl(soma(pend, valorDe))}.`);
  const fim = series().filter(x => idx(x.fatura) + x.totalParcelas - x.parcelaAtual === idx(f));
  if (fim.length) novo(`fim|${f}|${fim.length}`, 'Parcelas terminando', `Última parcela em ${nomeMes(f)}: ${fim.map(x => semParcela(x.descricao)).join(', ')}.`);
  aplicacoes().forEach(a => {
    const dias = a.vencimento ? Math.round((new Date(a.vencimento) - new Date(hoje)) / 864e5) : -1;
    if (dias >= 0 && dias <= 60) novo(`aplicacao|${a.nome}|${a.vencimento}`, `${a.nome} vence em ${dataCurta(a.vencimento)}`, `Faltam ${dias} dias. Valor informado: ${brl(a.valor)}.`);
  });
  return r;
}
const naoVistos = () => { const v = ler('vistos') || []; return avisos().filter(a => !v.includes(a.id)).length; };
const sino = () => { const n = naoVistos(); return `<button class="bola" data-avisos aria-label="Avisos${n ? ', ' + n + ' novo(s)' : ''}">${svg('sino')}${n ? `<b class="num">${n}</b>` : ''}</button>`; };

function telaAvisos() {
  nav.hidden = true;
  const l = avisos();
  tela.innerHTML = topo('Avisos', '<button class="bola" data-voltar aria-label="Fechar">✕</button>') +
    (l.map(a => `<div class="card item"><em style="background:${a.alerta ? 'var(--alerta)' : 'var(--marrom)'}"></em><div><strong>${esc(a.titulo)}</strong><div class="peq">${esc(a.texto)}</div></div></div>`).join('') || '<p class="vazio">Nenhum aviso por enquanto.</p>');
  guardar('vistos', l.map(a => a.id));
  scrollTo(0, 0);
}

/* ---------- O que me devem ---------- */
const recebidos = {}; // o que acabou de ser tocado e ainda está indo para a planilha
const jaRecebido = d => recebidos[d.linha] ?? d.recebido;
function cartaoDevem() {
  const f = aberta(), l = divisoes().filter(d => d.mes <= f && (!jaRecebido(d) || d.mes >= hojeLocal().slice(0, 7)));
  if (!l.length) return '';
  return `<div class="card"><div class="linha cabeca"><span class="peq">Me devem</span><strong>${brl(soma(l.filter(d => !jaRecebido(d)), d => d.valor))}</strong></div>${l.sort((a, b) => jaRecebido(a) - jaRecebido(b) || a.mes.localeCompare(b.mes)).map(d => `<div class="linha sub devem"><button type="button" class="marca${jaRecebido(d) ? ' on' : ''}" style="--cor:var(--marrom)" data-receber="${d.linha}" aria-pressed="${jaRecebido(d)}" aria-label="${esc(d.pessoa)}: ${jaRecebido(d) ? 'pagou' : 'em aberto'}"></button><div><strong>${esc(d.pessoa)}</strong><div class="peq">${esc(d.compra)} · ${nomeMes(d.mes)}</div></div><span>${brl(d.valor)}</span></div>`).join('')}</div>`;
}
async function receber(linha) {
  const d = divisoes().find(x => x.linha === linha);
  if (!d) return;
  const recebido = !jaRecebido(d);
  recebidos[linha] = recebido; versao++; aviso = ''; erro = '';
  desenhar();
  try {
    await api('receber', { item: { linha, pessoa: d.pessoa, compra: d.compra, recebido } });
    dados = await api('list'); guardar('dados', dados);
  } catch (e) { erro = e.message; }
  delete recebidos[linha];
  if (!nav.hidden) desenhar();
}

/* ---------- Telas ---------- */
const TELAS = {
  inicio() {
    const f = aberta(), gasto = faturasDe(f), s = situacao(gasto), c = dados.config;
    const prox = deIdx(idx(f) + 1);
    const jaProx = daFatura(prox).filter(i => i.totalParcelas).concat(previstas(prox))
      .map(i => i.valorContado).concat(outros().filter(i => i.fatura === prox && i.totalParcelas && !aVista(i.banco)).concat(previstas(prox, outros())).map(i => i.valor));
    return topo(`<span>Olá, Yu</span>${GOTINHA}`, `<div class="acoes"><button class="bola${carregando ? ' girando' : ''}" data-atualizar aria-label="Atualizar">${svg('atualizar')}</button>${sino()}</div>`) +
      cartaoConta() +
      `<div class="card"><div class="linha cabeca"><span class="peq">Faturas de ${nomeMes(f)}</span><span class="selo ${s.classe}">${s.texto}</span></div>
       <div class="grande">${brl(gasto)}</div>${barra(s.uso * 100, s.cor, [c.amarelo * 100, c.vermelho * 100])}
       <div class="linha peq"><span>${Math.round(s.uso * 100)}% do teto de ${brl(c.teto)}</span><span>${gasto <= c.teto ? 'restam ' + brl(c.teto - gasto) : 'passou ' + brl(gasto - c.teto)}</span></div></div>
       <div class="duas"><div class="card"><div class="peq">Previsão das faturas</div><div class="medio">${brl(projecao(f) + gasto - total(f))}</div><div class="peq">no ritmo atual</div></div>
       <div class="card"><div class="peq">Parcelado em ${nomeMes(prox)}</div><div class="medio">${brl(soma(jaProx, v => v))}</div><div class="peq">${jaProx.length} parcela(s)</div></div></div>
       ${cartaoDevem()}
       <div class="linha titulo"><h3>Últimas compras</h3><details class="opcao tipo"><summary class="funil" aria-label="Filtrar por forma de pagamento">${svg('funil')}${tipo === 'Todas' ? '' : '<b class="num">1</b>'}</summary><div>${['Todas', 'Débito', 'Crédito', 'Pix'].map(o => `<button type="button" class="${o === tipo ? 'on' : ''}" data-tipo="${o}">${o}</button>`).join('')}</div></details></div>` +
      lista(dados.itens.concat(outros().map(i => ({ ...i, categoria: categoriaDe(i.descricao) })))
        .filter(i => tipo === 'Todas' || (tipo === 'Crédito' ? !aVista(i.banco) : i.banco === tipo))
        .sort((a, b) => b.data.localeCompare(a.data) || b.linha - a.linha).slice(0, 5));
  },

  despesas() {
    const hist = dados.historico || [];
    const prev = previsao();
    const meses = [...new Set([...hist.map(h => h.mes), ...todas().map(i => i.fatura), ...prev.map(p => p.mes)].filter(Boolean))].sort();
    if (!meses.includes(mesCaixa)) mesCaixa = meses.includes(hojeLocal().slice(0, 7)) ? hojeLocal().slice(0, 7) : meses[meses.length - 1];
    if (!mesCaixa) return topo('Despesas') + '<p class="vazio">Nenhuma despesa encontrada.</p>';
    const h = hist.find(x => x.mes === mesCaixa);
    // mês sem aba na planilha: mostra o que foi lançado no app (cartão Nubank)
    const lancado = daFatura(mesCaixa);
    const simples = i => ({ nome: i.descricao, valor: i.valor, parcela: '' });
    // outros cartões: o que foi lançado neste mês mais as parcelas que vêm de meses anteriores
    const doMes = outros().filter(i => i.fatura === mesCaixa);
    const futuras = previstas(mesCaixa, outros()).map(i => ({ ...i, descricao: semParcela(i.descricao) + ' (parcela)' }));
    const cartoes = BANCOS.map(b => {
      const l = b === 'Nubank' ? lancado : doMes.concat(futuras).filter(i => i.banco === b);
      const meus = parteDosOutros(mesCaixa, b);
      return { nome: aVista(b) ? b : 'C. ' + b, banco: b, grupo: 'Variáveis', valor: soma(l, i => (b === 'Nubank' ? i.valorContado : i.valor)) + soma(meus, x => x.valor), itens: l.map(simples).concat(meus) };
    }).filter(c => c.itens.length);
    const linhas = h ? h.despesas : estimativa(mesCaixa).concat(cartoes.filter(c => aVista(c.banco)));
    // débito sai na hora da compra, então já nasce pago
    const pagoDe = d => aVista(d.nome) || estaPago(mesCaixa, d);
    const cat = d => categoriaDe(d.nome);
    const porCategoria = Object.entries(linhas.reduce((m, d) => (m[cat(d)] = (m[cat(d)] || 0) + d.valor, m), {})).filter(x => x[1]).sort((a, b) => b[1] - a[1]);
    const total = h ? h.totalDespesas : soma(linhas, d => d.valor);
    const situacaoDe = d => (pagoDe(d) ? 'pago' : 'em aberto');
    const bolinha = d => {
      const p = pagoDe(d), estilo = `style="--cor:${corDe(cat(d))}"`;
      if (aVista(d.nome)) return `<span class="marca on" ${estilo}></span>`;
      return `<button type="button" class="marca${p ? ' on' : ''}" ${estilo} data-pagar="${esc(d.nome)}" data-linha="${d.linha || 0}" data-valor="${d.valor}" aria-pressed="${p}" aria-label="${esc(nomeTela(d.nome))}: ${p ? 'paga' : 'em aberto'}"></button>`;
    };
    const itensDe = d => d.itens || (h && /^C\.\s*Nubank/i.test(d.nome) ? h.nubank : []);
    const linha = d => {
      const itens = itensDe(d), aberta = pagoDe(d) || !d.valor ? '' : ' aberta';
      if (!itens.length) return linhaSimples(d, [cat(d), situacaoDe(d)].join(' · '), '', bolinha(d), h ? ajuste('despesa', d) : '', aberta);
      return `<details class="card cartao${aberta}" style="--cor:${corDe(cat(d))}"><summary class="linha">${bolinha(d)}<div><strong>${esc(nomeTela(d.nome))}</strong><div class="peq">${esc([cat(d), situacaoDe(d), itens.length + ' itens, toque para ver'].filter(Boolean).join(' · '))}</div></div><strong>${brl(d.valor)}</strong></summary>${itens.map(x => `<div class="linha sub"${h ? ajuste('despesa', x) : ''}><span>${esc(x.nome)} <span class="peq">${esc(x.parcela || '')}</span></span><span>${brl(x.valor)}</span></div>`).join('')}</details>`;
    };
    // o que está em aberto fica no topo do próprio grupo, em destaque
    const peso = d => (pagoDe(d) ? 2 : d.valor ? 0 : 1);
    const bloco = g => { const l = linhas.filter(d => d.grupo === g).sort((a, b) => peso(a) - peso(b)); return l.length ? `<h3>Despesas ${g.toLowerCase()}</h3>` + l.map(linha).join('') : ''; };
    // quem é de cada compra só existe no que foi lançado (app e aba Lançamentos)
    const lancamentos = lancado.map(i => ({ ...i, banco: 'Nubank' })).concat(doMes, h ? [] : futuras);
    const pessoas = [...new Set(lancamentos.map(i => i.responsavel).filter(Boolean))];
    const nomes = porCategoria.map(x => x[0]);
    if (!nomes.includes(filtro.categoria)) filtro.categoria = 'Todas';
    if (!pessoas.includes(filtro.pessoa)) filtro.pessoa = 'Todas';
    // todas as compras do mês soltas, com os cartões já abertos
    const emItens = () => linhas.flatMap(d => {
      const itens = itensDe(d);
      return (itens.length ? itens : [d]).map(x => ({ nome: x.nome, valor: x.valor, parcela: x.parcela, categoria: cat(d), pago: pagoDe(d), info: situacaoDe(d), conta: itens.length ? null : d, ed: h ? x : null }));
    });
    const categorias = () => porCategoria.map(([n, v]) => `<details class="banco"><summary class="linha sub"><span>${esc(n)}</span><strong style="color:color-mix(in srgb,${corDe(n)} 82%,#3c322c)">${brl(v)}</strong></summary>${emItens().filter(x => x.categoria === n).map(x => `<div class="linha sub item-banco"${ajuste('despesa', x.ed)}><span>${esc(nomeTela(x.nome))} <span class="peq">${esc(x.parcela || '')}</span></span><span>${brl(x.valor)}</span></div>`).join('')}</details>`).join('');
    // débito fica só no Início; crédito entra na linha do cartão. Sobra o cartão que a aba do mês não tem
    const semCartao = h ? doMes.filter(i => !aVista(i.banco) && !h.despesas.some(d => linhaDoCartao(d, i.banco) || (i.banco === 'Mercado Pago' && linhaDoCartao(d, 'Mercado Livre')))) : [];
    resultado = () => {
      const q = filtro.busca.trim().toLowerCase();
      if (!q && filtro.categoria === 'Todas' && filtro.status === 'Todas' && filtro.pessoa === 'Todas') {
        return bloco('Fixas') + bloco('Variáveis') +
          (semCartao.length ? '<h3>Cartões fora da planilha (não somam no total)</h3>' + semCartao.map(i => linhaSimples(simples(i), i.banco, corDe(categoriaDe(i.descricao)))).join('') : '');
      }
      // com filtro, os cartões abrem em compras soltas para a busca achar tudo
      const soltas = filtro.pessoa !== 'Todas'
        ? lancamentos.filter(i => i.responsavel === filtro.pessoa).map(i => ({ nome: i.descricao, valor: i.valor, categoria: aVista(i.banco) ? categoriaDe(i.descricao) : 'Cartões', info: i.responsavel }))
        : emItens();
      const l = soltas.filter(x => (filtro.categoria === 'Todas' || x.categoria === filtro.categoria) &&
        (filtro.status === 'Todas' || filtro.pessoa !== 'Todas' || x.pago === (filtro.status === 'Pagas')) &&
        (!q || x.nome.toLowerCase().includes(q)));
      return `<div class="card linha"><span class="peq">${l.length} resultado(s)</span><strong>${brl(soma(l, x => x.valor))}</strong></div>` +
        l.map(x => linhaSimples(x, [x.categoria, x.info].filter(Boolean).join(' · '), corDe(x.categoria), x.conta && bolinha(x.conta), ajuste('despesa', x.ed))).join('');
    };
    const filtros = `<div class="filtros"${filtrosAbertos ? '' : ' hidden'}>
      <label class="busca"><span class="rotulo">Buscar</span><input id="busca" value="${esc(filtro.busca)}" placeholder="nome da despesa" autocomplete="off"></label>` +
      opcoes('Categoria', 'categoria', ['Todas', ...nomes]) +
      opcoes('Situação', 'status', ['Todas', 'Pagas', 'Em aberto']) +
      (pessoas.length > 1 ? opcoes('Pessoa', 'pessoa', ['Todas', ...pessoas]) : '') + '</div>';
    return topo('Despesas') + seletorMes(meses, mesCaixa, 'caixa') +
      resumoDespesas(mesCaixa, total, h, prev) + graficoMeses(prev, mesCaixa) +
      `<div class="card"><div class="linha cabeca"><span class="peq">Por categoria</span>${funil()}</div>${filtros}${categorias()}</div>` +
      `<div id="res">${resultado()}</div>` + blocoParcelas() +
      '<button class="link" data-sair>Desconectar este aparelho</button>';
  },

  receitas() {
    const hist = dados.historico || [];
    if (!hist.length) return topo('Receitas') + '<p class="vazio">Nenhum mês encontrado. Toque em atualizar na tela inicial.</p>';
    const h = hist.find(x => x.mes === mesCaixa) || hist[hist.length - 1];
    return topo('Receitas') + seletorMes(hist.map(x => x.mes), h.mes, 'caixa') +
      `<div class="card"><div class="peq">Total de receitas</div><div class="grande">${brl(h.totalReceitas)}</div></div>` +
      (h.receitas.map(x => linhaSimples(x, '', '', '', ajuste('receita', x))).join('') || '<p class="vazio">Sem receitas.</p>');
  },

  aplicacoes() {
    const l = aplicacoes(), t = aplicado();
    return topo('Aplicações') +
      `<div class="card"><div class="linha cabeca"><span class="peq">Total aplicado</span><button class="acao" data-editar="0">Nova aplicação</button></div><div class="grande">${brl(t)}</div><div class="peq">${dados.conta ? 'Com o saldo da conta: ' + brl(t + dados.conta.saldo) : 'Valores digitados por você'}</div></div>` +
      (l.map(a => `<button class="card item botao-item" data-editar="${a.linha}"><em style="background:var(--marrom)"></em><div><strong>${esc(a.nome)}</strong><div class="peq">${esc([a.banco, a.cdi ? a.cdi + '% do CDI' : '', a.vencimento ? 'vence ' + dataCurta(a.vencimento) : ''].filter(Boolean).join(' · '))}</div><div class="peq">atualizado em ${a.em ? diaMes(a.em) : '--'}</div></div><span>${brl(a.valor)}</span></button>`).join('') || '<p class="vazio">Nenhuma aplicação ainda.</p>');
  },

};

let tipo = 'Todas'; // filtro das últimas compras
const ORDEM = ['inicio', 'despesas', 'receitas', 'aplicacoes'];

/* ---------- Nova compra ---------- */
const semAcento = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** O débito é do Nubank: fica dentro do botão dele, junto com o crédito. */
function escolhaBanco(banco) {
  const nu = banco === 'Nubank' || aVista(banco);
  const op = (valor, rotulo) => `<button type="button" class="${valor === banco ? 'on' : ''}" data-banco="${valor}">${rotulo}</button>`;
  return `<div class="chips"><details class="opcao nu"><summary class="${nu ? 'on' : ''}">Nubank${nu ? ' · ' + (aVista(banco) ? banco : 'Crédito') : ''}</summary><div>${op('Débito', 'Débito')}${op('Nubank', 'Crédito')}${op('Pix', 'Pix')}</div></details>${CARTOES.filter(b => b !== 'Nubank').map(b => op(b, b)).join('')}</div>`;
}
function telaLancar() {
  nav.hidden = true;
  let banco = 'Débito';
  const nomesDivide = dados.config.divide && dados.config.divide.length ? dados.config.divide : (dados.config.responsaveis || []).filter(n => n !== 'Eu');
  // quem está dividindo; valor null = parte igual
  const partes = new Map();
  let outro = false;
  tela.innerHTML = topo('Nova compra', '<button class="bola" data-voltar aria-label="Fechar">✕</button>') +
    `<form id="f" novalidate>
     <div class="par"><label class="campo valor"><span class="peq">Valor</span><input name="valor" inputmode="decimal" placeholder="0,00" autocomplete="off"></label>
     <label class="campo"><span class="peq">Data</span><input name="data" type="date" value="${hojeLocal()}"></label></div>
     <label class="campo"><span class="peq">Descrição</span><input name="descricao" maxlength="80" autocomplete="off"></label>
     <div class="chips sugestoes" id="sugestoes" hidden></div>
     <label class="campo" id="parc"><span class="peq">Parcelas (o valor acima é o de cada parcela)</span><select name="parcelas">${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i ? i + 1 + ' vezes' : 'À vista'}</option>`).join('')}</select></label>
     <h3>Como pagou?</h3><div id="banco">${escolhaBanco(banco)}</div>
     <h3>Dividiu com alguém?</h3><div class="chips dividir">${nomesDivide.map(n => `<button type="button" data-divide="${esc(n)}">${esc(n)}</button>`).join('')}<button type="button" id="outro">Outro</button><input id="nome-outro" maxlength="30" placeholder="nome" autocomplete="off" hidden></div>
     <div id="partes"></div>
     <label class="campo"><span class="peq">Observação</span><input name="obs" maxlength="120" autocomplete="off"></label>
     <div class="card linha" id="previa"><span class="peq">Depois desta compra</span><strong id="depois"></strong></div>
     <div class="aviso erro" id="msg" hidden></div>
     <button class="botao">Salvar compra</button></form>`;
  const f = $('#f');
  const numero = () => { const t = f.valor.value.trim().replace(/[R$\s]/g, ''); return Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t); };
  const centavos = v => Math.round(v * 100) / 100;
  const nomeOutro = () => (outro ? $('#nome-outro').value.trim() : '');
  const quem = () => [...partes.keys()].concat(nomeOutro() && !partes.has(nomeOutro()) ? [''] : []);
  /** Parte de cada um: igual por padrão, ou o que foi digitado. O que sobra é meu. */
  const contas = () => {
    const v = numero() || 0, l = quem(), igual = Math.floor(v * 100 / (l.length + 1)) / 100;
    const outros_ = l.map(k => ({ chave: k, pessoa: k || nomeOutro(), valor: partes.get(k) ?? igual, digitado: partes.get(k) }));
    return { outros: outros_, minha: centavos(v - soma(outros_, x => x.valor)) };
  };
  let digitadoOutro = null;
  const desenharPartes = () => {
    const c = contas();
    $('#partes').innerHTML = !c.outros.length ? '' : `<div class="card linha parte"><span class="peq">Minha parte</span><strong id="minha">${brl(c.minha)}</strong></div>` +
      c.outros.map(x => { const d = x.chave ? x.digitado : digitadoOutro; return `<label class="card linha parte"><span class="peq">${esc(x.pessoa)} me deve</span><input data-parte="${esc(x.chave)}" inputmode="decimal" autocomplete="off" value="${paraCampo(d ?? x.valor)}"></label>`; }).join('');
  };
  const valorParte = x => (x.chave ? x.valor : digitadoOutro ?? x.valor);
  const minhaParte = () => { const c = contas(); return centavos((numero() || 0) - soma(c.outros, valorParte)); };
  const previa = () => {
    const fat = faturaDe(f.data.value || hojeLocal()), v = numero() || 0;
    const debito = aVista(banco);
    $('#parc').hidden = debito;
    $('#previa').hidden = debito && !dados.conta;
    $('#depois').textContent = debito && dados.conta ? `${brl(dados.conta.saldo - v)} na conta` : `${Math.round((faturasDe(fat) + v) / (dados.config.teto || 1) * 100)}% do teto de ${nomeMes(fat)}`;
  };
  // nomes já usados, do mais recente para o mais antigo, para não digitar tudo de novo
  const nomes = [...new Map(todas().slice().sort((a, b) => b.data.localeCompare(a.data))
    .concat((dados.historico || []).slice().reverse().flatMap(h => (h.nubank || []).map(x => ({ descricao: x.nome }))))
    .map(i => semParcela(String(i.descricao))).filter(Boolean).map(n => [semAcento(n), n])).values()];
  const sugerir = () => {
    const q = semAcento(f.descricao.value.trim());
    const l = q ? nomes.filter(n => semAcento(n).includes(q) && semAcento(n) !== q).slice(0, 5) : [];
    $('#sugestoes').hidden = !l.length;
    $('#sugestoes').innerHTML = l.map(n => `<button type="button" data-nome="${esc(n)}">${esc(n)}</button>`).join('');
  };
  $('#sugestoes').onclick = e => {
    const b = e.target.closest('[data-nome]'); if (!b) return;
    f.descricao.value = b.dataset.nome; $('#msg').hidden = true; sugerir();
  };
  f.oninput = e => {
    $('#msg').hidden = true;
    const k = e.target.dataset.parte;
    if (k !== undefined) {
      const v = emNumero(e.target.value), novo = isFinite(v) ? v : null;
      if (k) partes.set(k, novo); else digitadoOutro = novo;
      $('#minha').textContent = brl(minhaParte());
    } else if (e.target.name === 'valor' || e.target.id === 'nome-outro') desenharPartes();
    sugerir(); previa();
  };
  $('.dividir').onclick = e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.id === 'outro') { outro = true; b.hidden = true; const i = $('#nome-outro'); i.hidden = false; i.focus(); }
    else { const n = b.dataset.divide; if (partes.has(n)) partes.delete(n); else partes.set(n, null); b.classList.toggle('on', partes.has(n)); }
    desenharPartes();
  };
  // apagar o nome e sair do campo volta o botão "Outro"
  $('#nome-outro').onblur = () => { if (nomeOutro()) return; outro = false; digitadoOutro = null; $('#nome-outro').hidden = true; $('#outro').hidden = false; desenharPartes(); };
  $('#banco').onclick = e => {
    const b = e.target.closest('[data-banco]'); if (!b) return;
    banco = b.dataset.banco; $('#banco').innerHTML = escolhaBanco(banco); previa();
  };
  f.onsubmit = async e => {
    e.preventDefault();
    const valor = Math.round(numero() * 100) / 100, desc = f.descricao.value.trim(), n = aVista(banco) ? 1 : Number(f.parcelas.value);
    const falha = t => { const m = $('#msg'); m.textContent = t; m.hidden = false; };
    if (!(valor > 0)) return falha('Digite o valor da compra.');
    if (!desc) return falha('Digite uma descrição.');
    if (!f.data.value) return falha('Escolha a data.');
    const divisao = contas().outros.map(x => ({ pessoa: x.pessoa, valor: centavos(valorParte(x)) }));
    if (divisao.some(x => !(x.valor > 0))) return falha('A parte de cada pessoa precisa ser maior que zero.');
    if (minhaParte() < 0) return falha('As partes somam mais que o valor da compra.');
    const b = f.querySelector('.botao'); b.disabled = true; b.textContent = 'Salvando...';
    try {
      await api('add', { item: { data: f.data.value, descricao: n > 1 ? `${desc} - Parcela 1/${n}` : desc, valor, banco, divisao, obs: f.obs.value.trim(), responsavel: divisao.length === 1 && !minhaParte() ? divisao[0].pessoa : '' } });
    } catch (err) {
      b.disabled = false; b.textContent = 'Salvar compra';
      return falha(`${err.message} Antes de tentar de novo, confira em Despesas se a compra já entrou.`);
    }
    // débito e Pix saem do saldo na hora; a planilha confirma logo depois
    if (aVista(banco) && dados.conta && f.data.value >= dados.conta.em) {
      dados.conta.saldo = Math.round((dados.conta.saldo - valor) * 100) / 100;
      versao++;
      guardar('dados', dados);
    }
    aviso = `Compra salva no ${banco}, em Despesas de ${nomeMes(aVista(banco) ? f.data.value : faturaDe(f.data.value))}.`; aba = 'inicio';
    desenhar(); atualizar();
  };
  previa();
  scrollTo(0, 0);
}

/* ---------- Saldo e aplicações ---------- */
function formulario(titulo, campos, extra, enviar) {
  nav.hidden = true;
  tela.innerHTML = topo(titulo, '<button class="bola" data-voltar aria-label="Fechar">✕</button>') +
    `<form id="f" novalidate>${campos}<div class="aviso erro" id="msg" hidden></div><button class="botao">Salvar</button></form>${extra}`;
  const f = $('#f');
  const falha = t => { const m = $('#msg'); m.textContent = t; m.hidden = false; };
  f.oninput = () => { $('#msg').hidden = true; };
  f.onsubmit = e => { e.preventDefault(); enviar(f, falha); };
  scrollTo(0, 0);
}
const campo = (rotulo, nome, valor, mais = '') => `<label class="campo"><span class="peq">${rotulo}</span><input name="${nome}" value="${esc(valor)}" autocomplete="off" ${mais}></label>`;

/** Grava na planilha e volta para a aba de onde veio. */
async function gravar(acao, corpo, mensagem, botao, falha) {
  const texto = botao.textContent;
  botao.disabled = true; botao.textContent = 'Salvando...';
  try { await api(acao, corpo); }
  catch (err) { botao.disabled = false; botao.textContent = texto; return falha(err.message); }
  aviso = mensagem; desenhar(); atualizar();
}

function telaValor({ edit: tipo, linha, nome, valor }) {
  const mes = tipo === 'receita' ? ((dados.historico || []).find(x => x.mes === mesCaixa) || dados.historico[dados.historico.length - 1]).mes : mesCaixa;
  formulario(esc(nomeTela(nome)), campo(`Valor em ${nomeMes(mes)}`, 'valor', paraCampo(Number(valor)), 'inputmode="decimal"'), '', (f, falha) => {
    const t = f.valor.value.trim().replace(/[R$\s]/g, ''), v = Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t);
    if (!t || !(v >= 0)) return falha('Digite o valor.');
    gravar('editar', { item: { mes, tipo, linha: Number(linha), nome, valor: Math.round(v * 100) / 100 } }, 'Valor ajustado na planilha.', f.querySelector('.botao'), falha);
  });
}

let ultimoToque = { chave: '', quando: 0 };
document.addEventListener('click', e => {
  const el = e.target.closest('[data-edit]');
  if (!el || e.target.closest('.marca')) return;
  const chave = el.dataset.edit + el.dataset.linha, agora = Date.now();
  if (chave === ultimoToque.chave && agora - ultimoToque.quando < 450) { ultimoToque = { chave: '', quando: 0 }; aviso = ''; telaValor(el.dataset); }
  else ultimoToque = { chave, quando: agora };
});

function telaSaldo() {
  formulario('Saldo da conta', campo('Quanto tem na conta agora', 'valor', dados.conta ? paraCampo(dados.conta.saldo) : '', 'inputmode="decimal" placeholder="0,00"'), '', (f, falha) => {
    const valor = Math.round(emNumero(f.valor.value) * 100) / 100;
    if (!isFinite(valor)) return falha('Digite o saldo.');
    gravar('saldo', { valor }, 'Saldo atualizado.', f.querySelector('.botao'), falha);
  });
}

function telaAplicacao(linha) {
  const a = aplicacoes().find(x => x.linha === linha);
  formulario(a ? 'Editar aplicação' : 'Nova aplicação',
    campo('Nome', 'nome', a ? a.nome : '', 'maxlength="40"') +
    campo('Banco', 'banco', a ? a.banco : '', 'maxlength="30"') +
    campo('Valor atual', 'valor', a ? paraCampo(a.valor) : '', 'inputmode="decimal" placeholder="0,00"') +
    campo('Rende quanto do CDI (%)', 'cdi', a && a.cdi ? a.cdi : '', 'inputmode="decimal" placeholder="100"') +
    campo('Vencimento (se tiver)', 'vencimento', a ? a.vencimento : '', 'type="date"'),
    a ? '<button class="link" id="excluir">Excluir esta aplicação</button>' : '',
    (f, falha) => {
      const nome = f.nome.value.trim(), valor = Math.round(emNumero(f.valor.value) * 100) / 100;
      if (!nome) return falha('Digite o nome.');
      if (!(valor >= 0)) return falha('Digite o valor.');
      gravar('aplicacao', { item: { linha: a ? a.linha : 0, nome, banco: f.banco.value.trim(), valor, cdi: emNumero(f.cdi.value) || 0, vencimento: f.vencimento.value } }, 'Aplicação salva.', f.querySelector('.botao'), falha);
    });
  if (a) $('#excluir').onclick = e => {
    if (!confirm(`Excluir "${a.nome}" da planilha?`)) return;
    gravar('removerAplicacao', { item: { linha: a.linha, nome: a.nome } }, 'Aplicação excluída.', e.target, t => { const m = $('#msg'); m.textContent = t; m.hidden = false; });
  };
}

/* ---------- Primeiro acesso ---------- */
function telaAcesso() {
  nav.hidden = true;
  tela.innerHTML = topo('Conectar') +
    `<p class="peq" style="margin:0 2px 12px">Cole o endereço do app da web e a sua chave. Ficam salvos só neste aparelho.</p>
     <form id="f" novalidate><label class="campo"><span class="peq">Endereço</span><input name="url" type="url" autocomplete="off" autocapitalize="off"></label>
     <label class="campo"><span class="peq">Chave</span><input name="chave" type="password" autocomplete="off" autocapitalize="off"></label>
     <div class="aviso erro" id="msg" hidden></div><button class="botao">Entrar</button></form>`;
  const f = $('#f');
  f.onsubmit = async e => {
    e.preventDefault();
    const url = f.url.value.trim(), chave = f.chave.value.trim(), m = $('#msg'), b = f.querySelector('.botao');
    const falha = t => { m.textContent = t; m.hidden = false; b.disabled = false; b.textContent = 'Entrar'; acesso = null; };
    // a chave só pode ir para o Google (ou para o teste no próprio computador)
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url) && !url.startsWith(location.origin + '/')) return falha('O endereço deve começar com https://script.google.com/macros/s/ e terminar em /exec.');
    if (!chave) return falha('Cole a chave.');
    b.disabled = true; b.textContent = 'Conectando...';
    acesso = { url, chave };
    try { dados = await api('list'); } catch (err) { return falha(err.message); }
    guardar('acesso', acesso); guardar('dados', dados);
    desenhar();
  };
}

/* ---------- Comunicação ---------- */
async function api(action, extra) {
  let r;
  try {
    // text/plain evita a pré-consulta que o Apps Script não responde
    const res = await fetch(acesso.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ key: acesso.chave, action, ...extra }) });
    r = await res.json();
  } catch (e) { throw new Error('Não consegui falar com a planilha. Verifique a internet.'); }
  if (!r.ok) throw new Error(r.error === 'nao_autorizado' ? 'Chave incorreta.' : `A planilha recusou o pedido (${r.error}).`);
  return r.data;
}

async function atualizar() {
  if (carregando) return;
  carregando = true; erro = '';
  const v = versao;
  try { const novo = await api('list'); if (v === versao) { dados = novo; guardar('dados', dados); } }
  catch (e) { erro = e.message + ' Mostrando os últimos dados salvos.'; }
  carregando = false;
  if (!nav.hidden) desenhar();
  // algo mudou enquanto a resposta vinha: busca de novo
  if (v !== versao) return atualizar();
}

/** Barra flutuante embaixo: as abas, a conversa no Claude e a nova compra. */
function desenharBarra() {
  nav.innerHTML = `<div class="pill vidro">${ORDEM.map(n => `<button type="button" class="${n === aba ? 'on' : ''}" data-aba="${n}" aria-label="${n === 'aplicacoes' ? 'aplicações' : n}">${svg(n)}</button>`).join('')}</div>
    <button type="button" class="redondo vidro claude" data-claude aria-label="Abrir a conversa no Claude">${svg('claude')}</button><button type="button" class="redondo vidro" data-lancar aria-label="Nova compra">${svg('mais')}</button>`;
}
/** O sininho fica no meio das letras do título, mesmo com a gotinha deixando a linha mais alta. */
function alinharSino() {
  const t = $('#tela .topo'), h = t.querySelector('h2'), sino = t.querySelector('[data-avisos]');
  if (!sino) return;
  const m = document.createElement('i');
  m.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
  (h.querySelector('span') || h).appendChild(m);
  const meio = m.getBoundingClientRect().top - parseFloat(getComputedStyle(h).fontSize) * 0.36;
  m.remove();
  const r = sino.getBoundingClientRect();
  sino.style.top = meio - (r.top + r.height / 2) + 'px';
  const volta = t.querySelector('[data-atualizar]');
  if (volta) volta.style.top = sino.style.top;
}

/** Abre a lista de conversas do Claude: o endereço de cada uma muda e não vale guardar. */
function abrirConversa() {
  window.open('https://claude.ai/code', '_blank', 'noopener');
}

function desenhar() {
  if (!acesso || !dados) return telaAcesso();
  if (!mes) mes = aberta();
  const msg = erro ? `<div class="aviso erro">${esc(erro)}</div>` : aviso ? `<div class="aviso">${esc(aviso)}</div>` : '';
  tela.innerHTML = msg + TELAS[aba]();
  nav.hidden = false;
  const m = $('.meses'), on = m && m.querySelector('.on');
  if (on) m.scrollLeft = on.offsetLeft - m.offsetLeft - (m.clientWidth - on.clientWidth) / 2;
  desenharBarra();
  alinharSino();
}

document.addEventListener('click', e => {
  // tocar fora fecha o quadradinho de opções
  document.querySelectorAll('.opcao[open]').forEach(o => { if (!o.contains(e.target)) o.open = false; });
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.aba) { aba = d.aba; aviso = ''; filtrosAbertos = false; desenhar(); scrollTo(0, 0); }
  else if (d.mes) { mes = d.mes; desenhar(); }
  else if (d.caixa) { mesCaixa = d.caixa; desenhar(); }
  else if (d.pagar !== undefined) { e.preventDefault(); pagar(d.pagar, Number(d.linha)); }
  else if (d.receber) receber(Number(d.receber));
  else if (d.op) { filtro[d.op] = d.valor; desenhar(); }
  else if ('funil' in d) {
    const parc = d.funil === 'parc', aberto = parc ? (filtrosParc = !filtrosParc) : (filtrosAbertos = !filtrosAbertos);
    b.closest('.card').querySelector('.filtros').hidden = !aberto;
    b.setAttribute('aria-expanded', aberto);
  }
  else if ('lancar' in d) { aviso = ''; telaLancar(); }
  else if ('claude' in d) abrirConversa();
  else if ('atualizar' in d) { aviso = ''; atualizar(); desenhar(); }
  else if (d.tipo) { tipo = d.tipo; desenhar(); }
  else if ('saldo' in d) { aviso = ''; telaSaldo(); }
  else if (d.editar !== undefined) { aviso = ''; telaAplicacao(Number(d.editar)); }
  else if ('voltar' in d) desenhar();
  else if ('avisos' in d) { aviso = ''; telaAvisos(); }
  else if ('sair' in d && confirm('Desconectar e apagar os dados deste aparelho?')) { localStorage.clear(); acesso = dados = null; desenhar(); }
});
document.addEventListener('toggle', e => {
  const chave = e.target.dataset && e.target.dataset.bloco;
  if (!chave) return;
  const f = (ler('fechados') || []).filter(k => k !== chave);
  guardar('fechados', e.target.open ? f : f.concat(chave));
}, true);
function trocarPagina(passo) {
  const nova = ORDEM[ORDEM.indexOf(aba) + passo];
  if (!nova) return;
  aba = nova; aviso = ''; filtrosAbertos = false; desenhar(); scrollTo(0, 0);
}
// tocar no canto direito avança e no esquerdo volta; o que é clicável continua valendo
document.addEventListener('click', e => {
  if (nav.hidden || !acesso || e.target.closest('button, a, input, select, textarea, label, summary, nav, .meses, .filtros, [data-edit]')) return;
  if (document.querySelector('.opcao[open]')) return;
  if (e.clientX > innerWidth - 40) trocarPagina(1);
  else if (e.clientX < 40) trocarPagina(-1);
}, true);
/* Arrastar o dedo para os lados troca de página. */
let toque = null;
document.addEventListener('touchstart', e => {
  // os meses rolam de lado sozinhos: ali o gesto não troca de página
  toque = e.touches.length === 1 && !nav.hidden && !e.target.closest('.meses') ? [e.touches[0].clientX, e.touches[0].clientY] : null;
}, { passive: true });
// decidido que o dedo vai para o lado, a tela não sobe nem desce junto
let lado = null;
document.addEventListener('touchstart', () => { lado = null; }, { passive: true });
document.addEventListener('touchmove', e => {
  if (!toque) return;
  const dx = Math.abs(e.touches[0].clientX - toque[0]), dy = Math.abs(e.touches[0].clientY - toque[1]);
  if (lado === null && Math.max(dx, dy) > 6) lado = dx > dy;
  if (lado && e.cancelable) e.preventDefault();
}, { passive: false });
document.addEventListener('touchend', e => {
  if (!toque || nav.hidden) return;
  const dx = e.changedTouches[0].clientX - toque[0], dy = e.changedTouches[0].clientY - toque[1];
  toque = null;
  if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
  trocarPagina(dx < 0 ? 1 : -1);
}, { passive: true });

// só a lista muda ao filtrar, para o teclado e o painel não fecharem
document.addEventListener('input', e => {
  if (e.target.id !== 'busca') return;
  filtro.busca = e.target.value;
  $('.funil').innerHTML = botaoFunil();
  $('#res').innerHTML = resultado();
});
document.addEventListener('visibilitychange', () => { if (!document.hidden && acesso && dados) atualizar(); });

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
desenhar();
if (acesso && dados) atualizar();
