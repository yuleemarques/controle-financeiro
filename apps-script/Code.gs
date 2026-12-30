/**
 * Backend do app de controle financeiro.
 * Fica dentro da planilha "Contas Mensais 2026" (Extensões > Apps Script).
 * Faz tres coisas, sem IA e sem custo:
 *  1. API (doGet/doPost) que o app usa para ler e gravar nos Lançamentos.
 *  2. Resumo da fatura (gasto, teto, categorias, responsáveis, parcelas).
 *  3. Alerta por e-mail quando o gasto passa de 70%, 90% e 100% do teto.
 *
 * Antes de publicar, rode setup() uma vez para criar a chave de acesso.
 */

const SHEET_LANC = 'Lançamentos';
const SHEET_CONFIG = 'Config';
// Lançamentos é só do Nubank; os outros cartões ficam numa aba própria, fora do teto
const SHEET_OUTROS = 'Outros cartões';
const OUTROS_BANCOS = ['Riachuelo', 'Mercado Pago', 'Inter', 'Débito', 'Pix'];
// sai da conta na hora, sem fatura
const aVista_ = banco => banco === 'Débito' || banco === 'Pix';
// saldo da conta e aplicações: digitados no app
const SHEET_CONTA = 'Conta';
const SHEET_APLIC = 'Aplicações';
// palavra do nome da despesa -> categoria (editável direto na planilha)
const SHEET_CAT = 'Categorias';
const SHEET_PAG = 'Pagamentos';
// compra dividida: uma linha por pessoa e por parcela
const SHEET_DIV = 'Divisões';
const COL_OBS = 15; // coluna O da aba Lançamentos
const FIRST_ROW = 2;
const LAST_ROW = 500; // as formulas da aba Lançamentos vão até a linha 500

/* ---------- Configuração e segurança ---------- */

/** Rode uma vez. Gera a chave que o app vai pedir no primeiro acesso. */
function setup() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('APP_KEY')) {
    props.setProperty('APP_KEY', Utilities.getUuid() + Utilities.getUuid());
  }
  Logger.log('Chave do app (guarde e digite no celular): ' + props.getProperty('APP_KEY'));
  criarGatilho();
}

function criarGatilho() {
  ScriptApp.getProjectTriggers().forEach(t => {
    if (t.getHandlerFunction() === 'verificarTeto') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('verificarTeto').timeBased().everyHours(3).create();
}

function autorizado_(key) {
  const real = PropertiesService.getScriptProperties().getProperty('APP_KEY');
  return real && key && key === real;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- API ---------- */

/** Só confirma que está no ar. Nenhum dado sai por aqui, para a chave não ir no endereço. */
function doGet() {
  return json_({ ok: true });
}

/** Leitura e gravação: a chave vai no corpo do pedido. */
function doPost(e) {
  let body;
  try { body = JSON.parse(e.postData.contents); } catch (err) { return json_({ ok: false, error: 'json_invalido' }); }
  if (!body || !autorizado_(body.key)) return json_({ ok: false, error: 'nao_autorizado' });
  if (body.action === 'ping') return json_({ ok: true });
  if (body.action === 'list') return json_({ ok: true, data: Object.assign(lerTudo_(), { historico: lerHistorico_() }) });
  if (body.action === 'add') return json_(adicionar_(body.item));
  if (body.action === 'editar') return json_(comTrava_(() => editar_(body.item)));
  if (body.action === 'receber') return json_(comTrava_(() => receber_(body.item)));
  if (body.action === 'pagar') return json_(comTrava_(() => pagar_(body.item)));
  if (body.action === 'saldo') return json_(comTrava_(() => salvarSaldo_(body.valor)));
  if (body.action === 'aplicacao') return json_(comTrava_(() => salvarAplicacao_(body.item)));
  if (body.action === 'removerAplicacao') return json_(comTrava_(() => removerAplicacao_(body.item)));
  return json_({ ok: false, error: 'acao_desconhecida' });
}

/** Grava a compra na proxima linha livre das colunas A:D. As demais colunas sao formulas. */
function adicionar_(item) {
  const valor = Number(item && item.valor);
  const desc = String((item && item.descricao) || '').trim();
  const data = item && item.data ? new Date(item.data + 'T12:00:00') : null;
  if (!desc || !isFinite(valor) || !data || isNaN(data)) return { ok: false, error: 'dados_invalidos' };
  const partes = ((item && item.divisao) || []).map(p => ({ pessoa: texto_(p.pessoa, 30), valor: Math.round(Number(p.valor) * 100) / 100 }));
  const deOutros = Math.round(partes.reduce((s, p) => s + p.valor, 0) * 100) / 100;
  if (partes.length > 8 || partes.some(p => !p.pessoa || !(p.valor > 0)) || deOutros > valor + 0.001) return { ok: false, error: 'dados_invalidos' };
  const minha = Math.round((valor - deOutros) * 100) / 100;
  const obs = texto_(item.obs, 120);

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sh = SpreadsheetApp.getActive().getSheetByName(SHEET_LANC);
    const colB = sh.getRange(FIRST_ROW, 2, LAST_ROW - FIRST_ROW + 1, 1).getValues();
    let n = 0;
    for (let i = 0; i < colB.length; i++) if (colB[i][0] !== '') n = i + 1;
    const row = FIRST_ROW + n;
    if (row > LAST_ROW) return { ok: false, error: 'planilha_cheia' };
    // apóstrofo: texto começando com = ou + não vira fórmula
    const semFormula = t => (/^[=+]/.test(t) ? "'" + t : t);
    const texto = semFormula(desc);
    // nome digitado: se for alguém da Config (sem ligar para acento e maiúscula), usa a grafia de lá
    const simples = t => String(t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const digitado = String(item.responsavel || '').trim().slice(0, 30);
    const pessoas = SpreadsheetApp.getActive().getSheetByName(SHEET_CONFIG).getRange('A10:A13').getValues().map(r => r[0]).filter(String);
    const resp = digitado ? semFormula(pessoas.find(p => simples(p) === simples(digitado)) || digitado) : '';
    if (OUTROS_BANCOS.indexOf(item.banco) >= 0) {
      const ss = SpreadsheetApp.getActive();
      const aba = abaOuCria_(SHEET_OUTROS, ['Data', 'Descrição', 'Valor (R$)', 'Cartão', 'Pessoa']);
      const nova = aba.getLastRow() + 1;
      aba.getRange(nova, 1, 1, 5).setValues([[data, texto, valor, item.banco, resp]]);
      if (obs) aba.getRange(nova, 6).setValue(obs);
      if (partes.length) dividir_(partes, desc, data, item.banco, 'O' + nova);
      // na aba do mês entra só a minha parte
      if (!aVista_(item.banco) && minha > 0) lancarNaAba_(item.banco, texto, minha, item.data);
      if (aVista_(item.banco)) descontarDoSaldo_(valor, item.data);
      else try { verificarTeto(); } catch (err) { console.error(err); }
      return { ok: true, linha: nova };
    }
    sh.getRange(row, 1, 1, 4).setValues([[data, texto, valor, 'Manual']]);
    // pessoa digitada no app substitui a fórmula da coluna G só nesta linha
    if (resp) sh.getRange(row, 7).setValue(resp);
    if (obs) {
      if (sh.getMaxColumns() < COL_OBS) sh.insertColumnsAfter(sh.getMaxColumns(), COL_OBS - sh.getMaxColumns());
      sh.getRange(row, COL_OBS).setValue(obs);
    }
    if (partes.length) dividir_(partes, desc, data, 'Nubank', 'L' + row);
    if (minha > 0) lancarNaAba_('Nubank', texto, minha, item.data);
    SpreadsheetApp.flush();
    // a compra já foi gravada: falha no e-mail não pode virar erro no app
    try { verificarTeto(); } catch (err) { console.error(err); }
    return { ok: true, linha: row };
  } finally {
    lock.releaseLock();
  }
}

/* ---------- Compras divididas ---------- */

/** Uma linha por pessoa em cada parcela; o mês é o da fatura (débito e Pix: o da compra). */
function dividir_(partes, descricao, data, banco, ref) {
  const aba = abaOuCria_(SHEET_DIV, ['Mês', 'Pessoa', 'Compra', 'Valor (R$)', 'Cartão', 'Compra em', 'Origem', 'Recebido em', 'Somado no saldo']);
  const p = descricao.match(/\s*-?\s*(?:parcela\s*)?(\d+)\/(\d+)\s*$/i);
  const nome = p ? descricao.slice(0, p.index) : descricao;
  const de = p ? Number(p[1]) : 1, ate = p ? Math.min(Number(p[2]), 48) : 1;
  const linhas = [];
  for (let n = de; n <= ate; n++) {
    const m = new Date(data.getFullYear(), data.getMonth() + (aVista_(banco) ? 0 : 1) + n - de, 1, 12);
    const mes = m.getFullYear() + '-' + String(m.getMonth() + 1).padStart(2, '0');
    partes.forEach(x => linhas.push(["'" + mes, x.pessoa, texto_(nome, 80) + (p ? ' ' + n + '/' + p[2] : ''), x.valor, banco, data, ref, '', '']));
  }
  aba.getRange(aba.getLastRow() + 1, 1, linhas.length, 9).setValues(linhas);
}

function lerDivisoes_(ss, fmt) {
  const aba = ss.getSheetByName(SHEET_DIV);
  if (!aba || aba.getLastRow() < 2) return [];
  return aba.getRange(2, 1, aba.getLastRow() - 1, 8).getValues()
    .map((r, i) => ({ linha: i + 2, mes: String(r[0]).replace(/^'/, ''), pessoa: String(r[1]), compra: String(r[2]), valor: Number(r[3]) || 0, banco: String(r[4]), data: fmt(r[5], 'yyyy-MM-dd'), recebido: r[7] !== '' }))
    .filter(d => d.pessoa);
}

/** Marca ou desmarca o que a pessoa já pagou: o dinheiro entra no saldo, e sai se desmarcar. */
function receber_(item) {
  const ss = SpreadsheetApp.getActive();
  const aba = ss.getSheetByName(SHEET_DIV);
  const linha = Number(item && item.linha), recebido = !!(item && item.recebido);
  if (!aba || !(linha >= 2 && linha <= aba.getLastRow())) return { ok: false, error: 'linha_mudou' };
  const r = aba.getRange(linha, 1, 1, 9).getValues()[0];
  if (String(r[1]) !== String(item.pessoa) || String(r[2]) !== String(item.compra)) return { ok: false, error: 'linha_mudou' };
  if (recebido === (r[7] !== '')) return { ok: true };
  const conta = ss.getSheetByName(SHEET_CONTA);
  const saldo = conta && conta.getLastRow() >= 2 ? conta.getRange(2, 1, 1, 2).getValues()[0] : null;
  const somar = v => conta.getRange(2, 1).setValue(Math.round((Number(saldo[0]) + v) * 100) / 100);
  const valor = Number(r[3]) || 0;
  if (recebido) {
    if (saldo) somar(valor);
    aba.getRange(linha, 8, 1, 2).setValues([[new Date(), saldo ? valor : 0]]);
  } else {
    // saldo digitado de novo depois do recebimento já está certo
    if (saldo && Number(r[8]) && r[7] >= saldo[1]) somar(-Number(r[8]));
    aba.getRange(linha, 8, 1, 2).setValues([['', '']]);
  }
  return { ok: true };
}

/** O que os outros devem de um cartão num mês: a fatura é paga inteira. */
function partesDoCartao_(ss, mes, nome) {
  if (!/^C\./i.test(nome)) return 0;
  let banco = nome.replace(/^C\.\s*/i, '').trim().toLowerCase();
  if (banco === 'mercado livre') banco = 'mercado pago';
  const fmt = (d, p) => (d instanceof Date ? Utilities.formatDate(d, ss.getSpreadsheetTimeZone(), p) : '');
  return lerDivisoes_(ss, fmt).filter(d => d.mes === mes && d.banco.toLowerCase() === banco).reduce((s, d) => s + d.valor, 0);
}

/**
 * Se o mês da fatura já tem aba, a compra no crédito entra no bloco do cartão e o total dele é refeito.
 * Sem aba (ou sem o cartão nela) não faz nada: o app monta o mês com os lançamentos.
 */
function lancarNaAba_(banco, descricao, valor, dataIso) {
  try {
    const d = new Date(dataIso + 'T12:00:00');
    const fatura = new Date(d.getFullYear(), d.getMonth() + 1, 1);
    const mes = fatura.getFullYear() + '-' + String(fatura.getMonth() + 1).padStart(2, '0');
    const sh = SpreadsheetApp.getActive().getSheets().find(x => mesDaAba_(x.getName()) === mes);
    if (!sh) return;
    const v = sh.getRange(1, 1, Math.max(2, Math.min(sh.getLastRow(), 150)), 2).getDisplayValues();
    // na planilha o cartão do Mercado Pago se chama "C. Mercado Livre"
    const nomes = banco === 'Mercado Pago' ? ['mercado pago', 'mercado livre'] : [banco.toLowerCase()];
    const cab = v.findIndex(r => r[0] && /^C\./i.test(r[1]) && nomes.indexOf(r[1].replace(/^C\.\s*/i, '').trim().toLowerCase()) >= 0);
    if (cab < 0) return;
    let fim = cab;
    while (v[fim + 1] && !v[fim + 1][0] && v[fim + 1][1]) fim++;
    const parcela = descricao.match(/\s*-?\s*(?:parcela\s*)?(\d+\/\d+)\s*$/i);
    const nome = parcela ? descricao.slice(0, parcela.index) : descricao;
    sh.insertRowAfter(fim + 1);
    sh.getRange(fim + 2, 2, 1, 3).setValues([[nome, valor, parcela ? "'" + parcela[1] : '']]);
    sh.getRange(cab + 1, 3).setFormula('=SUM(C' + (cab + 2) + ':C' + (fim + 2) + ')');
  } catch (err) {
    // a compra já foi gravada nos lançamentos: isso não pode virar erro no app
    console.error(err);
  }
}

/* ---------- Ajuste de valores ---------- */

/** Troca o valor de uma conta, compra do cartão ou receita na aba do mês. */
function editar_(item) {
  const mes = String((item && item.mes) || ''), nome = String((item && item.nome) || ''), linha = Number(item && item.linha) || 0;
  const receita = !!item && item.tipo === 'receita';
  const valor = Math.round(Number(item && item.valor) * 100) / 100;
  if (!/^\d{4}-\d{2}$/.test(mes) || !nome || linha < 1 || !item || item.valor === '' || item.valor === null || !isFinite(valor) || valor < 0) return { ok: false, error: 'dados_invalidos' };
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheets().find(x => mesDaAba_(x.getName()) === mes);
  // confere o nome para não mudar a linha errada se a aba tiver sido mexida
  if (!sh || String(sh.getRange(linha, receita ? 7 : 2).getValue()).trim() !== nome) return { ok: false, error: 'linha_mudou' };
  const celula = sh.getRange(linha, receita ? 9 : 3);
  const dif = Math.round((valor - (Number(celula.getValue()) || 0)) * 100) / 100;
  celula.setValue(valor);
  if (!dif) return { ok: true };
  // totais digitados à mão acompanham a diferença; os que são fórmula se refazem sozinhos
  const somar = (l, c, d) => {
    const x = sh.getRange(l, c);
    if (!x.getFormula()) x.setValue(Math.round(((Number(x.getValue()) || 0) + d) * 100) / 100);
  };
  if (receita) { somar(2, 8, dif); somar(2, 10, dif); return { ok: true }; }
  let cab = linha;
  while (cab > 1 && !String(sh.getRange(cab, 1).getValue())) cab--;
  if (cab !== linha && /^C\./i.test(String(sh.getRange(cab, 2).getValue()))) somar(cab, 3, dif);
  somar(2, 9, dif);
  somar(2, 10, -dif);
  if (cab === linha) ajustarPagamento_(ss, mes, nome, valor);
  return { ok: true };
}

/** Conta já paga pelo app: corrige o registro e o que saiu do saldo. */
function ajustarPagamento_(ss, mes, nome, valor) {
  const registro = lerPagamentos_(ss).find(r => r.mes === mes && r.nome === nome);
  if (!registro) return;
  const aba = ss.getSheetByName(SHEET_PAG);
  aba.getRange(registro.linha, 3).setValue(valor);
  if (!registro.descontado) return;
  const sai = Math.round((valor + partesDoCartao_(ss, mes, nome)) * 100) / 100;
  aba.getRange(registro.linha, 5).setValue(sai);
  const conta = ss.getSheetByName(SHEET_CONTA);
  if (!conta || conta.getLastRow() < 2) return;
  const saldo = conta.getRange(2, 1, 1, 2).getValues()[0];
  if (registro.em >= saldo[1]) conta.getRange(2, 1).setValue(Math.round((Number(saldo[0]) + registro.descontado - sai) * 100) / 100);
}

/* ---------- Saldo e aplicações ---------- */

function comTrava_(f) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try { return f(); } finally { lock.releaseLock(); }
}

function abaOuCria_(nome, cabecalho) {
  const ss = SpreadsheetApp.getActive();
  let aba = ss.getSheetByName(nome);
  if (!aba) {
    aba = ss.insertSheet(nome, ss.getSheets().length);
    aba.getRange(1, 1, 1, cabecalho.length).setValues([cabecalho]);
  }
  return aba;
}

const texto_ = (t, max) => {
  const s = String(t || '').trim().slice(0, max);
  return /^[=+]/.test(s) ? "'" + s : s;
};

function salvarSaldo_(valor) {
  const v = Number(valor);
  if (valor === '' || valor === null || !isFinite(v)) return { ok: false, error: 'dados_invalidos' };
  abaOuCria_(SHEET_CONTA, ['Saldo (R$)', 'Informado em']).getRange(2, 1, 1, 2).setValues([[v, new Date()]]);
  return { ok: true };
}

/** Só desconta compra feita do dia do saldo informado em diante: as antigas ele já considera. */
function descontarDoSaldo_(valor, dataIso) {
  const ss = SpreadsheetApp.getActive();
  const aba = ss.getSheetByName(SHEET_CONTA);
  if (!aba || aba.getLastRow() < 2) return;
  const r = aba.getRange(2, 1, 1, 2).getValues()[0];
  if (!(r[1] instanceof Date) || dataIso < Utilities.formatDate(r[1], ss.getSpreadsheetTimeZone(), 'yyyy-MM-dd')) return;
  aba.getRange(2, 1).setValue(Math.round((Number(r[0]) - valor) * 100) / 100);
}

/** Marca ou desmarca uma conta como paga. A aba Pagamentos guarda o que foi descontado do saldo, para devolver certo. */
function pagar_(item) {
  const ss = SpreadsheetApp.getActive();
  const mes = String((item && item.mes) || ''), nome = String((item && item.nome) || ''), linha = Number(item && item.linha) || 0;
  const pago = !!(item && item.pago);
  let valor = Number(item && item.valor), celula = null, jaPago = false;
  if (!/^\d{4}-\d{2}$/.test(mes) || !nome) return { ok: false, error: 'dados_invalidos' };
  const sh = ss.getSheets().find(x => mesDaAba_(x.getName()) === mes);
  if (sh) {
    // confere o nome para não marcar a linha errada se a aba tiver sido mexida
    if (linha < 1 || String(sh.getRange(linha, 2).getValue()).trim() !== nome) return { ok: false, error: 'linha_mudou' };
    celula = sh.getRange(linha, 1);
    const atual = celula.getValue();
    jaPago = atual === true || atual === 'TRUE' || atual === '🟢';
    valor = Number(sh.getRange(linha, 3).getValue());
  }
  if (!isFinite(valor) || valor < 0) return { ok: false, error: 'dados_invalidos' };
  const i = lerPagamentos_(ss).findIndex(r => r.mes === mes && r.nome === nome);
  const registro = i < 0 ? null : lerPagamentos_(ss)[i];
  const conta = ss.getSheetByName(SHEET_CONTA);
  const saldo = conta && conta.getLastRow() >= 2 ? conta.getRange(2, 1, 1, 2).getValues()[0] : null;
  const somar = v => conta.getRange(2, 1).setValue(Math.round((Number(saldo[0]) + v) * 100) / 100);
  // conta que já vinha paga da planilha: desmarcar e marcar de novo não desconta outra vez
  const props = PropertiesService.getScriptProperties(), jaVinha = 'JA_PAGA_' + mes + '|' + nome;
  if (!pago && !registro && jaPago) props.setProperty(jaVinha, '1');
  if (pago && !registro && !jaPago && props.getProperty(jaVinha)) {
    props.deleteProperty(jaVinha);
  } else if (pago && !registro && !jaPago) {
    // mês anterior ao do saldo informado já está considerado nele
    const desconta = saldo && saldo[1] instanceof Date && mes >= Utilities.formatDate(saldo[1], ss.getSpreadsheetTimeZone(), 'yyyy-MM');
    const sai = Math.round((valor + partesDoCartao_(ss, mes, nome)) * 100) / 100;
    if (desconta) somar(-sai);
    const aba = abaOuCria_(SHEET_PAG, ['Mês', 'Conta', 'Valor (R$)', 'Pago em', 'Descontado do saldo']);
    aba.getRange(aba.getLastRow() + 1, 1, 1, 5).setValues([["'" + mes, texto_(nome, 80), valor, new Date(), desconta ? sai : 0]]);
  } else if (!pago && registro) {
    // se o saldo foi digitado de novo depois do pagamento, ele já está certo
    if (registro.descontado && saldo && registro.em >= saldo[1]) somar(registro.descontado);
    ss.getSheetByName(SHEET_PAG).deleteRow(registro.linha);
  }
  if (celula) celula.setValue(typeof celula.getValue() === 'boolean' ? pago : pago ? '🟢' : '🔴');
  return { ok: true };
}

function lerPagamentos_(ss) {
  const aba = ss.getSheetByName(SHEET_PAG);
  if (!aba || aba.getLastRow() < 2) return [];
  return aba.getRange(2, 1, aba.getLastRow() - 1, 5).getValues()
    .map((r, i) => ({ linha: i + 2, mes: String(r[0]).replace(/^'/, ''), nome: String(r[1]), em: r[3], descontado: Number(r[4]) || 0 }));
}

function salvarAplicacao_(item) {
  const nome = texto_(item && item.nome, 40);
  const valor = Number(item && item.valor);
  const cdi = Number(item && item.cdi) || '';
  if (!nome || !isFinite(valor) || valor < 0) return { ok: false, error: 'dados_invalidos' };
  const aba = abaOuCria_(SHEET_APLIC, ['Nome', 'Banco', 'Valor (R$)', '% do CDI', 'Vencimento', 'Atualizado em']);
  const linha = Number(item.linha) || aba.getLastRow() + 1;
  if (linha < 2 || linha > aba.getLastRow() + 1) return { ok: false, error: 'dados_invalidos' };
  const venc = item.vencimento ? new Date(item.vencimento + 'T12:00:00') : '';
  aba.getRange(linha, 1, 1, 6).setValues([[nome, texto_(item.banco, 30), valor, cdi, venc, new Date()]]);
  return { ok: true };
}

function removerAplicacao_(item) {
  const aba = SpreadsheetApp.getActive().getSheetByName(SHEET_APLIC);
  const linha = Number(item && item.linha);
  // confere o nome para não apagar a linha errada se a aba tiver sido mexida
  if (!aba || !(linha >= 2 && linha <= aba.getLastRow()) || String(aba.getRange(linha, 1).getValue()) !== String(item.nome)) {
    return { ok: false, error: 'linha_mudou' };
  }
  aba.deleteRow(linha);
  return { ok: true };
}

function lerConta_(ss, fmt) {
  const aba = ss.getSheetByName(SHEET_CONTA);
  if (!aba || aba.getLastRow() < 2) return null;
  const r = aba.getRange(2, 1, 1, 2).getValues()[0];
  return r[0] === '' ? null : { saldo: Number(r[0]), em: fmt(r[1], 'yyyy-MM-dd') };
}

function lerCategorias_(ss) {
  const aba = ss.getSheetByName(SHEET_CAT);
  if (!aba || aba.getLastRow() < 2) return [];
  return aba.getRange(2, 1, aba.getLastRow() - 1, 2).getValues().filter(r => r[0] !== '' && r[1] !== '').map(r => [String(r[0]), String(r[1])]);
}

function lerAplicacoes_(ss, fmt) {
  const aba = ss.getSheetByName(SHEET_APLIC);
  if (!aba || aba.getLastRow() < 2) return [];
  return aba.getRange(2, 1, aba.getLastRow() - 1, 6).getValues()
    .map((r, i) => ({ linha: i + 2, nome: String(r[0]), banco: String(r[1]), valor: Number(r[2]) || 0, cdi: Number(r[3]) || 0, vencimento: fmt(r[4], 'yyyy-MM-dd'), em: fmt(r[5], 'yyyy-MM-dd') }))
    .filter(a => a.nome);
}

/* ---------- Leitura e resumo ---------- */

function lerTudo_() {
  const ss = SpreadsheetApp.getActive();
  const tz = ss.getSpreadsheetTimeZone();
  const aLanc = ss.getSheetByName(SHEET_LANC);
  const lanc = aLanc.getRange(FIRST_ROW, 1, LAST_ROW - FIRST_ROW + 1, Math.min(COL_OBS, aLanc.getMaxColumns())).getValues();
  const cfg = ss.getSheetByName(SHEET_CONFIG);
  const config = {
    teto: Number(cfg.getRange('B3').getValue()),
    amarelo: Number(cfg.getRange('B4').getValue()),
    vermelho: Number(cfg.getRange('B5').getValue()),
    responsaveis: cfg.getRange('A10:A13').getValues().map(r => r[0]).filter(String),
    // nomes que aparecem em "Dividiu com alguém?"
    divide: cfg.getRange('D10:D13').getValues().map(r => r[0]).filter(String),
  };
  const fmt = (d, p) => (d instanceof Date ? Utilities.formatDate(d, tz, p) : '');
  const itens = [];
  lanc.forEach((r, i) => {
    if (r[1] === '' || r[0] === '') return;
    itens.push({
      linha: FIRST_ROW + i,
      data: fmt(r[0], 'yyyy-MM-dd'),
      descricao: r[1],
      valor: Number(r[2]),
      origem: r[3],
      fatura: fmt(r[4], 'yyyy-MM'),
      categoria: r[5],
      responsavel: r[6],
      parcela: r[7],
      parcelaAtual: r[8] === '' ? null : Number(r[8]),
      totalParcelas: r[9] === '' ? null : Number(r[9]),
      restantes: Number(r[11]) || 0,
      conferencia: r[12],
      valorContado: Number(r[13]) || 0,
      obs: r[14] || '',
    });
  });
  return { config: config, itens: itens, outros: lerOutros_(ss, fmt), conta: lerConta_(ss, fmt), aplicacoes: lerAplicacoes_(ss, fmt), categorias: lerCategorias_(ss), divisoes: lerDivisoes_(ss, fmt), pagamentos: lerPagamentos_(ss).map(r => [r.mes, r.nome]), hoje: fmt(new Date(), 'yyyy-MM-dd') };
}

function lerOutros_(ss, fmt) {
  const aba = ss.getSheetByName(SHEET_OUTROS);
  if (!aba || aba.getLastRow() < 2) return [];
  return aba.getRange(2, 1, aba.getLastRow() - 1, 6).getValues()
    .filter(r => r[0] instanceof Date && r[1] !== '')
    .map((r, i) => {
      const p = String(r[1]).match(/(\d+)\/(\d+)\s*$/);
      return {
        linha: i + 2, data: fmt(r[0], 'yyyy-MM-dd'), descricao: r[1], valor: Number(r[2]) || 0, banco: r[3],
        responsavel: r[4] || 'Eu',
        obs: r[5] || '',
        // débito sai na hora; cartão é pago no mês seguinte
        fatura: fmt(new Date(r[0].getFullYear(), r[0].getMonth() + (aVista_(r[3]) ? 0 : 1), 1, 12), 'yyyy-MM'),
        parcelaAtual: p ? Number(p[1]) : null, totalParcelas: p ? Number(p[2]) : null,
      };
    });
}

/* ---------- Meses antigos (abas MM/AAAA), somente leitura ---------- */

// a aba "01-2025" é, na verdade, janeiro de 2026
const APELIDOS = { '01-2025': '2026-01' };

function mesDaAba_(nome) {
  if (APELIDOS[nome]) return APELIDOS[nome];
  const m = nome.match(/^(\d{2})[-\/](\d{4})$/);
  return m && Number(m[2]) >= 2026 ? m[2] + '-' + m[1] : null;
}

function lerHistorico_() {
  return SpreadsheetApp.getActive().getSheets()
    .map(sh => ({ sh: sh, mes: mesDaAba_(sh.getName()) }))
    .filter(x => x.mes)
    .map(x => lerAbaMes_(x.sh, x.mes))
    .sort((a, b) => a.mes.localeCompare(b.mes));
}

function lerAbaMes_(sh, mes) {
  const faixa = sh.getRange(1, 1, Math.max(2, Math.min(sh.getLastRow(), 150)), 10);
  const v = faixa.getValues();
  const t = faixa.getDisplayValues().map(r => r.map(c => c.trim()));
  const num = x => (typeof x === 'number' ? x : 0);
  const res = {
    mes: mes, receitas: [], despesas: [], nubank: [], nubankTotal: 0,
    terceiros: num(v[1][6]), totalReceitas: num(v[1][7]), totalDespesas: num(v[1][8]), saldo: num(v[1][9]),
  };
  let grupo = '', cartao = null, fimDespesas = false, emReceitas = false;
  t.forEach((r, i) => {
    // receitas: colunas G (nome), I (valor) e J (parcela), abaixo do título RECEBIMENTOS
    if (r[6] === 'RECEBIMENTOS') emReceitas = true;
    // valor zerado continua aparecendo, para poder ser ajustado pelo app
    else if (emReceitas && r[6] && typeof v[i][8] === 'number') res.receitas.push({ linha: i + 1, nome: r[6], valor: v[i][8], parcela: r[9] });

    // despesas: colunas A (situação), B (nome), C (valor), D (parcela) e E (banco)
    if (/^RECEBIMENTO TERCEIROS/.test(r[0])) fimDespesas = true;
    if (fimDespesas) return;
    if (/^DESPESAS/.test(r[0])) { grupo = /FIXAS/.test(r[0]) ? 'Fixas' : 'Variáveis'; cartao = null; return; }
    if (r[0] === 'SITUAÇÃO' || r[0] === 'PAGO' || !r[1]) return;
    const linha = { linha: i + 1, nome: r[1], valor: num(v[i][2]), parcela: r[3], banco: r[4] };
    if (r[0]) {
      const ehCartao = /^C\./i.test(r[1]);
      cartao = ehCartao ? linha : null;
      if (/^C\.\s*Nubank/i.test(r[1])) res.nubankTotal = linha.valor;
      // cartão zerado some; conta zerada fica, para o valor poder ser digitado
      if (linha.valor || !ehCartao) res.despesas.push(Object.assign(linha, { grupo: grupo, pago: r[0] === '🟢' || r[0] === 'TRUE' }));
    } else if (cartao && linha.valor) {
      (cartao.itens = cartao.itens || []).push(linha);
      if (/^C\.\s*Nubank/i.test(cartao.nome)) res.nubank.push(linha);
    }
  });
  return res;
}

/** Fatura aberta hoje: compras do mes M vencem em M+1 (vencimento dia 8). */
function faturaAberta_(hojeIso) {
  const d = new Date(hojeIso + 'T12:00:00');
  const f = new Date(d.getFullYear(), d.getMonth() + 1, 1);
  return f.getFullYear() + '-' + ('0' + (f.getMonth() + 1)).slice(-2);
}

/* ---------- Alerta por e-mail ---------- */

function verificarTeto() {
  const dados = lerTudo_();
  const fatura = faturaAberta_(dados.hoje);
  // o teto vale para a soma de todos os cartões (débito não é fatura)
  const gasto = dados.itens.filter(i => i.fatura === fatura).reduce((s, i) => s + i.valorContado, 0) +
    dados.outros.filter(i => i.fatura === fatura && !aVista_(i.banco)).reduce((s, i) => s + i.valor, 0);
  const teto = dados.config.teto;
  if (!teto) return;
  const uso = gasto / teto;

  let nivel = 0;
  if (uso >= 1) nivel = 3;
  else if (uso >= dados.config.vermelho) nivel = 2;
  else if (uso >= dados.config.amarelo) nivel = 1;

  const props = PropertiesService.getScriptProperties();
  const chave = 'ULTIMO_NIVEL_' + fatura;
  const ultimo = Number(props.getProperty(chave) || 0);
  if (nivel <= ultimo) return;

  const titulos = ['', 'Atenção: ' + Math.round(dados.config.amarelo * 100) + '% do teto',
                   'Quase no teto: ' + Math.round(dados.config.vermelho * 100) + '% do teto', 'Teto dos cartões ultrapassado'];
  const brl = n => 'R$ ' + n.toFixed(2).replace('.', ',');
  MailApp.sendEmail({
    to: Session.getEffectiveUser().getEmail(),
    subject: 'Cartões: ' + titulos[nivel],
    body: 'Fatura ' + fatura + '\nGasto: ' + brl(gasto) + '\nTeto: ' + brl(teto) +
          '\nUso do teto: ' + Math.round(uso * 100) + '%\nFalta: ' + brl(teto - gasto),
  });
  props.setProperty(chave, String(nivel));
}
