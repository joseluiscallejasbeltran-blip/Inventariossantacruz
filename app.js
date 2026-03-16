/* app.js slimmed down: data loading and utilities have been moved to dataLoader.js and utils.js */

/* Tombstones: removed large/in-line data handling and helper functions moved to modules */
// removed const DATA_URL = './data.txt' {}
// removed parseLine() {}
// removed loadData() {}
// removed populateGroupFilter() {}
// removed debounce() {}
// removed other helper functions {}

const el = id => document.getElementById(id);
const tbody = document.querySelector('#records tbody');
const searchEl = el('search');
const groupFilter = el('groupFilter');
const countEl = el('count');
const totalEl = el('total');
const clearBtn = el('clear');
const exportBtn = el('export');

let records = []; // filled by DataLoader
let groups = [];
// when true (module 3 - Captura de Inventario Recepción) the system-existence step is removed
let receptionMode = false;

/* formatting and rendering remain here, but use Utils for helpers */
function formatMoney(n){
  return Utils.formatMoney(n);
}

function render(list = records){
  tbody.innerHTML = '';

  // normalize list and guard against undefined items
  if(!Array.isArray(list)) list = Array.isArray(records) ? records : [];
  if(list.length === 0){
    tbody.innerHTML = `<tr><td colspan="4">No hay resultados</td></tr>`;
    countEl.textContent = 'Registros: 0';
    totalEl.textContent = 'Total costo: $0.00';
    return;
  }

  const frag = document.createDocumentFragment();
  let total = 0;
  list.forEach(r=>{
    // guard against malformed entries
    if(!r) return;
    const code = r.code || '';
    const desc = r.desc || '';
    const group = r.group || '';
    const costNum = (typeof r.cost === 'number' && isFinite(r.cost)) ? r.cost : (Number(r.cost) || 0);

    const tr = document.createElement('tr');
    const tdCode = document.createElement('td'); tdCode.textContent = code;
    const tdDesc = document.createElement('td'); tdDesc.textContent = desc;
    const tdGroup = document.createElement('td'); tdGroup.textContent = group;
    const tdCost = document.createElement('td'); tdCost.className = 'num'; tdCost.textContent = '$' + formatMoney(costNum);
    tr.appendChild(tdCode); tr.appendChild(tdDesc); tr.appendChild(tdGroup); tr.appendChild(tdCost);
    frag.appendChild(tr);
    total += costNum;
  });
  tbody.appendChild(frag);
  countEl.textContent = `Registros: ${list.length}`;
  totalEl.textContent = `Total costo: $${formatMoney(total)}`;
}

function applyFilters(){
  const q = searchEl.value.trim().toLowerCase();
  const group = groupFilter.value;
  const filtered = records.filter(r=>{
    if(group && r.group !== group) return false;
    if(!q) return true;
    return r.code.toLowerCase().includes(q) || r.desc.toLowerCase().includes(q) || r.group.toLowerCase().includes(q);
  });
  render(filtered);
}

function exportCSV(){
  // export only captured records (those with a saved systemExist) and include captured columns
  const headers = ['Código','Descripción','Grupo','Costo','Existencia sistema','Existencia física','Diferencia','Dif. Costo','Registro'];
  const rows = [headers];

  const captured = records.filter(r=> typeof r.systemExist !== 'undefined' && !isNaN(Number(r.systemExist)));
  captured.forEach(r=>{
    const codigo = r.code || '';
    const desc = r.desc || '';
    const group = r.group || '';
    const costoNum = (typeof r.cost === 'number' && isFinite(r.cost)) ? r.cost : (Number(r.cost) || 0);
    const costo = '$' + Utils.formatMoney(costoNum);
    const sys = (typeof r.systemExist !== 'undefined' && r.systemExist !== '') ? Utils.formatNumber(r.systemExist) : '';
    const phy = (typeof r.physicalExist !== 'undefined' && r.physicalExist !== '') ? Utils.formatNumber(r.physicalExist) : '';
    let diff = '';
    let diffCost = '';
    if(sys !== '' && phy !== ''){
      const d = Number((Number(r.physicalExist) || 0) - (Number(r.systemExist) || 0));
      diff = Utils.formatNumber(d);
      // calculate cost difference: d * costoNum
      const dc = d * costoNum;
      // format with currency; keep sign if negative
      diffCost = (dc === 0) ? '$0.00' : ((dc < 0) ? ('-$' + Utils.formatMoney(Math.abs(dc))) : ('$' + Utils.formatMoney(dc)));
    }
    const reg = r._registeredAt ? new Date(r._registeredAt).toLocaleString() : '';
    rows.push([codigo, desc, group, costo, sys, phy, diff, diffCost, reg]);
  });

  const csv = rows.map(r=>r.map(cell=>{
    const c = String(cell ?? '');
    if(c.includes(',')||c.includes('"')||c.includes('\n')) return `"${c.replace(/"/g,'""')}"`;
    return c;
  }).join(',')).join('\n');

  const blob = new Blob([csv],{type:'text/csv;charset=utf-8;'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  // build filename as: RPT01-INV-DSCT / dd/mm/aa
  try {
    const _now = new Date();
    const _dd = String(_now.getDate()).padStart(2, '0');
    const _mm = String(_now.getMonth() + 1).padStart(2, '0');
    const _yy = String(_now.getFullYear()).slice(-2);
    a.download = `RPT01-INV-DSCT / ${_dd}/${_mm}/${_yy}.csv`;
  } catch (e) {
    a.download = 'RPT01-INV-DSCT.csv';
  }
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

/* Render the list of captured items (records that have systemExist defined) as a table with columns.
   Adds an "Acciones" column with a lupa (view counts) button, and makes Código clickable to add extra units. */
function renderCapturedList(){
  const container = document.getElementById('capturedList');
  const tbodyCaptured = document.getElementById('capturedItemsBody');
  if(!container || !tbodyCaptured) return;

  // toggle a class on the container so CSS can style reception-mode rows/columns
  container.classList.toggle('reception-mode', receptionMode);

  // In reception mode we render a simplified table: Código | Descripción | Unidades | Observaciones
  if(receptionMode){
    // In reception mode we hide the first row (aggregated "all scanned" entry) and show the rest.
    const capturedRaw = records.filter(r => r && (typeof r.physicalExist !== 'undefined' || r._scanned === true));
    // remove the first element (aggregated row) from display
    const captured = (capturedRaw.length > 1) ? capturedRaw.slice(1) : [];

    tbodyCaptured.innerHTML = '';
    if(captured.length === 0){
      container.style.display = 'none';
      return;
    }
    container.style.display = 'block';
    // build header row appropriate for reception — update the table head to match simple view
    const thead = container.querySelector('thead');
    if(thead){
      thead.innerHTML = `<tr>
        <th style="text-align:left;padding:8px;border-bottom:1px solid rgba(0,0,0,0.06)">Código</th>
        <th style="text-align:left;padding:8px;border-bottom:1px solid rgba(0,0,0,0.06)">Descripción</th>
        <th style="text-align:left;padding:8px;border-bottom:1px solid rgba(0,0,0,0.06)">Unidades</th>
        <th style="text-align:left;padding:8px;border-bottom:1px solid rgba(0,0,0,0.06)">Observaciones</th>
      </tr>`;
    }
    const frag = document.createDocumentFragment();
    captured.forEach((r, idx)=>{
      const tr = document.createElement('tr');

      const tdCode = document.createElement('td');
      tdCode.style.padding = '8px';
      tdCode.style.fontWeight = '700';
      tdCode.textContent = r.code || '';

      const tdDesc = document.createElement('td');
      tdDesc.style.padding = '8px';
      tdDesc.textContent = r.desc || '';
      // make description clickable in reception mode: attach code dataset so delegated handlers open existencia modal
      tdDesc.dataset.code = r.code || '';
      tdDesc.style.cursor = 'pointer';
      tdDesc.title = 'Hacer click para agregar unidades (abrir calculadora disponible)';

      const tdUnits = document.createElement('td');
      tdUnits.style.padding = '8px';
      // shift units slightly to the left for better visual grouping in reception mode
      tdUnits.style.textAlign = 'left';
      tdUnits.style.paddingLeft = '12px';
      // show '-' for scanned-only items (do not default to 1)
      const unitsVal = (typeof r.physicalExist !== 'undefined' && r.physicalExist !== '') ? Utils.formatNumber(r.physicalExist) : '-';
      tdUnits.textContent = unitsVal;

      const tdObs = document.createElement('td');
      tdObs.style.padding = '8px';
      tdObs.textContent = r.observations || r.note || '';

      tr.appendChild(tdCode);
      tr.appendChild(tdDesc);
      tr.appendChild(tdUnits);
      tr.appendChild(tdObs);

      frag.appendChild(tr);
    });
    tbodyCaptured.appendChild(frag);
    return;
  }

  // fallback: original detailed captured list view (unchanged)
  // Show as captured any record that has a saved systemExist OR has been scanned (_scanned)
  // OR has a physicalExist value (useful for reception flow) — this ensures items appear even without a prior count.
  const captured = records.filter(r => {
    if(!r) return false;
    const hasSystem = (typeof r.systemExist !== 'undefined' && !isNaN(Number(r.systemExist)));
    const hasPhysical = (typeof r.physicalExist !== 'undefined' && r.physicalExist !== '' && !isNaN(Number(r.physicalExist)));
    const wasScanned = !!r._scanned;
    return hasSystem || hasPhysical || wasScanned;
  });
  tbodyCaptured.innerHTML = '';
  if(captured.length === 0){
    container.style.display = 'none';
    return;
  }
  container.style.display = 'block';
  const frag = document.createDocumentFragment();
  captured.forEach(r=>{
    // ensure each record has a simple counts history array
    if(!Array.isArray(r.counts)) r.counts = [];

    const tr = document.createElement('tr');

    // Código (clickable to add more units)
    const tdCode = document.createElement('td');
    tdCode.style.padding = '8px';
    tdCode.style.fontWeight = '700';
    tdCode.style.cursor = 'pointer';
    tdCode.title = 'Hacer click para agregar unidades (se suman al físico)';
    tdCode.textContent = r.code;
    // attach dataset code so click handler can identify record
    tdCode.dataset.code = r.code;

    const tdDesc = document.createElement('td');
    tdDesc.style.padding = '8px';
    tdDesc.textContent = r.desc;

    const tdSys = document.createElement('td');
    tdSys.style.padding = '8px';
    tdSys.style.textAlign = 'right';
    tdSys.textContent = (typeof r.systemExist !== 'undefined' && r.systemExist !== '') ? Utils.formatNumber(r.systemExist) : '-';

    // actions column: magnifier (lupa) to open counts modal
    const tdActions = document.createElement('td');
    tdActions.style.padding = '6px';
    tdActions.style.textAlign = 'center';

    // "Agregar" button: opens existencia directly at physical step to add physical counts
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.title = 'Agregar unidades';
    addBtn.textContent = 'Agregar';
    addBtn.style.marginRight = '8px';
    addBtn.style.padding = '6px 8px';
    addBtn.style.borderRadius = '6px';
    addBtn.style.border = '1px solid rgba(0,0,0,0.08)';
    addBtn.style.background = '#fff';
    addBtn.style.cursor = 'pointer';
    addBtn.dataset.code = r.code;
    addBtn.dataset.action = 'add';
    tdActions.appendChild(addBtn);

    // "Agrupar" button: toggle grouping of this code into a pallet
    const groupBtn = document.createElement('button');
    groupBtn.type = 'button';
    groupBtn.title = 'Agrupar en pallet';
    groupBtn.textContent = (r._grouped) ? 'Desagrupar' : 'Agrupar';
    groupBtn.style.marginRight = '8px';
    groupBtn.style.padding = '6px 8px';
    groupBtn.style.borderRadius = '6px';
    groupBtn.style.border = '1px solid rgba(0,0,0,0.08)';
    groupBtn.style.background = r._grouped ? '#e8f6ff' : '#fff';
    groupBtn.style.cursor = 'pointer';
    groupBtn.dataset.code = r.code;
    groupBtn.dataset.action = 'group';
    tdActions.appendChild(groupBtn);

    // "Reporte" button: open label/info modal to capture producto, lote, fecha y ubicación
    const reportBtn = document.createElement('button');
    reportBtn.type = 'button';
    reportBtn.title = 'Reporte / Agregar fecha y ubicación';
    reportBtn.textContent = 'Reporte';
    reportBtn.style.marginRight = '8px';
    reportBtn.style.padding = '6px 8px';
    reportBtn.style.borderRadius = '6px';
    reportBtn.style.border = '1px solid rgba(0,0,0,0.08)';
    reportBtn.style.background = '#fff';
    reportBtn.style.cursor = 'pointer';
    reportBtn.dataset.code = r.code;
    reportBtn.dataset.action = 'report';
    tdActions.appendChild(reportBtn);





    tr.appendChild(tdCode);
    tr.appendChild(tdDesc);
    tr.appendChild(tdSys);
    tr.appendChild(tdActions);

    frag.appendChild(tr);
  });
  tbodyCaptured.appendChild(frag);
}

/* Click handler for the captured list: Código cell adds units, lupa button shows counts modal
   NOTE: add a dedicated delegated listener on the captured tbody to reliably catch "Agregar"
   clicks even when other document-level handlers or propagation quirks are present. */
(function(){
  // primary delegated listener on the captured items body for predictable handling
  const capBody = document.getElementById('capturedItemsBody');
  if(capBody){

    // helper: open tarima/pallet selection modal for a record
    function openTarimaModal(rec){
      try{
        let tarimaModal = document.getElementById('tarimaSelectModal');
        if(!tarimaModal){
          tarimaModal = document.createElement('div');
          tarimaModal.id = 'tarimaSelectModal';
          tarimaModal.style.position = 'fixed';
          tarimaModal.style.inset = '0';
          tarimaModal.style.display = 'flex';
          tarimaModal.style.alignItems = 'center';
          tarimaModal.style.justifyContent = 'center';
          tarimaModal.style.background = 'linear-gradient(rgba(0,0,0,0.45), rgba(0,0,0,0.45))';
          tarimaModal.style.zIndex = 3000;
          tarimaModal.innerHTML = `
            <div style="background:#fff;border-radius:10px;padding:14px;min-width:260px;max-width:92%;box-shadow:0 10px 30px rgba(0,0,0,0.2);">
              <div style="font-weight:800;margin-bottom:8px;">Seleccionar Tarima</div>
              <div id="tarimaOptions" style="display:flex;flex-direction:column;gap:8px;margin-bottom:10px;"></div>
              <div style="display:flex;justify-content:flex-end;gap:8px;">
                <button id="tarimaCancel" style="padding:8px 10px;border-radius:8px;border:1px solid #ddd;background:#fff;cursor:pointer;">Cancelar</button>
              </div>
            </div>`;
          document.body.appendChild(tarimaModal);
        }

        const optsWrap = tarimaModal.querySelector('#tarimaOptions');
        if(optsWrap){
          optsWrap.innerHTML = '';
          for(let i=1;i<=7;i++){
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = `Tarima ${i}`;
            b.style.padding = '10px';
            b.style.borderRadius = '8px';
            b.style.border = '1px solid rgba(0,0,0,0.08)';
            b.style.background = '#fff';
            b.style.cursor = 'pointer';
            b.dataset.tarima = String(i);
            optsWrap.appendChild(b);
          }
        }

        tarimaModal.style.display = 'flex';
        tarimaModal.dataset.code = rec.code || '';

        const onOptionClick = (ev)=>{
          const btnOpt = ev.target.closest('button[data-tarima]');
          if(!btnOpt) return;
          ev.preventDefault();
          const tnum = btnOpt.dataset.tarima;
          const code = tarimaModal.dataset.code;
          if(!code) return;
          const r = records.find(x=>x.code === code);
          if(!r) return;

          const willGroup = !r._grouped;
          r._grouped = willGroup;
          if(willGroup){
            r._tarima = `Tarima ${tnum}`;
            togglePalletMembership(r.code, true);
          } else {
            r._tarima = '';
            togglePalletMembership(r.code, false);
          }

          try{
            const btns = document.querySelectorAll('#capturedItemsBody button[data-action="group"][data-code="'+r.code+'"]');
            btns.forEach(b=>{
              b.textContent = r._grouped ? 'Desagrupar' : 'Agrupar';
              b.style.background = r._grouped ? '#e8f6ff' : '#fff';
            });
          }catch(e){}

          tarimaModal.style.display = 'none';
          optsWrap.removeEventListener('click', onOptionClick);
          const cancel = document.getElementById('tarimaCancel');
          if(cancel) cancel.removeEventListener('click', onCancel);
        };

        const onCancel = (ev)=>{
          ev && ev.preventDefault();
          tarimaModal.style.display = 'none';
          optsWrap.removeEventListener('click', onOptionClick);
          const cancel = document.getElementById('tarimaCancel');
          if(cancel) cancel.removeEventListener('click', onCancel);
        };

        optsWrap.addEventListener('click', onOptionClick);
        const cancelBtn = document.getElementById('tarimaCancel');
        if(cancelBtn) cancelBtn.addEventListener('click', onCancel);

      }catch(e){
        try{
          rec._grouped = !rec._grouped;
          const btns = document.querySelectorAll('#capturedItemsBody button[data-action="group"][data-code="'+rec.code+'"]');
          btns.forEach(b=>{
            b.textContent = rec._grouped ? 'Desagrupar' : 'Agrupar';
            b.style.background = rec._grouped ? '#e8f6ff' : '#fff';
          });
          togglePalletMembership(rec.code, rec._grouped);
        }catch(_){}
      }
    }

    capBody.addEventListener('click', (ev)=>{
      const btn = ev.target.closest('button[data-action]');
      if(btn){
        ev.stopPropagation();
        const code = btn.dataset.code;
        const rec = records.find(r=>r.code === code);
        if(!rec) return;
        const action = btn.dataset.action;
        if(action === 'addPlus'){
          openExistModal(rec, 2, false);
          setTimeout(()=>{
            const phys = document.getElementById('existPhysical');
            if(phys) phys.value = '1';
            if(phys) phys.focus();
          }, 80);
          return;
        }
        if(action === 'add'){
          openExistModal(rec, 2, true);
          return;
        }
        if(action === 'group'){
          // open tarima selection modal for this record
          openTarimaModal(rec);
          return;
        }
        if(action === 'report'){
          // open label info modal for this record (capture producto, lote, fecha, ubicación)
          try{
            if(typeof window.openLabelInfoModalFor === 'function'){
              window.openLabelInfoModalFor(rec.code);
            } else if(typeof window.openLabelInfoModal === 'function'){
              window.openLabelInfoModal(rec.code);
            }
          }catch(e){
            console.warn('No se pudo abrir modal de reporte', e);
          }
          return;
        }

      }

      const codeCell = ev.target.closest('td[data-code]');
      if(codeCell && codeCell.closest('#capturedItemsBody')){
        ev.stopPropagation();
        const code = codeCell.dataset.code;
        const rec = records.find(r=>r.code === code);
        if(!rec) return;
        openExistModal(rec, 2);
        return;
      }
    }, {capture:false});

    // new: double-click on a captured row to prompt deletion of that record (or last count in reception mode)
    capBody.addEventListener('dblclick', (ev)=>{
      // find the closest TR inside capturedItemsBody
      const tr = ev.target.closest('tr');
      if(!tr || !tr.closest('#capturedItemsBody')) return;
      // try to get code from any td[data-code] or from first cell text (fallback)
      const codeTd = tr.querySelector('td[data-code]') || tr.querySelector('td');
      const code = codeTd ? (codeTd.dataset && codeTd.dataset.code ? codeTd.dataset.code : codeTd.textContent.trim()) : null;
      if(!code) return;

      // find the record
      const recIdx = records.findIndex(r=>r && r.code === code);
      if(recIdx === -1) return;
      const rec = records[recIdx];

      // If we're in receptionMode, offer to delete the last count entry instead of the whole record
      if(receptionMode){
        const lastCount = Array.isArray(rec.counts) && rec.counts.length ? rec.counts[rec.counts.length - 1] : null;
        if(lastCount){
          const okCount = confirm(`¿Eliminar el último registro de conteo para ${code}?\n\nFecha: ${new Date(lastCount.date).toLocaleString()}\nCantidad: ${lastCount.qty ?? ''}\nEstatus: ${lastCount.status ?? ''}`);
          if(!okCount) return;
          // remove last count entry
          rec.counts.pop();
          // if removing the last count empties registration, clear registration metadata if desired
          if(!rec.counts.length){
            rec._registeredAt = null;
            // also clear physicalExist if it was derived only from that count
            // keep systemExist intact
            rec.physicalExist = '';
          } else {
            // recalculate physicalExist if counts remain (sum of fisico/adicional qtys)
            try{
              const totalPhys = rec.counts.reduce((s, e) => s + (Number(e.qty) || 0), 0);
              rec.physicalExist = totalPhys;
            }catch(e){}
          }
          try{ renderCapturedList(); applyFilters(); }catch(e){}
          return;
        }
        // if no count entries exist, fall through to ask for deleting the whole record
      }

      // confirm with user for deleting the entire record
      const ok = confirm(`¿Eliminar registro ${code} de la lista de capturados?`);
      if(!ok) return;
      // remove the record from records array (match by code)
      records.splice(recIdx,1);
      // re-render views and filters
      try{ applyFilters(); renderCapturedList(); }catch(e){}
    }, {capture:false});
  }

  // keep a document-level fallback listener (preserves existing behavior for other UI areas)
  document.addEventListener('click', (e)=>{
    // clicking Código cell in captured list: open existencia modal at step 2 (physical) — do not use prompt
    const codeCell = e.target.closest('#capturedItemsBody td[data-code]');
    if(codeCell){
      e.stopPropagation();
      const code = codeCell.dataset.code;
      const rec = records.find(r=>r.code === code);
      if(!rec) return;
      // open the existencia modal directly at step 2 so the physical section is available
      openExistModal(rec, 2);
      return;
    }

    // action buttons in captured list: handle lupa (counts) and kardex explicitly using data-action
    const actionBtn = e.target.closest('#capturedItemsBody button[data-action]');
    if(actionBtn){
      e.stopPropagation();
      const code = actionBtn.dataset.code;
      const rec = records.find(r=>r.code === code);
      if(!rec) return;
      const action = actionBtn.dataset.action;
      if(action === 'add'){
        // open existencia modal directly at physical input for this record and clear the physical input so user adds additional units
        openExistModal(rec, 2, true);
        return;
      }
      if(action === 'group'){
        // open a Tarima selection modal (Tarima 1..7) before toggling grouping membership
        try{
          let tarimaModal = document.getElementById('tarimaSelectModal');
          if(!tarimaModal){
            tarimaModal = document.createElement('div');
            tarimaModal.id = 'tarimaSelectModal';
            tarimaModal.style.position = 'fixed';
            tarimaModal.style.inset = '0';
            tarimaModal.style.display = 'flex';
            tarimaModal.style.alignItems = 'center';
            tarimaModal.style.justifyContent = 'center';
            tarimaModal.style.background = 'linear-gradient(rgba(0,0,0,0.45), rgba(0,0,0,0.45))';
            tarimaModal.style.zIndex = 3000;
            tarimaModal.innerHTML = `
              <div style="background:#fff;border-radius:10px;padding:14px;min-width:260px;max-width:92%;box-shadow:0 10px 30px rgba(0,0,0,0.2);">
                <div style="font-weight:800;margin-bottom:8px;">Seleccionar Tarima</div>
                <div id="tarimaOptions" style="display:flex;flex-direction:column;gap:8px;margin-bottom:10px;"></div>
                <div style="display:flex;justify-content:flex-end;gap:8px;">
                  <button id="tarimaCancel" style="padding:8px 10px;border-radius:8px;border:1px solid #ddd;background:#fff;cursor:pointer;">Cancelar</button>
                </div>
              </div>`;
            document.body.appendChild(tarimaModal);
          }

          // populate options (only once per open to ensure up-to-date)
          const optsWrap = tarimaModal.querySelector('#tarimaOptions');
          if(optsWrap){
            optsWrap.innerHTML = '';
            for(let i=1;i<=7;i++){
              const b = document.createElement('button');
              b.type = 'button';
              b.textContent = `Tarima ${i}`;
              b.style.padding = '10px';
              b.style.borderRadius = '8px';
              b.style.border = '1px solid rgba(0,0,0,0.08)';
              b.style.background = '#fff';
              b.style.cursor = 'pointer';
              b.dataset.tarima = String(i);
              optsWrap.appendChild(b);
            }
          }

          // show modal and store record code for handlers
          tarimaModal.style.display = 'flex';
          tarimaModal.dataset.code = rec.code || '';

          // handlers: click on an option adds/removes grouping and records chosen tarima on the record
          const onOptionClick = (ev)=>{
            const btnOpt = ev.target.closest('button[data-tarima]');
            if(!btnOpt) return;
            ev.preventDefault();
            const tnum = btnOpt.dataset.tarima;
            const code = tarimaModal.dataset.code;
            if(!code) return;
            const r = records.find(x=>x.code === code);
            if(!r) return;

            // toggle grouped state: if already grouped, ungroup; otherwise group and store tarima
            const willGroup = !r._grouped;
            r._grouped = willGroup;
            if(willGroup){
              r._tarima = `Tarima ${tnum}`;
              togglePalletMembership(r.code, true);
            } else {
              // remove tarima info and from set
              r._tarima = '';
              togglePalletMembership(r.code, false);
            }

            // update related buttons in UI
            try{
              const btns = document.querySelectorAll('#capturedItemsBody button[data-action="group"][data-code="'+r.code+'"]');
              btns.forEach(b=>{
                b.textContent = r._grouped ? 'Desagrupar' : 'Agrupar';
                b.style.background = r._grouped ? '#e8f6ff' : '#fff';
              });
            }catch(e){}

            // close modal and cleanup
            tarimaModal.style.display = 'none';
            optsWrap.removeEventListener('click', onOptionClick);
            const cancel = document.getElementById('tarimaCancel');
            if(cancel) cancel.removeEventListener('click', onCancel);
          };

          const onCancel = (ev)=>{
            ev && ev.preventDefault();
            tarimaModal.style.display = 'none';
            optsWrap.removeEventListener('click', onOptionClick);
            const cancel = document.getElementById('tarimaCancel');
            if(cancel) cancel.removeEventListener('click', onCancel);
          };

          optsWrap.addEventListener('click', onOptionClick);
          const cancelBtn = document.getElementById('tarimaCancel');
          if(cancelBtn) cancelBtn.addEventListener('click', onCancel);

        }catch(e){
          // fallback: if anything fails, toggle grouping directly
          try{
            rec._grouped = !rec._grouped;
            const btns = document.querySelectorAll('#capturedItemsBody button[data-action="group"][data-code="'+rec.code+'"]');
            btns.forEach(b=>{
              b.textContent = rec._grouped ? 'Desagrupar' : 'Agrupar';
              b.style.background = rec._grouped ? '#e8f6ff' : '#fff';
            });
            togglePalletMembership(rec.code, rec._grouped);
          }catch(_){} 
        }
        return;
      }
      if(action === 'lupa'){
        openCountsModal(rec);
        return;
      }

      if(action === 'kardex'){
        openKardexModal(rec);
        return;
      }
    }
  });
})();

/* Counts modal utilities */
const countsModal = document.getElementById('countsModal');
const countsBody = document.getElementById('countsBody');
const countsTitle = document.getElementById('countsTitle');
const countsClose = document.getElementById('countsClose');
// export button for counts modal
const countsExportBtn = document.getElementById('countsExport');

function openCountsModal(record){
  if(!countsModal) return;
  // expose current record code on modal dataset for delegated handlers
  countsModal.dataset.code = record.code || '';
  countsTitle.textContent = `Historial: ${record.code} — ${record.desc}`;
  countsBody.innerHTML = '';
  const entries = Array.isArray(record.counts) ? record.counts.slice().reverse() : [];
  if(entries.length === 0){
    countsBody.innerHTML = `<tr><td colspan="5" style="padding:8px">No hay registros de conteo</td></tr>`;
    countsModal.style.display = 'flex';
    return;
  }

  const frag = document.createDocumentFragment();
  // use reversed entries but remember original index by mapping to their position in record.counts
  // create an index map so clicking the status button can update the right entry
  entries.forEach((ent, idx)=>{
    const tr = document.createElement('tr');
    tr.dataset.idx = idx; // index within reversed array (0 = newest)
    const tdDate = document.createElement('td'); tdDate.style.padding='8px'; tdDate.textContent = new Date(ent.date).toLocaleString();
    const tdType = document.createElement('td'); tdType.style.padding='8px'; tdType.textContent = ent.type || '';
    const tdQty = document.createElement('td'); tdQty.style.padding='8px'; tdQty.style.textAlign='right'; tdQty.textContent = (typeof ent.qty !== 'undefined') ? Utils.formatNumber(ent.qty) : '';
    const tdNote = document.createElement('td'); tdNote.style.padding='8px'; tdNote.textContent = ent.note || '';

    // Caducidad column: show expiry date if present
    const tdExpiry = document.createElement('td');
    tdExpiry.style.padding = '8px';
    tdExpiry.style.textAlign = 'left';
    tdExpiry.style.color = '#333';
    tdExpiry.textContent = '';
    if(ent.expiryDate){
      try{
        const d = new Date(ent.expiryDate);
        // if valid date
        if(!isNaN(d.getTime())){
          tdExpiry.textContent = d.toLocaleDateString();
        } else {
          tdExpiry.textContent = ent.expiryDate;
        }
      }catch(e){
        tdExpiry.textContent = ent.expiryDate;
      }
    }

    // Estatus column: show current status or a button to set it
    const tdStatus = document.createElement('td');
    tdStatus.style.padding = '8px';
    tdStatus.style.textAlign = 'center';

    const statusText = ent.status || '';
    const statusBtn = document.createElement('button');
    statusBtn.type = 'button';
    statusBtn.className = 'status-btn';
    statusBtn.dataset.idx = idx; // refer to reversed index
    statusBtn.style.padding = '6px 8px';
    statusBtn.style.borderRadius = '6px';
    statusBtn.style.border = '1px solid rgba(0,0,0,0.08)';
    statusBtn.style.background = '#fff';
    statusBtn.style.cursor = 'pointer';
    statusBtn.textContent = statusText ? statusText : 'Estatus';
    statusBtn.title = 'Asignar estatus';
    tdStatus.appendChild(statusBtn);

    // If this count entry has a saved photo, add a "Ver" button to view it in a full-screen viewer.
    if(ent._photoBlob || ent._photoBlobUrl){
      const viewBtn = document.createElement('button');
      viewBtn.type = 'button';
      viewBtn.style.marginLeft = '6px';
      viewBtn.style.padding = '6px 8px';
      viewBtn.style.borderRadius = '6px';
      viewBtn.style.border = '1px solid rgba(0,0,0,0.08)';
      viewBtn.style.background = '#fff';
      viewBtn.style.cursor = 'pointer';
      viewBtn.textContent = 'Ver';
      viewBtn.title = 'Ver evidencia (imagen)';
      // store data for click handler: we will pass record code and reversed-index (so viewer can resolve to original entry)
      viewBtn.dataset.idx = idx;
      tdStatus.appendChild(viewBtn);
    }
    // show branch if present on the entry for clarity in counts list
    if(ent.branch){
      const br = document.createElement('div');
      br.style.fontSize = '11px';
      br.style.color = '#666';
      br.style.marginTop = '6px';
      br.textContent = `Sucursal: ${ent.branch}`;
      tdStatus.appendChild(br);
    }

    tr.appendChild(tdDate);
    tr.appendChild(tdType);
    tr.appendChild(tdQty);
    tr.appendChild(tdNote);
    tr.appendChild(tdExpiry);
    tr.appendChild(tdStatus);
    frag.appendChild(tr);
  });

  countsBody.appendChild(frag);
  countsModal.style.display = 'flex';
}

/* If user clicks a counts row of type "fisico", open the existencia modal at physical step cleared to 0
   Delegated click on countsBody to detect row clicks (not only the Estatus button). */
countsBody.addEventListener('click', (ev) => {
  const tr = ev.target.closest('tr');
  if(!tr) return;
  // ensure this is a row inside the countsBody that has the structure we created
  // the "Tipo" cell is the second cell (index 1)
  const tipoCell = tr.children[1];
  if(!tipoCell) return;
  const tipoText = String(tipoCell.textContent || '').trim().toLowerCase();
  if(tipoText === 'fisico'){
    // resolve the record from the modal dataset code and open existencia modal at step 2 with clearPhysical=true
    const code = countsModal.dataset.code;
    if(!code) return;
    const rec = records.find(r => r.code === code);
    if(!rec) return;
    // open existencia in physical step and clear the physical input so user can add from zero
    openExistModal(rec, 2, true);
  }
});

 // export CSV for the currently opened counts modal (uses countsModal.dataset.code)
if(countsExportBtn){
  countsExportBtn.addEventListener('click', ()=>{
    const code = countsModal.dataset.code;
    if(!code) return;
    const rec = records.find(r=>r.code === code);
    if(!rec) return;
    const entries = Array.isArray(rec.counts) ? rec.counts : [];
    const headers = ['Fecha','Tipo','Cantidad','Nota','Caducidad','Estatus'];
    const rows = [headers];
    entries.forEach(ent=>{
      const fecha = ent.date ? new Date(ent.date).toLocaleString() : '';
      const tipo = ent.type || '';
      const qty = (typeof ent.qty !== 'undefined' && ent.qty !== '') ? Utils.formatNumber(ent.qty) : '';
      const nota = ent.note || '';
      const cad = ent.expiryDate || '';
      const est = ent.status || '';
      rows.push([fecha,tipo,qty,nota,cad,est]);
    });
    const csv = rows.map(r=>r.map(cell=>{
      const c = String(cell ?? '');
      if(c.includes(',')||c.includes('"')||c.includes('\n')) return `"${c.replace(/"/g,'""')}"`;
      return c;
    }).join(',')).join('\n');
    const blob = new Blob([csv],{type:'text/csv;charset=utf-8;'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `historial_${code}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  });
}

// add "Pendiente de facturar" / "Pendiente de entregar" buttons to the counts (lupa) modal
const countsPendFactBtn = document.getElementById('countsPendFact');
const countsPendEntBtn = document.getElementById('countsPendEnt');

function _countsAddStatus(code, statusText){
  if(!code) return;
  const rec = records.find(r=>r.code === code);
  if(!rec) return;
  if(!Array.isArray(rec.counts)) rec.counts = [];
  const entry = {
    date: new Date().toISOString(),
    type: 'estatus',
    qty: '',
    note: statusText,
    status: statusText
  };
  rec.counts.push(entry);
  if(!rec._registeredAt) rec._registeredAt = new Date().toISOString();
  // refresh the counts modal to show the new entry and update captured list
  try{ renderCapturedList(); }catch(e){/*ignore*/ }
  openCountsModal(rec);
}

if(countsPendFactBtn){
  countsPendFactBtn.addEventListener('click', ()=>{
    const code = countsModal.dataset.code || '';
    _countsAddStatus(code, 'Pendiente de facturar');
  });
}
if(countsPendEntBtn){
  countsPendEntBtn.addEventListener('click', ()=>{
    const code = countsModal.dataset.code || '';
    _countsAddStatus(code, 'Pendiente de entregar');
  });
}

// Delegated handler for the Estatus button: shows a small menu with options and persists choice to the underlying count entry
(function(){
  // create a floating menu element (singleton)
  let statusMenu = document.getElementById('statusMenu');
  if(!statusMenu){
    statusMenu = document.createElement('div');
    statusMenu.id = 'statusMenu';
    statusMenu.style.position = 'fixed';
    statusMenu.style.zIndex = 1300;
    statusMenu.style.background = '#fff';
    statusMenu.style.border = '1px solid rgba(0,0,0,0.08)';
    statusMenu.style.borderRadius = '6px';
    statusMenu.style.boxShadow = '0 6px 20px rgba(0,0,0,0.12)';
    statusMenu.style.padding = '6px';
    statusMenu.style.display = 'none';
    statusMenu.style.minWidth = '160px';
    // main options include Mal Estado (will open submenu) and Caducado (will open date modal)
    statusMenu.innerHTML = `
      <div id="statusMain" style="display:flex;flex-direction:column;gap:6px;">
        <button data-status="Mal Estado" id="btnMalEstado" style="padding:8px;border-radius:6px;border:0;background:#f8f8f8;cursor:pointer;text-align:left;">Mal Estado ▶</button>
        <button data-status="Sucursal" id="btnSucursal" style="padding:8px;border-radius:6px;border:0;background:#f8f8f8;cursor:pointer;text-align:left;">Sucursal</button>
      </div>
      <div id="statusSub" style="display:none;flex-direction:column;gap:6px;margin-top:4px;">
        <button data-sub="Roto" style="padding:8px;border-radius:6px;border:0;background:#fff;cursor:pointer;text-align:left;">Roto</button>
        <button data-sub="Reiniciar" style="padding:8px;border-radius:6px;border:0;background:#fff;cursor:pointer;text-align:left;">Reiniciar</button>
        <button id="subBack" style="padding:8px;border-radius:6px;border:0;background:#f3f3f3;cursor:pointer;text-align:left;">← Volver</button>
      </div>`;
    document.body.appendChild(statusMenu);
  }

  // create a small date modal for Caducado input (singleton)
  let expiryModal = document.getElementById('expiryModal');
  if(!expiryModal){
    expiryModal = document.createElement('div');
    expiryModal.id = 'expiryModal';
    expiryModal.style.position = 'fixed';
    expiryModal.style.inset = '0';
    expiryModal.style.display = 'none';
    expiryModal.style.alignItems = 'center';
    expiryModal.style.justifyContent = 'center';
    expiryModal.style.background = 'linear-gradient(rgba(0,0,0,0.35), rgba(0,0,0,0.35))';
    expiryModal.style.zIndex = 1350;
    expiryModal.innerHTML = `
      <div style="background:#fff;border-radius:8px;padding:12px;min-width:280px;box-shadow:0 8px 30px rgba(0,0,0,0.15);">
        <div style="font-weight:700;margin-bottom:8px;">Fecha de Caducidad</div>
        <input id="expiryDateInput" type="date" style="width:100%;padding:8px;border:1px solid rgba(0,0,0,0.06);border-radius:6px;margin-bottom:8px;" />
        <div style="display:flex;gap:8px;justify-content:flex-end;">
          <button id="expiryCancel" style="padding:8px;border-radius:6px;border:1px solid #ddd;background:#fff;cursor:pointer;">Cancelar</button>
          <button id="expirySave" style="padding:8px;border-radius:6px;border:0;background:var(--accent);color:#fff;cursor:pointer;">Guardar</button>
        </div>
      </div>`;
    document.body.appendChild(expiryModal);
  }

  // when a status button inside countsBody is clicked, show menu positioned near the button
  countsBody.addEventListener('click', (ev)=>{
    const btn = ev.target.closest('.status-btn');
    if(!btn) return;
    ev.stopPropagation();
    const rect = btn.getBoundingClientRect();
    // position menu below the button where there's space
    const top = Math.min(window.innerHeight - 10 - 120, rect.bottom + 6);
    const left = Math.min(window.innerWidth - 200, rect.left);
    statusMenu.style.top = `${top}px`;
    statusMenu.style.left = `${left}px`;
    statusMenu.style.display = 'block';
    statusMenu.dataset.targetIdx = btn.dataset.idx;
    // store reference to which record is active (from modal dataset.code)
    statusMenu.dataset.code = countsModal.dataset.code || '';
    // ensure main view displayed by default
    const main = statusMenu.querySelector('#statusMain');
    const sub = statusMenu.querySelector('#statusSub');
    if(main) main.style.display = 'flex';
    if(sub) sub.style.display = 'none';
  });

  // handle clicks inside statusMenu for main options, submenu options and back
  statusMenu.addEventListener('click', (ev)=>{
    ev.stopPropagation();
    // if clicked on "Mal Estado" show submenu
    const malBtn = ev.target.closest('#btnMalEstado');
    if(malBtn){
      const main = statusMenu.querySelector('#statusMain');
      const sub = statusMenu.querySelector('#statusSub');
      if(main) main.style.display = 'none';
      if(sub) sub.style.display = 'flex';
      return;
    }

    // if clicked on a submenu option (Roto / Merma), apply that as status
    const subOpt = ev.target.closest('button[data-sub]');
    if(subOpt){
      const chosen = subOpt.getAttribute('data-sub');
      const targetIdx = Number(statusMenu.dataset.targetIdx);
      const code = statusMenu.dataset.code;
      if(!code){ statusMenu.style.display = 'none'; return; }
      const rec = records.find(r=>r.code === code);
      if(!rec || !Array.isArray(rec.counts)){ statusMenu.style.display = 'none'; return; }
      const originalIdx = rec.counts.length - 1 - targetIdx;
      if(originalIdx < 0 || originalIdx >= rec.counts.length){ statusMenu.style.display = 'none'; return; }
      // store more detailed status like "Mal Estado: Roto"
      rec.counts[originalIdx].status = `Mal Estado: ${chosen}`;
      openCountsModal(rec);
      statusMenu.style.display = 'none';
      return;
    }

    // "Volver" button in submenu
    const back = ev.target.closest('#subBack');
    if(back){
      const main = statusMenu.querySelector('#statusMain');
      const sub = statusMenu.querySelector('#statusSub');
      if(main) main.style.display = 'flex';
      if(sub) sub.style.display = 'none';
      return;
    }

    // Sucursal chosen: open expiry modal to collect date and branch
    const sucBtn = ev.target.closest('#btnSucursal');
    if(sucBtn){
      // hide statusMenu and show expiryModal; expiryModal will apply status on save
      statusMenu.style.display = 'none';
      expiryModal.style.display = 'flex';
      // prefill if the entry already has an expiry saved or branch stored
      const targetIdx = Number(statusMenu.dataset.targetIdx);
      const code = statusMenu.dataset.code;
      let prefill = '';
      let preBranch = '';
      if(code){
        const rec = records.find(r=>r.code === code);
        if(rec && Array.isArray(rec.counts)){
          const originalIdx = rec.counts.length - 1 - targetIdx;
          if(originalIdx >=0 && originalIdx < rec.counts.length){
            prefill = rec.counts[originalIdx].expiryDate || '';
            preBranch = rec.counts[originalIdx].branch || '';
          }
        }
      }
      const dateInput = document.getElementById('expiryDateInput');
      const sucSel = document.getElementById('sucursalSelect');
      if(dateInput){
        dateInput.value = prefill;
        dateInput.focus();
      }
      if(sucSel){
        sucSel.value = preBranch || '';
      }
      return;
    }
  });

  // expiry modal controls
  document.getElementById('expiryCancel').addEventListener('click', ()=>{
    expiryModal.style.display = 'none';
  });
  document.getElementById('expirySave').addEventListener('click', ()=>{
    const dateInput = document.getElementById('expiryDateInput');
    const dateVal = dateInput ? dateInput.value : '';
    // map to record/count and save status + expiryDate
    const targetIdx = Number(statusMenu.dataset.targetIdx);
    const code = statusMenu.dataset.code;
    if(!code){ expiryModal.style.display = 'none'; return; }
    const rec = records.find(r=>r.code === code);
    if(!rec || !Array.isArray(rec)){ expiryModal.style.display = 'none'; return; }
    const originalIdx = rec.counts.length - 1 - targetIdx;
    if(originalIdx < 0 || originalIdx >= rec.counts.length){ expiryModal.style.display = 'none'; return; }
    // set status and expiry date and branch for Sucursal
    rec.counts[originalIdx].status = 'Sucursal';
    if(dateVal) rec.counts[originalIdx].expiryDate = dateVal;
    // if a branch selection exists inside the expiry modal save it too
    const sucSel = document.getElementById('sucursalSelect');
    if(sucSel && sucSel.value) rec.counts[originalIdx].branch = sucSel.value;
    // refresh modal to show updated values
    openCountsModal(rec);
    expiryModal.style.display = 'none';
  });

  // Create a lightweight image viewer modal (singleton) for "Ver" actions in counts/kardex
  let imageViewer = document.getElementById('imageViewer');
  if(!imageViewer){
    imageViewer = document.createElement('div');
    imageViewer.id = 'imageViewer';
    imageViewer.style.position = 'fixed';
    imageViewer.style.inset = '0';
    imageViewer.style.display = 'none';
    imageViewer.style.alignItems = 'center';
    imageViewer.style.justifyContent = 'center';
    imageViewer.style.background = 'linear-gradient(rgba(0,0,0,0.8), rgba(0,0,0,0.8))';
    imageViewer.style.zIndex = 2500;
    imageViewer.innerHTML = `
      <div style="max-width:94%;max-height:94%;display:flex;flex-direction:column;gap:8px;align-items:center;">
        <img id="viewerImg" src="" alt="Evidencia" style="max-width:100%;max-height:80vh;border-radius:8px;box-shadow:0 8px 30px rgba(0,0,0,0.4);background:#000" />
        <div style="display:flex;gap:8px;">
          <button id="viewerClose" style="padding:8px;border-radius:6px;border:1px solid #ddd;background:#fff;cursor:pointer;">Cerrar</button>
        </div>
      </div>
    `;
    document.body.appendChild(imageViewer);
    document.getElementById('viewerClose').addEventListener('click', ()=>{
      const vi = document.getElementById('imageViewer');
      if(vi) vi.style.display = 'none';
      const viImg = document.getElementById('viewerImg');
      if(viImg) viImg.src = '';
    });
  }

  // hide menu on outside clicks
  document.addEventListener('click', (ev)=>{
    if(ev.target.closest('#statusMenu') || ev.target.closest('.status-btn') || ev.target.closest('#expiryModal')) return;
    if(statusMenu) statusMenu.style.display = 'none';
    if(expiryModal) expiryModal.style.display = 'none';
  });

  // delegated click handler for "Ver" buttons inside counts and kardex tables
  document.addEventListener('click', (ev)=>{
    const viewBtn = ev.target.closest('button[title="Ver evidencia (imagen)"]');
    if(!viewBtn) return;
    ev.stopPropagation();
    // determine which modal the button is in (countsModal or kardexModal) and the record code
    // counts buttons are inside countsBody/kardexCountsBody rows; we can try to find closest modal with dataset code
    let modalOwner = ev.target.closest('#countsModal') || ev.target.closest('#kardexModal');
    if(!modalOwner) return;
    const code = modalOwner.dataset && modalOwner.dataset.code;
    if(!code) return;
    const rec = records.find(r=>r.code === code);
    if(!rec || !Array.isArray(rec.counts)) return;
    const idxReversed = Number(viewBtn.dataset.idx);
    const originalIdx = rec.counts.length - 1 - idxReversed;
    if(originalIdx < 0 || originalIdx >= rec.counts.length) return;
    const entry = rec.counts[originalIdx];
    if(!entry) return;

    // prefer blob if present, else blobUrl
    let url = '';
    if(entry._photoBlob){
      // create objectURL for blob and remember to revoke when closing
      try{
        url = URL.createObjectURL(entry._photoBlob);
        // attach to entry so we can revoke later
        entry._viewerBlobUrl = url;
      }catch(e){}
    } else if(entry._photoBlobUrl){
      url = entry._photoBlobUrl;
    }

    if(!url) return;
    const vi = document.getElementById('imageViewer');
    const viImg = document.getElementById('viewerImg');
    if(vi && viImg){
      viImg.src = url;
      vi.style.display = 'flex';
    }
  });

  // revoke any generated viewer blobUrls when closing imageViewer to free memory
  document.getElementById('viewerClose').addEventListener && document.getElementById('viewerClose').addEventListener('click', ()=>{
    records.forEach(r=>{
      if(Array.isArray(r.counts)){
        r.counts.forEach(ent=>{
          if(ent._viewerBlobUrl){
            try{ URL.revokeObjectURL(ent._viewerBlobUrl); }catch(e){}
            ent._viewerBlobUrl = null;
          }
        });
      }
    });
  });
})();

/* close counts modal */
if(countsClose) countsClose.addEventListener('click', ()=>{ if(countsModal) countsModal.style.display = 'none'; });

/* Kardex modal utilities */
const kardexModal = document.getElementById('kardexModal');
const kardexTitle = document.getElementById('kardexTitle');
const kardexCodeEl = document.getElementById('kardexCode');
const kardexDescEl = document.getElementById('kardexDesc');
const kardexGroupEl = document.getElementById('kardexGroup');
const kardexCostEl = document.getElementById('kardexCost');
const kardexRegisteredEl = document.getElementById('kardexRegistered');
const kardexClose = document.getElementById('kardexClose');


function openKardexModal(record){
  if(!kardexModal) return;
  // store active code on modal for actions
  kardexModal.dataset.code = record.code || '';
  kardexTitle.textContent = `Kardex: ${record.code}`;
  kardexCodeEl.textContent = record.code || '';
  kardexDescEl.textContent = record.desc || '';
  kardexGroupEl.textContent = record.group || '';
  kardexCostEl.textContent = Utils.formatMoney(record.cost || 0);
  // show registration timestamp if present
  if(record._registeredAt){
    kardexRegisteredEl.textContent = new Date(record._registeredAt).toLocaleString();
  } else {
    kardexRegisteredEl.textContent = 'No registrado aún';
  }

  // set rotation select if present (reflect stored value)
  try{
    const rotSel = document.getElementById('kardexRotation');
    if(rotSel){
      rotSel.value = record.rotation || '';
    }
  }catch(e){ /* ignore */ }

  // populate counts history exactly like the Lupa (counts modal)
  const kb = document.getElementById('kardexCountsBody');
  if(kb){
    kb.innerHTML = '';
    const entries = Array.isArray(record.counts) ? record.counts.slice().reverse() : [];
    if(entries.length === 0){
      kb.innerHTML = `<tr><td colspan="6" style="padding:8px">No hay registros de conteo</td></tr>`;
    } else {
      const frag = document.createDocumentFragment();
      entries.forEach((ent, idx)=>{
        const tr = document.createElement('tr');
        tr.dataset.idx = idx; // index within reversed array (0 = newest)
        const tdDate = document.createElement('td'); tdDate.style.padding='8px'; tdDate.textContent = ent.date ? new Date(ent.date).toLocaleString() : '';
        const tdType = document.createElement('td'); tdType.style.padding='8px'; tdType.textContent = ent.type || '';
        const tdQty = document.createElement('td'); tdQty.style.padding='8px'; tdQty.style.textAlign='right'; tdQty.textContent = (typeof ent.qty !== 'undefined') ? Utils.formatNumber(ent.qty) : '';
        const tdNote = document.createElement('td'); tdNote.style.padding='8px'; tdNote.textContent = ent.note || '';

        // Caducidad column: show expiry date if present
        const tdExpiry = document.createElement('td');
        tdExpiry.style.padding = '8px';
        tdExpiry.style.textAlign = 'left';
        tdExpiry.style.color = '#333';
        tdExpiry.textContent = '';
        if(ent.expiryDate){
          try{
            const d = new Date(ent.expiryDate);
            if(!isNaN(d.getTime())){
              tdExpiry.textContent = d.toLocaleDateString();
            } else {
              tdExpiry.textContent = ent.expiryDate;
            }
          }catch(e){
            tdExpiry.textContent = ent.expiryDate;
          }
        }

        // Estatus + viewer button if photo present
        const tdStatus = document.createElement('td');
        tdStatus.style.padding = '8px';
        tdStatus.style.textAlign = 'center';

        tdStatus.textContent = ''; // will append children

        const statusSpan = document.createElement('span');
        statusSpan.textContent = ent.status || '';
        tdStatus.appendChild(statusSpan);

        if(ent._photoBlob || ent._photoBlobUrl){
          const viewBtn = document.createElement('button');
          viewBtn.type = 'button';
          viewBtn.style.marginLeft = '8px';
          viewBtn.style.padding = '6px 8px';
          viewBtn.style.borderRadius = '6px';
          viewBtn.style.border = '1px solid rgba(0,0,0,0.08)';
          viewBtn.style.background = '#fff';
          viewBtn.style.cursor = 'pointer';
          viewBtn.textContent = 'Ver';
          viewBtn.title = 'Ver evidencia (imagen)';
          viewBtn.dataset.idx = idx;
          tdStatus.appendChild(viewBtn);
        }

        tr.appendChild(tdDate);
        tr.appendChild(tdType);
        tr.appendChild(tdQty);
        tr.appendChild(tdNote);
        tr.appendChild(tdExpiry);
        tr.appendChild(tdStatus);
        frag.appendChild(tr);
      });
      kb.appendChild(frag);
    }
  }

  kardexModal.style.display = 'flex';
}

/* helper to add a simple status/count entry to the record from Kardex actions */
function _kardexAddStatus(code, statusText){
  if(!code) return;
  const rec = records.find(r=>r.code === code);
  if(!rec) return;
  if(!Array.isArray(rec.counts)) rec.counts = [];
  const entry = {
    date: new Date().toISOString(),
    type: 'estatus',
    qty: '',
    note: statusText,
    status: statusText
  };
  rec.counts.push(entry);
  if(!rec._registeredAt) rec._registeredAt = new Date().toISOString();
  // reflect change in UI
  try{ renderCapturedList(); }catch(e){/*ignore*/ }
  // refresh kardex modal to show any updated timestamp
  openKardexModal(rec);
}

/* close kardex modal */
if(kardexClose) kardexClose.addEventListener('click', ()=>{ if(kardexModal) kardexModal.style.display = 'none'; });

/* wire newly added kardex buttons */




/* Counts (lupa) rotation selector: persist selection on the active record and reflect it when counts modal opens */
(function(){
  const rotSelC = document.getElementById('countsRotation');
  if(!rotSelC) return;
  rotSelC.addEventListener('change', (ev)=>{
    const code = countsModal && countsModal.dataset && countsModal.dataset.code;
    if(!code) return;
    const rec = records.find(r=>r.code === code);
    if(!rec) return;
    const v = rotSelC.value || '';
    rec.rotation = v;
    // refresh counts modal to reflect change (no other side effects)
    try{ openCountsModal(rec); }catch(e){/*ignore*/}

    // also update captured list so export/UI can reflect rotation if needed
    try{ renderCapturedList(); }catch(e){}
  });

  // when opening counts modal, reflect stored rotation value (hook into openCountsModal by observing display change)
  // simple mutation observer to set select value when modal dataset.code changes (robust across re-opens)
  const obs = new MutationObserver(() => {
    try{
      if(!countsModal || countsModal.style.display !== 'flex') return;
      const code = countsModal.dataset.code || '';
      if(!code) return;
      const rec = records.find(r=>r.code === code);
      if(!rec) return;
      const v = rec.rotation || '';
      rotSelC.value = v;
    }catch(e){}
  });
  if(countsModal) obs.observe(countsModal, { attributes: true, attributeFilter: ['style','data-code'] });
})();

/* also close counts modal when clicking outside the modal-card
   but ignore clicks inside the on-screen calculator (#miniCalc) so calculator interactions
   don't inadvertently close modals or hide the calc. */
document.addEventListener('click', (e)=>{
  if(!countsModal) return;
  if(countsModal.style.display !== 'flex') return;
  // if the click was inside the counts modal card or inside the mini calculator, do nothing
  if(e.target.closest('#countsModal .modal-card') || e.target.closest('#miniCalc')) return;
  countsModal.style.display = 'none';
});

/* Events wired using Utils.debounce */
const suggestionsEl = document.getElementById('suggestions');

/* Existence modal handling */
const existModal = document.getElementById('existModal');
const existCodeEl = document.getElementById('existCode');
const existDescEl = document.getElementById('existDesc');
// new: system input and physical section controls
const existSystemInput = document.getElementById('existSystemInput');
const physicalSection = document.getElementById('physicalSection');
const existPhysicalInput = document.getElementById('existPhysical');
const existCancelBtn = document.getElementById('existCancel');
const existSaveBtn = document.getElementById('existSave');
const existTitle = document.getElementById('existTitle');
// new status/observations elements
const statusObsWrap = document.getElementById('statusObservations');
const statusObsInput = document.getElementById('statusObs');
let pendingCode = null;
let _editingRecord = null;
let _step = 1; // 1 = system, 2 = physical

/* show modal for a given record; step=1 (system) or step=2 (open physical directly) */
function openExistModal(record, step = 1, clearPhysical = false){
  pendingCode = record.code;
  _editingRecord = record;

  // If we're in receptionMode (module 3), always open directly at the physical step
  if(receptionMode){
    _step = 2;
  } else {
    _step = (step === 2) ? 2 : 1;
  }

  existCodeEl.textContent = record.code;
  existDescEl.textContent = record.desc;

  // When opening directly at physical step, hide the system input/label entirely
  const labelSystem = document.getElementById('labelSystem');
  if(_step === 2){
    if(labelSystem) labelSystem.style.display = 'none';
    if(existSystemInput) existSystemInput.style.display = 'none';
  } else {
    if(labelSystem) labelSystem.style.display = '';
    if(existSystemInput) existSystemInput.style.display = '';
  }

  // prefill system input if present (leave blank otherwise) — keep value but hide when step 2
  existSystemInput.value = (typeof record.systemExist !== 'undefined') ? record.systemExist : '';

  // if opening at step 2, reveal physical section immediately; otherwise hide it
  if(_step === 2){
    physicalSection.style.display = 'block';
    existTitle.textContent = 'Agregar unidades';
    // ensure status defaults to Buen estado and observations hidden
    const radios = document.getElementsByName('physStatus');
    if(radios && radios.length){
      radios.forEach(r=>{ r.checked = (r.value === 'Buen estado'); });
    }
    if(statusObsWrap) statusObsWrap.style.display = 'none';
    if(statusObsInput) statusObsInput.value = '';

    // if caller asked to clear the physical input (e.g. "Agregar" action), show blank; otherwise prefill if present
    if(clearPhysical){
      existPhysicalInput.value = '';
    } else {
      existPhysicalInput.value = (typeof record.physicalExist !== 'undefined') ? record.physicalExist : '';
    }
    setTimeout(()=> existPhysicalInput.focus(), 60);
    // mini calculator remains hidden by default; it opens only when the user clicks the "Abrir calculadora" button
    // (previous automatic show has been removed)

    // wire status change to show/hide observations (idempotent) and expiry input when Caducado
    const statusExpiryWrap = document.getElementById('statusExpiryWrap');
    const statusExpiryInput = document.getElementById('statusExpiry');
    const photoWrap = document.getElementById('photoWrap');
    const photoInput = document.getElementById('photoInput');
    const photoPreviewWrap = document.getElementById('photoPreviewWrap');
    const photoPreview = document.getElementById('photoPreview');
    const photoClearBtn = document.getElementById('photoClearBtn');

    // helper to clear photo UI and stored blob URL
    function clearPhotoUI(){
      try{
        if(photoInput) photoInput.value = '';
        if(photoPreview) { photoPreview.src = ''; }
        if(photoPreviewWrap) photoPreviewWrap.style.display = 'none';
        if(photoWrap) photoWrap.dataset.blobUrl = '';
      }catch(e){}
    }

    // handle selected image silently: store blob for later but DO NOT show preview in modal
    if(photoInput){
      photoInput.addEventListener('change', (ev)=>{
        const f = photoInput.files && photoInput.files[0];
        if(!f){
          clearPhotoUI();
          return;
        }
        // revoke previous blob if any
        const prev = photoWrap && photoWrap.dataset && photoWrap.dataset.blobUrl;
        if(prev) try{ URL.revokeObjectURL(prev); }catch(e){}
        // create blob URL only for internal reference; do NOT display it in preview
        const blobUrl = URL.createObjectURL(f);
        if(photoPreview){
          // ensure preview remains hidden to keep modal compact
          photoPreview.src = '';
          if(photoPreviewWrap) photoPreviewWrap.style.display = 'none';
        }
        if(photoWrap){
          photoWrap.dataset.blobUrl = blobUrl;
          photoWrap.dataset.fileName = f.name || '';
          // keep an in-memory reference to the blob for saving to the count entry later
          photoWrap._lastBlob = f;
          // keep the photo UI hidden (we still show the "Capturar evidencia" button)
          photoWrap.style.display = 'none';
        }
      });

      // If a visible capture button exists, clicking it should open the device camera via getUserMedia,
      // capture a photo and populate preview; fallback to file input when camera API isn't available/allowed.
      const captureBtn = document.getElementById('captureEvidenceBtn');
      if(captureBtn){
        captureBtn.addEventListener('click', async (ev)=>{
          ev.preventDefault();
          ev.stopPropagation();

          // prefer native camera via MediaDevices API when available
          if(navigator.mediaDevices && navigator.mediaDevices.getUserMedia){
            // create modal for live camera preview if not already present
            let camModal = document.getElementById('cameraModal');
            if(!camModal){
              camModal = document.createElement('div');
              camModal.id = 'cameraModal';
              camModal.style.position = 'fixed';
              camModal.style.inset = '0';
              camModal.style.display = 'flex';
              camModal.style.alignItems = 'center';
              camModal.style.justifyContent = 'center';
              camModal.style.background = 'linear-gradient(rgba(0,0,0,0.6), rgba(0,0,0,0.6))';
              camModal.style.zIndex = 2000;
              camModal.innerHTML = `
                <div style="background:#fff;border-radius:8px;padding:8px;max-width:420px;width:92%;box-shadow:0 8px 30px rgba(0,0,0,0.25);display:flex;flex-direction:column;gap:8px;align-items:center;">
                  <video id="cameraVideo" autoplay playsinline style="width:100%;border-radius:6px;background:#000;"></video>
                  <div style="display:flex;gap:8px;width:100%;justify-content:flex-end;">
                    <button id="cameraCancel" style="padding:8px;border-radius:6px;border:1px solid #ddd;background:#fff;cursor:pointer;">Cancelar</button>
                    <button id="cameraSnap" style="padding:8px;border-radius:6px;border:0;background:var(--accent);color:#fff;cursor:pointer;">Capturar</button>
                  </div>
                </div>`;
              document.body.appendChild(camModal);
            }

            const camVideo = document.getElementById('cameraVideo');
            const camSnap = document.getElementById('cameraSnap');
            const camCancel = document.getElementById('cameraCancel');
            let stream = null;

            // helper to stop stream and remove modal
            const stopCamera = ()=>{
              try{
                if(stream){
                  stream.getTracks().forEach(t=>t.stop());
                  stream = null;
                }
              }catch(e){}
              const cm = document.getElementById('cameraModal');
              if(cm) cm.style.display = 'none';
            };

            try{
              // request rear camera if possible
              stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
              if(camVideo){
                camVideo.srcObject = stream;
                camVideo.play().catch(()=>{});
              }
              // show modal
              const cm = document.getElementById('cameraModal');
              if(cm) cm.style.display = 'flex';

              // Cancel handler
              camCancel.onclick = (e)=>{ e.preventDefault(); stopCamera(); };

              // Snap handler: capture current frame to canvas and store blob silently (no preview)
              camSnap.onclick = (e)=>{
                e.preventDefault();
                try{
                  const video = camVideo;
                  const w = video.videoWidth || video.clientWidth || 640;
                  const h = video.videoHeight || video.clientHeight || 480;
                  const canvas = document.createElement('canvas');
                  canvas.width = w;
                  canvas.height = h;
                  const ctx = canvas.getContext('2d');
                  ctx.drawImage(video, 0, 0, w, h);
                  canvas.toBlob((blob)=>{
                    if(!blob){
                      stopCamera();
                      return;
                    }
                    // revoke previous blob if present
                    const prev = photoWrap && photoWrap.dataset && photoWrap.dataset.blobUrl;
                    if(prev) try{ URL.revokeObjectURL(prev); }catch(e){}
                    const blobUrl = URL.createObjectURL(blob);
                    if(photoPreview){
                      // do not set preview src; keep preview hidden to preserve modal space
                      photoPreview.src = '';
                      if(photoPreviewWrap) photoPreviewWrap.style.display = 'none';
                    }
                    if(photoWrap){
                      // store references for later saving but keep UI hidden
                      photoWrap.dataset.blobUrl = blobUrl;
                      photoWrap.dataset.fileName = `camera_${Date.now()}.jpg`;
                      photoWrap._lastBlob = blob;
                      photoWrap.style.display = 'none';
                    }
                    stopCamera();
                  }, 'image/jpeg', 0.92);
                }catch(err){
                  console.error('camera capture failed', err);
                  stopCamera();
                }
              };
            }catch(err){
              // if camera access denied or not available, fallback to file input (native chooser)
              console.warn('Camera not available, falling back to file input', err);
              try{ photoInput.click(); }catch(e){ try{ photoInput.focus(); }catch(_){} }
              if(stream){ try{ stream.getTracks().forEach(t=>t.stop()); }catch(e){} }
              return;
            }
            return;
          }

          // fallback: if MediaDevices not available, open the hidden file input (may open camera on some mobile browsers)
          try{
            photoInput.click();
          }catch(e){
            try{ photoInput.focus(); }catch(_){}
          }
        });
      }
    }
    if(photoClearBtn){
      photoClearBtn.addEventListener('click', ()=>{
        const prev = photoWrap && photoWrap.dataset && photoWrap.dataset.blobUrl;
        if(prev) URL.revokeObjectURL(prev);
        clearPhotoUI();
        // return focus to capture button to allow retake
        const captureBtn = document.getElementById('captureEvidenceBtn');
        if(captureBtn) captureBtn.focus();
      });
    }

    const onStatusChange = (ev)=>{
      const v = ev.target.value;
      // show observations only for Caducado or Dañado/Contaminado
      if(v === 'Caducado' || v === 'Dañado'){
        if(statusObsWrap) statusObsWrap.style.display = 'block';
      } else {
        if(statusObsWrap) statusObsWrap.style.display = 'none';
        if(statusObsInput) statusObsInput.value = '';
      }

      // show expiry date input only for Caducado (not for Sucursal)
      const sucursalSelectWrap = document.getElementById('sucursalSelectWrap');
      if(v === 'Caducado'){
        if(statusExpiryWrap) statusExpiryWrap.style.display = 'block';
      } else {
        if(statusExpiryWrap) statusExpiryWrap.style.display = 'none';
        if(statusExpiryInput) statusExpiryInput.value = '';
      }

      // show sucursal selector only when Sucursal selected; otherwise hide and clear it
      if(v === 'Sucursal'){
        if(sucursalSelectWrap) sucursalSelectWrap.style.display = 'block';
      } else {
        if(sucursalSelectWrap) sucursalSelectWrap.style.display = 'none';
        const sucSel = document.getElementById('sucursalSelect');
        if(sucSel) sucSel.value = '';
      }

      // show photo capture only for Caducado or Dañado (Sucursal no longer requires photo)
      if(v === 'Caducado' || v === 'Dañado'){
        if(photoWrap) photoWrap.style.display = 'block';
      } else {
        if(photoWrap){
          const prev = photoWrap.dataset && photoWrap.dataset.blobUrl;
          if(prev) try{ URL.revokeObjectURL(prev); }catch(e){}
          clearPhotoUI();
          photoWrap.style.display = 'none';
        }
      }
    };
    const radios2 = document.getElementsByName('physStatus');
    if(radios2 && radios2.length){
      radios2.forEach(r=> r.removeEventListener('change', onStatusChange));
      radios2.forEach(r=> r.addEventListener('change', onStatusChange));
    }
  } else {
    physicalSection.style.display = 'none';
    existTitle.textContent = 'Cantidad por enviar';
    const mc = document.getElementById('miniCalc');
    if(mc){
      mc.style.display = 'none';
      mc.setAttribute('aria-hidden','true');
      const disp = document.getElementById('calcDisplay');
      if(disp) disp.textContent = '0';
    }
    // focus system input for step 1
    setTimeout(()=> existSystemInput.focus(), 60);
  }

  if(existModal) existModal.style.display = 'flex';
}

function closeExistModal(){
  pendingCode = null;
  _editingRecord = null;
  _step = 1;
  if(existModal) existModal.style.display = 'none';
  // reset system input visibility + value
  const labelSystem = document.getElementById('labelSystem');
  if(labelSystem) labelSystem.style.display = '';
  if(existSystemInput){
    existSystemInput.style.display = '';
    existSystemInput.value = '';
  }
  if(existPhysicalInput) existPhysicalInput.value = '';
  physicalSection.style.display = 'none';
  existTitle.textContent = 'Cantidad por enviar';
  // hide calculator when closing
  const mc = document.getElementById('miniCalc');
  if(mc){
    mc.style.display = 'none';
    mc.setAttribute('aria-hidden','true');
  }
  // clear and hide photo UI when closing
  const pWrap = document.getElementById('photoWrap');
  if(pWrap){
    const prev = pWrap.dataset && pWrap.dataset.blobUrl;
    if(prev) URL.revokeObjectURL(prev);
    try{ 
      const pIn = document.getElementById('photoInput');
      if(pIn) pIn.value = '';
      const pPrev = document.getElementById('photoPreview');
      if(pPrev) pPrev.src = '';
      const pPrevWrap = document.getElementById('photoPreviewWrap');
      if(pPrevWrap) pPrevWrap.style.display = 'none';
    }catch(e){}
    pWrap.style.display = 'none';
    pWrap.dataset.blobUrl = '';
    pWrap.dataset.fileName = '';
  }
}

/* two-step save handler: first save system, then show physical; final save stores both and moves record to top of list */
function savePhysicalExistence(){
  try{
    // Re-query DOM elements at call-time and provide resilient fallbacks.
    const systemInput = document.getElementById('existSystemInput') || window.existSystemInput || null;
    const physicalInput = document.getElementById('existPhysical') || window.existPhysicalInput || null;
    const statusObsEl = document.getElementById('statusObs') || null;
    const statusExpiryInput = document.getElementById('statusExpiry') || null;

    // defensive checks to avoid null-pointer errors when elements or record state are missing
    if(!_editingRecord){
      console.warn('savePhysicalExistence: no editing record');
      return;
    }

    // If step 1 (system) we only need the system input; if missing, recover gracefully.
    if(_step === 1){
      if(!systemInput){
        console.warn('savePhysicalExistence: system input not found (step 1)');
        closeExistModal();
        return;
      }
      const sysStr = typeof systemInput.value !== 'undefined' ? systemInput.value : '';
      const sysVal = sysStr === '' ? NaN : Number(sysStr);
      if(isNaN(sysVal)){
        try{ systemInput.focus(); }catch(e){}
        return;
      }
      _editingRecord.systemExist = sysVal;

      try { renderCapturedList(); } catch (err) { console.warn('renderCapturedList error', err); }

      closeExistModal();

      searchEl.value = _editingRecord.code || '';
      if(suggestionsEl){
        suggestionsEl.innerHTML = '';
        suggestionsEl.setAttribute('data-visible','false');
      }
      applyFilters();
      return;
    }

    // For step 2 we need the physical input; if missing, recover gracefully.
    if(!physicalInput){
      console.warn('savePhysicalExistence: physical input not found (step 2)');
      closeExistModal();
      return;
    }

    const physStr = typeof physicalInput.value !== 'undefined' ? physicalInput.value : '';
    const physVal = physStr === '' ? NaN : Number(physStr);
    if(isNaN(physVal)){
      try{ physicalInput.focus(); }catch(e){}
      return;
    }

    // get selected status safely (convert node list to Array to avoid forEach/iteration issues)
    let chosenStatus = 'Buen estado';
    try{
      const radiosNode = document.getElementsByName ? document.getElementsByName('physStatus') : null;
      const radios = radiosNode ? Array.from(radiosNode) : [];
      for(const r of radios){ if(r && r.checked){ chosenStatus = r.value; break; } }
    }catch(err){
      // fallback: keep default chosenStatus
    }

    const obs = (statusObsEl && typeof statusObsEl.value !== 'undefined') ? String(statusObsEl.value).trim() : '';
    const expiryVal = (statusExpiryInput && statusExpiryInput.value) ? statusExpiryInput.value : '';

    // validations for required fields depending on status
    if(chosenStatus === 'Dañado' && !obs){
      if(statusObsEl) statusObsEl.focus();
      return;
    }
    if(chosenStatus === 'Caducado' && !expiryVal){
      if(statusExpiryInput) statusExpiryInput.focus();
      return;
    }

    // require a photo when status is Caducado or Dañado
    const photoWrapElm = document.getElementById('photoWrap');
    const photoBlobUrl = photoWrapElm && photoWrapElm.dataset && photoWrapElm.dataset.blobUrl;
    if((chosenStatus === 'Caducado' || chosenStatus === 'Dañado') && !photoBlobUrl){
      // prompt user to take/attach photo by focusing file input
      const pIn = document.getElementById('photoInput');
      if(pIn) pIn.focus();
      // simple visual hint: show photoWrap if hidden
      if(photoWrapElm) photoWrapElm.style.display = 'block';
      return;
    }

    if(!Array.isArray(_editingRecord.counts)) _editingRecord.counts = [];

    const prev = (typeof _editingRecord.physicalExist !== 'undefined' && !isNaN(Number(_editingRecord.physicalExist)))
      ? Number(_editingRecord.physicalExist)
      : 0;

    const newTotal = prev + physVal;
    _editingRecord.physicalExist = newTotal;

    let baseNote = prev > 0 ? `Sumado a ${Utils.formatNumber(prev)} => total ${Utils.formatNumber(newTotal)}` : `Registro inicial ${Utils.formatNumber(newTotal)}`;
    if(obs) baseNote = `${baseNote} — Obs: ${obs}`;

    const entry = {
      date: new Date().toISOString(),
      type: prev > 0 ? 'adicional' : 'fisico',
      qty: physVal,
      note: obs || '',
      _meta: baseNote,
      status: chosenStatus,
      expiryDate: (chosenStatus === 'Caducado') ? (expiryVal || undefined) : undefined
    };

    // If a photo was captured (camera path) store the blob on the entry but DO NOT display it in the modal.
    try{
      const pWrap = document.getElementById('photoWrap');
      if(pWrap && pWrap._lastBlob){
        // store blob object reference (will not be serialized by default but kept in-memory for this session)
        entry._photoBlob = pWrap._lastBlob;
        entry._photoFileName = pWrap.dataset.fileName || '';
      } else if(pWrap && pWrap.dataset && pWrap.dataset.blobUrl){
        // fallback: store the blobUrl reference if only that exists
        entry._photoBlobUrl = pWrap.dataset.blobUrl;
        entry._photoFileName = pWrap.dataset.fileName || '';
      }
    }catch(e){
      // ignore photo attach errors
    }

    // also store branch if user selected one when status is Sucursal
    try{
      const sucSel = document.getElementById('sucursalSelect');
      const chosenBranch = sucSel ? (sucSel.value || '') : '';
      if(chosenBranch && entry.status === 'Sucursal'){
        entry.branch = chosenBranch;
      }
    }catch(e){}

    _editingRecord.counts.push(entry);
    // ensure we clear any transient photo stored on the modal (we don't want it visible)
    try{
      const pWrap = document.getElementById('photoWrap');
      if(pWrap){
        const prev = pWrap.dataset && pWrap.dataset.blobUrl;
        if(prev) URL.revokeObjectURL(prev);
        pWrap.dataset.blobUrl = '';
        pWrap.dataset.fileName = '';
        pWrap._lastBlob = null;
        // keep photoWrap hidden in modal
        pWrap.style.display = 'none';
        const pPreview = document.getElementById('photoPreview');
        if(pPreview) pPreview.src = '';
        const pPrevWrap = document.getElementById('photoPreviewWrap');
        if(pPrevWrap) pPrevWrap.style.display = 'none';
      }
    }catch(e){}

    if(!_editingRecord._registeredAt) _editingRecord._registeredAt = new Date().toISOString();

    const idx = records.findIndex(r=>r.code === _editingRecord.code);
    if(idx > -1){
      const [rec] = records.splice(idx,1);
      records.unshift(rec);
    }

    renderCapturedList();

    const codeToShow = _editingRecord.code;
    closeExistModal();
    searchEl.value = codeToShow;
    if(suggestionsEl){
      suggestionsEl.innerHTML = '';
      suggestionsEl.setAttribute('data-visible','false');
    }
    applyFilters();

    requestAnimationFrame(()=>{
      const firstRow = tbody.querySelector('tr');
      if(firstRow){
        firstRow.style.transition = 'background-color 0.4s';
        const orig = firstRow.style.backgroundColor;
        firstRow.style.backgroundColor = 'rgba(255,250,200,0.95)';
        setTimeout(()=> { firstRow.style.backgroundColor = orig || ''; }, 800);
      }
    });
  }catch(err){
    // Log and recover instead of throwing to caller (prevents uncaught TypeError)
    console.error('savePhysicalExistence error', err);
    try{ closeExistModal(); }catch(e){}
  }
}

// wire modal buttons
if(existCancelBtn) existCancelBtn.addEventListener('click', ()=>{ closeExistModal(); });
if(existSaveBtn) existSaveBtn.addEventListener('click', savePhysicalExistence);

// wire the calculator button in the physical section to open the mini-calculator
const openCalcBtn = document.getElementById('openCalcBtn');
if(openCalcBtn){
  openCalcBtn.addEventListener('click', (e)=>{
    e.stopPropagation();
    const mc = document.getElementById('miniCalc');
    if(mc){
      mc.style.display = 'flex';
      mc.setAttribute('aria-hidden','false');
      // reset calculator display for clarity
      const disp = document.getElementById('calcDisplay');
      if(disp) disp.textContent = '0';
      // focus physical input so user can paste result or continue editing
      setTimeout(()=>{ const phys = document.getElementById('existPhysical'); if(phys) phys.focus(); }, 60);
    }
  });
}

/* close existence modal when clicking outside modal-card, but ignore clicks inside the mini calculator
   or the camera modal so using the camera/recorder doesn't inadvertently close the existence modal.
   NOTE: when receptionMode (module 3) is active we intentionally keep the existencia modal open even on outside clicks. */
document.addEventListener('click', (e)=>{
  if(!existModal) return;
  if(existModal.style.display !== 'flex') return;

  // When in receptionMode (module 3) do not close the existencia modal on outside clicks.
  // This preserves the "Agregar existencia física" workflow during reception.
  if(receptionMode) return;

  // if click happened inside the existence modal card or the on-screen calculator, ignore
  if(e.target.closest('#existModal .modal-card') || e.target.closest('#miniCalc')) return;
  // also ignore clicks when a live camera modal is open (so taking a photo doesn't close existModal)
  const camModal = document.getElementById('cameraModal');
  if(camModal && camModal.style && camModal.style.display === 'flex') return;
  closeExistModal();
});

function renderSuggestions(q){
  if(!q){
    suggestionsEl.innerHTML = '';
    suggestionsEl.setAttribute('data-visible','false');
    suggestionsEl.setAttribute('aria-hidden','true');
    return;
  }
  const norm = q.trim().toLowerCase();
  // match codes that include the query, then fallback to description matches
  const byCode = records.filter(r => r.code.toLowerCase().includes(norm));
  const byDesc = records.filter(r => r.desc.toLowerCase().includes(norm) && !r.code.toLowerCase().includes(norm));
  const combined = byCode.concat(byDesc).slice(0, 12);
  if(combined.length===0){
    suggestionsEl.innerHTML = `<div class="item muted">No hay coincidencias</div>`;
  } else {
    suggestionsEl.innerHTML = combined.map(r=>`<div class="item" data-code="${r.code}"><strong>${r.code}</strong> — <span class="muted">${r.desc}</span></div>`).join('');
  }
  suggestionsEl.setAttribute('data-visible','true');
  suggestionsEl.setAttribute('aria-hidden','false');
}

// when user types: show suggestions and apply filtering by description/group as before
const handleSearchInput = Utils.debounce((ev)=>{
  const q = searchEl.value.trim();
  renderSuggestions(q);
  // still apply regular filters (includes code/desc/group)
  applyFilters();
}, 120);

searchEl.addEventListener('input', handleSearchInput);

/* click suggestion => reliably set the search input, hide suggestions, focus, then open existencia modal */
suggestionsEl.addEventListener('click', (e)=>{
  // prevent document-level click handlers from immediately hiding the suggestions
  e.stopPropagation();

  const item = e.target.closest('.item');
  if(!item) return;
  const code = item.getAttribute('data-code');
  if(!code) return;

  // set the search input so the selection is visible and filtering works
  searchEl.value = code;
  searchEl.focus();

  // hide suggestions cleanly
  suggestionsEl.innerHTML = '';
  suggestionsEl.setAttribute('data-visible','false');
  suggestionsEl.setAttribute('aria-hidden','true');

  // find the record
  const record = records.find(r => r.code === code);

  // If we're inside the Reports module, register the code into "Capturados" but do NOT open the existencia modal.
  // Use the shared registerScannedCode helper so behavior matches QR-scanned items.
  if(currentModule === 'reports'){
    // registerScannedCode handles existing/new records and UI updates; ensure search/filter refresh afterwards.
    try{
      (async ()=>{
        try{
          await (window.registerScannedCode ? window.registerScannedCode(code) : Promise.resolve(null));
        }catch(_){}
        // keep search showing the code and refresh lists
        try{ searchEl.value = code; }catch(e){}
        try{ applyFilters(); renderCapturedList(); }catch(e){}
      })();
      return;
    }catch(e){
      // fallback to non-blocking behavior if register helper not available
      if(record){
        record._scanned = true;
        record._registeredAt = record._registeredAt || new Date().toISOString();
        // move to top
        const idx = records.findIndex(r=>r.code === record.code);
        if(idx > -1){
          const [rec] = records.splice(idx,1);
          records.unshift(rec);
        }
        try{ applyFilters(); renderCapturedList(); }catch(err){}
        return;
      }
      applyFilters();
      return;
    }
  }

  // For non-reports modules, preserve existing behavior: open existencia modal when selecting a suggestion
  if(record){
    openExistModal(record);
  } else {
    // fallback: apply filters so the selected code (text) is shown in the list
    applyFilters();
  }
});

/* allow clicking table rows to open the existencia modal for that item (delegated) */
tbody.addEventListener('click', (e)=>{
  const tr = e.target.closest('tr');
  if(!tr) return;
  // skip empty "No hay resultados" row
  const firstTd = tr.querySelector('td');
  if(!firstTd) return;
  const code = firstTd.textContent.trim();
  if(!code) return;
  const record = records.find(r => r.code === code);
  if(record){
    openExistModal(record);
  }
});

// close suggestions when clicking outside
document.addEventListener('click', (e)=>{
  if(!e.target.closest('#search') && !e.target.closest('#suggestions')){
    suggestionsEl.setAttribute('data-visible','false');
    suggestionsEl.setAttribute('aria-hidden','true');
  }
});

groupFilter.addEventListener('change', applyFilters);
clearBtn.addEventListener('click', ()=>{
  searchEl.value=''; groupFilter.value=''; suggestionsEl.innerHTML=''; suggestionsEl.setAttribute('data-visible','false'); applyFilters();
});
exportBtn.addEventListener('click', exportCSV);

 // "Imprimir todos" button: generate printable labels for all captured records
const printAllBtn = document.getElementById('printAll');
async function generateAndPrintAllLabels(){
  // collect captured records (those with systemExist) or any with physicalExist / scanned
  const captured = records.filter(r => {
    if(!r) return false;
    const hasSystem = (typeof r.systemExist !== 'undefined' && !isNaN(Number(r.systemExist)));
    const hasPhysical = (typeof r.physicalExist !== 'undefined' && r.physicalExist !== '' && !isNaN(Number(r.physicalExist)));
    const wasScanned = !!r._scanned;
    return hasSystem || hasPhysical || wasScanned;
  });
  if(captured.length === 0){
    alert('No hay registros capturados para imprimir.');
    return;
  }

  // show overlay "Generando etiquetas…" while we preload QR images
  let overlay = document.getElementById('labelGeneratingOverlay');
  if(!overlay){
    overlay = document.createElement('div');
    overlay.id = 'labelGeneratingOverlay';
    overlay.style.position = 'fixed';
    overlay.style.inset = '0';
    overlay.style.display = 'flex';
    overlay.style.alignItems = 'center';
    overlay.style.justifyContent = 'center';
    overlay.style.background = 'linear-gradient(rgba(0,0,0,0.45), rgba(0,0,0,0.45))';
    overlay.style.zIndex = 9999;
    overlay.innerHTML = `<div style="background:#fff;padding:14px 18px;border-radius:10px;font-weight:800;box-shadow:0 8px 28px rgba(0,0,0,0.25);">Generando etiquetas…</div>`;
    document.body.appendChild(overlay);
  } else {
    overlay.style.display = 'flex';
  }

  // Prepare pagesHtml and also prefetch all QR images to guarantee generation.
  // Exclude individual pages for codes that are currently grouped into a pallet.
  const pages = captured
    .filter(r => {
      try {
        // skip items that are part of the pallet group (they will be represented by the pallet QR page)
        return !(window._palletGroup && window._palletGroup.has(String(r.code)));
      } catch (e) {
        return true;
      }
    })
    .map(r=>{
      const code = String(r.code || '');
      const desc = String(r.desc || '');
      const units = (typeof r.physicalExist !== 'undefined' && r.physicalExist !== '') ? String(r.physicalExist)
                    : (typeof r.systemExist !== 'undefined' && r.systemExist !== '') ? String(r.systemExist)
                    : '-';
      const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(code)}`;

      // include fecha de elaboración y ubicación if present on record.labelInfo
      const info = (r && r.labelInfo) ? r.labelInfo : {};
      const fechaHtml = info.fecha ? `<div style="font-size:11px;color:#666;margin-top:6px;">Fecha: ${escapeHtml(info.fecha)}</div>` : '';
      const ubicHtml = info.ubic ? `<div style="font-size:11px;color:#666;margin-top:2px;">Ubicación: ${escapeHtml(info.ubic)}</div>` : '';

      const html = `
        <div class="page">
          <div class="label" role="article" aria-label="Etiqueta ${escapeHtml(code)}">
            <div class="row" style="display:flex;flex-direction:row;align-items:center;justify-content:space-between;width:100%;height:100%;box-sizing:border-box;">
              <div class="qr" style="flex:0 0 1.6in;display:flex;align-items:center;justify-content:center;">
                <img src="${qrUrl}" alt="QR ${escapeHtml(code)}" style="width:1.6in;height:1.6in;object-fit:contain;border:0;" />
              </div>
              <div class="info" style="flex:1 1 calc(100% - 1.8in);padding-left:10px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;align-items:flex-start;">
                <div class="info-line" style="font-weight:800;font-size:14px;margin-bottom:6px;">Código: <span style="font-weight:600;">${escapeHtml(code)}</span></div>
                <div class="info-line" style="font-size:12px;color:#444;margin-bottom:6px;">Descripción: <span style="font-weight:600;">${escapeHtml(desc)}</span></div>
                <div class="info-line" style="font-size:12px;color:#444;">Unidades: <span style="font-weight:700;">${escapeHtml(units)}</span></div>
                ${fechaHtml}
                ${ubicHtml}
              </div>
            </div>
          </div>
        </div>
      `;
      return { code, qrUrl, html };
    });

  // If there are grouped pallet codes, insert a dedicated pallet QR page at the beginning
  try{
    if(window._palletGroup && window._palletGroup.size > 0){
      const groupedCodes = Array.from(window._palletGroup);
      const payload = groupedCodes.join(',');
      const palletQrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=600x600&data=${encodeURIComponent(payload)}`;
      const palletHtml = `
        <div class="page">
          <div class="label" role="article" aria-label="QR Pallet">
            <div style="display:flex;flex-direction:column;align-items:center;justify-content:center;height:100%;box-sizing:border-box;">
              <div style="font-weight:800;font-size:16px;margin-bottom:10px;">QR Pallet (${groupedCodes.length} códigos)</div>
              <div style="width:1.8in;height:1.8in;display:flex;align-items:center;justify-content:center;margin-bottom:12px;">
                <img src="${palletQrUrl}" alt="QR Pallet" style="width:1.8in;height:1.8in;object-fit:contain;border:0;" />
              </div>
              <div style="font-size:13px;color:#333;text-align:center;">
                <div style="font-weight:800;">Código: N/A</div>
                <div>Descripción: Varios agrupados</div>
                <div style="font-size:11px;color:#666;margin-top:6px;">(El QR contiene la lista completa de códigos agrupados)</div>
              </div>
            </div>
          </div>
        </div>
      `;
      // put pallet page first so it prints as the first sheet
      pages.unshift({ code: 'PALLET', qrUrl: palletQrUrl, html: palletHtml });
    }
  }catch(e){
    console.warn('Failed to add pallet page', e);
  }

  // Preload QR images and wait for all to either load or fail (but do not give up until all attempts finish).
  async function preloadImages(urls, timeoutMs = 15000){
    const loaders = urls.map(u => {
      return new Promise((resolve) => {
        try{
          const img = new Image();
          let finished = false;
          const clean = ()=>{
            if(finished) return;
            finished = true;
            img.onload = img.onerror = null;
          };
          const onLoad = ()=>{ clean(); resolve({url:u, ok:true}); };
          const onErr = ()=>{ clean(); resolve({url:u, ok:false}); };
          img.onload = onLoad;
          img.onerror = onErr;
          img.src = u + ((u.indexOf('?') === -1) ? '?' : '&') + `cacheBust=${Date.now()}`; // reduce caching edge cases
          // fallback timeout per image
          setTimeout(()=>{
            if(!finished){
              clean();
              resolve({url:u, ok:false, reason:'timeout'});
            }
          }, timeoutMs);
        }catch(e){
          resolve({url:u, ok:false, reason: e && e.message ? e.message : 'error'});
        }
      });
    });

    // wait for all loaders
    return Promise.all(loaders);
  }

  const qrUrls = pages.map(p=>p.qrUrl);
  // await preloading (give it up to 15s per image but overall will finish when all settle)
  try{
    await preloadImages(qrUrls, 15000);
  }catch(e){
    // ignore: we still proceed to open preview even if some images failed; preloader resolves per-image
    console.warn('Preload error', e);
  }

  // hide overlay once preloading finished
  overlay.style.display = 'none';

  // Build document HTML from preloaded pages
  const pagesHtml = pages.map(p=>p.html).join('');

  // open print preview window
  const printWindow = window.open('', '_blank', 'width=900,height=700');
  if(!printWindow){
    alert('No se pudo abrir la ventana de impresión. Compruebe el bloqueador de ventanas emergentes.');
    return;
  }

  // Build document: each .page is forced to break, label sized 4in x 2.5in and centered on the sheet
  const docHtml = `<!doctype html>
  <html>
    <head>
      <meta charset="utf-8" />
      <title>Imprimir todas las etiquetas (4in x 2.5in por hoja)</title>
      <style>
        html,body{height:100%;margin:0;padding:0;background:#fff;font-family:Inter,system-ui,Arial;color:#111;}
        .page{page-break-after:always;width:100%;height:100vh;display:flex;align-items:center;justify-content:center;box-sizing:border-box;}
        /* label size 4in x 2.5in centered on the physical page */
        .label{
          width:4in;
          height:2.5in;
          box-sizing:border-box;
          display:flex;
          flex-direction:column;
          align-items:center;
          justify-content:center;
          border:0;
          border-radius:4px;
          margin:0 auto;
          background:#fff;
          padding:8px;
        }
        /* QR scaled to fit nicely within the label while leaving space for text */
        .label .qr img{
          width:1.6in;
          height:1.6in;
          object-fit:contain;
          display:block;
          border:0;
        }
        .label .code{
          font-weight:800;
          font-size:14px;
          margin-top:6px;
          text-align:center;
          word-break:break-word;
        }
        .label .desc{
          font-size:11px;
          color:#444;
          text-align:center;
          max-height:34px;
          overflow:hidden;
          margin-top:4px;
          padding:0 6px;
        }
        @media print{
          /* ensure each page uses full sheet with minimal margins (browser may override) */
          @page { size: auto; margin: 0; }
          html,body{height:100%;margin:0;padding:0;}
          .page{width:100%;height:100%;display:flex;align-items:center;justify-content:center;}
          .label{box-shadow:none;}
        }
      </style>
    </head>
    <body>
      ${pagesHtml}
      <script>
        // slight delay to give images a moment to render in the new window before print
        function allImagesReady(win, timeout=10000){
          return new Promise(resolve=>{
            try{
              const imgs = win.document.images;
              if(!imgs || imgs.length===0) return resolve(true);
              let completed = 0;
              const total = imgs.length;
              const onFinish = ()=>{ resolve(true); };
              const checkDone = ()=>{
                completed++;
                if(completed >= total) onFinish();
              };
              for(const im of imgs){
                if(im.complete && im.naturalWidth>0) { checkDone(); continue; }
                im.addEventListener('load', checkDone);
                im.addEventListener('error', checkDone);
              }
              // global timeout fallback
              setTimeout(()=> resolve(true), timeout);
            }catch(e){ resolve(true); }
          });
        }

        // wait briefly for images to settle, then open print dialog
        setTimeout(async ()=>{
          try{
            await allImagesReady(window, 10000);
          }catch(e){}
          try{ window.print(); }catch(e){ console.warn('print failed',e); }
        }, 350);

        window.onafterprint = function(){ setTimeout(()=> window.close(), 600); };
      </script>
    </body>
  </html>`;

  printWindow.document.open();
  printWindow.document.write(docHtml);
  printWindow.document.close();
}

// helper to escape HTML
function escapeHtml(s){
  return String(s || '').replace(/[&<>"']/g, function(m){ return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[m]; });
}

/* New helper: print all captured items as plain Código + Descripción pages (no QR) */
async function generateAndPrintAllCodesPlain(){
  const captured = records.filter(r => {
    if(!r) return false;
    const hasSystem = (typeof r.systemExist !== 'undefined' && !isNaN(Number(r.systemExist)));
    const hasPhysical = (typeof r.physicalExist !== 'undefined' && r.physicalExist !== '' && !isNaN(Number(r.physicalExist)));
    const wasScanned = !!r._scanned;
    return hasSystem || hasPhysical || wasScanned;
  });
  if(captured.length === 0){
    alert('No hay registros capturados para imprimir.');
    return;
  }

  const pagesHtml = captured.map(r=>{
    const code = escapeHtml(r.code || '');
    const desc = escapeHtml(r.desc || '');
    return `<div class="page"><div class="label" style="display:flex;flex-direction:column;align-items:center;justify-content:center;">
      <div style="font-size:64px;font-weight:900;margin-bottom:12px;text-align:center;">${code}</div>
      <div style="font-size:16px;font-weight:600;text-align:center;max-width:520px;">${desc}</div>
    </div></div>`;
  }).join('');

  const printWindow = window.open('', '_blank', 'width=900,height=700');
  if(!printWindow){
    alert('No se pudo abrir la ventana de impresión. Compruebe el bloqueador de ventanas emergentes.');
    return;
  }

  const docHtml = `<!doctype html>
  <html><head><meta charset="utf-8"/><title>Imprimir códigos - Código + Descripción</title>
  <style>
    html,body{height:100%;margin:0;padding:0;background:#fff;font-family:Inter,system-ui,Arial;color:#111}
    .page{page-break-after:always;width:100%;height:100vh;display:flex;align-items:center;justify-content:center;box-sizing:border-box;}
    .label{width:8.2in; height:4.5in; display:flex;flex-direction:column;align-items:center;justify-content:center;box-sizing:border-box;}
    @media print{
      @page { size: auto; margin: 0; }
      html,body{height:100%;margin:0;padding:0;}
      .page{width:100%;height:100%;}
    }
  </style>
  </head><body>${pagesHtml}
  <script>
    setTimeout(()=>{ try{ window.print(); }catch(e){} }, 300);
    window.onafterprint = function(){ setTimeout(()=> window.close(), 600); };
  </script>
  </body></html>`;

  printWindow.document.open();
  printWindow.document.write(docHtml);
  printWindow.document.close();
}

/* wire Print All button to use plain-code printing when labels mode 'code' is active, otherwise use existing generator */
if(printAllBtn){
  printAllBtn.addEventListener('click', async (ev)=>{
    ev.preventDefault();
    ev.stopPropagation();
    printAllBtn.disabled = true;
    try{
      // if user entered Labels via "Generar Código", print plain code+desc pages
      if(window._labelsMode === 'code' && currentModule === 'labels'){
        await generateAndPrintAllCodesPlain();
      } else {
        await generateAndPrintAllLabels();
      }
    }catch(e){
      console.error('Error en imprimir todos', e);
      alert('Error al generar las etiquetas.');
    } finally {
      printAllBtn.disabled = false;
      // keep window._labelsMode as-is so repeated "Imprimir todos" respects the selected Labels mode
    }
  });
}

// Pallet grouping management: maintain a Set of grouped codes, toggle membership, update UI state
window._palletGroup = new Set();
function togglePalletMembership(code, add){
  try{
    if(!code) return;
    if(add){
      window._palletGroup.add(String(code));
    } else {
      window._palletGroup.delete(String(code));
    }
    // update main pallet button state
    updatePalletButtonState();

    // keep individual "Agrupar / Desagrupar" buttons in sync across UI
    try{
      const selector = '#capturedItemsBody button[data-action="group"][data-code="'+String(code)+'"]';
      const btns = document.querySelectorAll(selector);
      btns.forEach(b=>{
        const rec = records.find(r=>r && String(r.code) === String(code));
        const grouped = rec && !!rec._grouped;
        b.textContent = grouped ? 'Desagrupar' : 'Agrupar';
        b.style.background = grouped ? '#e8f6ff' : '#fff';
      });
    }catch(e){
      // non-fatal
    }
  }catch(e){}
}
function updatePalletButtonState(){
  try{
    const btn = document.getElementById('generatePalletQr');
    if(!btn) return;
    btn.disabled = window._palletGroup.size === 0;
    btn.textContent = window._palletGroup.size > 0 ? `Generar QR Pallet (${window._palletGroup.size})` : 'Generar QR Pallet';
  }catch(e){}
}

 // generate a pallet QR that encodes all grouped codes (comma-separated) and open print preview
 async function generatePalletQr(){
   try{
     const codes = Array.from(window._palletGroup);
     if(codes.length === 0){
       alert('No hay códigos agrupados en el pallet.');
       return;
     }
     // Build a payload string (simple CSV of codes). If you prefer JSON, change to JSON.stringify(codes).
     const payload = codes.join(',');
     const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=600x600&data=${encodeURIComponent(payload)}`;

     // For pallet printing we intentionally avoid printing individual codes:
     // show generic Código: N/A and Descripción: Varios agrupados while the QR encodes the actual list.
     const preview = window.open('', '_blank', 'width=600,height=700');
     if(!preview){
       alert('No se pudo abrir la ventana de vista previa. Verifique el bloqueador de ventanas emergentes.');
       return;
     }
     const doc = `<!doctype html>
       <html>
         <head>
           <meta charset="utf-8" />
           <title>QR Pallet - Agrupado</title>
           <style>
             body{font-family:Inter,system-ui,Arial;margin:18px;color:#111;background:#fff}
             .wrap{display:flex;flex-direction:column;align-items:center;gap:12px}
             .qr{width:320px;height:320px;box-sizing:border-box;border:1px solid #eee;display:flex;align-items:center;justify-content:center;background:#fff}
             .meta{max-width:520px;padding:12px;border:1px solid #f0f0f0;background:#fafafa;border-radius:6px;font-size:14px;color:#333;text-align:left}
             .meta .line{margin:6px 0}
             .meta .label{font-weight:800;margin-right:6px}
             .actions{display:flex;gap:8px;margin-top:10px}
             button{padding:8px 10px;border-radius:6px;border:1px solid #ccc;background:#f7f7f7;cursor:pointer}
             @media print{ @page{margin:8mm} body{margin:0} .actions{display:none} }
           </style>
         </head>
         <body>
           <div class="wrap" aria-label="Vista previa QR Pallet">
             <h2>QR Pallet (${codes.length} códigos)</h2>
             <div class="qr" role="img" aria-label="Código QR del pallet"><img src="${qrUrl}" alt="QR Pallet" style="width:300px;height:300px;border:0" /></div>
             <div class="meta" aria-hidden="false">
               <div class="line"><span class="label">Código:</span> N/A</div>
               <div class="line"><span class="label">Descripción:</span> Varios agrupados</div>
               <div class="line" style="font-size:12px;color:#666;margin-top:8px;">(El QR contiene la lista completa de códigos agrupados)</div>
             </div>
             <div class="actions" role="toolbar" aria-label="Acciones">
               <button id="printBtn">Imprimir</button>
               <button id="closeBtn">Cerrar</button>
             </div>
           </div>
           <script>
             document.getElementById('printBtn').addEventListener('click', function(){ window.print(); });
             document.getElementById('closeBtn').addEventListener('click', function(){ window.close(); });
           </script>
         </body>
       </html>`;
     preview.document.open();
     preview.document.write(doc);
     preview.document.close();
   }catch(err){
     console.error('generatePalletQr error', err);
     alert('Error al generar QR del pallet.');
   }
 }

// wire pallet generate button
const palletBtn = document.getElementById('generatePalletQr');
if(palletBtn){
  palletBtn.addEventListener('click', async (ev)=>{
    ev.preventDefault();
    ev.stopPropagation();
    palletBtn.disabled = true;
    try{
      await generatePalletQr();
    }catch(e){
      console.error(e);
      alert('Error al generar QR Pallet.');
    } finally {
      palletBtn.disabled = false;
    }
  });
}

 // Exportar PDF: uses jspdf (dynamically imported from esm.sh) and embeds images if present.
 // It exports the captured records with counts, differences, status and photos.
 async function exportPDF(){
   try{
     // collect captured records
     const captured = records.filter(r=> typeof r.systemExist !== 'undefined' && !isNaN(Number(r.systemExist)));
     if(captured.length === 0){
       alert('No hay registros capturados para exportar.');
       return;
     }
 
     // dynamic import of jspdf from esm.sh
     const [{ jsPDF }] = await Promise.all([
       import('https://esm.sh/jspdf@2.5.1')
     ]);
 
     const doc = new jsPDF({ unit: 'pt', format: 'a4' });
     const pageWidth = doc.internal.pageSize.getWidth();
     const pageHeight = doc.internal.pageSize.getHeight();
     const margin = 40;
     const usableWidth = pageWidth - margin * 2;
     const lineHeight = 14;
     const imageMaxWidth = usableWidth * 0.6;
     const smallGap = 14.17322835; // 0.5 cm in points (1 cm = 28.3464567 pt)
 
     // helper: convert Blob (or blobUrl) to dataURL
     const blobToDataURL = (blob) => new Promise((resolve,reject)=>{
       try{
         const reader = new FileReader();
         reader.onload = ()=> resolve(reader.result);
         reader.onerror = (e)=> reject(e);
         reader.readAsDataURL(blob);
       }catch(e){ reject(e); }
     });
 
     // reusable header drawer: draws logo/title/folio at the top of current page and returns the Y after header
     async function drawHeader(pageDoc){
       pageDoc.setFontSize(14);
       pageDoc.setFont(undefined,'bold');
       const headerBoxH = 64;
       const headerBoxY = margin - 8;
       const headerBoxX = margin - 6;
       const headerBoxW = pageWidth - (margin - 6) * 2;
       // outer border
       pageDoc.setDrawColor(160);
       pageDoc.setLineWidth(0.8);
       pageDoc.rect(headerBoxX, headerBoxY, headerBoxW, headerBoxH, 'S');
       const innerPad = 8;
       const leftAreaW = Math.min(pageWidth * 0.18, 140);
       const rightAreaW = Math.min(pageWidth * 0.22, 160);
       const centerAreaX = headerBoxX + leftAreaW + innerPad;
       const centerAreaW = headerBoxW - leftAreaW - rightAreaW - innerPad * 2;
       const titleLines = ['Informe de Inventarios', 'ALMACÉN ALBA'];
       const titleBlockTop = headerBoxY + (headerBoxH - (titleLines.length * lineHeight)) / 2;
       // subtle dividers
       pageDoc.setDrawColor(200);
       pageDoc.setLineWidth(0.5);
       pageDoc.line(headerBoxX + leftAreaW + innerPad/2, headerBoxY + 6, headerBoxX + leftAreaW + innerPad/2, headerBoxY + headerBoxH - 6);
       pageDoc.line(headerBoxX + headerBoxW - rightAreaW - innerPad/2, headerBoxY + 6, headerBoxX + headerBoxW - rightAreaW - innerPad/2, headerBoxY + headerBoxH - 6);
       // attempt to draw logo
       try{
         const logoResp = await fetch('./LOGO DSC MARCA REGISTRADA (1).png');
         if(logoResp && logoResp.ok){
           const logoBlob = await logoResp.blob();
           const logoDataUrl = await blobToDataURL(logoBlob);
           try{
             const img = new Image();
             const imgLoaded = await new Promise((resolve)=>{
               img.onload = () => resolve(true);
               img.onerror = () => resolve(false);
               img.src = logoDataUrl;
             });
             if(imgLoaded){
               const maxH = headerBoxH - 16;
               const maxW = leftAreaW - 16;
               const ratio = img.width ? Math.min(maxW / img.width, maxH / img.height) : 1;
               const drawW = (img.width || 1) * ratio;
               const drawH = (img.height || 1) * ratio;
               const imgY = headerBoxY + (headerBoxH - drawH) / 2;
               const imgX = headerBoxX + innerPad + ((leftAreaW - drawW) / 2);
               pageDoc.addImage(logoDataUrl, 'PNG', imgX, imgY, drawW, drawH);
             }
           }catch(e){}
         }
       }catch(e){}
       // centered titles
       pageDoc.setFontSize(14);
       pageDoc.setFont(undefined,'bold');
       titleLines.forEach((ln, idx)=>{
         const y = titleBlockTop + (idx * (lineHeight + 2)) + lineHeight;
         const textWidth = pageDoc.getTextWidth(ln);
         const tx = centerAreaX + (centerAreaW - textWidth) / 2;
         pageDoc.text(ln, tx, y);
       });
       pageDoc.setFontSize(10);
       pageDoc.setFont(undefined,'normal');
       const folioTxt = 'No. de Folio:';
       const folioX = headerBoxX + headerBoxW - rightAreaW + innerPad;
       const folioY = headerBoxY + (headerBoxH / 2) + 4;
       pageDoc.text(folioTxt, folioX, folioY);
       return headerBoxH + 8; // space consumed
     }
 
     // reusable footer drawer: draws centered grey footer text on the current page
     function drawFooter(pageDoc){
       try{
         const footerText = 'Generado y enviado a la Subdirección Comercial jfederico@distribucionessantacruz.com y maguilar@distribucionessantacruz.com';
         const prevFontSize = pageDoc.getFontSize ? pageDoc.getFontSize() : 10;
         // set small grey text
         pageDoc.setFontSize(9);
         pageDoc.setTextColor(130,130,130);
         // center horizontally near bottom (use margin to avoid page edge)
         const y = pageHeight - 28;
         pageDoc.text(footerText, pageWidth / 2, y, { align: 'center' });
         // restore color and size
         pageDoc.setTextColor(0,0,0);
         pageDoc.setFontSize(prevFontSize);
       }catch(e){}
     }
 
     // start positioning
     let cursorY = margin;
     // draw header on first page and advance cursor
     cursorY += await drawHeader(doc);
 
     doc.setFontSize(12);
     doc.setFont(undefined,'normal');
 
     for(let i=0;i<captured.length;++i){
       const r = captured[i];
 
       // add new page per record (clean and predictable)
       if(i > 0){
         doc.addPage();
         cursorY = margin;
         // draw header on new page
         cursorY += await drawHeader(doc);
       }
 
       // Header for item
       doc.setFontSize(13);
       doc.setFont(undefined,'bold');
       doc.text(`${r.code} — ${r.desc}`, margin, cursorY);
       doc.setFontSize(11);
       doc.setFont(undefined,'normal');
       cursorY += lineHeight + 4;
 
       // Basic info line
       const costoTxt = '$' + Utils.formatMoney(Number(r.cost || 0));
       doc.text(`Grupo: ${r.group}`, margin, cursorY);
       doc.text(`Costo: ${costoTxt}`, margin + usableWidth/2, cursorY);
       cursorY += lineHeight;
 
       // System / Physical / Diff / Status (if latest entry has status)
       const sys = (typeof r.systemExist !== 'undefined' && r.systemExist !== '') ? Utils.formatNumber(r.systemExist) : '-';
       const phy = (typeof r.physicalExist !== 'undefined' && r.physicalExist !== '') ? Utils.formatNumber(r.physicalExist) : '-';
       let diff = '-';
       if(sys !== '-' && phy !== '-'){
         const d = Number((Number(r.physicalExist) || 0) - (Number(r.systemExist) || 0));
         diff = Utils.formatNumber(d);
       }
       doc.text(`Existencia sistema: ${sys}`, margin, cursorY);
       doc.text(`Existencia física: ${phy}`, margin + usableWidth/2, cursorY);
       cursorY += lineHeight;
       doc.text(`Diferencia: ${diff}`, margin, cursorY);
       // show last registered time if any
       const reg = r._registeredAt ? new Date(r._registeredAt).toLocaleString() : '';
       if(reg) doc.text(`Registro: ${reg}`, margin + usableWidth/2, cursorY);
       cursorY += lineHeight;
 
 
       // print counts history summary (up to few entries) showing only Conteo y Estatus
       if(Array.isArray(r.counts) && r.counts.length){
         doc.setFontSize(11);
         doc.setFont(undefined,'bold');
        doc.text('Conteos registrados:', margin, cursorY);
         cursorY += lineHeight;
         doc.setFont(undefined,'normal');
         const entries = r.counts.slice(-6).reverse(); // show up to last 6
         entries.forEach(ent=>{
           const qty = (typeof ent.qty !== 'undefined' && ent.qty !== '') ? Utils.formatNumber(ent.qty) : '';
           const status = ent.status || '';
           const line = `${qty} • ${status}`;
           const splitted = doc.splitTextToSize(line, usableWidth);
           doc.text(splitted, margin, cursorY);
           cursorY += splitted.length * lineHeight;
         });
         cursorY += 4;
       }
 
       // collect all photo-bearing entries (in chronological order: older -> newer)
       const photoEntries = [];
       if(Array.isArray(r.counts)){
         for(let j=0;j<r.counts.length;++j){
           const ent = r.counts[j];
           if(ent && (ent._photoBlob || ent._photoBlobUrl)){
             photoEntries.push(ent);
           }
         }
       }
 
       // layout photos in two narrower columns so two images can appear at the same height
       const bottomMarginPts = 2.5 * 28.3464567; // 2.5 cm in points
       const reservedForText = 90; // space reserved for headers and brief text
       const availableHeight = doc.internal.pageSize.getHeight() - margin - bottomMarginPts - reservedForText;
       // compute column width (half usable width minus small gap) and cap it
       const gapBetweenImages = 12;
       const colWidth = Math.min((usableWidth - gapBetweenImages) / 2, imageMaxWidth * 0.5, 320);
       const imageBoxHeight = Math.max(60, Math.min(colWidth, availableHeight)); // square-like but smaller allowed
 
       // helper to render a single photo and its caption at given x,y within its column
       async function renderPhotoInBox(ent, posX, posY, boxSize){
         try{
           let dataUrl = null;
           if(ent._photoBlob){
             dataUrl = await blobToDataURL(ent._photoBlob);
           } else if(ent._photoBlobUrl){
             const resp = await fetch(ent._photoBlobUrl);
             const blob = await resp.blob();
             dataUrl = await blobToDataURL(blob);
           }
           if(!dataUrl) return { used: false };
 
           const img = new Image();
           const loaded = await new Promise((resolve)=>{
             img.onload = ()=> resolve(true);
             img.onerror = ()=> resolve(false);
             img.src = dataUrl;
           });
           if(!loaded) return { used: false };
 
           const iw = img.width || 1;
           const ih = img.height || 1;
           // scale to fit within box preserving aspect
           const ratio = Math.min(boxSize / iw, boxSize / ih);
           const drawW = iw * ratio;
           const drawH = ih * ratio;
           const drawX = posX + (boxSize - drawW) / 2;
           const drawY = posY + (boxSize - drawH) / 2;
 
           doc.addImage(dataUrl, 'JPEG', drawX, drawY, drawW, drawH);
 
           // caption: tighter spacing (closer to image) and constrained to column width
           const captionParts = [];
           if(ent.date) captionParts.push(new Date(ent.date).toLocaleString());
           if(ent.type) captionParts.push(ent.type);
           if(ent.status) captionParts.push(ent.status);
           const captionStr = captionParts.length ? captionParts.join(' • ') : '';
           if(captionStr){
             doc.setFontSize(9);
             doc.setFont(undefined,'italic');
             const captionLines = doc.splitTextToSize(captionStr, boxSize);
             const captionY = posY + boxSize + 4; // 4pt gap (closer)
             doc.text(captionLines, posX, captionY);
             // restore font
             doc.setFont(undefined,'normal');
             doc.setFontSize(12);
             return { used: true, height: boxSize + (captionLines.length * lineHeight) + 4 };
           }
 
           return { used: true, height: boxSize + 6 };
         }catch(e){
           console.warn('renderPhotoInBox error', e);
           return { used: false };
         }
       }
 
       // render photos two-per-row
       for(let p=0; p<photoEntries.length; p += 2){
         const left = photoEntries[p];
         const right = photoEntries[p+1];
 
         // check vertical space for box + minimal caption; add page if needed
         const approxCaptionLines = 1;
         const neededHeight = imageBoxHeight + (approxCaptionLines * lineHeight) + 8;
         if(cursorY + neededHeight + bottomMarginPts > doc.internal.pageSize.getHeight()){
           doc.addPage();
           cursorY = margin;
           // draw header on this new page as well
           cursorY += await drawHeader(doc);
         }
 
         const leftX = margin;
         const rightX = margin + colWidth + gapBetweenImages;
         // render left
         const leftRes = await renderPhotoInBox(left, leftX, cursorY, colWidth);
         // render right if exists
         let rightRes = { used: false, height: 0 };
         if(right){
           rightRes = await renderPhotoInBox(right, rightX, cursorY, colWidth);
         }
 
         // advance cursor by the taller of the two rendered blocks (so they stay aligned)
         const usedHeights = [leftRes.height || 0, rightRes.height || 0];
         const advanceBy = Math.max(...usedHeights, imageBoxHeight) + 8; // small gap after row
         cursorY += advanceBy;
       }
 
       // divider line
       doc.setDrawColor(200);
       doc.setLineWidth(0.5);
       doc.line(margin, cursorY, pageWidth - margin, cursorY);
       cursorY += 12;
 
       // draw footer for current page right after content block for this record
       try{ drawFooter(doc); }catch(e){}
     }
 
     // Append signature block on final page (two spaces side-by-side)
     // Ensure there is room; otherwise add new page
     const sigBlockHeight = 110;
     if(cursorY + sigBlockHeight + margin > pageHeight){
       doc.addPage();
       cursorY = margin;
       // draw header here too
       cursorY += await drawHeader(doc);
     }
     cursorY += 20;
     const sigWidth = (usableWidth - 40) / 2; // space for two signatures with small gap
     const leftX = margin;
     const rightX = margin + sigWidth + 40;
 
     // left signature line
     doc.setFontSize(11);
     doc.text('_____________________________', leftX, cursorY);
     doc.text('ANALISTA DE INVENTARIOS', leftX, cursorY + 16);
     doc.text('ING. GUSTAVO CHAPARRO MIRANDA', leftX, cursorY + 32);
 
     // right signature: attempt to draw provided signature image; fall back to text if unavailable
     try {
       // try loading the signature asset that exists in project root
       const sigResp = await fetch('./ChatGPT Image 20 jun 2025, 09_33_00.png');
       if(sigResp && sigResp.ok){
         const sigBlob = await sigResp.blob();
         const sigDataUrl = await blobToDataURL(sigBlob);
         // compute max area for signature image (use about 90% of sigWidth and keep height reasonable)
         const maxW = sigWidth * 0.9;
         const maxH = sigBlockHeight * 0.6;
         // create Image to measure intrinsic size
         const sigImg = new Image();
         const loaded = await new Promise((resolve)=>{
           sigImg.onload = ()=> resolve(true);
           sigImg.onerror = ()=> resolve(false);
           sigImg.src = sigDataUrl;
         });
         if(loaded){
           const iw = sigImg.width || maxW;
           const ih = sigImg.height || maxH;
           const ratio = Math.min(maxW / iw, maxH / ih, 1);
           const drawW = iw * ratio;
           const drawH = ih * ratio;
           const imgX = rightX;
           const imgY = cursorY - (drawH * 0.35); // nudge up a bit so it sits above the line
           doc.addImage(sigDataUrl, 'PNG', imgX, imgY, drawW, drawH);
           // place role and name below image
           const labelY = cursorY + Math.max(drawH / 2, 16) + 8;
           doc.setFontSize(11);
           doc.text('GERENTE DE ALMACÉN', rightX, labelY);
           doc.text('LUIS CALLEJAS BELTRÁN', rightX, labelY + 16);
         } else {
           // fallback to text-only if image failed to load/display
           doc.text('_____________________________', rightX, cursorY);
           doc.text('GERENTE DE ALMACÉN', rightX, cursorY + 16);
           doc.text('LUIS CALLEJAS BELTRÁN', rightX, cursorY + 32);
         }
       } else {
         // no asset found: fallback to text
         doc.text('_____________________________', rightX, cursorY);
         doc.text('GERENTE DE ALMACÉN', rightX, cursorY + 16);
         doc.text('LUIS CALLEJAS BELTRÁN', rightX, cursorY + 32);
       }
     } catch(e) {
       // any error while loading or drawing the image: fallback to text
       doc.text('_____________________________', rightX, cursorY);
       doc.text('GERENTE DE ALMACÉN', rightX, cursorY + 16);
       doc.text('LUIS CALLEJAS BELTRÁN', rightX, cursorY + 32);
     }
 
     // Draw footer on every page in document (ensure pages created by inner flows also receive footer)
     try{
       const pageCount = (typeof doc.getNumberOfPages === 'function') ? doc.getNumberOfPages() : (doc.internal && doc.internal.getNumberOfPages ? doc.internal.getNumberOfPages() : 1);
       for(let p=1;p<=pageCount;++p){
         try{
           doc.setPage(p);
           drawFooter(doc);
         }catch(e){}
       }
     }catch(e){}
 
     // finalize and save with formatted filename RPT01-INV-DSCT / dd/mm/aa
     try {
       const _now = new Date();
       const _dd = String(_now.getDate()).padStart(2,'0');
       const _mm = String(_now.getMonth() + 1).padStart(2,'0');
       const _yy = String(_now.getFullYear()).slice(-2);
       const _fileName = `RPT01-INV-DSCT / ${_dd}/${_mm}/${_yy}.pdf`;
       doc.save(_fileName);
     } catch(e) {
       // fallback to previous fixed name if any issue
       try { doc.save('capturados_con_fotos.pdf'); } catch(_) {}
     }
   }catch(err){
     console.error('Export PDF failed', err);
     alert('Error al generar PDF: ' + (err && err.message ? err.message : String(err)));
   }
 }

 // wire PDF button and enable it when data is loaded / when captures exist
 const exportPdfBtn = document.getElementById('exportPdf');
 if(exportPdfBtn){
   exportPdfBtn.addEventListener('click', exportPDF);
   // enable if there are captured records whenever renderCapturedList updates UI; simple hook:
   const originalRenderCapturedList = renderCapturedList;
   renderCapturedList = function(){
     originalRenderCapturedList();
     // consider an item "captured" if it has systemExist OR physicalExist OR was scanned (_scanned)
     const hasCaptured = records.some(r=>{
       if(!r) return false;
       const hasSystem = (typeof r.systemExist !== 'undefined' && !isNaN(Number(r.systemExist)));
       const hasPhysical = (typeof r.physicalExist !== 'undefined' && r.physicalExist !== '' && !isNaN(Number(r.physicalExist)));
       const wasScanned = !!r._scanned;
       return hasSystem || hasPhysical || wasScanned;
     });
     exportPdfBtn.disabled = !hasCaptured;
     // enable/disable "Imprimir todos" alongside export PDF so printing is available when there are captured records
     try{ 
       const pBtn = document.getElementById('printAll');
       if(pBtn) pBtn.disabled = !hasCaptured;
     }catch(e){}
   };
 }

/* Module selection handling: keep app locked until user selects a module */
const modal = document.getElementById('moduleModal');
let currentModule = null;

/* Module navigation: show separate module views and navigate between them */
function showModuleView(moduleName){
  currentModule = moduleName;
  // hide selector modal
  if(modal) modal.style.display = 'none';

  // common: enable core controls (so modules can open list or run searches)
  const search = document.getElementById('search');
  if(search) search.disabled = false;
  if(document.getElementById('groupFilter')) document.getElementById('groupFilter').disabled = false;
  if(document.getElementById('clear')) document.getElementById('clear').disabled = false;
  if(document.getElementById('export')) document.getElementById('export').disabled = false;

  // Decide which module view to show. For inventory module we support both normal inventory and reception mode.
  const appEl = document.getElementById('app');

  // first hide module views by default
  const invView = document.getElementById('inventoryView');
  const repView = document.getElementById('reportsView');
  const invRecView = document.getElementById('inventoryReceptionView');
  if(invView) invView.style.display = 'none';
  if(repView) repView.style.display = 'none';
  if(invRecView) invRecView.style.display = 'none';

  // Make the app visible when entering a module so the main list / captured panel can be shown.
  if(appEl) appEl.style.display = 'flex';

  if(moduleName === 'inventory'){
    // If we're in receptionMode (module 3 flow), show the Reception module card and keep the main app visible
    if(receptionMode){
      if(invRecView) invRecView.style.display = 'flex';
      if(search) search.placeholder = 'Buscar (Captura Recepción)';
      // hide the bottom footer in reception mode (module 3)
      try{
        const footerEl = document.querySelector('.footer');
        if(footerEl) footerEl.style.display = 'none';
      }catch(e){}
      // Hide group filter for reception and change "Limpiar" to "Agregar" to open scanner
      try{
        if(groupFilter) groupFilter.style.display = 'none';
        if(clearBtn){
          clearBtn.textContent = 'Agregar';
          // repurpose click to open QR scanner in reception mode
          clearBtn.onclick = (ev)=>{
            ev && ev.preventDefault();
            ev && ev.stopPropagation();
            // ensure scanner button is available; trigger it to open camera
            const openQr = document.getElementById('openQrBtn');
            if(openQr){
              openQr.click();
            } else if(window.startQRScanner){
              // fallback: directly start scanner
              window.startQRScanner().catch(()=>{});
            }
          };
          clearBtn.disabled = false;
        }
      }catch(e){}
      // Ensure the captured list and current filters are rendered so the user sees registered codes immediately
      try{ applyFilters(); renderCapturedList(); }catch(e){}
    } else {
      // restore group filter and clear button behavior for non-reception inventory
      try{
        // show footer again for non-reception flows
        const footerEl = document.querySelector('.footer');
        if(footerEl) footerEl.style.display = '';
        if(groupFilter) groupFilter.style.display = '';
        if(clearBtn){
          clearBtn.textContent = 'Limpiar';
          // restore default onclick to clear the search/group and apply filters
          clearBtn.onclick = (ev)=>{
            ev && ev.preventDefault();
            searchEl.value=''; groupFilter.value=''; suggestionsEl.innerHTML='';
            suggestionsEl.setAttribute('data-visible','false');
            applyFilters();
          };
          clearBtn.disabled = false;
        }
      }catch(e){}
      // normal inventory flow: just show the main list (inventoryView not required to be visible)
      openMainFromModule();
      if(repView) repView.style.display = 'none';
      if(search) search.placeholder = 'Buscar (Captura de Inventario)';
      try{ applyFilters(); }catch(e){}
    }
  } else if(moduleName === 'reports'){
    if(repView) repView.style.display = 'flex';
    if(search) search.placeholder = 'Buscar (Generar Reportes)';
    try{ applyFilters(); }catch(e){}
  } else if(moduleName === 'labels'){
    // simple labels view: show labels panel and allow opening main list
    const labelsView = document.getElementById('labelsView');
    if(labelsView) labelsView.style.display = 'flex';
    if(search) search.placeholder = 'Buscar (Generar Etiquetas)';
    try{ applyFilters(); }catch(e){}
  }

  // render current filtered list in background so export/list operations work
  applyFilters();
}

/* return to module selector */
function returnToSelector(){
  // hide module views
  if(document.getElementById('inventoryView')) document.getElementById('inventoryView').style.display = 'none';
  if(document.getElementById('reportsView')) document.getElementById('reportsView').style.display = 'none';
  // show selector modal
  if(modal) modal.style.display = 'flex';
  // keep app hidden until user opens it from the selector or module
  if(document.getElementById('app')) document.getElementById('app').style.display = 'none';
}

/* open the main list from a module (keeps module selection active but shows the list) */
function openMainFromModule(){
  if(document.getElementById('app')) document.getElementById('app').style.display = 'flex';
  // hide module panels but keep modal hidden
  if(document.getElementById('inventoryView')) document.getElementById('inventoryView').style.display = 'none';
  if(document.getElementById('reportsView')) document.getElementById('reportsView').style.display = 'none';
  applyFilters();
}

/* Wire up modal buttons to navigate to module views - attach after DOM ready and guard elements */
document.addEventListener('DOMContentLoaded', ()=>{
  const btnInv = document.getElementById('modInventory');
  const btnRep = document.getElementById('modReports');
  const btnInvRec = document.getElementById('modInventoryReception');
  const btnLabels = document.getElementById('modLabels');

  if(btnInv) btnInv.addEventListener('click', ()=>{
    receptionMode = false;
    showModuleView('inventory');
  });
  if(btnRep) btnRep.addEventListener('click', ()=>{
    receptionMode = false;
    showModuleView('reports');
  });
  if(btnLabels) btnLabels.addEventListener('click', ()=>{
    receptionMode = false;
    // show pre-entry modal for labels to choose quick action before entering labels view
    const labModal = document.getElementById('labelsEntryModal');
    if(!labModal){
      // fallback: directly open labels view
      showModuleView('labels');
      return;
    }
    labModal.style.display = 'flex';

    // wire inner modal buttons (one-shot handlers)
    const btnQr = document.getElementById('labelsEntryGenerateQr');
    const btnCode = document.getElementById('labelsEntryGenerateCode');
    const btnCancel = document.getElementById('labelsEntryCancel');

    const cleanup = ()=>{
      if(btnQr) btnQr.removeEventListener('click', onQr);
      if(btnCode) btnCode.removeEventListener('click', onCode);
      if(btnCancel) btnCancel.removeEventListener('click', onCancel);
      labModal.style.display = 'none';
    };

    const onQr = (ev)=>{
      ev && ev.preventDefault();
      cleanup();
      // open labels view then trigger its "Generar QR" action after view is ready
      showModuleView('labels');
      setTimeout(()=>{
        const genBtn = document.getElementById('labelGenerateQrBtn');
        if(genBtn) genBtn.click();
      }, 260);
    };
    const onCode = (ev)=>{
      ev && ev.preventDefault();
      cleanup();
      // set labels mode so "Imprimir todos" prints plain code+description pages (no QR)
      window._labelsMode = 'code';
      showModuleView('labels');
      setTimeout(()=>{
        const codeBtn = document.getElementById('labelGenerateCodeBtn');
        if(codeBtn) codeBtn.click();
      }, 260);
    };
    const onCancel = (ev)=>{
      ev && ev.preventDefault();
      cleanup();
      // return to selector modal to keep behavior consistent
      if(modal) modal.style.display = 'flex';
    };

    btnQr && btnQr.addEventListener('click', onQr);
    btnCode && btnCode.addEventListener('click', onCode);
    btnCancel && btnCancel.addEventListener('click', onCancel);
  });

  // Module 3: require user selection before entering reception mode
  if(btnInvRec){
    btnInvRec.addEventListener('click', ()=>{
      // show the user selection modal
      const userModal = document.getElementById('userSelectModal');
      const userSelect = document.getElementById('userSelect');
      const userCancel = document.getElementById('userSelectCancel');
      const userConfirm = document.getElementById('userSelectConfirm');
      if(!userModal || !userSelect || !userCancel || !userConfirm){
        // fallback: if modal missing, directly enter reception
        receptionMode = true;
        showModuleView('inventory');
        return;
      }

      // reset selection and show modal
      userSelect.value = '';
      userModal.style.display = 'flex';

      // cancel handler
      const onCancel = (e)=>{
        e.preventDefault();
        userModal.style.display = 'none';
        userCancel.removeEventListener('click', onCancel);
        userConfirm.removeEventListener('click', onConfirm);
      };

      // confirm handler: after selecting user, show ingress-type modal
      const onConfirm = (e)=>{
        e.preventDefault();
        const chosen = userSelect.value;
        if(!chosen) {
          userSelect.focus();
          return;
        }
        // store chosen user on global state for later use
        window.selectedUser = chosen;
        // hide user modal and show ingress-type modal
        userModal.style.display = 'none';

        const ingressModal = document.getElementById('ingressTypeModal');
        if(!ingressModal){
          // fallback: if ingress modal missing, proceed directly
          receptionMode = true;
          showModuleView('inventory');
          return;
        }

        // ensure any previous selection cleared
        ingressModal.style.display = 'flex';

        // wire ingress buttons (single-shot handlers)
        const cleanIngressHandlers = ()=>{
          const itCancel = document.getElementById('ingressTypeCancel');
          const itT = document.getElementById('ingressTransfer');
          const itP = document.getElementById('ingressPurchase');
          const itR = document.getElementById('ingressReturn');
          if(itCancel) itCancel.removeEventListener('click', ingressCancel);
          if(itT) itT.removeEventListener('click', ingressSelectTransfer);
          if(itP) itP.removeEventListener('click', ingressSelectPurchase);
          if(itR) itR.removeEventListener('click', ingressSelectReturn);
        };

        const ingressCancel = (ev)=>{
          ev.preventDefault();
          ingressModal.style.display = 'none';
          // allow user to re-open user modal if needed
          userModal.style.display = 'flex';
          // cleanup
          cleanIngressHandlers();
        };

        const enterReceptionWithType = (type)=>{
          // persist chosen ingress type
          window.selectedIngressType = type;
          // enable reception mode and open inventory view
          receptionMode = true;
          ingressModal.style.display = 'none';
          cleanIngressHandlers();
          showModuleView('inventory');
        };

        // startQRScanner is provided globally (window.startQRScanner)

        // new ingress handlers that open QR scanner first and then enter reception with scanned code in search input
        const ingressSelectTransfer = async (ev)=>{ ev.preventDefault();
          try{
            // ensure reception mode is active before scanning so registerScannedCode treats the scan as a reception
            receptionMode = true;
            const scanned = await startQRScanner();
            if(scanned){
              // place scanned code into search input and keep it focused
              try{ searchEl.value = scanned; searchEl.focus(); }catch(e){}
              // ensure the scanned item is registered immediately
              try{ window.registerScannedCode && await window.registerScannedCode(scanned); }catch(e){}
            }
          }catch(e){
            console.warn('QR scan failed', e);
          } finally {
            // enter reception mode and open inventory
            enterReceptionWithType('Traspasos');
            // ensure UI shows the scanned item in captured list
            try{
              const code = (typeof searchEl.value === 'string' && searchEl.value.trim()) ? searchEl.value.trim() : '';
              if(code){
                // small delay to allow module/showing UI to settle
                setTimeout(()=>{
                  const rec = records.find(r=>r.code === code);
                  if(rec){
                    openMainFromModule();
                    try{ applyFilters(); renderCapturedList(); }catch(e){}
                  }
                }, 260);
              }
            }catch(e){}
          }
        };
        const ingressSelectPurchase = async (ev)=>{ ev.preventDefault();
          try{
            receptionMode = true;
            const scanned = await startQRScanner();
            if(scanned){
              try{ searchEl.value = scanned; searchEl.focus(); }catch(e){}
              try{ window.registerScannedCode && await window.registerScannedCode(scanned); }catch(e){}
            }
          }catch(e){
            console.warn('QR scan failed', e);
          } finally {
            enterReceptionWithType('Compras');
            try{
              const code = (typeof searchEl.value === 'string' && searchEl.value.trim()) ? searchEl.value.trim() : '';
              if(code){
                setTimeout(()=>{
                  const rec = records.find(r=>r.code === code);
                  if(rec){
                    openMainFromModule();
                    try{ applyFilters(); renderCapturedList(); }catch(e){}
                  }
                }, 260);
              }
            }catch(e){}
          }
        };
        const ingressSelectReturn = async (ev)=>{ ev.preventDefault();
          try{
            receptionMode = true;
            const scanned = await startQRScanner();
            if(scanned){
              try{ searchEl.value = scanned; searchEl.focus(); }catch(e){}
              try{ window.registerScannedCode && await window.registerScannedCode(scanned); }catch(e){}
            }
          }catch(e){
            console.warn('QR scan failed', e);
          } finally {
            enterReceptionWithType('Devolución');
            try{
              const code = (typeof searchEl.value === 'string' && searchEl.value.trim()) ? searchEl.value.trim() : '';
              if(code){
                setTimeout(()=>{
                  const rec = records.find(r=>r.code === code);
                  if(rec){
                    openMainFromModule();
                    try{ applyFilters(); renderCapturedList(); }catch(e){}
                  }
                }, 260);
              }
            }catch(e){}
          }
        };

        // attach handlers
        const itCancel = document.getElementById('ingressTypeCancel');
        const itT = document.getElementById('ingressTransfer');
        const itP = document.getElementById('ingressPurchase');
        const itR = document.getElementById('ingressReturn');
        if(itCancel) itCancel.addEventListener('click', ingressCancel);
        if(itT) itT.addEventListener('click', ingressSelectTransfer);
        if(itP) itP.addEventListener('click', ingressSelectPurchase);
        if(itR) itR.addEventListener('click', ingressSelectReturn);

        // cleanup original user modal listeners
        userCancel.removeEventListener('click', onCancel);
        userConfirm.removeEventListener('click', onConfirm);
      };

      userCancel.addEventListener('click', onCancel);
      userConfirm.addEventListener('click', onConfirm);
    });
  }

  // Module 5 (Generar Informe): ask only for user, then open reception inventory with QR available
  const btnInvRec31 = document.getElementById('modInventoryReception31');
  if (btnInvRec31) {
    btnInvRec31.addEventListener('click', () => {
      const userModal = document.getElementById('userSelectModal');
      const userSelect = document.getElementById('userSelect');
      const userCancel = document.getElementById('userSelectCancel');
      const userConfirm = document.getElementById('userSelectConfirm');

      // fallback: if modal not present, just enter reception-mode inventory
      if (!userModal || !userSelect || !userCancel || !userConfirm) {
        receptionMode = true;
        showModuleView('inventory');
        // try to open scanner immediately if available
        setTimeout(async () => {
          const openBtn31 = document.getElementById('openQrBtn31');
          if (openBtn31) { openBtn31.click(); return; }
          if (window.startQRScanner) {
            try {
              const scanned = await window.startQRScanner();
              if (scanned) {
                const rec = await (window.registerScannedCode ? window.registerScannedCode(scanned) : null);
                if (rec) openKardexModal(rec);
              }
            } catch (e) { /* ignore scan errors */ }
          }
        }, 280);
        return;
      }

      // open user selection
      userSelect.value = '';
      userModal.style.display = 'flex';

      const onCancel = (e) => {
        e && e.preventDefault();
        userModal.style.display = 'none';
        userCancel.removeEventListener('click', onCancel);
        userConfirm.removeEventListener('click', onConfirm);
      };

      const onConfirm = (e) => {
        e && e.preventDefault();
        const chosen = userSelect.value;
        if (!chosen) {
          userSelect.focus();
          return;
        }
        // store selected user and enter reception-mode immediately (no Tipo de Ingreso)
        window.selectedUser = chosen;
        userModal.style.display = 'none';
        receptionMode = true;
        // show inventory view so the module keeps the QR scan button and captured UI
        showModuleView('inventory');

        // After entering module 5, open the camera scanner automatically
        setTimeout(async () => {
          try {
            const openBtn31 = document.getElementById('openQrBtn31');
            if (openBtn31) {
              // trigger existing handler which will open scanner and then show kardex/report
              openBtn31.click();
              return;
            }
            // fallback: call startQRScanner directly and show report when a code is returned
            if (window.startQRScanner) {
              const scanned = await window.startQRScanner();
              if (!scanned) return;
              let rec = records.find(r => String(r.code || '') === String(scanned));
              if (!rec && window.registerScannedCode) {
                rec = await window.registerScannedCode(scanned);
              } else {
                // mark scanned and update UI
                if (rec) { rec._scanned = true; rec._registeredAt = rec._registeredAt || new Date().toISOString(); }
                try { applyFilters(); renderCapturedList(); } catch (e) {}
              }
              if (!rec) return;

              // If labelInfo (fecha/ubic) is missing, open the label info modal and wait until saved before generating report
              const needInfo = !(rec.labelInfo && (rec.labelInfo.fecha || rec.labelInfo.ubic));
              if (needInfo && typeof window.openLabelInfoModalFor === 'function') {
                // Listen once for the labelInfoSaved event for this code
                const waiter = (ev) => {
                  try{
                    if(ev && ev.detail && String(ev.detail.code) === String(rec.code)){
                      window.removeEventListener('labelInfoSaved', waiter);
                      // refresh rec from records and open the report view
                      const updated = records.find(r=>String(r.code||'') === String(rec.code));
                      if(updated) {
                        // small delay to ensure UI settled
                        setTimeout(()=> openKardexModal(updated), 120);
                      }
                    }
                  }catch(e){}
                };
                window.addEventListener('labelInfoSaved', waiter);
                // open modal for user to fill fecha/ubic
                try{ window.openLabelInfoModalFor(rec.code); }catch(e){}
                return;
              }

              // If labelInfo already present, open kardex/report immediately
              if (rec) openKardexModal(rec);
            }
          } catch (err) {
            console.warn('Auto-open scanner (module 5) failed', err);
          }
        }, 300);

        // cleanup listeners
        userCancel.removeEventListener('click', onCancel);
        userConfirm.removeEventListener('click', onConfirm);
      };

      userCancel.addEventListener('click', onCancel);
      userConfirm.addEventListener('click', onConfirm);
    });
  }
});

/* Back / open main buttons inside module views */
document.addEventListener('DOMContentLoaded', ()=>{
  const backInv = document.getElementById('backFromInventory');
  const backRep = document.getElementById('backFromReports');
  const backRec = document.getElementById('backFromReception');
  const backLabels = document.getElementById('backFromLabels');
  const openInv = document.getElementById('openMainFromInventory');
  const openRep = document.getElementById('openMainFromReports');
  const openRec = document.getElementById('openMainFromReception');
  const openLabels = document.getElementById('openMainFromLabels');
  const focusSearchBtn = document.getElementById('focusSearchFromInventory');

  if(backInv) backInv.addEventListener('click', returnToSelector);
  if(backRep) backRep.addEventListener('click', returnToSelector);
  if(backRec) backRec.addEventListener('click', returnToSelector);
  if(backLabels) backLabels.addEventListener('click', returnToSelector);

  if(openInv) openInv.addEventListener('click', openMainFromModule);
  if(openRep) openRep.addEventListener('click', openMainFromModule);
  if(openRec) openRec.addEventListener('click', openMainFromModule);
  if(openLabels) openLabels.addEventListener('click', openMainFromModule);

  // wire "Buscar código" button: ensure inventory module is active, open main list and focus search
  if(focusSearchBtn) focusSearchBtn.addEventListener('click', ()=>{
    // activate inventory module view (keeps module state)
    showModuleView('inventory');
    // open the main list and focus the search input for immediate typing
    openMainFromModule();
    const s = document.getElementById('search');
    if(s){
      s.disabled = false;
      s.focus();
      // show suggestions for current value (helps user start typing/selecting)
      renderSuggestions(s.value || '');
    }
  });
});

/* ensure selector modal shown on initial load (app hidden until module chosen) */
document.getElementById('app').style.display = 'none';
if(modal){
  modal.style.display = 'flex';
}

/* Global helper: startQRScanner - opens a camera QR scanner modal and resolves with scanned payload (or null)
   This is used by the reception module QR button and by ingress flows that previously defined a local scanner. */
window.startQRScanner = async function startQRScanner(){
  return new Promise(async (resolve, reject)=>{
    // create modal if missing
    let qrModal = document.getElementById('qrScanModal');
    if(!qrModal){
      qrModal = document.createElement('div');
      qrModal.id = 'qrScanModal';
      qrModal.style.position = 'fixed';
      qrModal.style.inset = '0';
      qrModal.style.display = 'flex';
      qrModal.style.alignItems = 'center';
      qrModal.style.justifyContent = 'center';
      qrModal.style.background = 'linear-gradient(rgba(0,0,0,0.6), rgba(0,0,0,0.6))';
      qrModal.style.zIndex = 2200;
      qrModal.innerHTML = `
        <div style="background:#fff;border-radius:8px;padding:12px;max-width:420px;width:92%;box-shadow:0 8px 30px rgba(0,0,0,0.25);display:flex;flex-direction:column;gap:8px;align-items:center;">
          <div style="width:100%;display:flex;justify-content:space-between;align-items:center;">
            <div style="font-weight:700">Escanear QR del producto</div>
            <button id="qrCancelBtn" style="padding:6px 8px;border-radius:6px;border:1px solid #ddd;background:#fff;cursor:pointer;">Cancelar</button>
          </div>
          <video id="qrVideo" autoplay playsinline style="width:100%;background:#000;border-radius:6px;"></video>
          <canvas id="qrCanvas" style="display:none;"></canvas>
        </div>`;
      document.body.appendChild(qrModal);
    }

    const modal = document.getElementById('qrScanModal');
    const video = document.getElementById('qrVideo');
    const canvas = document.getElementById('qrCanvas');
    const cancelBtn = document.getElementById('qrCancelBtn');
    let stream = null;
    let scanning = true;
    let rafId = null;
    // clean up function
    const stop = ()=>{
      scanning = false;
      try{ if(rafId) cancelAnimationFrame(rafId); }catch(e){}
      try{ if(stream) stream.getTracks().forEach(t=>t.stop()); }catch(e){}
      if(modal) modal.style.display = 'none';
      resolve(null);
    };

    cancelBtn.onclick = (e)=>{ e.preventDefault(); stop(); };

    try{
      // request camera (rear preferred)
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      video.srcObject = stream;
      await video.play();
      modal.style.display = 'flex';
    }catch(err){
      modal.style.display = 'none';
      reject(new Error('No se pudo acceder a la cámara'));
      return;
    }

    // attempt to use BarcodeDetector API when available
    const useBarcodeDetector = (window.BarcodeDetector && BarcodeDetector.getSupportedFormats && typeof BarcodeDetector === 'function');
    let barcodeDetector = null;
    if(useBarcodeDetector){
      try{
        const supported = await BarcodeDetector.getSupportedFormats();
        if(supported && supported.includes('qr_code')){
          barcodeDetector = new BarcodeDetector({ formats: ['qr_code'] });
        } else {
          barcodeDetector = new BarcodeDetector({ formats: supported });
        }
      }catch(e){
        barcodeDetector = null;
      }
    }

    const ctx = canvas.getContext && canvas.getContext('2d');
    async function scanFrame(){
      if(!scanning) return;
      try{
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        if(vw && vh){
          canvas.width = vw;
          canvas.height = vh;
          ctx.drawImage(video, 0, 0, vw, vh);
          if(barcodeDetector){
            try{
              const imgBitmap = await createImageBitmap(canvas);
              const barcodes = await barcodeDetector.detect(imgBitmap);
              if(barcodes && barcodes.length){
                const payload = barcodes[0].rawValue || barcodes[0].raw || '';
                scanning = false;
                try{ stream.getTracks().forEach(t=>t.stop()); }catch(e){}
                modal.style.display = 'none';
                resolve(String(payload));
                return;
              }
            }catch(e){
              // fall through to jsQR fallback
            }
          } else {
            // fallback: use jsQR library (dynamically imported)
            const imageData = ctx.getImageData(0,0,canvas.width,canvas.height);
            if(window.jsQRLib){
              const code = window.jsQRLib(imageData.data, imageData.width, imageData.height);
              if(code && code.data){
                scanning = false;
                try{ stream.getTracks().forEach(t=>t.stop()); }catch(e){}
                modal.style.display = 'none';
                resolve(String(code.data));
                return;
              }
            } else {
              try{
                const mod = await import('https://esm.sh/jsqr@1.4.0');
                window.jsQRLib = mod.default || mod.jsQR || mod;
                const code = window.jsQRLib(imageData.data, imageData.width, imageData.height);
                if(code && code.data){
                  scanning = false;
                  try{ stream.getTracks().forEach(t=>t.stop()); }catch(e){}
                  modal.style.display = 'none';
                  resolve(String(code.data));
                  return;
                }
              }catch(e){}
            }
          }
        }
      }catch(err){
        // ignore single-frame errors
      }
      rafId = requestAnimationFrame(scanFrame);
    }

    // start loop
    rafId = requestAnimationFrame(scanFrame);
  });
};

/* Start: use DataLoader to fetch and parse records, then populate UI state */
DataLoader.loadFromTextFile('./data.txt').then(result=>{
  records = result.records;
  groups = Array.from(new Set(records.map(r=>r.group))).sort();
  // populate group filter
  groups.forEach(g=>{
    const opt = document.createElement('option');
    opt.value = g;
    opt.textContent = g;
    groupFilter.appendChild(opt);
  });
  applyFilters();
  // initial render of captured list (if any defaults were present)
  renderCapturedList();
  // ensure pallet UI reflects any pre-grouped items on load
  try{ updatePalletButtonState(); }catch(e){}
}).catch(err=>{
  console.error(err);
  tbody.innerHTML = `<tr><td colspan="4">Error al cargar data.txt</td></tr>`;
});

// --- New: register scanned QR codes as items and wrap startQRScanner to auto-register ---
(function(){
  // small helper: show a temporary top-centered notice (message in color) for a few seconds
  function showTempNotice(msg, color = 'crimson', duration = 1800){
    try{
      let n = document.getElementById('scanNotice');
      if(!n){
        n = document.createElement('div');
        n.id = 'scanNotice';
        n.style.position = 'fixed';
        n.style.top = '14px';
        n.style.left = '50%';
        n.style.transform = 'translateX(-50%)';
        n.style.zIndex = 4000;
        n.style.padding = '8px 14px';
        n.style.borderRadius = '8px';
        n.style.boxShadow = '0 8px 18px rgba(0,0,0,0.18)';
        n.style.fontWeight = '700';
        n.style.fontSize = '15px';
        n.style.pointerEvents = 'none';
        document.body.appendChild(n);
      }
      n.textContent = msg;
      n.style.color = color;
      n.style.background = 'rgba(255,255,255,0.92)';
      n.style.display = 'block';
      // clear any existing timer
      if(n._hideTimer) { clearTimeout(n._hideTimer); n._hideTimer = null; }
      n._hideTimer = setTimeout(()=>{ try{ n.style.display = 'none'; }catch(e){} }, duration);
    }catch(e){}
  }

  // create or reveal a record for a scanned code and update UI
  async function registerScannedCode(scanned){
    // ensure we handle Promise payloads (some callers may pass unresolved Promises)
    scanned = await Promise.resolve(scanned);
    if(!scanned) return null;
    const code = String(scanned).trim();
    if(!code) return null;

    // if record exists, update position and ensure it has at least a unit registered
    let rec = records.find(r=>r.code === code);
    if(rec) {
      const idx = records.findIndex(r=>r.code === code);
      if(idx > -1){
        const [ex] = records.splice(idx,1);
        records.unshift(ex);
      }
      // mark as scanned but do NOT auto-fill physicalExist (keep it empty so UI shows "-")
      if(receptionMode){
        rec._scanned = true;
      }
      // show temporary notice when an already-registered product is scanned
      try{ showTempNotice('Producto registrado', 'crimson'); }catch(e){}
      try{ applyFilters(); renderCapturedList(); }catch(e){}
      // also populate label input if Labels module is open or the user wants to print immediately
      try{
        const lInput = document.getElementById('labelCodeInput');
        if(lInput){
          lInput.value = code;
        }
      }catch(e){}
      return rec;
    }

    // attempt to find description from loaded dataset by code (best-effort)
    let foundDesc = `Escaneado: ${code}`;
    const known = records.find(r=>r.code === code);
    if(known && known.desc) foundDesc = known.desc;

    // create minimal record for scanned code; in reception we store units and observations fields
    rec = {
      code,
      desc: foundDesc,
      group: '',
      cost: 0,
      counts: [],
      physicalExist: '',     // default to empty so UI shows "-" for scanned items
      observations: '',      // free-text observations column
      _scanned: true,
      _registeredAt: new Date().toISOString()
    };

    // add to the top of records so it appears immediately in reception table
    records.unshift(rec);

    try{
      applyFilters();
      // render main list and the reception-style captured list
      render();
      renderCapturedList();
      // ensure pallet UI updates for newly registered scanned items
      try{ updatePalletButtonState(); }catch(e){}
      // populate label input so module 4 can act immediately
      try{
        const lInput = document.getElementById('labelCodeInput');
        if(lInput){
          lInput.value = code;
        }
      }catch(e){}
    }catch(e){}

    return rec;
  }

  // event handler for the "Escanear QR" button inside Reception view
  const openQrBtn = document.getElementById('openQrBtn');
  if(openQrBtn){
    openQrBtn.addEventListener('click', async (ev)=>{
      ev.preventDefault();
      ev.stopPropagation();
      try{
        const scanned = await window.startQRScanner && window.startQRScanner();
        if(!scanned) return;
        // register item and show it in main window
        const rec = await registerScannedCode(scanned);
        // set search to the scanned code
        try{ searchEl.value = scanned; }catch(e){}
        // ensure the app/main list is visible
        openMainFromModule();
        // small delay to let UI settle, then show scanned item in list without opening existence modal
        setTimeout(()=>{
          if(rec){
            receptionMode = true;
            try{ applyFilters(); renderCapturedList(); }catch(e){}
          }
        }, 200);
      }catch(err){
        console.warn('QR scan/register failed', err);
      }
    });
  }

  // NEW: event handler for the "Escanear QR" button inside Module 5 (inventoryReceptionView31 / "5. Generar Informe")
  // When a QR is scanned here, open a dedicated report window showing full information (including fecha y ubicación) for the scanned code.
  const openQrBtn31 = document.getElementById('openQrBtn31');
  if(openQrBtn31){
    openQrBtn31.addEventListener('click', async (ev)=>{
      ev.preventDefault();
      ev.stopPropagation();
      try{
        const scanned = await window.startQRScanner && window.startQRScanner();
        if(!scanned) return;

        // ensure record exists or register a scanned placeholder
        let rec = records.find(r => String(r.code || '') === String(scanned));
        if(!rec){
          rec = await registerScannedCode(scanned);
        } else {
          rec._scanned = true;
          rec._registeredAt = rec._registeredAt || new Date().toISOString();
        }

        // update UI lists
        openMainFromModule();
        try{ applyFilters(); renderCapturedList(); }catch(e){}

        // Build and open a report window that includes ubicación and fecha (from rec.labelInfo if present)
        if(rec){
          const info = rec.labelInfo || {};
          const fecha = info.fecha || '';
          const ubic = info.ubic || '';
          const countsHtml = (Array.isArray(rec.counts) && rec.counts.length)
            ? `<table style="width:100%;border-collapse:collapse;margin-top:8px;">
                 <thead><tr><th style="text-align:left;padding:6px;border-bottom:1px solid #ddd">Fecha</th>
                 <th style="text-align:left;padding:6px;border-bottom:1px solid #ddd">Tipo</th>
                 <th style="text-align:right;padding:6px;border-bottom:1px solid #ddd">Cantidad</th>
                 <th style="text-align:left;padding:6px;border-bottom:1px solid #ddd">Nota</th>
                 <th style="text-align:left;padding:6px;border-bottom:1px solid #ddd">Caducidad</th>
                 <th style="text-align:left;padding:6px;border-bottom:1px solid #ddd">Estatus</th></tr></thead>
                 <tbody>
                   ${rec.counts.slice().reverse().map(ent=>{
                      const d = ent.date ? new Date(ent.date).toLocaleString() : '';
                      const qty = (typeof ent.qty !== 'undefined') ? Utils.formatNumber(ent.qty) : '';
                      const note = ent.note || '';
                      const expiry = ent.expiryDate || '';
                      const status = ent.status || '';
                      return `<tr>
                        <td style="padding:6px;border-bottom:1px solid #f2f2f2">${d}</td>
                        <td style="padding:6px;border-bottom:1px solid #f2f2f2">${ent.type||''}</td>
                        <td style="padding:6px;text-align:right;border-bottom:1px solid #f2f2f2">${qty}</td>
                        <td style="padding:6px;border-bottom:1px solid #f2f2f2">${escapeHtml(note)}</td>
                        <td style="padding:6px;border-bottom:1px solid #f2f2f2">${escapeHtml(expiry)}</td>
                        <td style="padding:6px;border-bottom:1px solid #f2f2f2">${escapeHtml(status)}</td>
                      </tr>`;
                   }).join('')}
                 </tbody>
               </table>`
            : '<div style="margin-top:8px;color:#666">No hay registros de conteo.</div>';

          const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=300x300&data=${encodeURIComponent(String(rec.code || ''))}`;

          const win = window.open('', '_blank', 'width=820,height=760');
          if(!win){
            alert('No se pudo abrir la ventana de informe. Verifique el bloqueador de ventanas emergentes.');
            return;
          }

          const docHtml = `<!doctype html>
            <html>
              <head>
                <meta charset="utf-8" />
                <title>Informe - ${escapeHtml(rec.code)}</title>
                <style>
                  body{font-family:Inter,system-ui,Arial;margin:18px;color:#111;background:#fff}
                  .header{display:flex;align-items:center;gap:12px}
                  .qr{width:120px;height:120px;flex:0 0 120px}
                  .meta{flex:1}
                  .meta h2{margin:0 0 6px 0;font-size:18px}
                  .meta p{margin:2px 0;color:#444}
                  .section{margin-top:12px;padding-top:10px;border-top:1px solid #eee}
                  .actions{position:fixed;right:18px;top:18px}
                  .actions button{padding:8px 10px;border-radius:6px;border:1px solid #ccc;background:#f7f7f7;cursor:pointer;margin-left:6px}
                  table{width:100%;border-collapse:collapse}
                </style>
              </head>
              <body>
                <div class="actions" role="toolbar" aria-label="Acciones">
                  <button id="printBtn">Imprimir</button>
                  <button id="closeBtn">Cerrar</button>
                </div>
                <div class="header" role="banner">
                  <div class="qr"><img src="${qrUrl}" alt="QR ${escapeHtml(rec.code)}" style="width:100%;height:100%;object-fit:contain;border:0" /></div>
                  <div class="meta">
                    <h2>${escapeHtml(rec.code)} — ${escapeHtml(rec.desc || '')}</h2>
                    <p><strong>Grupo:</strong> ${escapeHtml(rec.group || '')}</p>
                    <p><strong>Costo:</strong> $${Utils.formatMoney(rec.cost || 0)}</p>
                    <p><strong>Fecha elaboración:</strong> ${escapeHtml(fecha)}</p>
                    <p><strong>Ubicación:</strong> ${escapeHtml(ubic)}</p>
                    <p><strong>Registro:</strong> ${(rec._registeredAt) ? new Date(rec._registeredAt).toLocaleString() : '—'}</p>
                  </div>
                </div>

                <div class="section" aria-labelledby="countsTitle">
                  <h3 id="countsTitle">Historial de Conteos</h3>
                  ${countsHtml}
                </div>

                <script>
                  document.getElementById('printBtn').addEventListener('click', function(){ window.print(); });
                  document.getElementById('closeBtn').addEventListener('click', function(){ window.close(); });
                </script>
              </body>
            </html>`;

          win.document.open();
          win.document.write(docHtml);
          win.document.close();
        }

      }catch(err){
        console.warn('QR scan/register failed (module 5)', err);
      }
    });
  }

  // Wrap the existing global startQRScanner so all places that call it will auto-register scanned codes.
  // If the scanned payload contains multiple codes (comma/newline/semicolon/pipe separated), split and register each.
  if(window.startQRScanner && !window._startQRScannerWrapped){
    const orig = window.startQRScanner;
    window.startQRScanner = async function(){
      try{
        const payload = await orig.apply(this, arguments);
        if(!payload) return payload;

        // If payload is JSON with structure { code, fecha, ubic, ... } extract values; otherwise treat as raw string
        let parsed = null;
        const raw = String(payload || '').trim();
        try{
          parsed = JSON.parse(raw);
        }catch(e){
          parsed = null;
        }

        // helper to handle single registration and persist labelInfo if present
        const handleSingle = async (value, infoObj) => {
          // if value seems empty, skip
          if(!value) return null;
          // register the code (this will create a placeholder record if missing)
          const rec = await registerScannedCode(value);
          if(rec && infoObj){
            // persist fecha/ubic into record.labelInfo so Module 5 can display them
            try{
              rec.labelInfo = rec.labelInfo || {};
              if(typeof infoObj.fecha !== 'undefined' && infoObj.fecha !== null && String(infoObj.fecha).trim() !== ''){
                rec.labelInfo.fecha = String(infoObj.fecha).trim();
              }
              if(typeof infoObj.ubic !== 'undefined' && infoObj.ubic !== null && String(infoObj.ubic).trim() !== ''){
                rec.labelInfo.ubic = String(infoObj.ubic).trim();
              }
              // update UI after attaching label info
              try{ renderCapturedList(); applyFilters(); }catch(e){}
            }catch(e){}
          }
          return rec;
        };

        // If parsed JSON with code property -> treat as single JSON payload
        if(parsed && typeof parsed === 'object' && (parsed.code || parsed.codigo || parsed.Codigo)){
          const codeVal = parsed.code || parsed.codigo || parsed.Codigo;
          await handleSingle(String(codeVal).trim(), { fecha: parsed.fecha || parsed.fechaElaboracion || parsed.fecha_elab || parsed.fecha_elaboracion, ubic: parsed.ubic || parsed.ubicacion || parsed.location });
          return payload;
        }

        // Normalize and detect multiple codes using common separators (only when payload is plain string)
        const multiple = /[,;\|\n]/.test(raw);
        if(multiple){
          // split and trim, ignore empties
          const parts = raw.split(/[,;\|\n]+/).map(s=>String(s).trim()).filter(Boolean);
          if(parts.length === 0){
            // fallback to single registration
            try{ await handleSingle(raw, null); }catch(e){}
            return payload;
          }

          // For each code, try to register it. In reception mode we also increment physicalExist by 1 when appropriate
          let registeredCount = 0;
          for(const code of parts){
            try{
              const rec = await handleSingle(code, null);
              if(rec){
                registeredCount++;
                // in reception mode, increment physicalExist by 1 so totals reflect the scanned bundle
                if(receptionMode){
                  try{
                    const prev = (typeof rec.physicalExist !== 'undefined' && rec.physicalExist !== '') ? Number(rec.physicalExist) : 0;
                    rec.physicalExist = prev + 1;
                    // also add a minimal counts entry to track the reception increment
                    if(!Array.isArray(rec.counts)) rec.counts = [];
                    rec.counts.push({
                      date: new Date().toISOString(),
                      type: 'fisico',
                      qty: 1,
                      note: 'Registro por escaneo múltiple',
                      status: 'Buen estado'
                    });
                    if(!rec._registeredAt) rec._registeredAt = new Date().toISOString();
                  }catch(e){}
                }
              }
            }catch(e){}
          }

          // refresh UI to show updates and set the search to the first code for quick access
          try{
            applyFilters();
            renderCapturedList();
            if(parts.length) {
              try{ searchEl.value = parts[0]; }catch(e){}
            }
            // show a small summary notice with total registered from the scanned payload
            try{
              const msg = `Escaneo múltiple: ${registeredCount} código(s) registrados`;
              try{
                let n = document.getElementById('scanNotice');
                if(!n){
                  n = document.createElement('div');
                  n.id = 'scanNotice';
                  n.style.position = 'fixed';
                  n.style.top = '14px';
                  n.style.left = '50%';
                  n.style.transform = 'translateX(-50%)';
                  n.style.zIndex = 4000;
                  n.style.padding = '8px 14px';
                  n.style.borderRadius = '8px';
                  n.style.boxShadow = '0 8px 18px rgba(0,0,0,0.18)';
                  n.style.fontWeight = '700';
                  n.style.fontSize = '15px';
                  n.style.pointerEvents = 'none';
                  document.body.appendChild(n);
                }
                n.textContent = msg;
                n.style.color = 'crimson';
                n.style.background = 'rgba(255,255,255,0.92)';
                n.style.display = 'block';
                if(n._hideTimer) { clearTimeout(n._hideTimer); n._hideTimer = null; }
                n._hideTimer = setTimeout(()=>{ try{ n.style.display = 'none'; }catch(e){} }, 1800);
              }catch(e){}
            }catch(e){}
          }catch(e){}
          return payload;
        }

        // single plain-string code path (no splitting, not JSON)
        try{
          await handleSingle(raw, null);
        }catch(e){}
        return payload;
      }catch(e){
        throw e;
      }
    };
    window._startQRScannerWrapped = true;
  }

  // expose register helper globally for potential other uses
  window.registerScannedCode = registerScannedCode;
})();

/* --- Mini calculator logic: handle digits, ops, =, clear and paste --- */
(function(){
  const calc = document.getElementById('miniCalc');
  if(!calc) return;

  const display = calc.querySelector('#calcDisplay');
  const keys = calc.querySelector('.calc-keys');

  // Calculator state
  let state = {
    displayValue: '0',
    firstOperand: null,
    operator: null,
    waitingForSecond: false
  };

  function updateDisplay(){
    if(display) display.textContent = state.displayValue;
  }

  function inputDigit(d){
    if(state.waitingForSecond){
      state.displayValue = String(d);
      state.waitingForSecond = false;
    } else {
      state.displayValue = (state.displayValue === '0') ? String(d) : (state.displayValue + String(d));
    }
  }

  function inputDecimal(dot){
    if(state.waitingForSecond){
      state.displayValue = '0' + dot;
      state.waitingForSecond = false;
      return;
    }
    if(!state.displayValue.includes(dot)){
      state.displayValue += dot;
    }
  }

  function handleOperator(nextOperator){
    const inputValue = parseFloat(state.displayValue);
    if(state.operator && state.waitingForSecond){
      state.operator = nextOperator;
      return;
    }
    if(state.firstOperand === null && !isNaN(inputValue)){
      state.firstOperand = inputValue;
    } else if(state.operator){
      const result = performCalculation(state.operator, state.firstOperand, inputValue);
      state.displayValue = String((Math.round((result + Number.EPSILON) * 1000000) / 1000000));
      state.firstOperand = result;
    }
    state.waitingForSecond = true;
    state.operator = nextOperator;
  }

  function performCalculation(op, a, b){
    a = Number(a); b = Number(b);
    switch(op){
      case '+': return a + b;
      case '-': return a - b;
      case '*': return a * b;
      case '/': return b === 0 ? 0 : a / b;
    }
    return b;
  }

  function calculateEquals(){
    if(state.operator === null || state.firstOperand === null) return;
    const inputValue = parseFloat(state.displayValue);
    const result = performCalculation(state.operator, state.firstOperand, inputValue);
    state.displayValue = String((Math.round((result + Number.EPSILON) * 1000000) / 1000000));
    state.firstOperand = null;
    state.operator = null;
    state.waitingForSecond = false;
  }

  function clearAll(){
    state.displayValue = '0';
    state.firstOperand = null;
    state.operator = null;
    state.waitingForSecond = false;
  }

  // Button click handling delegated to keys container
  keys.addEventListener('click', (ev)=>{
    const btn = ev.target.closest('button');
    if(!btn) return;
    ev.preventDefault();
    ev.stopPropagation();

    if(btn.classList.contains('calc-key')){
      const val = btn.getAttribute('data-val');
      if(val === '.') inputDecimal('.');
      else inputDigit(val);
      updateDisplay();
      return;
    }

    if(btn.classList.contains('calc-op')){
      const op = btn.getAttribute('data-op');
      handleOperator(op);
      updateDisplay();
      return;
    }

    if(btn.classList.contains('calc-eq') || btn.id === 'calcEquals'){
      calculateEquals();
      updateDisplay();
      return;
    }

    if(btn.classList.contains('calc-action') && btn.id === 'calcClear'){
      clearAll();
      updateDisplay();
      return;
    }

    if(btn.classList.contains('calc-action') && btn.id === 'calcPaste'){
      // paste the current display value into existence física input (if modal open)
      const phys = document.getElementById('existPhysical') || document.getElementById('existPhysicalInput') || existPhysicalInput;
      if(phys){
        // ensure numeric string normalized (remove leading +)
        let v = state.displayValue.replace(/^\+/, '');
        // if it's empty or not a number, do nothing
        if(v === '' || isNaN(Number(v))) return;
        phys.value = v;
        phys.focus();
      }
      return;
    }
  });

  // keyboard support while calc focused: optional small helper
  calc.addEventListener('keydown', (ev)=>{
    const k = ev.key;
    if(/\d/.test(k)) { inputDigit(k); updateDisplay(); ev.preventDefault(); }
    else if(k === '.' || k === ','){ inputDecimal('.'); updateDisplay(); ev.preventDefault(); }
    else if(k === '+'||k === '-'||k === '*'||k ==='/'){ handleOperator(k); updateDisplay(); ev.preventDefault(); }
    else if(k === 'Enter' || k === '='){ calculateEquals(); updateDisplay(); ev.preventDefault(); }
    else if(k === 'Escape'){ clearAll(); updateDisplay(); ev.preventDefault(); }
  });

  // initialize
  updateDisplay();

  // wire the calculator "Cerrar" button to hide the mini calculator cleanly
  const calcCloseBtn = document.getElementById('calcClose');
  if(calcCloseBtn){
    calcCloseBtn.addEventListener('click', (ev)=>{
      ev.preventDefault();
      ev.stopPropagation();
      const mc = document.getElementById('miniCalc');
      if(mc){
        mc.style.display = 'none';
        mc.setAttribute('aria-hidden','true');
      }
      // return focus to physical existence input if present
      const phys = document.getElementById('existPhysical') || existPhysicalInput;
      if(phys) phys.focus();
    });
  }
})();

// --- Labels module: register code -> ask count -> generate printable labels with QR ---
(function(){
  const labelCodeInput = document.getElementById('labelCodeInput');
  const labelRegisterBtn = document.getElementById('labelRegisterBtn');
  const labelCountModal = document.getElementById('labelCountModal');
  const labelCountInput = document.getElementById('labelCountInput');
  const labelCountCancel = document.getElementById('labelCountCancel');
  const labelCountConfirm = document.getElementById('labelCountConfirm');
  const labelPrintArea = document.getElementById('labelPrintArea');

  if(!labelRegisterBtn || !labelCountModal || !labelCountInput || !labelCountConfirm || !labelPrintArea) {
    // missing elements: nothing to wire
    return;
  }

  function openLabelCountModal(code){
    labelCountInput.value = 1;
    labelCountModal.dataset.code = code || '';
    labelCountModal.style.display = 'flex';
    setTimeout(()=> labelCountInput.focus(), 80);
  }

  function closeLabelCountModal(){
    labelCountModal.style.display = 'none';
    labelCountModal.dataset.code = '';
  }

  // create a simple label node: code, description (if known) and QR image (external generator)
  function createLabelNode(code, desc, index, info){
    const wrapper = document.createElement('div');
    wrapper.style.boxSizing = 'border-box';
    wrapper.style.width = '190px';
    wrapper.style.height = '140px';
    wrapper.style.border = '1px solid rgba(0,0,0,0.08)';
    wrapper.style.borderRadius = '6px';
    wrapper.style.display = 'inline-block';
    wrapper.style.margin = '6px';
    wrapper.style.padding = '8px';
    wrapper.style.verticalAlign = 'top';
    wrapper.style.background = '#fff';
    wrapper.style.fontFamily = 'Inter, system-ui, Arial';
    wrapper.style.color = '#111';

    const codeEl = document.createElement('div');
    codeEl.style.fontWeight = '800';
    codeEl.style.fontSize = '13px';
    codeEl.style.marginBottom = '6px';
    codeEl.textContent = code || '';

    const descEl = document.createElement('div');
    descEl.style.fontSize = '11px';
    descEl.style.color = '#444';
    descEl.style.height = '28px';
    descEl.style.overflow = 'hidden';
    descEl.style.marginBottom = '6px';
    descEl.textContent = desc || '';

    // Add fecha / ubicación lines (if provided)
    const metaWrap = document.createElement('div');
    metaWrap.style.fontSize = '10px';
    metaWrap.style.color = '#333';
    metaWrap.style.lineHeight = '1.1';
    metaWrap.style.marginTop = '4px';
    if(info && (info.fecha || info.ubic)){
      if(info.fecha){
        const f = document.createElement('div');
        f.style.fontSize = '10px';
        f.style.color = '#666';
        f.textContent = `Fecha: ${info.fecha}`;
        metaWrap.appendChild(f);
      }
      if(info.ubic){
        const u = document.createElement('div');
        u.style.fontSize = '10px';
        u.style.color = '#666';
        u.textContent = `Ubicación: ${info.ubic}`;
        metaWrap.appendChild(u);
      }
    }

    const qrWrap = document.createElement('div');
    qrWrap.style.display = 'flex';
    qrWrap.style.justifyContent = 'center';
    qrWrap.style.alignItems = 'center';

    // Build QR payload including code + fecha + ubic (JSON encoded) and use remote QR generator
    const qr = document.createElement('img');
    const infoFecha = info && info.fecha ? info.fecha : '';
    const infoUbic = info && info.ubic ? info.ubic : '';
    const payloadObj = { code: String(code || ''), fecha: infoFecha, ubic: infoUbic };
    const encodedPayload = encodeURIComponent(JSON.stringify(payloadObj));
    // https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=...
    qr.src = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodedPayload}`;
    qr.alt = 'QR';
    qr.style.width = '72px';
    qr.style.height = '72px';
    qr.style.display = 'block';
    qr.style.border = '0';
    qrWrap.appendChild(qr);

    // QR first, then code, then description and metadata
    wrapper.appendChild(qrWrap);
    wrapper.appendChild(codeEl);
    wrapper.appendChild(descEl);
    if(metaWrap.children.length) wrapper.appendChild(metaWrap);

    return wrapper;
  }

  async function generateAndPrintLabels(code, count){
    // If the code is part of a grouped pallet, avoid generating individual labels/QR for it.
    // Inform the user and suggest generating the pallet QR instead.
    try{
      if(window._palletGroup && window._palletGroup.has(String(code))){
        alert('Este código está agrupado en un pallet; no se generarán etiquetas individuales. Use "Generar QR Pallet" para obtener el QR que contiene los códigos agrupados.');
        return;
      }
    }catch(e){/* ignore and continue */}

    // find record description if exists
    const rec = records.find(r=>r.code === code);
    const desc = rec ? rec.desc : '';

    // clear print area and prepare it (kept for potential inline fallback)
    labelPrintArea.innerHTML = '';
    labelPrintArea.style.display = 'block';
    labelPrintArea.style.padding = '18px';
    labelPrintArea.style.background = '#fff';

    // create labels in the hidden print area so remote QR images will start loading
    // include stored label info (fecha/ubic) on each label if available
    const recInfo = (records.find(r=>String(r.code||'') === String(code)) || {}).labelInfo || {};
    for(let i=0;i<count;i++){
      const node = createLabelNode(code, desc, i, recInfo);
      labelPrintArea.appendChild(node);
    }

    // show a transient "Generando etiquetas" overlay for 7 seconds (and wait for images) to allow QR generation
    let overlay = document.getElementById('labelGeneratingOverlay');
    if(!overlay){
      overlay = document.createElement('div');
      overlay.id = 'labelGeneratingOverlay';
      overlay.style.position = 'fixed';
      overlay.style.inset = '0';
      overlay.style.display = 'flex';
      overlay.style.alignItems = 'center';
      overlay.style.justifyContent = 'center';
      overlay.style.background = 'linear-gradient(rgba(0,0,0,0.45), rgba(0,0,0,0.45))';
      overlay.style.zIndex = 9999;
      overlay.innerHTML = `<div style="background:#fff;padding:14px 18px;border-radius:10px;font-weight:800;box-shadow:0 8px 28px rgba(0,0,0,0.25);">Generando etiquetas…</div>`;
      document.body.appendChild(overlay);
    } else {
      overlay.style.display = 'flex';
    }

    // Wait up to 7 seconds for all QR images inside labelPrintArea to load; fallback to timing if some never load.
    const imgs = Array.from(labelPrintArea.querySelectorAll('img'));
    const loadPromises = imgs.map(img => {
      return new Promise(res => {
        if(img.complete && img.naturalWidth > 0){
          return res(true);
        }
        const onLoad = ()=>{ cleanup(); res(true); };
        const onErr = ()=>{ cleanup(); res(false); };
        function cleanup(){
          img.removeEventListener('load', onLoad);
          img.removeEventListener('error', onErr);
        }
        img.addEventListener('load', onLoad);
        img.addEventListener('error', onErr);
      });
    });

    // race between all images finishing and a 7s timeout to ensure preview appears only after generation period
    try{
      await Promise.race([
        Promise.all(loadPromises),
        new Promise(res => setTimeout(res, 7000))
      ]);
    }catch(e){
      // ignore and proceed to ensure UI unblocks
    }

    // hide overlay only after wait or images done
    overlay.style.display = 'none';

    // open a new preview window with the generated QR labels (no automatic printing)
    const previewWindow = window.open('', '_blank', 'width=900,height=700');
    if(!previewWindow){
      // fallback: show inline preview area in current window (no print)
      labelPrintArea.style.display = 'block';
      alert('Vista previa abierta en la misma ventana. Si quieres imprimir, usa la opción de impresión del navegador.');
      return;
    }

    // Build minimal preview document (QR URLs already in the DOM so external service will be contacted again in new window)
    // include fecha/ubicación in preview (if present)
    const recPreviewInfo = (records.find(r=>String(r.code||'') === String(code)) || {}).labelInfo || {};
    const fechaHtml = recPreviewInfo && recPreviewInfo.fecha ? `<div style="font-size:11px;color:#666;margin-top:6px;">Fecha: ${escapeHtml(recPreviewInfo.fecha)}</div>` : '';
    const ubicHtml = recPreviewInfo && recPreviewInfo.ubic ? `<div style="font-size:11px;color:#666;margin-top:2px;">Ubicación: ${escapeHtml(recPreviewInfo.ubic)}</div>` : '';

    // Build QR payload for preview (JSON: code + fecha + ubic) so preview QR matches labels
    const infoPayloadObj = { code: String(code || ''), fecha: recPreviewInfo.fecha || '', ubic: recPreviewInfo.ubic || '' };
    const infoEncoded = encodeURIComponent(JSON.stringify(infoPayloadObj));
    const docHtml = `
      <!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Vista previa etiquetas - ${code}</title>
          <style>
            body{font-family:Inter,system-ui,Arial;margin:12px;background:#fff;color:#111}
            .label{box-sizing:border-box;width:190px;height:140px;border:1px solid rgba(0,0,0,0.08);border-radius:6px;display:inline-block;margin:6px;padding:8px;vertical-align:top;background:#fff;}
            .code{font-weight:800;font-size:13px;margin-bottom:6px;}
            .desc{font-size:11px;color:#444;height:28px;overflow:hidden;margin-bottom:6px;}
            .qr{display:flex;justify-content:center;align-items:center;}
            .meta{font-size:10px;color:#666;}
            .actions{position:fixed;top:10px;right:10px;z-index:9999;}
            .actions button{padding:8px 10px;border-radius:6px;border:1px solid #ccc;background:#f7f7f7;cursor:pointer;margin-left:6px;}
            @media print{
              @page { margin:8mm; }
              body{margin:0}
            }
          </style>
        </head>
        <body>
          <div class="actions">
            <button id="printBtn">Imprimir</button>
            <button id="closeBtn">Cerrar</button>
          </div>
          <div id="labelsContainer">
            ${[...Array(count)].map(()=>`
              <div class="label">
                <div class="qr"><img src="https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${infoEncoded}" alt="QR" style="width:72px;height:72px;border:0" /></div>
                <div class="code">${escapeHtml(code)}</div>
                <div class="desc">${escapeHtml(desc)}</div>
                <div class="meta">${fechaHtml}${ubicHtml}</div>
              </div>`).join('')}
          </div>
          <script>
            // wire buttons: user may print manually when ready
            document.getElementById('printBtn').addEventListener('click', function(){
              window.print();
            });
            document.getElementById('closeBtn').addEventListener('click', function(){
              window.close();
            });
          </script>
        </body>
      </html>
    `;
    // write preview (no auto-print)
    previewWindow.document.open();
    previewWindow.document.write(docHtml);
    previewWindow.document.close();
  }

  // small helper to escape HTML in template
  function escapeHtml(s){
    return String(s || '').replace(/[&<>"']/g, function(m){ return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[m]; });
  }

  // wire register button: register code (adds to Capturados) then open modal to choose count
  labelRegisterBtn.addEventListener('click', async (ev)=>{
    ev.preventDefault();
    const code = (labelCodeInput && labelCodeInput.value) ? String(labelCodeInput.value).trim() : '';
    if(!code){
      alert('Ingrese un código válido.');
      if(labelCodeInput) labelCodeInput.focus();
      return;
    }
    try{
      // registerScannedCode creates/marks the record and updates UI; await it for consistency
      if(typeof window.registerScannedCode === 'function'){
        await window.registerScannedCode(code);
      } else {
        // fallback: mark code manually if helper missing
        let rec = records.find(r=>String(r.code||'') === String(code));
        if(!rec){
          rec = { code, desc: `Escaneado: ${code}`, group: '', cost: 0, counts: [], physicalExist: '', _scanned: true, _registeredAt: new Date().toISOString() };
          records.unshift(rec);
        } else {
          rec._scanned = true;
          rec._registeredAt = rec._registeredAt || new Date().toISOString();
          const idx = records.findIndex(r=>String(r.code||'') === String(code));
          if(idx > -1){
            const [item] = records.splice(idx,1);
            records.unshift(item);
          }
        }
        try{ applyFilters(); renderCapturedList(); }catch(e){}
      }

      // ensure UI shows the registered item immediately
      try{ applyFilters(); renderCapturedList(); }catch(e){}

    }catch(err){
      console.warn('registerScannedCode failed', err);
    }

    // then ask for number of labels
    openLabelCountModal(code);
  });

  // Excel import handler: reads only column A, trims, ignores empty rows, deduplicates, crosses with records and auto-registers matches
  if(excelImportBtn && excelInput){
    excelImportBtn.addEventListener('click', async (ev)=>{
      ev.preventDefault();
      ev.stopPropagation();
      const f = excelInput.files && excelInput.files[0];
      if(!f){
        alert('Seleccione un archivo Excel (.xlsx / .xls) antes de importar.');
        return;
      }

      // show processing overlay
      let overlay = document.getElementById('labelGeneratingOverlay');
      if(!overlay){
        overlay = document.createElement('div');
        overlay.id = 'labelGeneratingOverlay';
        overlay.style.position = 'fixed';
        overlay.style.inset = '0';
        overlay.style.display = 'flex';
        overlay.style.alignItems = 'center';
        overlay.style.justifyContent = 'center';
        overlay.style.background = 'linear-gradient(rgba(0,0,0,0.45), rgba(0,0,0,0.45))';
        overlay.style.zIndex = 9999;
        overlay.innerHTML = `<div style="background:#fff;padding:14px 18px;border-radius:10px;font-weight:800;box-shadow:0 8px 28px rgba(0,0,0,0.25);">Procesando archivo…</div>`;
        document.body.appendChild(overlay);
      }
      overlay.style.display = 'flex';

      try{
        const XLSXmod = await import('https://esm.sh/xlsx@0.18.5');
        const arrayBuffer = await f.arrayBuffer();
        const wb = XLSXmod.read(arrayBuffer, { type: 'array' });
        if(!wb || !Array.isArray(wb.SheetNames) || wb.SheetNames.length === 0){
          alert('El archivo no contiene hojas válidas.');
          overlay.style.display = 'none';
          return;
        }
        const firstSheet = wb.Sheets[wb.SheetNames[0]];
        if(!firstSheet){
          alert('No se encontró la primera hoja en el archivo Excel.');
          overlay.style.display = 'none';
          return;
        }
        const rows = XLSXmod.utils.sheet_to_json(firstSheet, { header: 1, raw: false, defval: '' });
        if(!Array.isArray(rows) || rows.length === 0){
          alert('La hoja está vacía.');
          overlay.style.display = 'none';
          return;
        }

        // Collect, trim and dedupe column A
        const collected = [];
        for(const r of rows){
          if(!r || !Array.isArray(r)) continue;
          const raw = r[0];
          if(typeof raw === 'undefined' || raw === null) continue;
          const trimmed = String(raw).trim();
          if(trimmed !== '') collected.push(trimmed);
        }
        // deduplicate preserving order
        const seen = new Set();
        const deduped = [];
        for(const c of collected){
          if(!seen.has(c)){
            seen.add(c);
            deduped.push(c);
          }
        }

        // If the first row contains a concatenated list of many codes (separated by commas/;| or newlines),
        // remove that aggregated first-row entry so it doesn't pollute the per-code cross-check.
        if(deduped.length > 0 && /[,;\|\n]/.test(deduped[0])){
          // drop the combined entry (it usually lists all codes in one cell)
          deduped.shift();
        }

        if(deduped.length === 0){
          alert('No se encontraron códigos en la columna A (o la columna A está vacía).');
          overlay.style.display = 'none';
          return;
        }

        // Cross-check against loaded records: exact match on code
        const foundCodes = [];
        const notFoundCodes = [];
        for(const c of deduped){
          const rec = records.find(r => String(r.code || '') === String(c));
          if(rec){
            foundCodes.push(c);
            // mark as scanned/registered and move to top for visibility
            rec._scanned = true;
            rec._registeredAt = rec._registeredAt || new Date().toISOString();
            // do not auto-set physicalExist; keep behavior consistent with scanning flow
            // move to top of records array
            const idx = records.findIndex(r=>String(r.code||'') === String(c));
            if(idx > -1){
              const [item] = records.splice(idx,1);
              records.unshift(item);
            }
          } else {
            notFoundCodes.push(c);
          }
        }

        // store results globally
        window.importedLabelCodes = deduped;
        window.importedLabelMatches = { found: foundCodes.slice(), notFound: notFoundCodes.slice() };

        // Update UI: show only matched records in the main list and in the captured list
        if(foundCodes.length > 0){
          // render main table showing only matched records
          const matchedRecords = records.filter(r => foundCodes.includes(String(r.code)));
          render(matchedRecords);
          // ensure captured list shows these items (they are marked _scanned)
          renderCapturedList();
          // prefill labelCodeInput with first found code
          if(labelCodeInput) labelCodeInput.value = foundCodes[0];
        } else {
          // if none matched, keep full list but notify user
          render(records);
          renderCapturedList();
        }

        // show summary counts
        const total = deduped.length;
        const found = foundCodes.length;
        const notFound = notFoundCodes.length;
        alert(`Importación completada: ${total} código(s) leídos desde la columna A.\n\nEncontrados: ${found}\nNo encontrados: ${notFound}`);

        // If there are not-found codes, place them in window for inspection and copy-to-clipboard option
        if(notFoundCodes.length){
          window.notFoundFromLastImport = notFoundCodes.slice();
        } else {
          window.notFoundFromLastImport = [];
        }

      }catch(err){
        console.error('Excel import error', err);
        alert('Error al procesar el archivo Excel: ' + (err && err.message ? err.message : String(err)));
      } finally {
        // hide overlay
        overlay.style.display = 'none';
      }
    });
  }

  // modal cancel/confirm
  labelCountCancel.addEventListener('click', (ev)=>{
    ev.preventDefault();
    closeLabelCountModal();
  });
  labelCountConfirm.addEventListener('click', async (ev)=>{
    ev.preventDefault();
    const code = labelCountModal.dataset.code || (labelCodeInput ? labelCodeInput.value.trim() : '');
    const cnt = Math.max(1, parseInt(labelCountInput.value,10) || 1);
    closeLabelCountModal();
    // generate and print labels
    try{
      await generateAndPrintLabels(code, cnt);
    }catch(err){
      console.error('Error generando etiquetas', err);
      alert('Error al generar etiquetas.');
    }
  });

  // also allow pressing Enter in the code input to trigger register
  if(labelCodeInput){
    labelCodeInput.addEventListener('keydown', (ev)=>{
      if(ev.key !== 'Enter') return;
      ev.preventDefault();
      const raw = String(labelCodeInput.value || '').trim();
      // if user typed a 5-digit code try to find the matching record and open the modal directly
      if(/^\d{5}$/.test(raw)){
        const matched = records.find(r => String(r.code || '') === raw);
        if(matched){
          // prefill and open modal for that exact code
          try{
            labelCodeInput.value = raw;
            window.openLabelCountModal && window.openLabelCountModal(raw);
            return;
          }catch(e){}
        }
      }
      // fallback to normal register button (which will prompt if code empty)
      labelRegisterBtn.click();
    });
  }

  // expose helper so other modules (capturados) can open the label count modal prefilled
  window.openLabelCountModal = openLabelCountModal;

  // --- NEW: label info modal creator & opener (captures producto, lote, fecha y ubicación) ---
  (function(){
    // create singleton modal for capturing label info
    let labelInfoModal = document.getElementById('labelInfoModal');
    if(!labelInfoModal){
      labelInfoModal = document.createElement('div');
      labelInfoModal.id = 'labelInfoModal';
      labelInfoModal.className = 'modal';
      labelInfoModal.style.display = 'none';
      labelInfoModal.innerHTML = `
        <div class="modal-card" style="max-width:420px;">
          <h3 style="margin:0 0 8px 0">Información del producto</h3>
          <div style="display:flex;flex-direction:column;gap:8px;">
            <label style="font-weight:700;color:#fff;text-align:left;">Código</label>
            <input id="infoCode" type="text" disabled style="padding:10px;border-radius:8px;border:0;background:#f6f6f6;color:#111;" />
            <label style="font-weight:700;color:#fff;text-align:left;">Producto</label>
            <input id="infoProducto" type="text" placeholder="Nombre del producto" style="padding:10px;border-radius:8px;border:1px solid rgba(0,0,0,0.06);" />
            <label style="font-weight:700;color:#fff;text-align:left;">Lote</label>
            <input id="infoLote" type="text" placeholder="Lote" style="padding:10px;border-radius:8px;border:1px solid rgba(0,0,0,0.06);" />
            <div id="infoFechaWrap" style="display:block;">
              <label style="font-weight:700;color:#fff;text-align:left;">Fecha de elaboración</label>
              <input id="infoFecha" type="date" style="padding:10px;border-radius:8px;border:1px solid rgba(0,0,0,0.06);" />
            </div>
            <div id="infoUbicacionWrap" style="display:block;">
              <label style="font-weight:700;color:#fff;text-align:left;">Ubicación</label>
              <input id="infoUbicacion" type="text" placeholder="Ubicación (ej. Pasillo A3)" style="padding:10px;border-radius:8px;border:1px solid rgba(0,0,0,0.06);" />
            </div>
          </div>
          <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:12px;">
            <button id="infoCancel" class="secondary">Cancelar</button>
            <button id="infoSave" class="primary">Guardar</button>
          </div>
        </div>`;
      document.body.appendChild(labelInfoModal);

      // cancel
      labelInfoModal.querySelector('#infoCancel').addEventListener('click', ()=>{
        labelInfoModal.style.display = 'none';
      });

      // save: persist into matching record.labelInfo and emit a custom event so callers can continue processing (e.g. auto-generate reports)
      labelInfoModal.querySelector('#infoSave').addEventListener('click', ()=>{
        const code = (labelInfoModal.dataset.code || '').trim();
        if(!code){ labelInfoModal.style.display = 'none'; return; }
        const rec = records.find(r=>String(r.code||'') === String(code));
        if(!rec){ labelInfoModal.style.display = 'none'; return; }
        const producto = document.getElementById('infoProducto').value.trim();
        const lote = document.getElementById('infoLote').value.trim();
        const fecha = document.getElementById('infoFecha').value || '';
        const ubic = document.getElementById('infoUbicacion').value.trim();
        rec.labelInfo = { producto, lote, fecha, ubic };
        labelInfoModal.style.display = 'none';
        try{ renderCapturedList(); }catch(e){}
        try{
          if(typeof showTempNotice === 'function') showTempNotice('Información guardada', 'green', 1200);
        }catch(e){}
        // dispatch an application-wide event so any code waiting for the label info can proceed
        try{
          const ev = new CustomEvent('labelInfoSaved', { detail: { code: String(code) } });
          window.dispatchEvent(ev);
        }catch(e){}
      });
    }

    // opener used by label nodes
    window.openLabelInfoModalFor = function(code){
      if(!labelInfoModal) return;
      const rec = records.find(r=>String(r.code||'') === String(code));
      labelInfoModal.dataset.code = code || '';
      document.getElementById('infoCode').value = code || '';
      document.getElementById('infoProducto').value = rec && rec.labelInfo && rec.labelInfo.producto ? rec.labelInfo.producto : (rec && rec.desc ? rec.desc : '');
      document.getElementById('infoLote').value = rec && rec.labelInfo && rec.labelInfo.lote ? rec.labelInfo.lote : '';
      document.getElementById('infoFecha').value = rec && rec.labelInfo && rec.labelInfo.fecha ? rec.labelInfo.fecha : '';
      document.getElementById('infoUbicacion').value = rec && rec.labelInfo && rec.labelInfo.ubic ? rec.labelInfo.ubic : '';
      labelInfoModal.style.display = 'flex';
    };
  })();

  // optionally expose generator for fallback usage (used above if necessary)
  window.generateAndPrintLabels = generateAndPrintLabels;

  // Wire new "Generar QR" and "Generar Código" buttons in Labels panel
  (function(){
    const genQrBtn = document.getElementById('labelGenerateQrBtn');
    const genCodeBtn = document.getElementById('labelGenerateCodeBtn');
    const codeInput = document.getElementById('labelCodeInput');

    function openPreviewWindow(title, html){
      const win = window.open('', '_blank', 'width=760,height=640');
      if(!win){
        alert('No se pudo abrir la vista previa. Verifique el bloqueador de ventanas emergentes.');
        return null;
      }
      win.document.open();
      win.document.write(`<!doctype html><html><head><meta charset="utf-8"/><title>${title}</title>
        <style>body{font-family:Inter,system-ui,Arial;margin:18px;color:#111;background:#fff} .wrap{display:flex;flex-direction:column;gap:12px;align-items:center} .meta{width:100%;max-width:640px;text-align:left} .qr{box-shadow:0 6px 20px rgba(0,0,0,0.06);padding:12px;border-radius:8px;background:#fff}</style>
        </head><body><div class="wrap">${html}</div></body></html>`);
      win.document.close();
      return win;
    }

    // Generate QR preview: payload will embed JSON with code, fecha and ubic if present in record.labelInfo
    async function handleGenerateQr(){
      // allow empty input but avoid alert; try to fallback to the first loaded record if available
      let code = codeInput && codeInput.value ? String(codeInput.value).trim() : '';
      if(!code){
        // bring focus to the input for quick correction
        if(codeInput) codeInput.focus();
        // fallback: use first loaded record's code if any
        const fallback = records && records.length ? records[0].code : '';
        if(!fallback) return; // nothing to do quietly
        code = String(fallback);
      }
      const rec = records.find(r => String(r.code || '') === String(code));
      const info = rec && rec.labelInfo ? rec.labelInfo : {};
      const payloadObj = { code: String(code), fecha: info.fecha || '', ubic: info.ubic || '' };
      const payload = encodeURIComponent(JSON.stringify(payloadObj));
      const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=${payload}`;
      const html = `
        <h2>QR Preview — ${escapeHtml(code)}</h2>
        <div class="qr" aria-hidden="false"><img src="${qrUrl}" alt="QR ${escapeHtml(code)}" style="width:300px;height:300px;border:0" /></div>
        <div class="meta"><strong>Código:</strong> ${escapeHtml(code)}<br/><strong>Fecha:</strong> ${escapeHtml(info.fecha || '—')}<br/><strong>Ubicación:</strong> ${escapeHtml(info.ubic || '—')}</div>
        <div style="margin-top:8px"><button id="printBtn" style="padding:8px 10px;border-radius:6px;cursor:pointer">Imprimir</button></div>
      `;
      const win = openPreviewWindow(`QR ${code}`, html);
      if(win){
        try{
          win.document.getElementById('printBtn').addEventListener('click', ()=>{ win.print(); });
        }catch(e){}
      }
    }

    // Generate plain-code preview: big-code text suitable to print as a simple label (NO QR, centered code + description)
    function handleGenerateCode(){
      // allow empty input but try fallback to the first loaded record if available
      let code = codeInput && codeInput.value ? String(codeInput.value).trim() : '';
      if(!code){
        if(codeInput) codeInput.focus();
        const fallback = records && records.length ? records[0].code : '';
        if(!fallback) return;
        code = String(fallback);
      }
      const rec = records.find(r => String(r.code || '') === String(code));
      const desc = rec ? rec.desc : '';

      // Build a minimal centered preview with only the code (large) and description centered below; no QR, no fecha/ubic.
      const html = `
        <div style="width:100%;max-width:760px;padding:32px;border-radius:8px;display:flex;flex-direction:column;align-items:center;justify-content:center;height:100vh;box-sizing:border-box;background:#fff;">
          <div style="text-align:center;">
            <div style="font-size:72px;font-weight:900;letter-spacing:4px;margin-bottom:12px;">${escapeHtml(code)}</div>
            <div style="font-size:18px;color:#333;max-width:680px;line-height:1.2;">${escapeHtml(desc || '')}</div>
          </div>
          <div style="margin-top:18px;">
            <button id="printBtn" style="padding:10px 14px;border-radius:8px;border:1px solid #ccc;background:#f7f7f7;cursor:pointer;">Imprimir</button>
          </div>
        </div>
      `;
      const win = openPreviewWindow(`Código ${code}`, html);
      if(win){
        try{
          win.document.getElementById('printBtn').addEventListener('click', ()=>{ win.print(); });
        }catch(e){}
      }
    }

    if(genQrBtn) genQrBtn.addEventListener('click', (ev)=>{
      ev.preventDefault();
      ev.stopPropagation();
      // Navigate to Labels module main window only (no auto-preview/print)
      try{ showModuleView('labels'); openMainFromModule(); }catch(e){}
    });
    if(genCodeBtn) genCodeBtn.addEventListener('click', (ev)=>{
      ev.preventDefault();
      ev.stopPropagation();
      // Do not auto-open preview/print: only navigate to the Labels module main window
      try{ 
        // mark labels mode so subsequent "Imprimir todos" will use plain code output if needed
        window._labelsMode = 'code';
        showModuleView('labels'); 
        openMainFromModule(); 
      }catch(e){}
    });

  })();

})();