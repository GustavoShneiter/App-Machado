// Machado. This connector reads one unit's financial feed and writes this workbook.
// Manual edits replace a linked formula. Scheduled sync never reinstalls that formula.
const MACHADO = /*MACHADO_CONNECTION*/;
const DATA_SHEET = '_Machado Dados';
const CONTROL_SHEET = '_Machado Controle';
const MONTHS = ['JANEIRO','FEVEREIRO','MARÇO','ABRIL','MAIO','JUNHO','JULHO','AGOSTO','SETEMBRO','OUTUBRO','NOVEMBRO','DEZEMBRO'];

function instalarMachado() {
  sincronizarMachado();
  const installed = ScriptApp.getProjectTriggers().some(trigger => trigger.getHandlerFunction() === 'sincronizarMachado');
  if (!installed) ScriptApp.newTrigger('sincronizarMachado').timeBased().everyMinutes(1).create();
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Machado')
    .addItem('Sincronizar agora', 'sincronizarMachado')
    .addToUi();
}

function requestMachado(path, data, connection=MACHADO) {
  const options = {method: data ? 'post' : 'get', muteHttpExceptions: true,
    headers: {Authorization: 'Bearer ' + connection.token}};
  if (data) { options.contentType = 'application/json'; options.payload = JSON.stringify(data); }
  const response = UrlFetchApp.fetch(connection.base + '/api/sheets/' + path, options);
  if (response.getResponseCode() !== 200) throw new Error('A conexão Machado precisa ser revisada no app. Código ' + response.getResponseCode());
  return JSON.parse(response.getContentText()).data;
}

function normalizar(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}
function coluna(index) {
  let value = index, result = '';
  while (value > 0) { result = String.fromCharCode(65 + (value - 1) % 26) + result; value = Math.floor((value - 1) / 26); }
  return result;
}
function numero(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}
function vinculoFormula(base, key, separator) {
  let start;
  if (typeof base === 'string' && base[0] === '=') start = '(' + base.slice(1) + ')';
  else {
    const parts = String(numero(base)).split('.');
    start = parts.length === 1 ? parts[0] : '(' + parts.join('') + '/' + Math.pow(10, parts[1].length) + ')';
  }
  return '=' + start + '+SUMIF(\'' + DATA_SHEET + '\'!$A$2:$A$20000' + separator + '"' + key.replace(/"/g, '""') + '"' + separator + '\'' + DATA_SHEET + '\'!$B$2:$B$20000)';
}
function baseSemVinculoDuplicado(base, key) {
  let clean = base;
  while (typeof clean === 'string' && clean.startsWith('=')) {
    const suffix = [',',';'].map(separator => vinculoFormula(0, key, separator).slice(2))
      .find(part => clean.endsWith(part));
    if (!suffix) break;
    let expression = clean.slice(1, -suffix.length);
    if (expression.startsWith('(') && expression.endsWith(')')) expression = expression.slice(1, -1);
    clean = /^-?(?:\d+\.?\d*|\.\d+)$/.test(expression) ? Number(expression) : '=' + expression;
  }
  return clean;
}
function destinoPadrao(name, headers) {
  const normalized = normalizar(name);
  const packageSize = normalized.match(/(?:CONVENIO|PLANO).*?([234])(?:CABELO|CORTE)/);
  if (packageSize) {
    const size = Number(packageSize[1]);
    const legacy = {2:'PLANOPRATA',3:'PLANOOURO',4:'PLANODIAMANTE'}[size];
    const current = 'CONVENIO' + size + 'CORTES';
    const existing = headers.find(header => [legacy,current].includes(normalizar(header)));
    if (existing) return existing;
  }
  const aliases = {
    CORTEDECABELO: ['CORTE'], CORTEMASCULINO: ['CORTE'], BARBAEXPRESSA: ['BARBAEXPRESS'],
    BARBOTERAPIA: ['BARBA'], ACABAMENTO: ['ACABAMENTO','PEZINHO'],
    DEPILACAONARIZ: ['DEPILACAO'], DEPILACAOORELHA: ['DEPILACAO']
  };
  const names = [normalized].concat(aliases[normalized] || []);
  for (const candidate of names) {
    const exact = headers.find(header => normalizar(header) === candidate);
    if (exact) return exact;
  }
  return name;
}
function novaAba(book, name, headings) {
  let sheet = book.getSheetByName(name);
  if (!sheet) {
    sheet = book.insertSheet(name);
    sheet.getRange(1, 1, 1, headings.length).setValues([headings]);
    sheet.hideSheet();
  }
  return sheet;
}
function salvarControles(sheet, controls) {
  if (!controls.length) return;
  if (sheet.getMaxRows() < controls.length + 1) sheet.insertRowsAfter(sheet.getMaxRows(), controls.length + 1 - sheet.getMaxRows());
  // Store formula text as JSON so Sheets never executes metadata as a formula.
  sheet.getRange(2, 1, controls.length, 5).setValues(controls.map(row => row.slice(0,4).concat([JSON.stringify(row[4])])));
}

function sincronizarCatalogo(book,feed,manualCells,resumed,resume) {
  let sheet=book.getSheetByName('Serviços e preços');
  if(!sheet){
    sheet=book.insertSheet('Serviços e preços');
    sheet.getRange('A1:E1').setValues([['CADASTRO ATUAL DO APP','Preço atual (R$)','Duração (min)','Situação','Alterado em']]);
    sheet.getRange('A1:E1').setBackground('#155442').setFontColor('#ffffff');
    sheet.setColumnWidth(1,260);sheet.setColumnWidth(5,180);
  }
  const meta=novaAba(book,'_Machado Catalogo',['Chave','Linha','Valores esperados']);
  const entries=meta.getLastRow()>1?meta.getRange(2,1,meta.getLastRow()-1,3).getValues():[];
  const originalMeta=JSON.stringify(entries);
  const byKey=new Map(entries.map(row=>[row[0],row]));
  for(const item of feed.catalog.filter(item=>!item.key.startsWith('commission:'))){
    let entry=byKey.get(item.key);
    if(!entry){entry=[item.key,Math.max(1,sheet.getLastRow())+1,JSON.stringify([null,null,null,null,null])];entries.push(entry);byKey.set(item.key,entry);}
    const row=Number(entry[1]),old=JSON.parse(entry[2]);
    const expected=[item.name,item.price/100,item.duration_minutes??'',item.active===false?'Inativo':'Ativo',String(item.changed_at??'').slice(0,19).replace('T',' ')];
    const cells=sheet.getRange(row,1,1,5).getValues()[0];
    const formulas=sheet.getRange(row,1,1,5).getFormulas()[0];
    for(let c=0;c<5;c++){
      const identity={sheet_id:sheet.getSheetId(),sheet:sheet.getName(),a1:coluna(c+1)+row};
      const selected=resume.has(identity.sheet_id+'|'+identity.a1);
      const automaticDate=c===4&&cells[c] instanceof Date&&typeof old[c]==='string'
        &&Utilities.formatDate(cells[c],book.getSpreadsheetTimeZone(),'yyyy-MM-dd HH:mm:ss')===old[c];
      const untouched=!formulas[c]&&(old[c]===null?cells[c]==='':cells[c]===old[c]||automaticDate);
      if(!untouched&&!selected){manualCells.push(identity);continue;}
      const value=typeof expected[c]==='string'&&expected[c].startsWith('=')?"'"+expected[c]:expected[c];
      if(c===4&&(old[c]===null||automaticDate))sheet.getRange(row,c+1).setNumberFormat('@');
      if(cells[c]!==value||formulas[c])sheet.getRange(row,c+1).setValue(value);
      old[c]=expected[c];
      if(selected)resumed.push({sheet_id:identity.sheet_id,a1:identity.a1});
    }
    entry[2]=JSON.stringify(old);
  }
  if(entries.length&&JSON.stringify(entries)!==originalMeta){meta.getRange(2,1,entries.length,3).setValues(entries);sheet.getRange(2,2,Math.max(1,sheet.getLastRow()-1),1).setNumberFormat('R$ #,##0.00');}
  return byKey;
}

// The monthly template uses fixed addresses, including manual cells. Sort a
// linked view instead of moving those columns or repricing historical sales.
function conferenciaMensal(book, monthKey, sheet, sourcesByColumn, separator, lastDay, hasReceipts) {
  const title = 'Conferência ' + monthKey;
  const marker = 'Serviços e planos';
  let view = book.getSheetByName(title);
  if (view && view.getRange('A1').getValue() !== marker) return;
  if (!view) view = book.insertSheet(title);
  const tab = "'" + sheet.getName() + "'!";
  const entries = [...sourcesByColumn].filter(([, items]) => items.some(i => /^(service|package):/.test(i.key)));
  entries.sort(([, a], [, b]) => a[0].key.split(':')[0] === b[0].key.split(':')[0]
    ? a[0].name.localeCompare(b[0].name, 'pt-BR', {sensitivity:'base', numeric:true})
    : a[0].key.startsWith('service:') ? -1 : 1);
  const items = [[marker, 'Quantidade', 'Bruto (R$)', 'Tipo']];
  for (const [col, group] of entries) {
    const letter = coluna(col);
    items.push(['=' + tab + letter + '3', '=SUM(' + tab + letter + '4:' + letter + '34)', '=' + tab + letter + '35',
      group[0].key.startsWith('package:') ? 'Plano' : 'Serviço']);
  }
  const height = Math.max(items.length, lastDay + 2);
  if (view.getMaxRows() < height) view.insertRowsAfter(view.getMaxRows(), height-view.getMaxRows());
  if (view.getMaxColumns() < 11) view.insertColumnsAfter(view.getMaxColumns(), 11-view.getMaxColumns());
  const old = view.getDataRange();
  const formulas = old.getFormulas(), values = old.getValues();
  // Grow the report only into free space. Never blanket-clear notes below it.
  const detail = hasReceipts && (values[0][9] === 'Publicado (R$)' ||
    values.every((row,i) => ![9,10].some(c => formulas[i][c] || (row[c] != null && row[c] !== ''))));
  const audit = [['Dia', hasReceipts ? 'App (R$)' : 'Itens (R$)', 'Planilha (R$)', 'Diferença (R$)']];
  if (detail) audit[0].push('Publicado (R$)', 'Planilha − publicado (R$)');
  for (let day = 1; day <= lastDay; day++) {
    const prefix = monthKey + '-' + String(day).padStart(2, '0') + '|';
    const sales = key => vinculoFormula(0, prefix + key, separator).slice(3);
    const published = '=' + sales('serviceSales') + '+' + sales('products') + '-' + sales('discounts');
    const difference = col => '=ROUND(H' + (day+1) + '-' + col + (day+1) + separator + '2)';
    const row = [day, hasReceipts ? '=' + sales('received') : published, '=' + tab + 'V' + (day + 3), difference('G')];
    if (detail) row.push(published, difference('J'));
    audit.push(row);
  }
  audit.push(['Total', ...Array.from({length:audit[0].length-1},(_,i) => {
    const col = coluna(7+i);
    return '=SUM(' + col + '2:' + col + (lastDay+1) + ')';
  })]);
  const columnLink = formula => /^='?[A-Za-zÇç]+'?!([A-Z]+)3$/.exec(formula || '')?.[1];
  const linked = i => columnLink(formulas[i]?.[0]) && ['Serviço','Plano'].includes(values[i]?.[3]);
  let end = 1;
  while (linked(end)) end++;
  const occupied = (i,j) => formulas[i]?.[j] || (values[i]?.[j] != null && values[i][j] !== '');
  const preserved = (i,j) => formulas[i][j] || (typeof values[i][j]==='string' && values[i][j].startsWith('=') ? "'"+values[i][j] : values[i][j]);
  const summary = values.findIndex(row=>row[0]==='Composição do app');
  const canExpand = summary >= end && values.slice(end,summary).every((_,n)=>![0,1,2,3].some(j=>occupied(end+n,j)));
  const userRows = !canExpand && items.some((_,i) => i>0 && !linked(i) && [0,1,2,3].some(j=>occupied(i,j)));
  if (!userRows) {
    // Keep any overridden amount/quantity with the same source column when
    // the alphabetical order changes. A formula entered by hand also wins.
    const previous = new Map();
    for (let i=1;i<end;i++) previous.set(columnLink(formulas[i][0]),i);
    for (const row of items.slice(1)) {
      const i=previous.get(columnLink(row[0]));
      if (!i) continue;
      for (const j of [1,2]) {
        const template = j===1 ? /^=SUM\('?[A-Za-zÇç]+'?![A-Z]+4:[A-Z]+34\)$/ : /^='?[A-Za-zÇç]+'?![A-Z]+35$/;
        if (occupied(i,j) && !template.test(formulas[i][j])) row[j]=preserved(i,j);
      }
    }
    if (canExpand && items.length>end) {
      // The original summary begins at A24. Insert before the final linked
      // item so SUM(C2:C22) grows automatically and F:K never moves.
      const count=items.length-end;
      const needed=values.length+count;
      if (view.getMaxRows()<needed) view.insertRowsAfter(view.getMaxRows(),needed-view.getMaxRows());
      view.getRange(Math.max(2,end),1,count,4).insertCells(SpreadsheetApp.Dimension.ROWS);
    }
    view.getRange(1,1,items.length,4).setValues(items);
    if (end>items.length) view.getRange(items.length+1,1,end-items.length,4).clearContent();
  }
  const width = audit[0].length;
  for (let i=1;i<audit.length;i++) for (let j=1;j<width;j++) {
    if (!occupied(i,j+5)) continue;
    const template = i===audit.length-1 ? /^=SUM\([G-K]2:[G-K]\d+\)$/ :
      j===1 || j===4 ? /^=SUMIF\(.*_Machado Dados.*\)$/ :
      j===2 ? /^='?[A-Za-zÇç]+'?!V\d+$/ : /^=ROUND\(H\d+-[GJ]\d+[,;]2\)$/;
    if (!template.test(formulas[i][j+5])) audit[i][j]=preserved(i,j+5);
  }
  view.getRange(1,6,audit.length,width).setValues(audit);
  const styleHeader = range => range.setBackground('#155442').setFontColor('#ffffff').setFontWeight('bold').setWrap(true);
  const stripe = (col,rows,cols) => {
    if (!rows) return;
    view.getRange(2,col,rows,cols).setBackgrounds(Array.from({length:rows},(_,i)=>Array(cols).fill(i%2?'#edf4ef':'#ffffff')))
      .setFontColor('#193e33').setVerticalAlignment('middle');
  };
  view.setFrozenRows(1);
  view.setRowHeight(1,40);
  view.setRowHeights(2,height-1,26);
  [280,110,125,100,24,66,130,130,145,135,166].slice(0,width+5).forEach((size,i)=>view.setColumnWidth(i+1,size));
  styleHeader(view.getRange('A1:D1'));
  styleHeader(view.getRange(1,6,1,width));
  styleHeader(view.getRange(audit.length,6,1,width));
  if (!userRows) stripe(1,items.length-1,4);
  stripe(6,lastDay,width);
  if (!userRows) view.getRange(2,3,items.length-1 || 1,1).setNumberFormat('#,##0.00');
  view.getRange(2,7,audit.length-1,width-1).setNumberFormat('#,##0.00');
  for (const col of detail ? [9,11] : [9]) {
    view.getRange(2,col,lastDay,1).setNumberFormat('[Red]+#,##0.00;[Red]-#,##0.00;"–"').setFontWeight('bold');
  }
  view.getRange('G1').setNote(hasReceipts
    ? 'Pagamentos por data de recebimento e vendas de convênios, sem estornos. Pode incluir caixa ainda aberto.'
    : 'O servidor ainda não forneceu recebimentos. Referência pelos lançamentos publicados.');
  view.getRange('I1').setNote('Planilha menos app. Confira a data do atendimento, a data de pagamento, o fechamento do caixa e os lançamentos manuais.');
  if (detail) view.getRange('J1').setNote('Serviços cobrados, convênios vendidos, acréscimos e produtos, menos descontos. Resgates não geram receita.');
  return view;
}

function sincronizarMachado() {
  const errors=[];
  for(const connection of MACHADO.connections||[MACHADO]){
    try{sincronizarPlanilha(connection);}catch(error){errors.push(String(error.message));}
  }
  if(errors.length)throw new Error(errors.join(' | '));
}
function sincronizarPlanilha(connection) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  let book;
  try {
    const feed = requestMachado('feed',undefined,connection);
    if (feed.spreadsheet_id !== connection.spreadsheetId) throw new Error('A conexão aponta para outra planilha.');
    if (!feed.enabled) return;
    const properties=PropertiesService.getScriptProperties(),cacheKey='sync-v7-'+connection.spreadsheetId;
    if(feed.fingerprint&&properties.getProperty(cacheKey)===feed.fingerprint&&Date.now()-Number(properties.getProperty(cacheKey+'-inspected'))<30*60*1000){
      requestMachado('heartbeat',{},connection);return;
    }
    const totals = new Map(), headersSeen = new Set(), manualCells = [], resumed = [];
    const currentMonth = feed.current_month || feed.starts_on.slice(0,7);
    // Each source is aggregated by date/key on the server. Reject a malformed
    // snapshot before touching the workbook instead of guessing which row wins.
    const keys = new Set();
    for (const row of feed.rows) {
      const key = row.date + '|' + row.key;
      if (keys.has(key)) throw new Error('Lançamento diário duplicado na publicação de ' + row.date + '.');
      keys.add(key);
    }
    const hasReceipts = Array.isArray(feed.receipts);
    if (hasReceipts) for (const row of feed.receipts) {
      if (!row.date.startsWith(currentMonth + '-') || !Number.isSafeInteger(row.amount) || totals.has(row.date+'|received'))
        throw new Error('Recebimentos diários inválidos.');
      totals.set(row.date+'|received',row.amount/100);
    }
    book = SpreadsheetApp.openById(connection.spreadsheetId);
    if (!book || book.getId() !== connection.spreadsheetId) throw new Error('Confira a planilha configurada.');
    const decimalCommaLanguages = ['pt','es','de','fr','it','nl','ru','pl','uk','tr','da','fi','sv','no','cs','sk','hu','ro','el','bg','hr','sr','sl','lt','lv','et','id','vi'];
    const separator = decimalCommaLanguages.indexOf(book.getSpreadsheetLocale().split(/[_-]/)[0]) >= 0 ? ';' : ',';
    const dataSheet = novaAba(book, DATA_SHEET, ['Chave','Valor']);
    if (dataSheet.getMaxRows() < 20000) dataSheet.insertRowsAfter(dataSheet.getMaxRows(), 20000 - dataSheet.getMaxRows());
    const controlSheet = novaAba(book, CONTROL_SHEET, ['Página','Célula','Chave','Base original','Fórmula esperada']);
    const storedControls = controlSheet.getLastRow() > 1 ? controlSheet.getRange(2, 1, controlSheet.getLastRow() - 1, 5).getValues() : [];
    let controls = storedControls.map(row => row.slice(0,4).concat([JSON.parse(row[4])]));
    let controlsDirty=false;
    // Retire only the current/future months' old adjustment links. Earlier
    // months stay byte-for-byte as published.
    const retired = controls.filter(row => String(row[2]).endsWith('|adjustments') && String(row[2]).slice(0,7) >= currentMonth);
    if (retired.length) {
      controls = controls.filter(row => !retired.includes(row));
      controlSheet.getRange(2, 1, storedControls.length, 5).clearContent();
      salvarControles(controlSheet, controls);
    }
    const controlsByCell = new Map(controls.map(row => [row[0] + '|' + row[1], row]));
    // Keep closed months' published contributions byte-for-byte. Catalog and
    // command corrections only affect the current month and future periods.
    if (dataSheet.getLastRow()>1) for (const row of dataSheet.getRange(2,1,dataSheet.getLastRow()-1,2).getValues()) {
      if (String(row[0]).slice(0,7)<currentMonth) totals.set(row[0],numero(row[1]));
    }
    const add = (key, value) => totals.set(key, (totals.get(key) || 0) + value);
    let auditSheet;
    const catalog = new Map(feed.catalog.map(item => [item.key, item]));
    const resume = new Set(feed.resume_cells.map(cell => cell.sheet_id + '|' + cell.a1));
    const priceRows = sincronizarCatalogo(book,feed,manualCells,resumed,resume);
    const monthSheets = book.getSheets().filter(sheet => MONTHS.indexOf(normalizar(sheet.getName()) === 'MARCO' ? 'MARÇO' : sheet.getName().toUpperCase()) >= 0);
    // Resume empty future periods separately if Google interrupts a large annual setup.
    const layoutData = JSON.stringify([feed.catalog.map(i=>[i.key,i.name,i.price,i.active]),feed.mappings]);
    const layout = layoutData.length<4000 ? layoutData :
      Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,layoutData,Utilities.Charset.UTF_8));
    const futureKey = cacheKey+'-layout2';
    const done = new Set(properties.getProperty(futureKey)===layout ? (properties.getProperty(futureKey+'-months')||'').split(',') : []);
    if (properties.getProperty(futureKey)!==layout && layout.length<4000) {
      properties.setProperty(futureKey+'-months','');
      properties.setProperty(futureKey,layout);
    }
    for (const sheet of monthSheets) {
      const month = MONTHS.findIndex(name=>normalizar(name)===normalizar(sheet.getName())) + 1;
      const monthKey = feed.year + '-' + String(month).padStart(2, '0');
      if (monthKey < feed.starts_on.slice(0, 7)) continue;
      if (monthKey < currentMonth) continue;
      const emptyFuture = monthKey > currentMonth && !feed.rows.some(r=>r.date.startsWith(monthKey)) && !resume.size && layout.length<4000;
      if(emptyFuture && done.has(monthKey)){
        sheet.getDataRange().getValues()[2].forEach((v,i)=>{if(v && (i>=29 || i>=4 && i<17)) headersSeen.add(String(v));});
        continue;
      }
      const values = sheet.getDataRange().getValues();
      const formulas = sheet.getDataRange().getFormulas();
      const headers = values[2].map(String);
      const productsColumn = headers.findIndex(value => normalizar(value) === 'PRODUTOS') + 1;
      const discountsColumn = headers.findIndex(value => normalizar(value) === 'DESCONTOS') + 1;
      const totalColumn = headers.findIndex(value => normalizar(value) === 'TOTAL') + 1;
      const manualExpenses = discountsColumn===19 && normalizar(headers[19])==='SAIDASMANUAIS';
      if (productsColumn!==18 || (discountsColumn!==20 && !manualExpenses) || totalColumn!==22) throw new Error('Revise os cabeçalhos de ' + sheet.getName() + '.');
      const serviceHeaders = headers.filter((value,index) => value && index >= 4 && (index < productsColumn - 1 || index >= 29));
      serviceHeaders.forEach(header => headersSeen.add(header));
      const adjustmentColumn = totalColumn - 1;
      // Only retire recognized links. A typed adjustment or custom formula
      // must remain visible, even if its former link was already removed.
      const adjustmentHeader = normalizar(headers[adjustmentColumn - 1]);
      if (!adjustmentHeader || adjustmentHeader==='AJUSTESDOAPP') {
        let manual = false;
        for (let row=4;row<=34;row++) {
          const formula = formulas[row-1]?.[adjustmentColumn-1];
          const value = values[row-1]?.[adjustmentColumn-1];
          const old = retired.find(c=>Number(c[0])===sheet.getSheetId() && c[1]===coluna(adjustmentColumn)+row);
          if (formula && old && old[4]===formula && JSON.parse(old[3])===0) sheet.getRange(row,adjustmentColumn).clearContent();
          else if (formula || (value!=null && value!=='' && value!==0)) manual=true;
        }
        if (!manual) {
          if (adjustmentHeader && !formulas[2][adjustmentColumn-1]) sheet.getRange(3,adjustmentColumn).clearContent();
          sheet.hideColumns(adjustmentColumn);
        }
      }
      // The original optional-decimal mask prints a dangling comma in pt-BR.
      sheet.getRange(4, 5, 31, productsColumn - 5).setNumberFormat('0;-0;;@');
      sheet.getRange(4, productsColumn, 31, discountsColumn - productsColumn + 1).setNumberFormat('0.00;-0.00;;@');
      sheet.getRange(4, totalColumn, 31, 1).setNumberFormat('0.00;-0.00;;@');
      const rows = feed.rows.filter(row => row.date.slice(0, 7) === monthKey);
      const sources = feed.catalog.filter(item => !item.key.startsWith('commission:'));
      const columnFor = new Map();
      const sourcesByColumn = new Map();
      const legacyKey = {5:'CORTE',6:'BARBA',7:'PLANOPRATA',8:'PLANOOURO',9:'PLANODIAMANTE',10:'ACABAMENTO',11:'BARBAEXPRESS',12:'SOBRANCELHA',13:'DEPILACAO',14:'HIDRATACAO',15:'SELAGEM',16:'RELAXAMENTO',17:'COLORACAO'};
      let lastColumn = Math.max(29, headers.length, sheet.getLastColumn());
      const missing = new Set();
      for (const item of sources) {
        const label = feed.mappings[item.key] || (normalizar(item.name) === 'DEPILACAOORELHA' ? item.name : destinoPadrao(item.name, serviceHeaders));
        if ((item.active || rows.some(r=>r.key===item.key)) && !headers.some(h=>normalizar(h)===normalizar(label))) missing.add(normalizar(label));
      }
      const capacity = sheet.getMaxColumns();
      if(lastColumn + missing.size > capacity) sheet.insertColumnsAfter(capacity,lastColumn + missing.size - capacity);
      for (const item of sources) {
        const chosen = feed.mappings[item.key] || (normalizar(item.name) === 'DEPILACAOORELHA' ? item.name : destinoPadrao(item.name, serviceHeaders));
        let col = headers.findIndex((value,index) => index >= 4 && normalizar(value) === normalizar(chosen)) + 1;
        const hasChanges = rows.some(row => row.key === item.key);
        if (!col && !hasChanges && item.active !== true) continue;
        if (!col) {
          col = ++lastColumn;

          sheet.getRange(3, col).setValue(chosen.startsWith('=') ? "'" + chosen : chosen);
          sheet.getRange(3, col, 32, 1).setBackground('#edf4ef').setFontColor('#163e30');
          sheet.setColumnWidth(col, 150);
          headers[col - 1] = chosen;
          headersSeen.add(chosen);
        }
        if (col <= 4 || col >= productsColumn && col <= 29)
          throw new Error('O vínculo de ' + item.name + ' precisa apontar para uma coluna de serviço ou plano.');
        const destination = {col, key: legacyKey[col] || normalizar(chosen)};
        columnFor.set(item.key, destination);
        if (!sourcesByColumn.has(col)) sourcesByColumn.set(col, []);
        sourcesByColumn.get(col).push(item);
      }
      // A prior version created a second column for a plan already represented
      // by Prata/Ouro/Diamante. Remove only connector-owned duplicate cells.
      for (const item of sources.filter(value => value.key.startsWith('package:'))) {
        const destination = columnFor.get(item.key);
        if (!destination || destination.col < 7 || destination.col > 9) continue;
        for (let col = totalColumn + 1; col <= headers.length; col++) {
          if (normalizar(headers[col - 1]) !== normalizar(item.name)) continue;
          const owned = Array.from({length:31},(_,index) => index + 4).every(row => {
            const value = values[row - 1]?.[col - 1] ?? '';
            const formula = formulas[row - 1]?.[col - 1] ?? '';
            const control = controlsByCell.get(sheet.getSheetId()+'|'+coluna(col)+row);
            return formula ? Boolean(control && formula===control[4] && JSON.parse(control[3])===0) : value==='';
          });
          if (!owned) continue;
          sheet.getRange(3,col,32,1).clearContent();
          const removed = controls.filter(row => Number(row[0]) === sheet.getSheetId() && String(row[1]).match(new RegExp('^'+coluna(col)+'[0-9]+$')));
          if (removed.length) {
            controls = controls.filter(row => !removed.includes(row));
            for (const row of removed) controlsByCell.delete(row[0]+'|'+row[1]);
            controlSheet.getRange(2,1,storedControls.length,5).clearContent();
            salvarControles(controlSheet,controls);
          }
          headers[col - 1] = '';
        }
      }
      // The price table describes the current catalog; actual monthly totals
      // below always use the prices charged on each recorded sale.
      for (const [col, items] of sourcesByColumn) {
        if (col > totalColumn) sheet.getRange(4, col, 31, 1).setNumberFormat('0;-0;;@');
        if (col > 29 && items.length === 1 && !formulas[1]?.[col-1]) {
          const price = sheet.getRange(2,col);
          const priceRow = priceRows.get(items[0].key)?.[1];
          if (priceRow && (values[1]?.[col-1] == null || values[1][col-1] === '')) price.setFormula("='Serviços e preços'!B" + priceRow);
        }
        if (col < 5 || col > 17) continue;
        const priceRow = col - 3;
        const samePrice = items.every(item => item.price === items[0].price);
        const size = col >= 7 && col <= 9 ? col - 5 : null;
        const plan = size && items.find(item => item.key.startsWith('package:') && /CONVENIO/.test(normalizar(item.name)));
        const rawLabel = plan ? plan.name : items.length === 1 ? items[0].name : sheet.getRange(3,col).getValue();
        const label = String(rawLabel).startsWith('=') ? "'" + rawLabel : rawLabel;
        if (size && label && !formulas[36]?.[col-2] && /^(PLANO|CONVENIO)/.test(normalizar(values[36]?.[col-2]))) sheet.getRange(37,col-1).setValue(label);
        if (label && !formulas[priceRow-1]?.[0] && values[priceRow-1]?.[0]!==label) sheet.getRange(priceRow,1).setValue(label);
        if (label && !formulas[2]?.[col-1] && values[2]?.[col-1]!==label) sheet.getRange(3,col).setValue(label);
        if (samePrice && !formulas[priceRow-1]?.[1] && values[priceRow-1]?.[1]!==items[0].price/100) sheet.getRange(priceRow,2).setValue(items[0].price / 100);
      }
      // Show the planned four-cut slot without inventing a price or a sale:
      // this package only gets a price when it exists in the app catalog.
      if (!sourcesByColumn.has(9) && normalizar(headers[8])==='PLANODIAMANTE' && !formulas[5]?.[0] && !formulas[5]?.[1] && !formulas[2]?.[8]) {sheet.getRange('A6').setValue('Convênio 4 cortes');sheet.getRange('B6').clearContent();sheet.getRange('I3').setValue('Convênio 4 cortes');}
      for (const row of rows) {
        const dateKey = row.date + '|';
        if (row.key === 'products') { add(dateKey + 'products', row.amount / 100); continue; }
        if (row.key === 'discounts') { add(dateKey + 'discounts', row.amount / 100); continue; }
        if (row.key === 'tips') { add(dateKey + 'serviceSales', row.amount / 100); continue; }
        if (row.key.startsWith('commission:')) { add(monthKey + '|commissions', row.amount / 100); continue; }
        const destination = columnFor.get(row.key);
        if (!destination || !catalog.has(row.key)) throw new Error('Configure o vínculo de um serviço removido no aplicativo.');
        add(dateKey + destination.key, row.quantity);
        if (row.key.startsWith('product:')) {
          // R already includes the revenue, even if a manual override replaces it.
          add(monthKey + '|' + destination.key + '|amount', numero(row.product_amount) / 100);
          continue;
        }
        add(dateKey + 'serviceSales', row.amount / 100);
        add(monthKey + '|' + destination.key + '|amount', row.amount / 100);
      }
      const desired = new Map();
      const lastDay = new Date(feed.year, month, 0).getDate();
      for (let day = 1; day <= lastDay; day++) {
        const date = monthKey + '-' + String(day).padStart(2, '0');
        if (date < feed.starts_on) continue;
        const row = day + 3;
        for (const destination of columnFor.values()) desired.set(coluna(destination.col) + row, {row, col: destination.col, key: date + '|' + destination.key});
        for (const [col, key] of [[productsColumn,'products'],[discountsColumn,'discounts']])
          desired.set(coluna(col) + row, {row, col, key: date + '|' + key});
        desired.set(coluna(totalColumn) + row, {row, col:totalColumn, key:date+'|serviceSales',base:'=R'+row+(manualExpenses?'-S':'+S')+row+'-T'+row});
      }
      for (const destination of columnFor.values()) if ((destination.col >= 5 && destination.col < productsColumn) || (destination.col > 29 && !formulas[34]?.[destination.col-1] && !values[34]?.[destination.col-1]))
        desired.set(coluna(destination.col)+'35',{row:35,col:destination.col,key:monthKey+'|'+destination.key+'|amount',base:0});
      const commissionRow = values.findIndex(row => row.some(cell => normalizar(cell) === 'COMISSOES'));
      if (commissionRow >= 0) {
        const labelColumn = values[commissionRow].findIndex(cell => normalizar(cell) === 'COMISSOES');
        const subtotalRow = values.findIndex((row,index) => index > commissionRow && index <= commissionRow + 8 && normalizar(row[labelColumn]) === 'TOTAL');
        if (subtotalRow >= 0) {
          const col = labelColumn + 3, row = subtotalRow + 1;
          desired.set(coluna(col) + row, {row, col, key: monthKey + '|commissions'});
        }
      }
      const pendingColumns = new Map();
      for (const [a1, target] of desired) {
        const cellKey = sheet.getSheetId() + '|' + a1;
        const existing = controlsByCell.get(cellKey);
        if (existing) {
          // The installer uses S for discounts and T for manual expenses.
          // Only migrate the previous automatic total if still untouched.
          if (manualExpenses && target.col===totalColumn && JSON.parse(existing[3])==='=R'+target.row+'+S'+target.row+'-T'+target.row
            && formulas[target.row-1]?.[target.col-1]===existing[4]) {
            existing[3]=JSON.stringify(target.base);
            existing[4]=vinculoFormula(target.base, target.key, separator);
            sheet.getRange(a1).setFormula(existing[4]);
            controlsDirty=true;
          }
          continue;
        }
        const originalFormula = formulas[target.row - 1]?.[target.col - 1] || '';
        const originalValue = values[target.row - 1]?.[target.col - 1] ?? '';
        if (!originalFormula && originalValue !== '' && typeof originalValue !== 'number')
          continue; // A note or custom text is a manual field.
        // Preserve typed totals during first connection. Only the known
        // price-times-quantity template can be replaced by actual charges.
        if (target.base !== undefined && !originalFormula && originalValue!=='' && originalValue!==0) continue;
        if (target.base !== undefined && originalFormula && originalFormula!==target.base &&
          !originalFormula.includes(DATA_SHEET) && !/\$?B\$?\d+.*\*|\*\$?B\$?\d+/.test(originalFormula)) continue;
        const base = target.base === undefined ? baseSemVinculoDuplicado(originalFormula || numero(originalValue), target.key) : target.base;
        const expected = vinculoFormula(base, target.key, separator);
        const control = [sheet.getSheetId(), a1, target.key, JSON.stringify(base), expected];
        controls.push(control); controlsByCell.set(cellKey, control);
        if (!pendingColumns.has(target.col)) pendingColumns.set(target.col, []);
        pendingColumns.get(target.col).push({row: target.row, formula: expected});
      }
      // Persist intent first. An interrupted setup leaves cells protected as manual.
      if(pendingColumns.size){
        const added=[...pendingColumns.values()].reduce((n,list)=>n+list.length,0);
        const capacity=controlSheet.getMaxRows();
        if(capacity<controls.length+1)controlSheet.insertRowsAfter(capacity,controls.length+1-capacity);
        controlSheet.getRange(controls.length-added+2,1,added,5).setValues(controls.slice(-added).map(row=>row.slice(0,4).concat([JSON.stringify(row[4])])));
      }
      for (const [col, targets] of pendingColumns) {
        targets.sort((a,b) => a.row - b.row);
        const contiguous = targets.every((target,index) => target.row === targets[0].row + index);
        if (contiguous) sheet.getRange(targets[0].row, col, targets.length, 1).setFormulas(targets.map(target => [target.formula]));
        else for (const target of targets) sheet.getRange(target.row, col).setFormula(target.formula);
      }
      // Summary revenue follows every sale, including newly added services
      // and packages outside the original thirteen template columns.
      if (monthKey === currentMonth && feed.starts_on <= monthKey + '-01') {
        auditSheet = conferenciaMensal(book, monthKey, sheet, sourcesByColumn, separator, lastDay, hasReceipts);
      }
      const summary = sheet.getRange('S38');
      if (!formulas[37]?.[18] && (values[37]?.[18] === '' || values[37]?.[18] == null)) summary.setFormula('=V35');
      if(emptyFuture){
        SpreadsheetApp.flush();
        done.add(monthKey);
        properties.setProperty(futureKey+'-months',[...done].join(','));
      }
    }
    const data = [...totals].map(([key,value]) => [key, Math.round(value * 100) / 100]);
    if (data.length > 19999) throw new Error('A base desta planilha atingiu o limite. Configure uma planilha para o próximo período.');
    if (dataSheet.getMaxRows() < data.length + 1) dataSheet.insertRowsAfter(dataSheet.getMaxRows(), data.length + 1 - dataSheet.getMaxRows());
    if (data.length) dataSheet.getRange(2, 1, data.length, 2).setValues(data);
    const extra = dataSheet.getLastRow() - data.length - 1;
    if (extra > 0) dataSheet.getRange(data.length + 2, 1, extra, 2).clearContent();
    const sheetsById = new Map(book.getSheets().map(sheet => [sheet.getSheetId(), sheet]));
    const formulaMatrices = new Map();
    for (const control of controls) {
      const sheet = sheetsById.get(Number(control[0]));
      if (!sheet) continue;
      if (String(control[2]).slice(0,7)<currentMonth) continue;
      if (!formulaMatrices.has(sheet.getSheetId())) formulaMatrices.set(sheet.getSheetId(), sheet.getDataRange().getFormulas());
      const coordinates = control[1].match(/^([A-Z]+)(\d+)$/);
      const columnIndex = coordinates[1].split('').reduce((value,letter) => value * 26 + letter.charCodeAt(0) - 64, 0) - 1;
      const matrix = formulaMatrices.get(sheet.getSheetId());
      if (matrix[Number(coordinates[2]) - 1]?.[columnIndex] === control[4]) {
        const originalBase = JSON.parse(control[3]);
        const cleanBase = baseSemVinculoDuplicado(originalBase, control[2]);
        const localizedFormula = vinculoFormula(cleanBase, control[2], separator);
        if (localizedFormula !== control[4]) {
          const repairCell = sheet.getRange(control[1]);
          if (repairCell.getFormula() === control[4]) {
            repairCell.setFormula(localizedFormula);
            control[3] = JSON.stringify(cleanBase); control[4] = localizedFormula; controlsDirty=true;
          }
        }
        continue;
      }
      const identity = {sheet_id: sheet.getSheetId(), sheet: sheet.getName(), a1: control[1]};
      if (resume.has(control[0] + '|' + control[1])) {
        const cell = sheet.getRange(control[1]);
        if (cell.getFormula() || typeof cell.getValue() !== 'number') {
          manualCells.push(identity); continue;
        }
        const base = cell.getValue() - (totals.get(control[2]) || 0);
        control[3] = JSON.stringify(base); control[4] = vinculoFormula(base, control[2], separator);
        controlsDirty=true;
        cell.setFormula(control[4]); resumed.push({sheet_id: identity.sheet_id, a1: identity.a1});
      } else manualCells.push(identity);
    }
    if(controlsDirty)salvarControles(controlSheet, controls);
    SpreadsheetApp.flush();
    for (const sheet of auditSheet ? [...monthSheets,auditSheet] : monthSheets) {
      const display = sheet.getDataRange().getDisplayValues();
      if (display.some(row => row.some(value => /^#(ERROR!|ERRO!|REF!|VALUE!|VALOR!|DIV\/0!|NAME\?|NOME\?)/.test(value))))
        throw new Error('Há uma fórmula com erro em ' + sheet.getName() + '. Revise a planilha antes de usar os totais.');
    }
    requestMachado('ack', {spreadsheet_id: connection.spreadsheetId, manual_cells: manualCells.slice(0,500),
      bindings: controls.length, headers: [...headersSeen], resumed},connection);
    if(feed.fingerprint){properties.setProperty(cacheKey,feed.fingerprint);properties.setProperty(cacheKey+'-inspected',String(Date.now()));}
  } catch (error) {
    try { requestMachado('ack', {spreadsheet_id: connection.spreadsheetId, manual_cells: [], bindings: 0, error: String(error.message).slice(0,500)},connection); } catch (_) {}
    throw error;
  } finally { lock.releaseLock(); }
}
