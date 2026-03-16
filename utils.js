/* New: utils.js - small helpers shared across app */
(function(exports){
  function formatMoney(n){
    return Number(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
  }
  // format integers / quantities with comma separators (no decimals)
  function formatNumber(n){
    if(n === null || typeof n === 'undefined' || n === '') return '';
    const num = Number(n);
    if(!isFinite(num)) return String(n);
    // if integer-like, show without decimals; otherwise show up to 6 decimals trimmed
    if(Number.isInteger(num)) return num.toLocaleString('en-US');
    return num.toLocaleString('en-US',{maximumFractionDigits:6}).replace(/(?:\.0+|(\.\d+?)0+)$/,'$1');
  }
  function debounce(fn,wait){
    let t;
    return (...args)=>{ clearTimeout(t); t=setTimeout(()=>fn(...args),wait); };
  }

  window.Utils = { formatMoney, formatNumber, debounce };
})(window);