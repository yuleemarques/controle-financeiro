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
  analise: '<path d="M12 3a9 9 0 1 0 9 9h-9z M15 3.500a9 9 0 0 1 5.500 5.500H15z"/>',
  receitas: '<path d="M12 19V5 M6 11l6-6 6 6 M5 21h14"/>',
  mais: '<path d="M12 5v14 M5 12h14"/>',
  sino: '<path d="M6 17V11a6 6 0 0 1 12 0v6z M4 17h16 M10 20.500h4"/>',
  funil: '<path d="M4 5h16l-6 7.500V19l-4 -2v-4.500z"/>',
  atualizar: '<path d="M20 12a8 8 0 1 1-2.500-5.800 M20 3v4h-4"/>',
};
const svg = n => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONES[n]}</svg>`;

const guardar = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const ler = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };

let acesso = ler('acesso');
let dados = ler('dados');
const semFiltro = () => ({ banco: 'Todos', status: 'Todas', pessoa: 'Todas', busca: '', pbanco: 'Todos', ppessoa: 'Todas' });
let filtro = semFiltro(), resultado = () => '', filtrosAbertos = false;
// cada aba conta só os filtros dela
const CHAVES = { despesas: ['banco', 'status', 'pessoa', 'busca'], parcelas: ['pbanco', 'ppessoa'] };
const botaoFunil = () => { const n = CHAVES[aba].filter(k => filtro[k] !== semFiltro()[k]).length; return `${svg('funil')}${n ? `<b class="num">${n}</b>` : ''}`; };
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

const BANCOS = ['Nubank', 'Riachuelo', 'Mercado Pago', 'Inter'];
const outros = () => dados.outros || [];
const todas = () => dados.itens.concat(outros());

/* ---------- Pedaços de tela ---------- */
const topo = (titulo, extra) => `<div class="topo"><h2>${titulo}</h2>${extra || ''}</div>`;
const barra = (p, cor, marcas) => `<div class="barra"><i style="width:${Math.max(0, Math.min(100, p))}%;background:${cor || 'var(--marrom)'}"></i>${marcas ? marcas.map(m => `<b style="left:${m}%"></b>`).join('') : ''}</div>`;
const corCategoria = c => { let n = 0; for (const x of String(c)) n += x.charCodeAt(0); return CORES[n % CORES.length]; };
const linhaItem = i => `<div class="card item"><em style="background:${corCategoria(i.categoria)}"></em><div><strong>${esc(i.descricao)}</strong><div class="peq">${diaMes(i.data)} · ${esc(i.categoria)} · ${esc(i.responsavel)}${i.conferencia === 'Conferido' ? ' · conferida' : ''}</div></div><span>${brl(i.valor)}</span></div>`;
const linhaSimples = (x, info) => `<div class="card item"><em style="background:var(--marrom)"></em><div><strong>${esc(x.nome)}</strong><div class="peq">${esc([info, x.parcela].filter(Boolean).join(' · '))}</div></div><span>${brl(x.valor)}</span></div>`;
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
  const f = aberta(), gasto = total(f), s = situacao(gasto), teto = dados.config.teto, hoje = hojeLocal(), r = [];
  const novo = (id, titulo, texto, alerta) => r.push({ id, titulo, texto, alerta });
  if (teto && s.uso >= dados.config.amarelo) {
    novo(`teto|${f}|${s.texto}`, s.texto, `A fatura de ${nomeMes(f)} está em ${brl(gasto)}, ${Math.round(s.uso * 100)}% do teto de ${brl(teto)}.`, true);
  } else if (teto && projecao(f) > teto) {
    novo(`previsao|${f}`, 'Ritmo acima do teto', `Nesse ritmo a fatura de ${nomeMes(f)} fecha em ${brl(projecao(f))}.`);
  }
  // a fatura fechada vence no dia 8 do próprio mês
  const atual = hoje.slice(0, 7);
  if (Number(hoje.slice(8)) <= 8 && total(atual) > 0) novo(`vence|${atual}`, 'Fatura vence dia 8', `A fatura de ${nomeMes(atual)} é de ${brl(total(atual))}.`, true);
  const caixa = (dados.historico || []).find(h => h.mes === atual);
  const abertas = caixa ? caixa.despesas.filter(d => !d.pago && d.valor > 0) : [];
  if (abertas.length) novo(`contas|${atual}|${abertas.length}`, `${abertas.length} conta(s) em aberto`, `${abertas.map(d => d.nome).join(', ')}: ${brl(soma(abertas, d => d.valor))}.`);
  const pend = previstas(f);
  if (pend.length) novo(`parcelas|${f}|${pend.length}`, 'Parcelas para entrar', `${pend.length} parcela(s) ainda não estão na fatura de ${nomeMes(f)}: ${brl(soma(pend, valorDe))}.`);
  const fim = series().filter(x => idx(x.fatura) + x.totalParcelas - x.parcelaAtual === idx(f));
  if (fim.length) novo(`fim|${f}|${fim.length}`, 'Parcelas terminando', `Última parcela em ${nomeMes(f)}: ${fim.map(x => semParcela(x.descricao)).join(', ')}.`);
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

/* ---------- Telas ---------- */
const TELAS = {
  inicio() {
    const f = aberta(), gasto = total(f), s = situacao(gasto), c = dados.config;
    const prox = deIdx(idx(f) + 1), pp = previstas(prox);
    const jaProx = daFatura(prox).filter(i => i.totalParcelas).concat(pp);
    return topo('Olá, Yu', `<div class="botoes">${sino()}<button class="bola" data-atualizar aria-label="Atualizar">${svg('atualizar')}</button></div>`) +
      `<div class="card"><div class="linha"><span class="peq">Fatura de ${nomeMes(f)}, vence dia 8</span><span class="selo ${s.classe}">${s.texto}</span></div>
       <div class="grande">${brl(gasto)}</div>${barra(s.uso * 100, s.cor, [c.amarelo * 100, c.vermelho * 100])}
       <div class="linha peq"><span>${Math.round(s.uso * 100)}% do teto de ${brl(c.teto)}</span><span>${gasto <= c.teto ? 'restam ' + brl(c.teto - gasto) : 'passou ' + brl(gasto - c.teto)}</span></div></div>
       <div class="duas"><div class="card"><div class="peq">Previsão da fatura</div><div class="medio">${brl(projecao(f))}</div><div class="peq">no ritmo atual</div></div>
       <div class="card"><div class="peq">Parcelado em ${nomeMes(prox)}</div><div class="medio">${brl(soma(jaProx, valorDe))}</div><div class="peq">${jaProx.length} parcela(s)</div></div></div>
       <h3>Últimas compras</h3>` + lista([...dados.itens].sort((a, b) => b.data.localeCompare(a.data) || b.linha - a.linha).slice(0, 5));
  },

  despesas() {
    const hist = dados.historico || [];
    const meses = [...new Set([...hist.map(h => h.mes), ...todas().map(i => i.fatura)].filter(Boolean))].sort();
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
      return { nome: 'C. ' + b, banco: b, grupo: 'Variáveis', valor: soma(l, i => (b === 'Nubank' ? i.valorContado : i.valor)), itens: l.map(simples) };
    }).filter(c => c.itens.length);
    const linhas = h ? h.despesas : cartoes;
    const banco = d => String(d.banco || '').trim() || 'Sem banco';
    const porBanco = Object.entries(linhas.reduce((m, d) => (m[banco(d)] = (m[banco(d)] || 0) + d.valor, m), {})).sort((a, b) => b[1] - a[1]);
    const total = h ? h.totalDespesas : soma(linhas, d => d.valor);
    const situacaoDe = d => (h ? (d.pago ? 'pago' : 'em aberto') : '');
    const linha = d => {
      const itens = d.itens || (h && /^C\.\s*Nubank/i.test(d.nome) ? h.nubank : []);
      if (!itens.length) return linhaSimples(d, [banco(d), situacaoDe(d)].filter(Boolean).join(' · '));
      return `<details class="card"><summary class="linha"><div><strong>${esc(d.nome)}</strong><div class="peq">${esc([banco(d), situacaoDe(d), itens.length + ' itens, toque para ver'].filter(Boolean).join(' · '))}</div></div><strong>${brl(d.valor)}</strong></summary>${itens.map(x => `<div class="linha sub"><span>${esc(x.nome)} <span class="peq">${esc(x.parcela || '')}</span></span><span>${brl(x.valor)}</span></div>`).join('')}</details>`;
    };
    const bloco = g => { const l = linhas.filter(d => d.grupo === g); return l.length ? `<h3>Despesas ${g.toLowerCase()}</h3>` + l.map(linha).join('') : ''; };
    // quem é de cada compra só existe no que foi lançado (app e aba Lançamentos)
    const lancamentos = lancado.map(i => ({ ...i, banco: 'Nubank' })).concat(doMes, h ? [] : futuras);
    const pessoas = [...new Set(lancamentos.map(i => i.responsavel).filter(Boolean))];
    const nomesBancos = [...new Set(porBanco.map(x => x[0]).concat(doMes.map(i => i.banco)))];
    if (!nomesBancos.includes(filtro.banco)) filtro.banco = 'Todos';
    if (!pessoas.includes(filtro.pessoa)) filtro.pessoa = 'Todas';
    if (!h) filtro.status = 'Todas';
    // todas as compras do mês soltas, com os cartões já abertos
    const emItens = () => linhas.flatMap(d => {
      const itens = d.itens || (h && /^C\.\s*Nubank/i.test(d.nome) ? h.nubank : []);
      return (itens.length ? itens : [d]).map(x => ({ nome: x.nome, valor: x.valor, parcela: x.parcela, banco: banco(d), pago: d.pago, info: situacaoDe(d) }));
    });
    const bancos = () => porBanco.map(([n, v]) => `<details class="banco"><summary class="linha sub"><span>${esc(n)}</span><strong>${brl(v)}</strong></summary>${emItens().filter(x => x.banco === n).map(x => `<div class="linha sub item-banco"><span>${esc(x.nome)} <span class="peq">${esc(x.parcela || '')}</span></span><span>${brl(x.valor)}</span></div>`).join('')}</details>`).join('');
    resultado = () => {
      const q = filtro.busca.trim().toLowerCase();
      if (!q && filtro.banco === 'Todos' && filtro.status === 'Todas' && filtro.pessoa === 'Todas') {
        return bloco('Fixas') + bloco('Variáveis') +
          (h && doMes.length ? '<h3>Lançado no app (fora do total)</h3>' + doMes.map(i => linhaSimples(simples(i), i.banco)).join('') : '');
      }
      // com filtro, os cartões abrem em compras soltas para a busca achar tudo
      const soltas = filtro.pessoa !== 'Todas'
        ? lancamentos.filter(i => i.responsavel === filtro.pessoa).map(i => ({ nome: i.descricao, valor: i.valor, banco: i.banco, info: i.responsavel }))
        : emItens();
      const l = soltas.filter(x => (filtro.banco === 'Todos' || x.banco === filtro.banco) &&
        (filtro.status === 'Todas' || filtro.pessoa !== 'Todas' || x.pago === (filtro.status === 'Pagas')) &&
        (!q || x.nome.toLowerCase().includes(q)));
      return `<div class="card linha"><span class="peq">${l.length} resultado(s)</span><strong>${brl(soma(l, x => x.valor))}</strong></div>` +
        l.map(x => linhaSimples(x, [x.banco, x.info].filter(Boolean).join(' · '))).join('');
    };
    const filtros = `<div class="filtros"${filtrosAbertos ? '' : ' hidden'}>
      <label class="busca"><span class="rotulo">Buscar</span><input id="busca" value="${esc(filtro.busca)}" placeholder="nome da despesa" autocomplete="off"></label>` +
      opcoes('Cartão ou banco', 'banco', ['Todos', ...nomesBancos]) +
      (h ? opcoes('Situação', 'status', ['Todas', 'Pagas', 'Em aberto']) : '') +
      (pessoas.length > 1 ? opcoes('Pessoa', 'pessoa', ['Todas', ...pessoas]) : '') + '</div>';
    return topo('Despesas') + seletorMes(meses, mesCaixa, 'caixa') +
      `<div class="card"><div class="peq">Total de despesas</div><div class="grande">${brl(total)}</div>${h ? `<div class="peq">Saldo do mês: ${brl(h.saldo)}</div>` : '<div class="peq">Mês sem aba na planilha: só o que foi lançado no app.</div>'}</div>
       <div class="card"><div class="linha cabeca"><span class="peq">Por banco</span>${funil()}</div>${filtros}${bancos()}</div>` +
      `<div id="res">${resultado()}</div>`;
  },

  parcelas() {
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
    return topo('Parcelas') +
      `<div class="card"><div class="peq">Falta pagar depois da fatura de ${nomeMes(f)}</div><div class="grande">${brl(falta)}</div>
       <div class="linha rodape"><span class="peq">${ultima ? `Última parcela em ${nomeMes(ultima)} de ${ultima.slice(0, 4)}` : 'Nenhuma parcela em aberto'}</span>${funil()}</div>
       <div class="filtros"${filtrosAbertos ? '' : ' hidden'}>${opcoes('Cartão ou banco', 'pbanco', ['Todos', ...bancos])}${opcoes('Pessoa', 'ppessoa', ['Todas', ...pessoas])}</div></div>` +
      vistas.map(x => `<div class="card"><div class="linha"><strong style="font-weight:500">${esc(semParcela(x.s.descricao))}</strong><span class="selo">${x.atual}/${x.s.totalParcelas}</span></div>${barra(x.atual / x.s.totalParcelas * 100)}<div class="linha peq"><span>${brl(x.s.valor)} por mês · ${esc(x.s.banco || 'Nubank')} · ${esc(x.s.responsavel)}</span><span>${x.resta ? 'faltam ' + x.resta : 'última'}</span></div></div>`).join('');
  },

  receitas() {
    const hist = dados.historico || [];
    if (!hist.length) return topo('Receitas') + '<p class="vazio">Nenhum mês encontrado. Toque em atualizar na tela inicial.</p>';
    const h = hist.find(x => x.mes === mesCaixa) || hist[hist.length - 1];
    return topo('Receitas') + seletorMes(hist.map(x => x.mes), h.mes, 'caixa') +
      `<div class="card"><div class="peq">Total de receitas</div><div class="grande">${brl(h.totalReceitas)}</div></div>` +
      (h.receitas.map(x => linhaSimples(x)).join('') || '<p class="vazio">Sem receitas.</p>');
  },

  analise() {
    const ult = faturas().filter(f => f <= mes).slice(-5), max = Math.max(1, ...ult.map(total));
    const l = daFatura(mes), t = soma(l, valorDe);
    const grupo = campo => Object.entries(l.reduce((m, i) => (m[i[campo]] = (m[i[campo]] || 0) + i.valorContado, m), {})).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
    const bruto = soma(grupo('categoria'), x => x[1]) || 1;
    const ant = deIdx(idx(mes) - 1), tAnt = total(ant);
    const comp = !tAnt ? '' : mes >= aberta() ? '<span class="selo">parcial</span>' : `<span class="selo">${Math.round(Math.abs(t / tAnt - 1) * 100)}% ${t > tAnt ? 'maior' : 'menor'} que ${nomeMes(ant)}</span>`;
    return topo('Análise') + seletorMes() +
      `<div class="card"><div class="linha"><span class="peq">Comparação por mês</span>${comp}</div>
       <div class="col">${ult.map(f => `<div class="${f === mes ? 'on' : ''}">${Math.round(total(f)).toLocaleString('pt-BR')}<i style="height:${Math.max(3, total(f) / max * 90)}px"></i>${nomeMes(f)}</div>`).join('')}</div></div>
       ${antigo(mes) ? '<div class="aviso">Os meses antigos não têm categoria nem pessoa. O valor deles é só a sua parte no Nubank.</div>' : `<div class="card"><div class="peq" style="margin-bottom:8px">Por categoria</div>${grupo('categoria').map(([n, v]) => `<div class="cat"><div class="linha"><span>${esc(n)}</span><span class="peq">${brl(v)} · ${Math.round(v / bruto * 100)}%</span></div>${barra(v / bruto * 100, corCategoria(n))}</div>`).join('') || '<p class="vazio">Sem compras.</p>'}</div>
       <div class="card"><div class="peq" style="margin-bottom:6px">Por pessoa</div>${grupo('responsavel').map(([n, v]) => `<div class="linha" style="margin-top:6px"><span>${esc(n)}</span><strong style="font-weight:600">${brl(v)}</strong></div>`).join('')}</div>`}
       <button class="link" data-sair>Desconectar este aparelho</button>`;
  },
};

/* ---------- Nova compra ---------- */
function telaLancar() {
  nav.hidden = true;
  let banco = 'Nubank';
  tela.innerHTML = topo('Nova compra', '<button class="bola" data-voltar aria-label="Fechar">✕</button>') +
    `<form id="f" novalidate>
     <label class="campo valor"><span class="peq">Valor</span><input name="valor" inputmode="decimal" placeholder="0,00" autocomplete="off"></label>
     <label class="campo"><span class="peq">Descrição</span><input name="descricao" maxlength="80" autocomplete="off"></label>
     <label class="campo"><span class="peq">Data</span><input name="data" type="date" value="${hojeLocal()}"></label>
     <label class="campo"><span class="peq">Parcelas (o valor acima é o de cada parcela)</span><select name="parcelas">${Array.from({ length: 12 }, (_, i) => `<option value="${i + 1}">${i ? i + 1 + ' vezes' : 'À vista'}</option>`).join('')}</select></label>
     <h3>Qual cartão?</h3><div id="banco">${chips(BANCOS, banco, 'banco')}</div>
     <label class="campo"><span class="peq">De quem é? (em branco, é seu)</span><input name="pessoa" maxlength="30" autocomplete="off"></label>
     <div class="card linha" id="previa"><span class="peq">Depois desta compra</span><strong id="depois"></strong></div>
     <div class="aviso erro" id="msg" hidden></div>
     <button class="botao">Salvar compra</button></form>`;
  const f = $('#f');
  const numero = () => { const t = f.valor.value.trim().replace(/[R$\s]/g, ''); return Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t); };
  const previa = () => {
    const fat = faturaDe(f.data.value || hojeLocal()), v = numero() || 0;
    $('#previa').hidden = banco !== 'Nubank';
    $('#depois').textContent = `${Math.round((total(fat) + v) / (dados.config.teto || 1) * 100)}% do teto de ${nomeMes(fat)}`;
  };
  f.oninput = () => { $('#msg').hidden = true; previa(); };
  $('#banco').onclick = e => {
    const b = e.target.closest('[data-banco]'); if (!b) return;
    banco = b.dataset.banco; $('#banco').innerHTML = chips(BANCOS, banco, 'banco'); previa();
  };
  f.onsubmit = async e => {
    e.preventDefault();
    const valor = Math.round(numero() * 100) / 100, desc = f.descricao.value.trim(), n = Number(f.parcelas.value);
    const falha = t => { const m = $('#msg'); m.textContent = t; m.hidden = false; };
    if (!(valor > 0)) return falha('Digite o valor da compra.');
    if (!desc) return falha('Digite uma descrição.');
    if (!f.data.value) return falha('Escolha a data.');
    const b = f.querySelector('.botao'); b.disabled = true; b.textContent = 'Salvando...';
    try {
      await api('add', { item: { data: f.data.value, descricao: n > 1 ? `${desc} - Parcela 1/${n}` : desc, valor, banco, responsavel: f.pessoa.value.trim() } });
    } catch (err) {
      b.disabled = false; b.textContent = 'Salvar compra';
      return falha(`${err.message} Antes de tentar de novo, confira em Despesas se a compra já entrou.`);
    }
    aviso = `Compra salva no ${banco}, em Despesas de ${nomeMes(faturaDe(f.data.value))}.`; aba = 'inicio';
    desenhar(); atualizar();
  };
  previa();
  scrollTo(0, 0);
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
  try { dados = await api('list'); guardar('dados', dados); }
  catch (e) { erro = e.message + ' Mostrando os últimos dados salvos.'; }
  carregando = false;
  if (!nav.hidden) desenhar();
}

function desenhar() {
  if (!acesso || !dados) return telaAcesso();
  if (!mes) mes = aberta();
  const msg = erro ? `<div class="aviso erro">${esc(erro)}</div>` : aviso ? `<div class="aviso">${esc(aviso)}</div>` : '';
  tela.innerHTML = msg + TELAS[aba]();
  nav.hidden = false;
  const m = $('.meses'), on = m && m.querySelector('.on');
  if (on) m.scrollLeft = on.offsetLeft - m.offsetLeft - (m.clientWidth - on.clientWidth) / 2;
  nav.innerHTML = `<div class="pill">${Object.keys(TELAS).map(n => `<button class="${n === aba ? 'on' : ''}" data-aba="${n}" aria-label="${n}">${svg(n)}</button>`).join('')}</div><button class="mais" data-lancar aria-label="Nova compra">${svg('mais')}</button>`;
}

document.addEventListener('click', e => {
  // tocar fora fecha o quadradinho de opções
  document.querySelectorAll('.opcao[open]').forEach(o => { if (!o.contains(e.target)) o.open = false; });
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.aba) { aba = d.aba; aviso = ''; filtrosAbertos = false; desenhar(); scrollTo(0, 0); }
  else if (d.mes) { mes = d.mes; desenhar(); }
  else if (d.caixa) { mesCaixa = d.caixa; desenhar(); }
  else if (d.op) { filtro[d.op] = d.valor; desenhar(); }
  else if ('funil' in d) {
    filtrosAbertos = !filtrosAbertos;
    $('.filtros').hidden = !filtrosAbertos;
    b.setAttribute('aria-expanded', filtrosAbertos);
  }
  else if ('lancar' in d) { aviso = ''; telaLancar(); }
  else if ('voltar' in d) desenhar();
  else if ('avisos' in d) { aviso = ''; telaAvisos(); }
  else if ('atualizar' in d) { aviso = ''; atualizar(); }
  else if ('sair' in d && confirm('Desconectar e apagar os dados deste aparelho?')) { localStorage.clear(); acesso = dados = null; desenhar(); }
});
/* Arrastar o dedo para os lados troca de página. */
let toque = null;
document.addEventListener('touchstart', e => {
  // os meses rolam de lado sozinhos: ali o gesto não troca de página
  toque = e.touches.length === 1 && !nav.hidden && !e.target.closest('.meses') ? [e.touches[0].clientX, e.touches[0].clientY] : null;
}, { passive: true });
document.addEventListener('touchend', e => {
  if (!toque || nav.hidden) return;
  const dx = e.changedTouches[0].clientX - toque[0], dy = e.changedTouches[0].clientY - toque[1];
  toque = null;
  if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
  const ordem = Object.keys(TELAS), nova = ordem[ordem.indexOf(aba) + (dx < 0 ? 1 : -1)];
  if (!nova) return;
  aba = nova; aviso = ''; filtrosAbertos = false; desenhar(); scrollTo(0, 0);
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
