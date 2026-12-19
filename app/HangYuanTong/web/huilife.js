/* ==================================================================
   慧生活单功能版 —— 启动补丁 + 多账号增强
   ------------------------------------------------------------------
   由 index.html 在 app.js 之后加载。做四件事：
     1. 把「切页」限死在 功能 / 账号管理 两页，别的一律回功能页；
     2. 页头加一颗「账号」按钮；
     3. 功能页顶部加一条账号栏：点一下换号，不用再进账号页；
     4. 「一键完成」改成「全部做」：按顺序把本机每个号的任务都跑一遍，
        跑的时候显示每个号做到哪了。
   ================================================================== */
(function () {
  'use strict';

  var ALLOW = { campus: 1, accounts: 1 };

  /* ---------- 0. 本机设置：账号别名 / 是否参与一键任务 ---------- */
  var K_ALIAS = 'hl.alias';
  var K_TASKOFF = 'hl.taskOff';
  var K_GAP = 'hl.gap';
  var K_ORDER = 'hl.order';
  var HL = {
    alias: store.get(K_ALIAS, {}) || {},
    taskOff: store.get(K_TASKOFF, {}) || {},
    order: store.get(K_ORDER, []) || [],
    adding: '',
    switching: '',
    sorting: false,
    batch: null,
    stateKey: '',
    gap: Number(store.get(K_GAP, 0)) || 0     // 0 = 用原版 30 秒
  };
  try { window.HL = HL; } catch (e) { /* 调试用，拿不到也不影响 */ }

  function hlSaveAlias() { try { store.set(K_ALIAS, HL.alias); } catch (e) { } }
  function hlSaveTaskOff() { try { store.set(K_TASKOFF, HL.taskOff); } catch (e) { } }

  /* 任务节奏。原版每次提交之间压 30 秒，是因为打快了服务端会回 202、
     再快就有风控风险。这里只改「间隔」，不动任何请求本身。
     0 表示沿用原版默认值。 */
  function hlApplyGap() {
    try {
      /* -1 = 自动档：从 5 秒起，撞限流自动放慢并重试一次（见 app.js 的 autoPace） */
      WT.autoPace = (Number(HL.gap) === -1);
      WT.runGap = (Number(HL.gap) > 0) ? Number(HL.gap) : 0;
    } catch (e) { }
  }
  hlApplyGap();

  function hlBookList() {
    var bk = WT.book;
    var list = (bk && Array.isArray(bk.list)) ? bk.list.slice() : [];
    return hlSortByOrder(list);
  }

  /* 本机排的顺序。原生那本账不认顺序（切号、登录都会按它自己的序重排），
     所以「谁在前」只存在这台手机上：一条 key 数组，排不在表里的按原序跟在后面。 */
  function hlSortByOrder(list) {
    var ord = Array.isArray(HL.order) ? HL.order : [];
    if (!ord.length) return list;
    var pos = {};
    for (var i = 0; i < ord.length; i++) pos[ord[i]] = i;
    return list.map(function (a, i) { return { a: a, i: i }; })
      .sort(function (x, y) {
        var px = pos[x.a.key], py = pos[y.a.key];
        if (px == null && py == null) return x.i - y.i;
        if (px == null) return 1;
        if (py == null) return -1;
        return px - py;
      })
      .map(function (o) { return o.a; });
  }
  function hlSaveOrder() { try { store.set(K_ORDER, HL.order); } catch (e) { } }
  function hlCurKey() {
    return String((WT.book && WT.book.cur) || WT.acctKey || '');
  }
  function hlName(a) {
    if (!a) return '';
    return HL.alias[a.key] || ('尾号 ' + (a.tail || '——'));
  }

  /* ---------- 1. 切页白名单 ---------- */
  var orig = window.switchTab;
  if (typeof orig === 'function') {
    window.switchTab = function (name) {
      if (!ALLOW[name]) name = 'campus';
      return orig.call(window, name);
    };
  }

  /* ---------- 2. 「账号管理」的父页改成功能页 ---------- */
  try { SUB_PARENT.accounts = 'campus'; } catch (e) { }

  var back = document.getElementById('accBack');
  if (back) {
    var nb = back.cloneNode(true);
    back.parentNode.replaceChild(nb, back);
    nb.addEventListener('click', function () { window.switchTab('campus'); });
  }

  /* 4. 文案 */
  var h = document.querySelector('#page-campus .pagehead h1');
  if (h) h.textContent = '慧生活';
  document.title = '慧生活';

  /* 5. 不再提示航院通的更新 */
  try {
    window.checkUpdate = function () { };
    window.showUpdateSheet = function () { };
    if (typeof CFG === 'object' && CFG) {
      CFG.updOn = false;
      if (typeof store === 'object' && store.set) store.set(KEY.settings, CFG);
    }
  } catch (e) { }

  /* ---------- 6. 功能页顶部：账号条 ---------- */
  var campusScroll = document.querySelector('#page-campus .scroll');
  var strip = document.createElement('div');
  strip.id = 'hlAccounts';
  strip.hidden = true;
  if (campusScroll) campusScroll.insertBefore(strip, campusScroll.firstChild);

  if (strip) {
    strip.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var sw = t.closest('[data-hl-switch]');
      if (sw) { hlSwitch(sw.getAttribute('data-hl-switch')); return; }
      if (t.closest('#hlAddChip')) { hlAddSheet(); return; }
      if (t.closest('#hlMore')) { hlAcctSheet(); }
    });
  }

  function hlRenderStrip() {
    if (!strip) return;
    var list = hlBookList();
    if (!list.length) {
      /* 一个号都没有时原来把整条藏掉，账号入口就只剩页头那颗人形图标；
         现在页头那颗去掉了，这里必须留一个看得见的入口。 */
      strip.hidden = false;
      strip.innerHTML = '<div class="hl-bar">' +
        '<span class="hl-bar-k">账号</span>' +
        '<button class="hl-emptyadd" id="hlAddChip">＋ 添加账号</button>' +
        '</div>';
      hlPaintTaskMeta();
      return;
    }
    strip.hidden = false;
    var cur = hlCurKey();
    if (cur) HL.stateKey = cur;     // 记住这一册，登录新号时才知道「换了人」
    var chips = list.map(function (a) {
      var on = a.key === cur;
      var dot = (a.dev && a.score) ? 'both' : (a.dev ? 'dev' : (a.score ? 'score' : ''));
      return '<button class="hl-chip' + (on ? ' on' : '') +
        (HL.switching === a.key ? ' busy' : '') + '" data-hl-switch="' + escAttr(a.key) + '"' +
        (on ? ' aria-current="true"' : '') + '>' +
        '<i class="hl-dot ' + dot + '"></i>' +
        '<span class="hl-chip-t">' + esc(HL.alias[a.key] || a.tail || '——') + '</span>' +
        '</button>';
    }).join('');
    strip.innerHTML = '<div class="hl-bar">' +
      '<span class="hl-bar-k">账号</span>' +
      '<div class="hl-chips">' + chips + '</div>' +
      '<button class="hl-add" id="hlAddChip" aria-label="添加账号">＋</button>' +
      '<button class="hl-more" id="hlMore">管理</button>' +
      '</div>';

    /* 号多了以后，当前那个可能被挤到右边看不见 —— 自动滚过去。
       不然刚添加完新号，页面上还显示着最左边那个，像没添上。 */
    try {
      var cbox = strip.querySelector('.hl-chips');
      var onChip = strip.querySelector('.hl-chip.on');
      if (cbox && onChip) {
        var br = cbox.getBoundingClientRect();
        var cr = onChip.getBoundingClientRect();
        if (cr.left < br.left) cbox.scrollLeft -= (br.left - cr.left) + 6;
        else if (cr.right > br.right) cbox.scrollLeft += (cr.right - br.right) + 6;
      }
    } catch (e) { }

    hlPaintTaskMeta();
  }

  /* ---------- 7. 账号管理弹层 ---------- */
  function hlGapOpt(ms, label) {
    var on = (Number(HL.gap) || 0) === ms;
    return '<button class="hl-gap-opt' + (on ? ' on' : '') + '" data-hl-gap="' + ms + '"' +
      ' aria-pressed="' + (on ? 'true' : 'false') + '">' + label + '</button>';
  }

  function hlAcctSheet(keepSort) {
    /* 从外面（「管理」）打开时一律回到普通模式 —— 别让人隔天点进来
       还停在排序态，摸不清为什么点名字不换号了。内部重画传 true。 */
    if (!keepSort) HL.sorting = false;
    if (HL.batch && HL.batch.active) {
      toast('正在跑任务，先停下再管理账号', 3000);
      return;
    }
    var open = function () {
      var list = hlBookList();
      var cur = hlCurKey();
      var sorting = !!HL.sorting && list.length > 1;
      var rows = list.map(function (a) {
        var on = a.key === cur;
        var tail = a.tail || '——';
        var kind = (a.dev && a.score) ? '接水 + 积分'
          : (a.dev ? '只有接水' : (a.score ? '只有积分' : '还没登录'));
        var st = on ? ' · 正在用' : '';
        var taskOn = !HL.taskOff[a.key];
        var alias = HL.alias[a.key];
        /* 标题已经是「尾号 1234」时副标题不再重复一遍尾号，
           只在改过名（标题是「主号」）时才需要说出尾号。 */
        var sub = (alias ? ('尾号 ' + tail + ' · ') : '') + kind + st;
        var right = sorting
          ? '<span class="hl-acts"><span class="hl-grip" role="button" ' +
            'aria-label="按住拖动排序"><svg viewBox="0 0 24 24" aria-hidden="true">' +
            '<path d="M7 7h10M7 12h10M7 17h10"/></svg></span></span>'
          : '<span class="hl-acts">' +
            '<button class="hl-act" data-hl-rename="' + escAttr(a.key) + '">改名</button>' +
            (on
              ? '<span class="hl-act-ghost" aria-hidden="true"></span>'
              : '<button class="hl-act danger" data-hl-del="' + escAttr(a.key) + '">删除</button>') +
            '</span>';
        return '<div class="hl-acctrow' + (on ? ' on' : '') + (sorting ? ' sort' : '') +
            '" data-key="' + escAttr(a.key) + '">' +
          '<button class="hl-ck' + (taskOn ? ' on' : '') + (sorting ? ' hl-ck-dim' : '') +
            '" data-hl-task="' + escAttr(a.key) + '" role="switch" aria-checked="' +
            (taskOn ? 'true' : 'false') + '" aria-label="参与一键做任务"></button>' +
          '<button class="hl-pick" data-hl-pick="' + escAttr(a.key) + '">' +
            '<span class="hl-nm">' + esc(alias || ('尾号 ' + tail)) + '</span>' +
            '<span class="hl-st">' + esc(sub) + '</span>' +
          '</button>' +
          right +
          '</div>';
      }).join('');
      var nOn = 0;
      list.forEach(function (a) { if (!HL.taskOff[a.key]) nOn++; });
      var allOn = list.length > 0 && nOn === list.length;
      var sb = $('sheetBody');
      sb.innerHTML =
        '<div class="sh-title">慧生活账号</div>' +
        '<div class="hl-shead">' +
          '<span class="sh-sub">' +
            (sorting ? '按住右边 ≡ 拖动，松手就生效'
              : (nOn ? ('点名字切换 · ' + nOn + ' 个号一起做任务')
                     : '点名字切换 · 还没勾要做任务的号')) +
          '</span>' +
          (sorting
            ? '<button class="hl-allbtn" id="hlSortDone">完成</button>'
            : (list.length > 1
                ? '<button class="hl-allbtn" id="hlSort">排序</button>' +
                  '<button class="hl-allbtn" id="hlSheetAll">' + (allOn ? '全不选' : '全选') + '</button>'
                : '')) +
        '</div>' +
        '<div class="hl-sheetlist">' +
          (rows || '<div class="hl-empty">还没有账号。点下面「添加账号」。</div>') +
        '</div>' +
        '<div class="hl-gap">' +
          '<div class="hl-gap-k">任务间隔</div>' +
          '<div class="hl-gap-opts">' +
            hlGapOpt(0, '30 秒') + hlGapOpt(15000, '15 秒') + hlGapOpt(8000, '8 秒') +
            hlGapOpt(5000, '5 秒') + hlGapOpt(-1, '自动') +
          '</div>' +
          '<div class="hl-gap-tip">换号、提交之间都等这么久。调快容易撞平台限流；「自动」从 5 秒起，撞限流会自动放慢、等 60 秒重试一次。</div>' +
        '</div>' +
        '<div class="sheetbtns">' +
          '<button class="btn" id="hlSheetAdd">添加账号</button>' +
          '<button class="btn primary" id="hlSheetClose">完成</button>' +
        '</div>';
      delete sb.dataset.ask;
      sb.onclick = function (e) {
        var t = e.target;
        if (!t || !t.closest) return;
        if (t.closest('#hlSort')) { HL.sorting = true; hlAcctSheet(true); return; }
        if (t.closest('#hlSortDone')) { HL.sorting = false; hlSaveOrder(); hlAcctSheet(true); return; }
        if (t.closest('#hlSheetAdd')) { hlAddSheet(); return; }
        if (t.closest('#hlSheetClose')) { closeSheet(); return; }
        var gp = t.closest('[data-hl-gap]');
        if (gp) {
          HL.gap = Number(gp.getAttribute('data-hl-gap')) || 0;
          try { store.set(K_GAP, HL.gap); } catch (e) { }
          hlApplyGap();
          hlAcctSheet();
          return;
        }
        if (sorting) return;          /* 排序时这些动作都别接，免得拖到手就换号了 */
        var pick = t.closest('[data-hl-pick]');
        if (pick) { hlSwitch(pick.getAttribute('data-hl-pick')); return; }
        var ren = t.closest('[data-hl-rename]');
        if (ren) { hlRename(ren.getAttribute('data-hl-rename')); return; }
        var del = t.closest('[data-hl-del]');
        if (del) { hlDelete(del.getAttribute('data-hl-del')); return; }
        var tk = t.closest('[data-hl-task]');
        if (tk) { hlToggleTask(tk.getAttribute('data-hl-task')); return; }
        if (t.closest('#hlSheetAll')) { hlSetAll(!allOn); return; }
      };
      if (sorting) hlBindSort(sb);
      $('sheetMask').hidden = false;
    };

    if (!WT.book) {
      try {
        wtAcctLoad().then(open, open);
      } catch (e) { open(); }
    } else {
      open();
    }
  }

  /* 排序模式：按住 ≡ 上下拖。拖动中只挪位置（transform），
     松手才改数据 —— 边拖边重排会把手指底下那行换掉，手感是碎的。 */
  function hlBindSort(sb) {
    var drag = null;
    sb.onpointerdown = function (e) {
      if (!HL.sorting) return;
      var g = e.target && e.target.closest ? e.target.closest('.hl-grip') : null;
      if (!g) return;
      var row = g.closest('.hl-acctrow');
      if (!row) return;
      var rows = [].slice.call(sb.querySelectorAll('.hl-sheetlist .hl-acctrow'));
      var idx = rows.indexOf(row);
      if (idx < 0) return;
      e.preventDefault();
      drag = {
        rows: rows, idx: idx, target: idx,
        y0: e.clientY,
        h: row.getBoundingClientRect().height || 60
      };
      row.classList.add('hl-dragging');
      try { g.setPointerCapture(e.pointerId); } catch (err) { }
    };
    sb.onpointermove = function (e) {
      if (!drag) return;
      e.preventDefault();
      var dy = e.clientY - drag.y0;
      var t = drag.idx + Math.round(dy / drag.h);
      t = Math.max(0, Math.min(drag.rows.length - 1, t));
      drag.target = t;
      for (var i = 0; i < drag.rows.length; i++) {
        var r = drag.rows[i];
        if (i === drag.idx) { r.style.transform = 'translateY(' + dy + 'px)'; continue; }
        var off = 0;
        if (drag.idx < t && i > drag.idx && i <= t) off = -drag.h;
        else if (drag.idx > t && i < drag.idx && i >= t) off = drag.h;
        r.style.transform = off ? ('translateY(' + off + 'px)') : '';
      }
    };
    var end = function () {
      if (!drag) return;
      var d = drag;
      drag = null;
      d.rows.forEach(function (r) {
        r.style.transform = '';
        r.classList.remove('hl-dragging');
      });
      if (d.target === d.idx) return;
      var keys = d.rows.map(function (r) { return r.getAttribute('data-key'); });
      var k = keys.splice(d.idx, 1)[0];
      keys.splice(d.target, 0, k);
      HL.order = keys;
      hlSaveOrder();
      hlRenderStrip();        /* 顶上那条账号栏跟着换 */
      hlAcctSheet(true);
    };
    sb.onpointerup = end;
    sb.onpointercancel = end;
  }

  function hlAddSheet() {
    HL.sorting = false;          /* 去登录就退出排序态，回来别还端着 */
    if (HL.batch && HL.batch.active) {
      toast('正在跑任务，先停下再添加账号', 3000);
      return;
    }
    var sb = $('sheetBody');
    sb.innerHTML =
      '<div class="sh-title">添加账号</div>' +
      '<div class="sh-sub">一个号通常要登两次：接水管余额和接水，积分管任务。</div>' +
      '<div class="hl-addopts">' +
        '<button class="hl-addopt" data-hl-add="device"><b>登录接水账号</b>' +
          '<span>换一个手机号登录，会新增一个账号；现在这个不会被退出。</span></button>' +
        '<button class="hl-addopt" data-hl-add="score"><b>登录积分账号</b>' +
          '<span>同一个手机号再登一次积分，会归到同一个账号下面。</span></button>' +
      '</div>' +
      '<div class="sheetbtns"><button class="btn" id="hlAddCancel">取消</button></div>';
    delete sb.dataset.ask;
    sb.onclick = function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var add = t.closest('[data-hl-add]');
      if (add) { hlDoAdd(add.getAttribute('data-hl-add')); return; }
      if (t.closest('#hlAddCancel')) closeSheet();
    };
    $('sheetMask').hidden = false;
  }

  function hlDoAdd(kind) {
    HL.adding = (kind === 'score') ? 'score' : 'device';
    closeSheet();
    try { wtOpenLogin(HL.adding); }
    catch (e) { toast('打不开登录：' + (e && e.message || e), 3000); }
  }

  function hlSwitch(key) {
    key = String(key || '');
    if (!key) return;
    if (key === hlCurKey()) { closeSheet(); return; }
    if (WT.running || (HL.batch && HL.batch.active)) {
      toast('正在跑任务，先停下再换账号', 3000);
      return;
    }
    if (WT.busy) {
      toast('正在处理，稍等一下再换账号', 2500);
      return;
    }
    HL.switching = key;
    hlRenderStrip();
    var done = function () {
      HL.switching = '';
      /* 换到别的号了，上一轮的结果留着没意义，顺手收起。 */
      if (HL.batch) { HL.batch = null; try { hlPaintBatch(); } catch (e) { } }
      hlRenderStrip();
      hlPaintTaskMeta();
    };
    try {
      var p = wtAcctSwitch(key);
      if (p && p.then) p.then(function () {
        if (hlCurKey() !== key) toast('切换失败，再试一次', 3000);
        done();
      }, function (e) {
        done();
        toast('切换失败：' + (e && e.message || e), 3500);
      });
      else done();
    } catch (e) {
      done();
      toast('切换失败：' + (e && e.message || e), 3500);
    }
  }

  function hlRename(key) {
    var cur = HL.alias[key] || '';
    openInput('给这个账号起个名字', '只显示在这台手机上', '例如：主号', '保存', cur)
      .then(function (v) {
        if (v === null) { hlAcctSheet(); return; }
        v = String(v).trim();
        if (v) HL.alias[key] = v.slice(0, 12);
        else delete HL.alias[key];
        hlSaveAlias();
        hlRenderStrip();
        hlAcctSheet();
      });
  }

  function hlToggleTask(key) {
    if (HL.taskOff[key]) delete HL.taskOff[key];
    else HL.taskOff[key] = 1;
    hlSaveTaskOff();
    hlRenderStrip();
    hlPaintTaskMeta();
    hlAcctSheet();
  }

  function hlSetAll(on) {
    hlBookList().forEach(function (a) {
      if (on) delete HL.taskOff[a.key];
      else HL.taskOff[a.key] = 1;
    });
    hlSaveTaskOff();
    hlRenderStrip();
    hlPaintTaskMeta();
    hlAcctSheet();
  }

  function hlDelete(key) {
    var p = wtAcctDrop(key);
    var after = function () {
      /* 取消删除时这一册还在 —— 别把它的备注和「做任务」勾选也清掉。 */
      var still = hlBookList().some(function (a) { return a.key === key; });
      if (!still) {
        delete HL.alias[key];
        delete HL.taskOff[key];
        HL.order = (Array.isArray(HL.order) ? HL.order : []).filter(function (k) {
          return k !== key;
        });
        hlSaveAlias();
        hlSaveTaskOff();
        hlSaveOrder();
      }
      hlRenderStrip();
      setTimeout(function () {
        if (!hlBookList().length) { closeSheet(); return; }
        hlAcctSheet();
      }, 260);
    };
    if (p && p.then) p.then(after, after); else after();
  }

  /* ---------- 8. 任务卡：全部账号一起做 ---------- */
  var todohd = document.querySelector('#page-campus #wtTaskCard .todohd');
  var taskNote = document.createElement('p');
  taskNote.className = 'tip note';
  taskNote.id = 'hlTaskNote';
  taskNote.hidden = true;

  var batchBox = document.createElement('div');
  batchBox.id = 'hlBatch';
  batchBox.hidden = true;
  batchBox.innerHTML =
    '<div class="hl-bhd">' +
      '<b id="hlBatchTitle">全部账号做任务</b>' +
      '<span id="hlBatchCnt"></span>' +
      '<button id="hlBatchStop" class="hl-bstop" hidden>停下</button>' +
      '<button id="hlBatchClose" class="hl-bclose" hidden aria-label="收起">×</button>' +
    '</div><div id="hlBatchList"></div><div id="hlBatchSum" class="hl-bsum" hidden></div>';

  if (todohd && todohd.parentNode) {
    todohd.parentNode.insertBefore(taskNote, todohd.nextSibling);
    todohd.parentNode.insertBefore(batchBox, taskNote.nextSibling);
  }

  batchBox.addEventListener('click', function (e) {
    var t = e.target;
    if (!t || !t.closest) return;
    if (t.closest('#hlBatchStop')) {
      if (HL.batch && HL.batch.active) {
        HL.batch.stop = true;
        WT.runStop = true;
        toast('做完这一次就停', 2500);
      }
      return;
    }
    if (t.closest('#hlBatchClose')) {
      HL.batch = null;
      hlPaintBatch();
      hlPaintTaskMeta();
    }
  });

  function hlPaintBatch() {
    var box = $('hlBatch');
    if (!box) return;
    var b = HL.batch;
    if (!b) { box.hidden = true; return; }
    box.hidden = false;
    var n = b.list.length;
    var doneN = 0;
    for (var i = 0; i < b.state.length; i += 1) {
      if (b.state[i].st === 'done') doneN += 1;
    }
    $('hlBatchTitle').textContent = b.active ? '全部账号做任务' : '全部账号已结束';
    $('hlBatchCnt').textContent = (b.active
      ? Math.max(1, Math.min(b.i + 1, n)) : doneN) + '/' + n + ' 个';
    $('hlBatchStop').hidden = !b.active;
    $('hlBatchClose').hidden = b.active;

    var out = '';
    for (var j = 0; j < b.state.length; j += 1) {
      var s = b.state[j];
      var sub = '';
      if (s.st === 'wait') sub = '等待';
      else if (s.st === 'run') {
        sub = (WT.running && WT.runTotal)
          ? ('正在做 ' + Math.min(WT.runDone, WT.runTotal) + '/' + WT.runTotal + ' 次')
          : '正在读任务…';
      } else if (s.st === 'done') sub = s.msg || ('完成 ' + (s.done || 0) + ' 次');
      else if (s.st === 'skip') sub = s.msg || '跳过';
      else if (s.st === 'bad') sub = s.msg || '没提交上';
      else if (s.st === 'stop') sub = s.msg || '已停下';
      out += '<div class="hl-brow ' + s.st + '"><i class="hl-bdot"></i>' +
        '<span class="hl-bname">' + esc(hlName({ key: s.key, tail: s.tail })) + '</span>' +
        '<span class="hl-bsub">' + esc(sub) + '</span></div>';
    }
    $('hlBatchList').innerHTML = out;
    var sm = $('hlBatchSum');
    if (sm) {
      var S = hlTodaySum();
      sm.hidden = !S.accounts;
      if (S.accounts) {
        sm.innerHTML = '<span class="hl-bsum-k">全部 ' + S.accounts + ' 个号今日合计</span>' +
          '<span class="hl-bsum-v got">获得 <b>' + (S.anyGot ? ('+' + S.got) : '—') + '</b></span>' +
          '<span class="hl-bsum-v">兑换 <b>' + hlMoney(S.cash) + '</b></span>';
      }
    }
    try { hlTodayPaint(); } catch (e) { }
  }

  function hlPaintTaskMeta() {
    var list = hlBookList();
    var runnable = list.filter(function (a) { return a && !HL.taskOff[a.key]; });
    var multi = runnable.length > 1;
    var btn = $('wtRunAll');

    /* 当前这个号今天没任务时，原逻辑会把按钮藏起来；
       但别的号可能还有任务 —— 多账号时按钮要露出来。
       不过「一个参加的号都没有」时不能露：点了是空跑一趟。 */
    if (btn) {
      if (HL.batch && HL.batch.active) {
        btn.hidden = true;            // 跑的时候只留面板里的「停下」
      } else if (multi && !WT.running && runnable.length) {
        btn.hidden = false;
        /* 上一轮每个号都跑完了（st 全是 done），再点也是白跑 ——
           直接把按钮改成「都做完了」并禁用，别让人重复点。 */
        var bs = HL.batch;
        var allDoneNow = !!(bs && bs.finished && bs.state.length === runnable.length &&
          bs.state.every(function (x) { return x.st === 'done'; }));
        /* 全跑完时按钮直接收起来：卡头已写「今天的都做完了」，
           再放一颗灰按钮「都做完了」就是同一句话说三遍。 */
        if (allDoneNow) {
          btn.hidden = true;
        } else {
          btn.disabled = false;
          btn.textContent = '全部做';
        }
      } else if (!WT.running) {
        /* 只剩一个（或零个）参加的号时按钮归原逻辑管：
           当前号还有任务就露出来（文案还是「一键完成」），
           一个都没有就藏起来 —— 别留一颗点了只提示「没勾选」的按钮。 */
        var curHas = false;
        try { curHas = wtRunnableRows().length > 0; } catch (e) { curHas = false; }
        btn.hidden = !(runnable.length && curHas);
        /* 从多号退回单号时，文案跟着回去（这颗按钮又只是在做当前号了） */
        if (!btn.hidden && !btn.disabled && btn.textContent === '全部做') {
          btn.textContent = '一键完成';
        }
      }
    }

    /* 当前这个号没登积分时，原逻辑会把整个「积分任务」块藏掉 ——
       可别的号还有任务，藏了就没有「全部做」的入口了。多账号时一律露出来。 */
    var card = $('wtTaskCard');
    if (card && multi && !WT.running && card.hidden) card.hidden = false;

    if (taskNote) {
      if (multi && !HL.batch && !WT.running) {
        taskNote.hidden = false;
        var others = runnable.filter(function (a) { return a.key !== hlCurKey(); }).length;
        taskNote.textContent = !WT.accounts.score
          ? '当前这个号没登积分；「全部做」会跑其他 ' + others + ' 个号'
          : runnable.length + ' 个账号参加 · 逐个跑，别切走 App';
      } else {
        taskNote.hidden = true;
      }
    }
  }

  /** 多账号跑任务：按账号顺序一册一册跑，跑完切回原来那一册。
   *  跨账号也等 30 秒 —— 两个号在同一台手机上连着打，更容易被平台风控。 */
  /** 「提交了 3 次（2 个任务），可用积分 120 → 120（没变，可能还没到账）」
   *  压成「3 次 · 积分 120→120」。面板一行放得下，细节交给下面的结论句。 */
  function hlShortMsg(msg) {
    var t = String(msg || '');
    var n = /提交了\s*(\d+)\s*次/.exec(t);
    var sc = /可用积分\s*(\d+)\s*→\s*(\d+)/.exec(t);
    if (n && sc) {
      /* 「中途停下了」这类结果原句会插在中间，分开抓数字更稳。 */
      return n[1] + ' 次' + (/停/.test(t) ? '（中途停下）' : '') +
        ' · 积分 ' + sc[1] + '→' + sc[2];
    }
    return t;
  }

  async function hlRunAccounts(bk) {
    /* 按本机排好的顺序跑（原生那本账只认它自己的序，见 hlSortByOrder） */
    var all = hlSortByOrder((bk && Array.isArray(bk.list)) ? bk.list.slice() : []);
    var list = all.filter(function (a) { return a && !HL.taskOff[a.key]; });
    if (!list.length) {
      wtRunTip({ msg: '没有勾选要跑任务的账号', bad: true });
      return;
    }
    var home = String((bk && bk.cur) || WT.acctKey || '');
    var bat = {
      active: true, stop: false, i: -1, home: home, list: list,
      state: list.map(function (a) {
        return { key: a.key, tail: a.tail, st: 'wait', done: 0, msg: '' };
      })
    };
    HL.batch = bat;
    hlPaintBatch();
    hlPaintTaskMeta();
    var timer = setInterval(hlPaintBatch, 400);
    var notes = [], doneAll = 0, stopAll = false, ranAny = false;

    try {
      for (var i = 0; i < list.length && !stopAll; i += 1) {
        var a = list[i] || {};
        var tail = a.tail || String(a.key || '').slice(-4) || '这个账号';
        if (bat.stop || WT.runStop) { stopAll = true; break; }

        bat.i = i;
        bat.state[i].st = 'run';
        hlPaintBatch();

        if (i > 0) {
          var okGap = await wtPace(WT.runGap || 30000);
          if (!okGap) {
            bat.state[i].st = 'stop';
            bat.state[i].msg = '已停下';
            stopAll = true;
            break;
          }
        }

        if (!(await wtSwitchKey(a.key))) {
          bat.state[i].st = 'skip';
          bat.state[i].msg = '切换没成功';
          notes.push('尾号 ' + tail + '：切换没成功，这次先跳过');
          continue;
        }
        wtForget();
        WT.acctKey = String(a.key);

        var st = null;
        try { st = await api('/api/water/state'); } catch (e) { st = null; }
        if (!st || !st.accounts || !st.accounts.score) {
          bat.state[i].st = 'skip';
          bat.state[i].msg = '没有积分账号';
          notes.push('尾号 ' + tail + '：没有积分账号，跳过');
          continue;
        }
        WT.accounts = { device: st.accounts.device || null,
                        score: st.accounts.score || null };

        await wtLoadMissions(false);
        if (WT.missionErr) {
          bat.state[i].st = 'skip';
          bat.state[i].msg = '任务列表没读到';
          notes.push('尾号 ' + tail + '：任务列表没读到');
          continue;
        }
        await wtLoadScore();
        var rows = wtRunnableRows();
        if (!rows.length) {
          bat.state[i].st = 'done';
          bat.state[i].msg = '今天没有要做的';
          notes.push('尾号 ' + tail + '：今天没有要做的了');
          continue;
        }

        ranAny = true;
        var r = (await wtRunCurrent()) || { msg: '', done: 0 };
        doneAll += (r.done || 0);
        bat.state[i].done = r.done || 0;
        bat.state[i].st = r.stopped ? 'stop' : (r.done ? 'done' : 'bad');
        bat.state[i].msg = hlShortMsg(r.msg);
        notes.push('尾号 ' + tail + '：' + (r.msg || ''));
        if (r.stopped || r.auth) stopAll = true;
        if (bat.stop) stopAll = true;
        hlPaintBatch();
      }
    } catch (e) {
      notes.push('出错了：' + (e && e.message ? e.message : e));
    } finally {
      clearInterval(timer);

      if (home && home !== WT.acctKey) {
        try { if (await wtSwitchKey(home)) wtForget(); } catch (e) { }
      }
      var stEnd = null;
      try { stEnd = await api('/api/water/state'); } catch (e) { stEnd = null; }
      if (stEnd) {
        wtSnap = stEnd;
        store.set(KEY.wtSnap, stEnd);
        wtApplyState(stEnd, false);
      }
      paintMiniWallets();
      wtAcctPaint();
      if (WT.accounts.device) await wtLoad();
      await wtLoadExtras(true);
      try { widgetPush(); } catch (e) { }

      bat.active = false;
      bat.finished = true;
      bat.stop = false;
      WT.runStop = false;      // 停在跨账号等待里时，这个标记没人替它清
      hlPaintBatch();
      hlPaintTaskMeta();

      var tip = $('wtMissionTip');
      if (tip) {
        if (!ranAny && notes.length) {
          tip.hidden = false;
          tip.classList.add('bad');
          tip.textContent = notes.join('；');
        } else if (doneAll === 0) {
          tip.hidden = false;
          tip.classList.add('bad');
          tip.textContent = '这次一个都没提交上';
        } else {
          /* 成功时不再补一句「共提交 N 次」—— 上面的面板已经逐行写清了
             每个号做了几次，再说一遍只是把同一件事讲两遍。 */
          tip.hidden = true;
          tip.classList.remove('bad');
          tip.textContent = '';
        }
      }

      /* 结果留在卡里，不自动清 —— 一轮要好几分钟，15 秒就消失等于白跑。
         手动点 × 关掉，或者下一次点「全部做」时被新一轮顶掉（见 wtRunAll 的包装）。 */
    }
  }

  /* ---------- 9. 接管原逻辑 ---------- */
  if (typeof window.wtRunAccounts === 'function') {
    window.wtRunAccounts = hlRunAccounts;
  }

  /* 余额卡副标题原本是「接水 · 刚刚更新」。卡片下面设备行里就有一颗叫「接水」
     的按钮，同一个词两种意思，看着像这里也能点。改成「上次接水」。 */
  var _paintWallets = window.paintMiniWallets;
  if (typeof _paintWallets === 'function') {
    window.paintMiniWallets = function () {
      var r = _paintWallets.apply(this, arguments);
      var ws = $('mcWaterS');
      if (ws) ws.textContent = String(ws.textContent || '').replace(/^接水 ·/, '上次接水 ·');
      return r;
    };
  }

  var _applyState = window.wtApplyState;
  if (typeof _applyState === 'function') {
    window.wtApplyState = function (st, quiet) {
      var k = String((st && st.key) || '');
      var prev = HL.stateKey;
      if (k && prev && k !== prev) {
        /* 登录新账号 / 删掉当前账号时，原生那边直接换了当前册，
           不会经过 wtAcctSwitch —— 上一个人的积分、任务、余额还挂在屏上。
           这里按「当前账号变了」统一清一次，比每条登录路各补一遍可靠。 */
        /* 这里只清上一个号的数据，**不清批次面板**：
           一轮跑完会自动切回原来那个号，那时候也会走到这里，
           清了就等于刚跑完的结果立刻消失（见 hlSwitch 里的清理）。 */
        try { wtForget(); } catch (e) { }
      }
      if (k) HL.stateKey = k;
      var r = _applyState.apply(this, arguments);
      /* 换号后余额和「今天的账」都是上一个号的，重画一次先清成 —，
         等这个号的账单读回来再填。 */
      try { hlWaterPaint(); hlBillBrief(); } catch (e) { }
      try { hlTodayMount(); hlTodayPaint(); } catch (e) { }
      return r;
    };
  }

  var _paintAcct = window.wtAcctPaint;
  if (typeof _paintAcct === 'function') {
    window.wtAcctPaint = function () {
      var r = _paintAcct.apply(this, arguments);
      try { hlRenderStrip(); } catch (e) { }
      return r;
    };
  }

  var _paintMissions = window.wtPaintMissions;
  if (typeof _paintMissions === 'function') {
    window.wtPaintMissions = function () {
      var r = _paintMissions.apply(this, arguments);
      try { hlPaintTaskMeta(); } catch (e) { }
      /* 任务列表一变，「还能领」就得跟着变 —— 它算的就是这份列表 */
      try { hlTodayMount(); hlTodayPaint(); } catch (e) { }
      return r;
    };
  }

  var _runAll = window.wtRunAll;
  if (typeof _runAll === 'function') {
    window.wtRunAll = function () {
      if (HL.batch && HL.batch.active) return;   // 已经在跑了，别开第二趟
      if (!WT.busy && !WT.running) {
        HL.batch = null;
        hlPaintBatch();
        hlPaintTaskMeta();
      }
      return _runAll.apply(this, arguments);
    };
  }

  /* ---------- 8.6 今日积分卡 ----------
     每个账号单独记一本当天的账：{ d: 'YYYY-M-D', a: { key: { base, got, cash } } }
       · 今日获得 = 该账号「累计积分」− 该账号今天第一次读到的累计（含官方 App 里挣的）
       · 今日兑换 = 该账号在本机兑换成功的金额累加（本机点的那一下才算，
                    别处换的不知道，也不编）
       · 全部账号合计 = Σ 各号今日获得 / Σ 各号今日兑换
     以前只有一份全机通用的 base/cash：批量跑多个号时会拿 B 号的累计去减
     A 号的基准，数字会乱跳；兑换金额也混成一笔、切号不清零。 */
  var K_TODAY = 'hl.today';

  function hlDayKey() {
    var d = new Date();
    return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
  }

  function hlTodaySave() { try { store.set(K_TODAY, HL.today); } catch (e) { } }

  function hlTodayKey() {
    return String(hlCurKey() || '_');
  }

  /* 整本书：当天第一次进来时重置；旧格式（单个 base/cash）顺手迁到当前账号。 */
  function hlTodayBook() {
    if (!HL.today || typeof HL.today !== 'object') HL.today = store.get(K_TODAY, null) || {};
    var d = hlDayKey();
    if (HL.today.d !== d || !HL.today.a || typeof HL.today.a !== 'object') {
      var old = HL.today;
      var book = { d: d, a: {} };
      if (old && old.d === d && !old.a && (old.base != null || old.cash)) {
        var ck = hlTodayKey();
        if (ck && ck !== '_') {
          book.a[ck] = {
            base: (typeof old.base === 'number' && isFinite(old.base)) ? old.base : null,
            got: 0,
            cash: Number(old.cash) || 0
          };
        }
      }
      HL.today = book;
      hlTodaySave();
    }
    return HL.today;
  }

  function hlTodayClean(r) {
    if (!r || typeof r !== 'object') r = {};
    if (typeof r.got !== 'number' || !isFinite(r.got)) r.got = 0;
    if (typeof r.cash !== 'number' || !isFinite(r.cash)) r.cash = 0;
    if (r.base != null && (typeof r.base !== 'number' || !isFinite(r.base))) r.base = null;
    return r;
  }

  /* 只读某个号的记录，没有就返回 null —— 画合计时不能顺手建空记录。 */
  function hlTodayPeek(key) {
    var bk = hlTodayBook();
    var k = String(key || '');
    if (!k || !bk.a[k]) return null;
    return hlTodayClean(bk.a[k]);
  }

  /* 取当前账号的记录（没有就建），用于写入。 */
  function hlTodayRec() {
    var bk = hlTodayBook();
    var k = hlTodayKey();
    bk.a[k] = hlTodayClean(bk.a[k] || { base: null, got: 0, cash: 0 });
    return bk.a[k];
  }

  function hlTodaySync() {
    var sc = (typeof WT !== 'undefined' && WT) ? WT.score : null;
    var total = (sc && typeof sc.total === 'number' && isFinite(sc.total)) ? sc.total : null;
    var cur = hlTodayPeek(hlTodayKey()) || { base: null, got: 0, cash: 0 };
    if (total == null) return cur;
    if (hlTodayKey() === '_') return cur;
    var t = hlTodayRec();
    if (t.base == null) { t.base = total; hlTodaySave(); return t; }
    var got = total - t.base;
    if (got < 0) got = 0;          /* 万一平台把累计分也扣了，不显示负数 */
    if (got !== t.got) { t.got = got; hlTodaySave(); }
    return t;
  }

  /* 全部账号合计：只算本机账号册里还在的号，删掉的、残留的不算。 */
  function hlTodaySum() {
    var bk = hlTodayBook();
    var list = hlBookList();
    var keys = list.length ? list.map(function (a) { return String(a.key); }) : Object.keys(bk.a);
    var got = 0, cash = 0, n = 0, anyGot = false;
    for (var i = 0; i < keys.length; i++) {
      var r = hlTodayPeek(keys[i]);
      if (!r) continue;
      got += r.got || 0;
      cash += r.cash || 0;
      n += 1;
      if (r.base != null) anyGot = true;
    }
    return { n: n, got: got, cash: cash, anyGot: anyGot, accounts: list.length };
  }

  function hlMoney(v) {
    return '¥' + (Number(v) || 0).toFixed(2);
  }

  /* 今日还能领：把任务行右边那两列乘起来 —— Σ(分值 × 剩余次数)，签到算一次。
     不写死数字，也不替平台猜明天给什么。分值或次数没读到时给「≥」，
     不硬凑一个精确值；任务列表还没读到时写「—」，不写 0。 */
  function hlLeftEst() {
    var ms = (typeof WT !== 'undefined' && WT) ? WT.missions : null;
    /* `WT.lanes` 是这一轮任务真的读回来了才有；还没有它 = 列表还没到，
       这时候写 0 会被读成「今天没得分了」。 */
    if (!Array.isArray(ms) || !WT.lanes || WT.missionErr) return null;
    var rows;
    try { rows = wtRunnableRows(); } catch (e) { return null; }
    if (!rows || !rows.length) return { sum: 0, unknown: false, n: 0, rows: 0 };
    var sum = 0, unknown = false, n = 0;
    for (var i = 0; i < rows.length; i++) {
      var x = rows[i];
      var sc = (x && typeof x.score === 'number' && isFinite(x.score)) ? x.score : null;
      if (sc == null) { unknown = true; continue; }
      var times;
      if (x.kind === 'signin') times = 1;
      else if (typeof x.left === 'number' && x.left > 0) times = x.left;
      else { times = 1; unknown = true; }   /* 不限次 / 次数没读到：按一次探针算 */
      sum += sc * times;
      n += 1;
    }
    return { sum: sum, unknown: unknown, n: n, rows: rows.length };
  }

  function hlTodayPaint() {
    var card = $('hlToday');
    var host = $('wtScoreCard');
    if (!card) return;
    var t = hlTodaySync();
    var sc = (typeof WT !== 'undefined' && WT) ? WT.score : null;
    var known = !!(sc && typeof sc.total === 'number' && isFinite(sc.total));
    var g = $('hlTdGot'), c = $('hlTdCash'), l = $('hlTdLeft');
    if (g) g.textContent = known ? ('+' + t.got) : '—';
    if (c) c.textContent = hlMoney(t.cash);
    if (l) {
      var L = hlLeftEst();
      if (!L || (!L.n && L.rows)) l.textContent = '—';
      else if (!L.rows) l.textContent = '0';
      else l.textContent = (L.unknown ? '≥' : '≈') + L.sum;
    }
    var sum = $('hlTdSum');
    if (sum) {
      var S = hlTodaySum();
      var showSum = S.accounts > 1;
      sum.hidden = !showSum;
      if (showSum) {
        sum.innerHTML = '<span class="hl-tdsum-k">全部 ' + S.accounts + ' 个号合计</span>' +
          '<span class="hl-tdsum-v got">今日获得 <b>' + (S.anyGot ? ('+' + S.got) : '—') + '</b></span>' +
          '<span class="hl-tdsum-v">兑换 <b>' + hlMoney(S.cash) + '</b></span>';
      }
    }
    card.hidden = !!(host && host.hidden);
  }

  function hlTodayMount() {
    if ($('hlToday')) return true;
    var host = $('wtScoreCard');
    if (!host || !host.parentNode) return false;
    var card = document.createElement('div');
    card.className = 'hl-tdcard';
    card.id = 'hlToday';
    card.innerHTML =
      '<div class="hl-tdr">' +
        '<div class="hl-td">' +
          '<span class="hl-tdk">今日获得</span>' +
          '<span class="hl-tdv"><b id="hlTdGot">—</b><small>积分</small></span>' +
        '</div>' +
        '<div class="hl-td">' +
          '<span class="hl-tdk">今日兑换</span>' +
          '<span class="hl-tdv"><b id="hlTdCash">¥0.00</b><small>余额</small></span>' +
        '</div>' +
        '<div class="hl-td">' +
          '<span class="hl-tdk">还能领</span>' +
          '<span class="hl-tdv"><b id="hlTdLeft">—</b><small>积分</small></span>' +
        '</div>' +
      '</div>' +
      '<div class="hl-tdsum" id="hlTdSum" hidden></div>';
    /* 放进积分卡内部（紧跟「积分 / 累计 / 可兑」那一行）：
       放卡片外面的话，它会被「积分任务」那一整块推到屏幕外，
       可这两个数说的就是上面那三个数今天动了多少。 */
    var pair = host.querySelector('.wtpair');
    if (pair && pair.parentNode === host) host.insertBefore(card, pair.nextSibling);
    else host.appendChild(card);
    return true;
  }

  var _paintScore = window.wtPaintScore;
  if (typeof _paintScore === 'function') {
    window.wtPaintScore = function () {
      var r = _paintScore.apply(this, arguments);
      try { hlTodayMount(); hlTodayPaint(); } catch (e) { }
      return r;
    };
  }

  /* 兑换成功就记一笔：只记到当前账号头上，再重画（含合计） */
  var _exSend = window.wtExSend;
  if (typeof _exSend === 'function') {
    window.wtExSend = function (total, w, cb) {
      var p = _exSend.apply(this, arguments);
      if (p && typeof p.then === 'function') {
        p.then(function (r) {
          if (!r || !r.done) return;
          if (hlTodayKey() !== '_') {
            var t = hlTodayRec();
            t.cash = Math.round((t.cash + (Number(total) || 0) / 1000) * 100) / 100;
            hlTodaySave();
          }
          hlTodayPaint();
        }, function () { });
      }
      return p;
    };
  }

  /* ---------- 8.8 饮水卡：余额 + 今日三列 ----------
     余额原来是顶上那张独立小卡，消费记录是下面一行，充值挂在小卡右上角 ——
     三块各说各的，中间还隔着一张卡的圆角。
     合成一张之后读法是：还有多少钱 → 今天花了多少 / 接了几次 / 接了多少水 →
     点开看每一笔。和积分卡的「今日获得 / 今日兑换 / 还能领」是同一套排版。

     🔴 第三列 2026-12-14 从「今日充值」换成「今日用水」（用户要的）。
        充值金额没有消失：消费记录点开，每一笔进账还在，带 + 号。
     🔴 水量**账单里没有**：`/bill/lst-owner` 只回 payment 和文案，没有毫升数。
        所以只能按金额估，数字前面必须带 ≈ —— 和参考版 WaterWidget 一样，
        它也是拿「¥0.16 = 500 ml」这个默认价换算的（可配置，我们不知道真值，
        就用这个默认：¥0.32/升）。哪天真账单的 msg 里带了「500ml」「0.5L」，
        hlBillLitre() 会优先用那个真数，这时才不带 ≈。 */
  var HL_PRICE_PER_L = 0.32;      /* 元/升 = ¥0.16 / 500ml（原版默认价） */

  /** 账单文案里写明的真实水量（升）。没有就返回 0 —— 不猜。 */
  function hlBillLitre(b) {
    var s = String((b && b.msg) || '');
    var m = s.match(/(\d+(?:\.\d+)?)\s*(ml|毫升|l|升)(?![a-zA-Z])/i);
    if (!m) return 0;
    var v = Number(m[1]);
    if (!isFinite(v) || v <= 0) return 0;
    return /^(ml|毫升)$/i.test(m[2]) ? v / 1000 : v;
  }

  function hlTodayBills() {
    if (typeof WT === 'undefined' || !WT) return null;
    if (!WT.billsLoaded || WT.billErr) return null;
    var items = Array.isArray(WT.bills) ? WT.bills : [];
    var d = new Date();
    d.setHours(0, 0, 0, 0);
    var t0 = d.getTime();
    var spend = 0, n = 0, ml = 0, est = false;
    for (var i = 0; i < items.length; i++) {
      var b = items[i];
      if (!b || typeof b.at !== 'number' || b.at < t0) continue;
      if (typeof b.money !== 'number' || !isFinite(b.money)) continue;
      if (billIsIn(b)) continue;      /* 充值 / 兑换 / 退款：不是接水，也不算用水 */
      var amt = Math.abs(b.money);
      spend += amt;
      n += 1;
      var real = hlBillLitre(b);
      if (real > 0) ml += real * 1000;
      else { ml += amt / HL_PRICE_PER_L * 1000; est = true; }
    }
    /* 这一页只有 20 条：最后一笔还是今天的，就说明今天可能不止这些 ——
       写「3+」而不是拿半页账单冒充一整天的账。 */
    var partial = false;
    if (WT.billsMore && items.length) {
      var last = items[items.length - 1];
      partial = !!(last && typeof last.at === 'number' && last.at >= t0);
    }
    return { spend: spend, n: n, ml: ml, est: est, partial: partial };
  }

  /** 升数写法：10 以上取整，1 以上一位小数，1 以下两位 —— 别写「0.16 升」以外的长尾巴。 */
  function hlLitreText(ml, est) {
    var l = ml / 1000;
    var s = l >= 10 ? String(Math.round(l))
          : String(parseFloat(l.toFixed(l >= 1 ? 1 : 2)));
    return (est ? '≈' : '') + s;
  }

  function hlWaterMount() {
    if ($('hlWater')) return true;
    var bill = $('wtBillOpen');
    var card = (bill && bill.closest) ? bill.closest('.card') : null;
    if (!card) return false;
    var head = document.createElement('div');
    head.className = 'hl-whd';
    head.id = 'hlWater';
    head.innerHTML =
      '<div class="hl-wb">' +
        '<span class="hl-wk">饮水余额</span>' +
        '<b class="hl-wv" id="hlWBal">—</b>' +
      '</div>';
    var stats = document.createElement('div');
    stats.className = 'hl-wstats';
    stats.innerHTML =
      '<div class="hl-ws">' +
        '<span class="hl-wsk">今日消费</span>' +
        '<span class="hl-wsv"><b id="hlWSpend">—</b></span>' +
      '</div>' +
      '<div class="hl-ws">' +
        '<span class="hl-wsk">今日接水</span>' +
        '<span class="hl-wsv"><b id="hlWCnt">—</b><small>次</small></span>' +
      '</div>' +
      '<div class="hl-ws" data-hl-water="1">' +
        '<span class="hl-wsk">今日用水</span>' +
        '<span class="hl-wsv"><b id="hlWL">—</b><small>升</small></span>' +
      '</div>';
    /* 水量是估的，点一下把口径说清楚 —— 不然「≈4.7 升」会像读到的数。 */
    stats.onclick = function (e) {
      if (!e.target || !e.target.closest) return;
      if (!e.target.closest('[data-hl-water]')) return;
      toast('水量按 ¥0.16 / 500ml 估，账单里没有毫升数', 3200);
    };
    card.insertBefore(head, card.firstChild);
    card.insertBefore(stats, head.nextSibling);
    /* 充值那颗药丸**原节点搬进来**：监听、hidden、`.on` 都跟着走。
       复制一份按钮就会出现两个状态（一个亮一个不亮）。 */
    var rc = $('wtRcOpen');
    if (rc) head.appendChild(rc);
    return true;
  }

  function hlWaterPaint() {
    hlWaterMount();
    /* 新卡只在「已登录、饮水卡露出来」的时候才替代顶上那张小卡。
       没登录时饮水卡整块是 hidden 的 —— 这时候把小卡也藏了，页面上就
       一张余额都没有了；留着它写「未登录」，至少还知道该去登。 */
    var on = $('waterOn');
    var ready = !!($('hlWater') && on && !on.hidden);
    if (document.body.classList) {
      if (ready) document.body.classList.add('hl-water-ready');
      else document.body.classList.remove('hl-water-ready');
    }
    var b = $('hlWBal');
    if (b) {
      if (typeof WT !== 'undefined' && WT && typeof WT.bal === 'number' && isFinite(WT.bal)) {
        b.textContent = '¥' + WT.bal.toFixed(2);
        b.className = 'hl-wv';
      } else {
        var dev = !!(typeof WT !== 'undefined' && WT && WT.accounts && WT.accounts.device);
        b.textContent = dev ? '没读到' : '未登录';
        b.className = 'hl-wv unknown';
      }
    }
    var sp = $('hlWSpend'), ct = $('hlWCnt'), wl = $('hlWL');
    var d = hlTodayBills();
    if (!d) {
      /* 账单还没读回来 / 读失败：三个都写「—」。
         写 0 会被读成「今天一分没花」。 */
      if (sp) { sp.textContent = '—'; sp.className = ''; }
      if (ct) ct.textContent = '—';
      if (wl) wl.textContent = '—';
      return;
    }
    var tail = d.partial ? '+' : '';
    if (sp) {
      sp.textContent = (d.spend > 0 ? '−¥' : '¥') + d.spend.toFixed(2) + tail;
      sp.className = d.spend > 0 ? 'out' : '';
    }
    if (ct) ct.textContent = d.n + tail;
    if (wl) wl.textContent = d.n > 0 ? hlLitreText(d.ml, d.est) + tail : '0';
  }

  /** 收起时那一行：「今天 3 笔」——点开是每一笔的明细。 */
  function hlBillBrief() {
    var el = $('wtBillBrief');
    if (!el || typeof WT === 'undefined' || !WT) return;
    if (WT.billErr || WT.expired || WT.offNote) return;   /* 原逻辑那几句更准 */
    if (!WT.billsLoaded) return;
    var d = hlTodayBills();
    if (!d) return;
    el.textContent = d.n > 0
      ? ('今天 ' + d.n + ' 笔' + (d.partial ? '+' : ''))
      : '今天还没花';
  }

  var _paintMini = window.paintMiniWallets;
  if (typeof _paintMini === 'function') {
    window.paintMiniWallets = function () {
      var r = _paintMini.apply(this, arguments);
      try { hlWaterPaint(); } catch (e) { }
      return r;
    };
  }

  var _paintBills = window.wtPaintBills;
  if (typeof _paintBills === 'function') {
    window.wtPaintBills = function () {
      var r = _paintBills.apply(this, arguments);
      try { hlWaterPaint(); } catch (e) { }
      try { hlBillBrief(); } catch (e) { }
      return r;
    };
  }

  /* ---------- 8.7 「后台运行」弹层：把学习通那一路摘干净 ----------
     这个弹层本身有用（积分任务的后台开关、打开时补做都在这儿），
     但它是从原项目整个搬过来的，里面还留着学习通：开关、查多久、
     状态句、运行记录里的类型。慧生活没有学习通，留着就是一堆按了没用的东西。 */
  function hlAutoClean() {
    var sb = $('sheetBody');
    if (!sb) return;
    var title = sb.querySelector('.sh-title');
    if (!title || title.textContent.replace(/\s+/g, '') !== '后台运行') return;

    /* 1) 「学习通」那一行（连着它所在的 .setrows 一起收） */
    var rows = sb.querySelectorAll('.setrow');
    for (var i = rows.length - 1; i >= 0; i--) {
      var k = rows[i].querySelector('.sk');
      if (k && k.textContent.replace(/\s+/g, '') === '学习通') {
        var box = rows[i].parentNode;
        if (box.parentNode) box.parentNode.removeChild(box);
      }
    }
    /* 2) 「多久查一次 + 60/120/240」那一块 */
    var cxBox = $('acCxBox');
    if (cxBox && cxBox.parentNode) cxBox.parentNode.removeChild(cxBox);

    /* 3) 说明句里的「学习通两小时一次」 */
    var tips = sb.querySelectorAll('p.tip.note');
    for (var j = 0; j < tips.length; j++) {
      var p = tips[j];
      if (p.querySelector('button')) continue;      /* 带「同意」那颗的那句别动 */
      if (p.classList.contains('acstate')) continue; /* 状态句交给下一步 */
      if (p.textContent.indexOf('打开应用') < 0) continue;
      p.textContent = '打开应用时把没做完的积分任务补上';
    }

    /* 4) 状态句里「学习通 · …」那一行（同一句里用 <br> 分多行） */
    var stEl = sb.querySelector('p.acstate');
    if (stEl) {
      var keep = String(stEl.innerHTML || '').split(/<br\s*\/?>/i).filter(function (x) {
        var t = x.replace(/<[^>]*>/g, '').replace(/\s+/g, '');
        return t && t.indexOf('学习通') !== 0;
      });
      if (keep.length) stEl.innerHTML = keep.join('<br>');
      else if (stEl.parentNode) stEl.parentNode.removeChild(stEl);
    }

    /* 5) 运行记录里的学习通条目；顺便把「N 条」改成剩下的条数 */
    var list = $('acHistList');
    if (list) {
      var hsRows = list.querySelectorAll('.hs-row');
      for (var n = hsRows.length - 1; n >= 0; n--) {
        var kb = hsRows[n].querySelector('.hs-k');
        if (kb && kb.textContent.replace(/\s+/g, '') === '学习通') {
          hsRows[n].parentNode.removeChild(hsRows[n]);
        }
      }
      var left = list.querySelectorAll('.hs-row').length;
      var hb = $('acHist');
      if (hb) {
        if (!left) {
          /* 一条都不剩：整块换成「暂无记录」，别留一个「0 条」的折叠条 */
          hb.insertAdjacentHTML('beforebegin',
            '<div class="setlabel">运行记录</div><p class="tip note">暂无记录</p>');
          hb.parentNode.removeChild(hb);
          if (list.parentNode) list.parentNode.removeChild(list);
        } else {
          var first = hb.childNodes[0];
          if (first && first.nodeType === 3) {
            first.nodeValue = '运行记录 · ' + left + ' 条';
          }
        }
      }
    }
  }

  var _openAuto = window.openAutoSheet;
  if (typeof _openAuto === 'function') {
    window.openAutoSheet = function () {
      /* 学习通那路不只占 UI：配置里开着的话，原生那边还会按时去跑。
         这里把它关掉（只关这一项），并推给原生。 */
      try {
        var a = (typeof autoCfg === 'function') ? autoCfg() : null;
        if (a && a.cxOn) {
          a.cxOn = false;
          if (typeof autoPush === 'function') autoPush();
        }
      } catch (e) { }
      var r = _openAuto.apply(this, arguments);
      try { hlAutoClean(); } catch (e) { }
      return r;
    };
  }

  var _openLogin = window.wtOpenLogin;
  if (typeof _openLogin === 'function') {
    window.wtOpenLogin = function (kind) {
      var r = _openLogin.apply(this, arguments);
      if (HL.adding) {
        var why = $('wtLoginWhy');
        if (why) {
          why.hidden = false;
          why.textContent = HL.adding === 'score'
            ? '同一个手机号再登一次积分，会归到同一个账号下面。'
            : '换一个手机号登录，会新增一个账号；现在这个不会被退出。';
        }
        var t = $('wtLoginTitle');
        if (t) t.textContent = HL.adding === 'score' ? '添加积分账号' : '添加账号';
        HL.adding = '';
      }
      return r;
    };
  }

  var _cancelLogin = window.wtCancelLogin;
  if (typeof _cancelLogin === 'function') {
    window.wtCancelLogin = function () {
      var back = WT.loginBack;
      var r = _cancelLogin.apply(this, arguments);
      /* 从「添加账号」进来的，取消后回功能页 —— 把人留在账号页上，
         他下一步还得自己找返回键。 */
      if (back && back !== 'accounts') {
        try { switchTab(back); } catch (e) { }
      }
      return r;
    };
  }

  var _login = window.wtLogin;
  if (typeof _login === 'function') {
    window.wtLogin = async function () {
      var kind = WT.loginKind;
      var r = await _login.apply(this, arguments);
      if (kind && !WT.loginKind) {
        setTimeout(function () {
          hlRefresh();
          if (kind === 'device' && WT.accounts.device && !WT.accounts.score) {
            toast('这个号还没登积分账号；要做任务，再点「添加账号 → 登录积分账号」', 4600);
          }
        }, 800);
      }
      return r;
    };
  }

  /* ---------- 10. 启动 ---------- */
  function hlRefresh() {
    try {
      if (typeof wtAcctLoad === 'function') {
        wtAcctLoad().then(function () {
          hlRenderStrip();
          hlPaintTaskMeta();
        }, function () {
          hlRenderStrip();
        });
      }
    } catch (e) { }
    hlRenderStrip();
  }

  function force() {
    try {
      if (CUR_PAGE !== 'campus' && CUR_PAGE !== 'accounts') window.switchTab('campus');
    } catch (e) { }
  }
  force();
  setTimeout(force, 260);
  setTimeout(force, 1200);

  /* ---------- 9. 快捷指令深链：huilife://water/start | stop ----------
     原生壳在 Info.plist 里注册了 huilife 这个 scheme；收到链接会调
     window.hlDeepLink(动作, 设备号)。网页这一侧只做三件事：
     记住上次接水的设备 → 等页面数据就绪 → 调原版 wtStart / wtStop。
     🔴 接水逻辑不重写：直接调 wtStart(did, name)，启动、日志、轮询、
        结算全走原版那条路；另起一套状态一定会跟界面打架。 */
  var K_LASTDID = 'hl.lastDid';
  HL.lastDid = String(store.get(K_LASTDID, '') || '');

  /* 和原生（UserDefaults）对齐「上次用的那台」：
     快捷指令的 App Intent 在后台跑，也会写那一格；这边每次选设备前读一次，
     免得网页还拿着打开 App 之前的旧编号。 */
  function hlSyncLastDid() {
    try {
      if (window.Android && typeof Android.loadLastDid === 'function') {
        var v = String(Android.loadLastDid() || '');
        if (v && v !== HL.lastDid) {
          HL.lastDid = v;
          try { store.set(K_LASTDID, v); } catch (e) { }
        }
      }
    } catch (e) { }
  }
  hlSyncLastDid();

  /* 包一层 wtStart：接水成功才记「上次用的那台」。
     失败不记 —— 不然快捷指令会一直去撞一台接不了的机器。 */
  var _wtStartWrap = window.wtStart;
  if (typeof _wtStartWrap === 'function') {
    window.wtStart = async function (did, name) {
      var ok = await _wtStartWrap.apply(this, arguments);
      if (ok) {
        HL.lastDid = String(did || '');
        try { store.set(K_LASTDID, HL.lastDid); } catch (e) { }
        try {
          if (window.Android && typeof Android.saveLastDid === 'function') {
            Android.saveLastDid(HL.lastDid);
          }
          if (window.Android && typeof Android.saveLive === 'function') {
            Android.saveLive(HL.lastDid, String(name || ''), Date.now());
          }
        } catch (e) { }
      }
      return ok;
    };
  }

  /* 快捷指令在后台接的水，打开 App 时要把「停止」那颗按钮接回来：
     原生把正在接水的那台写进 UserDefaults，这里开机读一次，塞回 WT.live。 */
  function hlSyncLiveFromNative() {
    try {
      if (typeof WT === 'undefined' || !WT) return;
      if (WT.live && WT.live.did) return;
      if (!(window.Android && typeof Android.loadLive === 'function')) return;
      var s = String(Android.loadLive() || '');
      if (!s) return;
      var v = JSON.parse(s);
      if (!v || !v.did || !v.at) return;
      if (Date.now() - Number(v.at) > WT_LIVE_TTL) {
        try { if (typeof Android.clearLive === 'function') Android.clearLive(); } catch (e) { }
        return;
      }
      WT.live = { did: String(v.did), name: String(v.name || ''), at: Number(v.at) };
      try { store.set(WT_LIVE_KEY, WT.live); } catch (e) { }
      try { wtPaintLive(); } catch (e) { }
      try { if (CUR_PAGE === 'campus') wtLiveStartPoll(); } catch (e) { }
    } catch (e) { }
  }
  hlSyncLiveFromNative();

  /* 网页这边结束接水（账单确认 / 状态 99 / 超时）时，把原生那条一起清掉，
     不然下次打开又会冒出一个已经停了的「正在接水」。 */
  var _wtLiveEndWrap = window.wtLiveEnd;
  if (typeof _wtLiveEndWrap === 'function') {
    window.wtLiveEnd = async function (msg, lv) {
      var r = await _wtLiveEndWrap.apply(this, arguments);
      try {
        if (window.Android && typeof Android.clearLive === 'function') Android.clearLive();
      } catch (e) { }
      return r;
    };
  }

  function hlWaitFor(fn, ms, step) {
    return new Promise(function (resolve) {
      var t0 = Date.now();
      (function tick() {
        var v = null;
        try { v = fn(); } catch (e) { }
        if (v) return resolve(v);
        if (Date.now() - t0 > ms) return resolve(null);
        setTimeout(tick, step || 250);
      })();
    });
  }

  /* 选设备：指定了就找那台；没指定用上次接水的；都没有就用第一台。
     上次那台被删 / 隐藏了 → 落到第一台，不卡死在旧编号上。 */
  function hlPickDev(want) {
    hlSyncLastDid();
    var rows = [];
    try { rows = wtDevRows(); } catch (e) { }
    if (!rows.length) return null;
    var i;
    if (want) {
      for (i = 0; i < rows.length; i++) {
        if (String(rows[i].id) === String(want)) return rows[i];
      }
      return null;
    }
    var last = HL.lastDid;
    if (last) {
      for (i = 0; i < rows.length; i++) {
        if (String(rows[i].id) === last) return rows[i];
      }
    }
    return rows[0];
  }

  async function hlQuickStart(want) {
    var why = await hlWaitFor(function () {
      if (typeof WT === 'undefined' || !WT) return '';
      if (WT.accounts && WT.accounts.device) {
        var rows = [];
        try { rows = wtDevRows(); } catch (e) { }
        if (rows.length) return 'ready';
        if (WT.devErr) return 'nodev';
        return '';
      }
      /* 设备登录态还没有：等账号册回来看是不是真没登录，
         别在页面刚启动、什么都还没读回来的时候就喊「没登录」。 */
      if (WT.expired || WT.book) return 'nologin';
      return '';
    }, 9000, 250);
    if (why === 'nologin') { toast('还没登录饮水账号，先去登录', 3500); return; }
    if (why !== 'ready') { toast('没读到饮水机，稍后再试', 3500); return; }
    if (WT.live && WT.live.did) {
      toast('「' + (WT.live.name || '饮水机') + '」正在接水', 3000);
      return;
    }
    var dev = hlPickDev(want);
    if (!dev) { toast('没找到这台饮水机', 3000); return; }
    await wtStart(dev.id, dev.name);
  }

  async function hlQuickStop() {
    if (typeof WT === 'undefined' || !WT) return;
    if (!WT.live || !WT.live.did) { toast('现在没有在接水', 2500); return; }
    await wtStop();
  }

  /* 原生壳调这个。返回 'ok' 只代表「网页这一侧接下了」，
     不是接水成功（接水结果走原版的 toast 和日志）。 */
  window.hlDeepLink = function (action, did) {
    var a = String(action || '').toLowerCase();
    if (a === 'start') { hlQuickStart(String(did || '')); return 'ok'; }
    if (a === 'stop') { hlQuickStop(); return 'ok'; }
    return 'no';
  };

  hlRefresh();
  setTimeout(hlRefresh, 600);
  setTimeout(hlRefresh, 2000);
  try { hlTodayMount(); hlTodayPaint(); } catch (e) { }
  try { hlWaterPaint(); hlBillBrief(); } catch (e) { }
  setTimeout(function () { try { hlWaterPaint(); hlBillBrief(); } catch (e) { } }, 700);
})();
