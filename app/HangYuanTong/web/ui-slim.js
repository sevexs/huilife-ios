(function () {
  var open = document.getElementById('btnBindOpen');
  var form = document.getElementById('bindForm');
  if (!open || !form) return;

  open.setAttribute('aria-controls', 'bindForm');
  open.setAttribute('aria-expanded', 'false');

  function show() {
    form.hidden = false;
    open.hidden = true;
    open.setAttribute('aria-expanded', 'true');
    var input = document.getElementById('inUser');
    if (input) {
      setTimeout(function () {
        try { input.focus({ preventScroll: true }); } catch (e) { input.focus(); }
      }, 60);
    }
  }

  open.addEventListener('click', show);

  var tip = document.getElementById('bindTip');
  if (tip && tip.textContent.trim()) show();

  var web = document.getElementById('btnBindWeb');
  if (web && !web.hidden) show();
})();
