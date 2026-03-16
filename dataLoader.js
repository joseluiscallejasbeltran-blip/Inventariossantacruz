/* New: dataLoader.js - responsible for fetching and parsing data.txt (keeps parsing logic isolated) */
(function(exports){
  function parseLine(line){
    const parts = line.split('\t').map(s=>s.trim());
    if(parts.length < 4) return null;
    const costRaw = parts[3].replace(/,/g,'');
    const cost = parseFloat(costRaw) || 0;
    return { code: parts[0], desc: parts[1], group: parts[2], cost };
  }

  async function loadFromTextFile(url){
    const res = await fetch(url);
    if(!res.ok) throw new Error('Failed to fetch ' + url);
    const txt = await res.text();
    const lines = txt.split(/\r?\n/).filter(l=>l.trim());
    const records = lines.map(parseLine).filter(Boolean);
    return { records };
  }

  // expose simple global API
  window.DataLoader = { loadFromTextFile };
})(window);