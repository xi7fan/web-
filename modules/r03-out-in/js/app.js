/* ============================================================
 * R03 提用出库 & 验收归库 —— 交互逻辑
 * 纯原生 JS，无框架、无网络请求，双击 index.html 即可运行
 * ============================================================ */
(function () {
  'use strict';

  var LS_KEY = 'r03-collection-v1';

  var ROLES = {
    keeper: { name: '张卫东', title: '库房管理员', bind: '一号库房', canEdit: true, seeStore: true },
    curator: { name: '李静', title: '保管人员', bind: '全部库房', canEdit: false, seeStore: true },
    analyst: { name: '赵敏', title: '统计人员', bind: '全部库房', canEdit: false, seeStore: false }
  };

  var NAV = [
    ['dashboard', '工作台首页'],
    ['out', '提用出库办理'],
    ['in', '归库验收'],
    ['records', '出入库记录']
  ];

  var PURPOSES = ['馆内展陈', '馆外借展', '修复保护', '科研拍摄', '其他'];
  var RESULTS = ['完好无损', '轻微磨损', '存在损伤'];

  /* ---------- 工具 ---------- */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function el(id) { return document.getElementById(id); }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function pad(n) { return String(n).length < 2 ? '0' + n : String(n); }
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function nowLocal() {
    var d = new Date();
    return today() + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function stamp() {
    var d = new Date();
    return today() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }
  function shortDate(s) { return s ? String(s).replace('T', ' ') : ''; }
  function dayGap(a, b) {
    if (!a || !b) return 0;
    var t1 = new Date(String(a).slice(0, 10) + 'T00:00:00').getTime();
    var t2 = new Date(String(b).slice(0, 10) + 'T00:00:00').getTime();
    return Math.round((t2 - t1) / 86400000);
  }

  var state = { role: 'keeper', page: 'dashboard', data: null, form: null, pending: null, filters: { kw: '', approval: '全部', inTab: 'todo' } };

  /* ---------- 数据存取 ---------- */
  function loadData() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (raw) {
        var d = JSON.parse(raw);
        if (d && d.collections && d.requests && d.outRecords && d.returnRecords) return d;
      }
    } catch (e) { /* 忽略损坏缓存 */ }
    return JSON.parse(JSON.stringify(window.SEED));
  }
  function save() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(state.data)); } catch (e) { /* 隐私模式下忽略 */ }
  }
  function cur() { return ROLES[state.role]; }
  function col(regNo) {
    if (!regNo) return null;
    var list = state.data.collections;
    for (var i = 0; i < list.length; i++) if (list[i].regNo === regNo) return list[i];
    return null;
  }
  function colFor(req) {
    if (!req) return null;
    if (req.regNo) { var c = col(req.regNo); if (c) return c; }
    var list = state.data.collections;
    for (var i = 0; i < list.length; i++) if (!list[i].regNo && list[i].name === req.name) return list[i];
    return null;
  }
  function openOut(regNo) {
    var list = state.data.outRecords;
    for (var i = 0; i < list.length; i++) if (list[i].regNo === regNo && list[i].state === '未归库') return list[i];
    return null;
  }
  function reqOf(regNo) {
    var list = state.data.requests;
    for (var i = 0; i < list.length; i++) if (list[i].regNo === regNo) return list[i];
    return null;
  }

  /* ---------- 编号生成 ---------- */
  function makeId(prefix, list, field) {
    var key = today().replace(/-/g, '');
    var n = 0;
    list.forEach(function (it) { if (String(it[field]).indexOf(prefix + '-' + key) === 0) n++; });
    return prefix + '-' + key + '-' + ('00' + (n + 1)).slice(-3);
  }

  /* ---------- 提示条 ---------- */
  var flashTimer = null;
  function flash(msg, kind) {
    var f = el('flash');
    if (!f) return;
    f.className = 'flash' + (kind ? ' ' + kind : '');
    f.textContent = msg;
    f.hidden = false;
    clearTimeout(flashTimer);
    flashTimer = setTimeout(function () { f.hidden = true; }, 7000);
  }
  function hideFlash() { var f = el('flash'); if (f) f.hidden = true; }

  /* ---------- 标签 ---------- */
  function statusPill(s) {
    if (s === '在库') return '<span class="pill in">在库</span>';
    if (s === '出库中') return '<span class="pill out">出库中</span>';
    if (s === '未建账') return '<span class="pill gray">未建账</span>';
    return '<span class="pill gray">' + esc(s || '—') + '</span>';
  }
  function approvalPill(a) {
    if (a === '已通过') return '<span class="pill in">已通过</span>';
    if (a === '待审批') return '<span class="pill wait">待审批</span>';
    if (a === '已驳回') return '<span class="pill bad">已驳回</span>';
    return '<span class="pill gray">' + esc(a || '—') + '</span>';
  }
  function flowPill(s) {
    if (s === '待出库') return '<span class="pill wait">待出库</span>';
    if (s === '已出库') return '<span class="pill out">已出库</span>';
    if (s === '已归库') return '<span class="pill in">已归库</span>';
    return '<span class="pill gray">' + esc(s || '—') + '</span>';
  }
  function storeText(store) {
    if (!cur().seeStore) return '<span class="muted">授权后可见</span>';
    return esc(store || '—');
  }

  /* ============================================================
   * 登录 / 外框
   * ============================================================ */
  function init() {
    state.data = loadData();
    var q = new URLSearchParams(location.search);
    if (q.get('role') && ROLES[q.get('role')]) el('login-role').value = q.get('role');
    if (q.get('regNo')) state.pending = { regNo: q.get('regNo'), from: q.get('from') || '' };

    el('login-form').addEventListener('submit', function (e) {
      e.preventDefault();
      state.role = el('login-role').value;
      el('view-login').hidden = true;
      el('view-app').hidden = false;
      renderChrome();
      if (state.pending) {
        var p = state.pending;
        state.pending = null;
        openByRegNo(p.regNo, p.from);
      } else {
        var pg = q.get('page');
        go(['dashboard', 'out', 'in', 'records'].indexOf(pg) > -1 ? pg : 'dashboard');
      }
    });

    el('btn-logout').addEventListener('click', function () {
      el('view-app').hidden = true;
      el('view-login').hidden = false;
      hideFlash();
    });

    el('btn-goto-r02').addEventListener('click', function () {
      jumpTo('R02', state.form && state.form.regNo ? state.form.regNo : '');
    });
    el('btn-goto-r04').addEventListener('click', function () {
      jumpTo('R04', state.form && state.form.regNo ? state.form.regNo : '');
    });
      el('btn-reset').addEventListener('click', function () {
      if (!confirm('确定恢复初始演示数据？本次出库 / 归库记录将被清空。')) return;
      localStorage.removeItem(LS_KEY);
      state.data = JSON.parse(JSON.stringify(window.SEED));
      save();
      go('dashboard');
      flash('演示数据已恢复初始状态', 'ok');
    });

    // 便于演示与截图：index.html?autologin=1&role=keeper&regNo=WW-2026-0001
    if (q.get('autologin') === '1') {
      el('login-role').value = (q.get('role') && ROLES[q.get('role')]) ? q.get('role') : 'keeper';
      el('login-form').requestSubmit();
    }
  }

  function renderChrome() {
    var r = cur();
    el('who').innerHTML = '当前角色：<b>' + esc(r.title) + '</b>（' + esc(r.name) + '） ｜ 绑定库房：<b>' + esc(r.bind) + '</b>';
    var nav = el('nav');
    nav.innerHTML = NAV.map(function (n) {
      return '<button type="button" data-page="' + n[0] + '">' + n[1] + '</button>';
    }).join('');
    nav.querySelectorAll('button').forEach(function (b) {
      b.addEventListener('click', function () { go(b.getAttribute('data-page')); });
    });
  }

  function go(page) {
    state.page = page;
    ['dashboard', 'out', 'in', 'records', 'form'].forEach(function (p) {
      var sec = el('page-' + p);
      if (sec) sec.hidden = true;
    });
    var target = el('page-' + page);
    if (target) target.hidden = false;
    el('nav').querySelectorAll('button').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-page') === page);
    });
    if (page === 'dashboard') renderDashboard();
    if (page === 'out') renderOutList();
    if (page === 'in') renderInList();
    if (page === 'records') renderRecords();
    window.scrollTo(0, 0);
  }

  function jumpTo(target, regNo) {
    if (!regNo) { flash('请先在列表中选择一件藏品，再跳转 ' + target, 'warn'); return; }
    var map = { R02: '../r02-archive/index.html', R04: '../r04-stocktake/index.html' };
    location.href = map[target] + '?regNo=' + encodeURIComponent(regNo) + '&from=R03';
  }

  function openByRegNo(regNo, from) {
    var c = col(regNo);
    if (!c) {
      go('out');
      flash('R02 传来的编号 ' + regNo + ' 在藏品档案中不存在', 'warn');
      return;
    }
    if (c.status === '出库中') {
      openInForm(regNo);
      flash('已从 ' + (from || 'R02') + ' 携带藏品编号 ' + regNo + ' 进入：该藏品出库中，直接办理归库验收');
      return;
    }
    var req = null;
    state.data.requests.forEach(function (r) { if (r.regNo === regNo && r.status === '待出库') req = r; });
    if (req) {
      openOutForm(regNo, req.reqNo);
      flash('已从 ' + (from || 'R02') + ' 携带藏品编号 ' + regNo + ' 进入：可直接办理出库点交');
      return;
    }
    go('out');
    flash('藏品 ' + regNo + ' 当前没有待办理的提用申请', 'warn');
  }

  /* ============================================================
   * P01 工作台首页
   * ============================================================ */
  function renderDashboard() {
    var d = state.data;
    var inStore = d.collections.filter(function (c) { return c.status === '在库'; }).length;
    var outNow = d.collections.filter(function (c) { return c.status === '出库中'; }).length;
    var overdueList = d.outRecords.filter(function (o) { return o.state === '未归库' && o.dueDate && o.dueDate < today(); });
    var todo = d.requests.filter(function (r) { return r.status === '待出库'; });
    var recent = d.outRecords.concat(d.returnRecords).sort(function (a, b) {
      return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
    }).slice(0, 4);

    var rows = todo.map(function (r) {
      var c = colFor(r);
      var reason = outBlockReason(r);
      var btn = reason
        ? '<button class="btn btn-sm btn-block" type="button" data-block="' + esc(reason) + '">不可办理</button>'
        : '<button class="btn btn-sm btn-primary" type="button" data-out="' + esc(r.reqNo) + '">办理出库</button>';
      return '<tr>' +
        '<td class="nowrap mono">' + esc(r.reqNo) + '</td>' +
        '<td><b>' + esc(r.name) + '</b><span class="sub-line mono">' + esc(c && c.regNo ? c.regNo : (c ? c.tempNo : '—')) + '</span></td>' +
        '<td>' + esc(r.purpose) + '</td>' +
        '<td class="nowrap">' + (c ? statusPill(c.status) : '<span class="pill gray">无档案</span>') + '</td>' +
        '<td class="nowrap">' + approvalPill(r.approval) + '</td>' +
        '<td class="nowrap">' + esc(r.expectBack) + '</td>' +
        '<td class="nowrap">' + btn + '</td>' +
        '</tr>';
    }).join('');

    var overdueHtml = overdueList.length
      ? '<table><thead><tr><th class="nowrap">出库单号</th><th>藏品</th><th class="nowrap">应还日期</th><th class="nowrap">超期</th><th class="nowrap">操作</th></tr></thead><tbody>' +
        overdueList.map(function (o) {
          return '<tr><td class="nowrap mono">' + esc(o.id) + '</td><td><b>' + esc(o.name) + '</b><span class="sub-line mono">' + esc(o.regNo) + '</span></td>' +
            '<td class="nowrap">' + esc(o.dueDate) + '</td>' +
            '<td class="nowrap"><span class="pill bad">超期 ' + dayGap(o.dueDate, today()) + ' 天</span></td>' +
            '<td class="nowrap"><button class="btn btn-sm btn-primary" type="button" data-in="' + esc(o.regNo) + '">办理归库</button></td></tr>';
        }).join('') + '</tbody></table>'
      : '<p class="empty">暂无超期未归藏品。</p>';

    var recentHtml = recent.length
      ? '<table><thead><tr><th class="nowrap">单据</th><th>藏品</th><th class="nowrap">发生时间</th><th class="nowrap">类型</th><th class="nowrap">办理人</th></tr></thead><tbody>' +
        recent.map(function (it) {
          var isOut = !!it.outTime;
          return '<tr><td class="nowrap mono">' + esc(it.id) + '</td><td>' + esc(it.name) + '</td>' +
            '<td class="nowrap">' + esc(shortDate(isOut ? it.outTime : it.returnTime)) + '</td>' +
            '<td class="nowrap">' + (isOut ? '<span class="pill out">出库点交</span>' : '<span class="pill in">归库验收</span>') + '</td>' +
            '<td class="nowrap">' + esc(it.operator) + '</td></tr>';
        }).join('') + '</tbody></table>'
      : '<p class="empty">暂无出入库记录。</p>';

    el('page-dashboard').innerHTML =
      '<div class="page-head"><div><h1><span class="code">P01</span>工作台首页</h1>' +
      '<p class="sub">' + esc(cur().title) + ' ' + esc(cur().name) + '，欢迎回来。本页汇总 R03 待办：待办理出库的提用申请、超期未归藏品与最近出入库记录。</p></div></div>' +
      '<div class="cards">' +
      '<div class="card blue"><p class="num">' + inStore + '</p><p class="lb">在库藏品</p></div>' +
      '<div class="card amber"><p class="num">' + outNow + '</p><p class="lb">出库中（待归库）</p></div>' +
      '<div class="card pink"><p class="num">' + overdueList.length + '</p><p class="lb">超期未归</p></div>' +
      '</div>' +
      '<div class="panel"><h2>待办理出库的提用申请</h2>' +
      (todo.length ? '<div class="scroll"><table><thead><tr><th class="nowrap">申请单号</th><th>藏品</th><th>提用事由</th><th class="nowrap">藏品状态</th><th class="nowrap">审批状态</th><th class="nowrap">预计归还</th><th class="nowrap">操作</th></tr></thead><tbody>' +
        rows + '</tbody></table></div>' : '<p class="empty">当前没有待办理的提用申请。</p>') +
      '</div>' +
      '<div class="panel"><h2>超期未归提醒</h2>' + overdueHtml + '</div>' +
      '<div class="panel"><h2>最近出入库记录</h2>' + recentHtml + '</div>';
  }

  /* ============================================================
   * P02 提用出库办理（列表）
   * ============================================================ */
  function outBlockReason(req) {
    var c = colFor(req);
    if (!cur().canEdit) return '当前角色（' + cur().title + '）仅可查看，点交出库须由库房管理员办理';
    if (!c) return '未读取到 R02 藏品档案，请先在 R02 完成入藏建账';
    if (c.status === '未建账' || !c.regNo) return '该藏品尚未建账（无总登记号），不能进入出库流程，请先在 R02 办理入藏建账';
    if (c.status === '出库中') {
      var o = openOut(c.regNo);
      return '藏品状态为「出库中」' + (o ? '（出库单 ' + o.id + '）' : '') + '，不允许重复出库，请先办理归库';
    }
    if (req.approval !== '已通过') return '审批状态为「' + req.approval + '」' + (req.rejectReason ? '：' + req.rejectReason : '') + '，不能出库';
    if (req.status === '已归库') return '该提用申请已归库，流程已结束';
    if (req.status === '已出库') return '该申请已办理出库，请到「归库验收」办理归库';
    return null;
  }

  function renderOutList() {
    var f = state.filters;
    var list = state.data.requests.slice();
    if (f.approval !== '全部') list = list.filter(function (r) { return r.approval === f.approval; });
    var kw = f.kw.trim().toLowerCase();
    if (kw) {
      list = list.filter(function (r) {
        return (r.reqNo + r.name + r.regNo + r.purpose + r.applicant).toLowerCase().indexOf(kw) > -1;
      });
    }
    list.sort(function (a, b) {
      var w = function (r) { return r.status === '待出库' ? 0 : (r.status === '已出库' ? 1 : 2); };
      return w(a) - w(b);
    });

    var rows = list.map(function (r) {
      var c = colFor(r);
      var reason = outBlockReason(r);
      var btn = reason
        ? '<button class="btn btn-sm btn-block" type="button" data-block="' + esc(reason) + '">' + (reason.indexOf('未建账') > -1 ? '未建账' : (reason.indexOf('不允许重复出库') > -1 ? '已出库' : '不可办理')) + '</button>'
        : '<button class="btn btn-sm btn-primary" type="button" data-out="' + esc(r.reqNo) + '">办理出库</button>';
      return '<tr>' +
        '<td class="nowrap mono">' + esc(r.reqNo) + '</td>' +
        '<td><b>' + esc(r.name) + '</b><span class="sub-line mono">' + esc(c && c.regNo ? c.regNo : (c ? c.tempNo + '（未建账）' : '—')) + '</span></td>' +
        '<td>' + storeText(c ? c.store : '') + '</td>' +
        '<td class="nowrap">' + (c ? statusPill(c.status) : '<span class="pill gray">无档案</span>') + '</td>' +
        '<td class="nowrap">' + approvalPill(r.approval) + '<span class="sub-line">' + esc(r.approver || '—') + '</span></td>' +
        '<td>' + esc(r.purpose) + '<span class="sub-line">' + esc(r.applicant) + ' ｜ 凭证 ' + esc(r.voucher) + '</span></td>' +
        '<td class="nowrap">' + esc(r.expectBack) + '</td>' +
        '<td class="nowrap">' + flowPill(r.status) + '</td>' +
        '<td class="nowrap">' + btn + '</td>' +
        '</tr>';
    }).join('');

    var opts = ['全部', '已通过', '待审批', '已驳回'].map(function (a) {
      return '<option value="' + a + '"' + (f.approval === a ? ' selected' : '') + '>' + a + '</option>';
    }).join('');

    el('page-out').innerHTML =
      '<div class="page-head"><div><h1><span class="code">P02</span>提用出库办理</h1>' +
      '<p class="sub">读取 R02 正式藏品档案 + 审批通过的提用申请。状态为「出库中」的藏品不允许重复出库；审批未通过、未建账的藏品直接拦截并说明原因。</p></div></div>' +
      '<div class="panel">' +
      '<form class="tools" id="out-filter">' +
      '<label>关键词<input id="f-kw" type="search" placeholder="申请单号 / 藏品 / 事由" value="' + esc(f.kw) + '"></label>' +
      '<label>审批状态<select id="f-approval">' + opts + '</select></label>' +
      '<button class="btn" type="submit">查询</button>' +
      '<button class="btn" type="button" id="f-clear">清除筛选</button>' +
      '</form>' +
      '<div class="summary-line"><span>共 <b>' + list.length + '</b> 条提用申请</span><span>待出库 <b>' + state.data.requests.filter(function (r) { return r.status === '待出库'; }).length + '</b></span><span>出库中 <b>' + state.data.collections.filter(function (c) { return c.status === '出库中'; }).length + '</b></span></div>' +
      (list.length ? '<div class="scroll"><table><thead><tr><th class="nowrap">申请单号</th><th>藏品</th><th class="nowrap">当前库位</th><th class="nowrap">藏品状态</th><th class="nowrap">审批状态</th><th>提用事由 / 凭证</th><th class="nowrap">预计归还</th><th class="nowrap">流程</th><th class="nowrap">操作</th></tr></thead><tbody>' +
        rows + '</tbody></table></div>' : '<p class="empty">当前筛选条件下没有提用申请，试试清除筛选条件。</p>') +
      '</div>';
    el('out-filter').addEventListener('submit', function (e) {
      e.preventDefault();
      state.filters.kw = el('f-kw').value;
      state.filters.approval = el('f-approval').value;
      renderOutList();
    });
    el('f-clear').addEventListener('click', function () {
      state.filters.kw = '';
      state.filters.approval = '全部';
      renderOutList();
    });
  }

  /* ============================================================
   * P04 归库验收（列表）
   * ============================================================ */
  function inBlockReason(rec) {
    if (!cur().canEdit) return '当前角色（' + cur().title + '）仅可查看，归库验收须由库房管理员办理';
    var c = col(rec.regNo);
    if (!c) return '未读取到藏品档案，无法归库';
    if (c.status !== '出库中') return '藏品状态为「' + c.status + '」，不在出库中，无需归库';
    return null;
  }

  function renderInList() {
    var d = state.data;
    var tab = state.filters.inTab;
    var pending = d.outRecords.filter(function (o) { return o.state === '未归库'; });
    var done = d.outRecords.filter(function (o) { return o.state === '已归库'; });

    var tabsHtml = '<div class="tools">' +
      '<button class="btn ' + (tab === 'todo' ? 'btn-primary' : '') + '" type="button" data-tab="todo">待归库（' + pending.length + '）</button>' +
      '<button class="btn ' + (tab === 'done' ? 'btn-primary' : '') + '" type="button" data-tab="done">已归库（' + done.length + '）</button>' +
      '</div>';

    var body = '';
    if (tab === 'todo') {
      body = pending.length ? '<div class="scroll"><table><thead><tr><th class="nowrap">出库单号</th><th>藏品</th><th class="nowrap">出库时间</th><th class="nowrap">去向</th><th class="nowrap">点交 / 监交</th><th class="nowrap">应还日期</th><th class="nowrap">状态</th><th class="nowrap">操作</th></tr></thead><tbody>' +
        pending.map(function (o) {
          var over = o.dueDate && o.dueDate < today() ? dayGap(o.dueDate, today()) : 0;
          var st = over > 0 ? '<span class="pill bad">超期 ' + over + ' 天</span>' : '<span class="pill out">展陈中</span>';
          var reason = inBlockReason(o);
          var btn = reason
            ? '<button class="btn btn-sm btn-block" type="button" data-block="' + esc(reason) + '">不可归库</button>'
            : '<button class="btn btn-sm btn-primary" type="button" data-in="' + esc(o.regNo) + '">办理归库</button>';
          return '<tr><td class="nowrap mono">' + esc(o.id) + '</td>' +
            '<td><b>' + esc(o.name) + '</b><span class="sub-line mono">' + esc(o.regNo) + '</span></td>' +
            '<td class="nowrap">' + esc(shortDate(o.outTime)) + '</td>' +
            '<td class="nowrap">' + esc(o.purpose) + '</td>' +
            '<td class="nowrap">' + esc(o.handover) + ' / ' + esc(o.witness) + '</td>' +
            '<td class="nowrap">' + esc(o.dueDate) + '</td>' +
            '<td class="nowrap">' + st + '</td>' +
            '<td class="nowrap">' + btn + '</td></tr>';
        }).join('') + '</tbody></table></div>' : '<p class="empty">当前没有待归库藏品。</p>';
    } else {
      body = done.length ? '<div class="scroll"><table><thead><tr><th class="nowrap">归库单号</th><th>藏品</th><th class="nowrap">归库时间</th><th class="nowrap">验收结论</th><th class="nowrap">归库库位</th><th class="nowrap">验收人</th><th class="nowrap">状态</th></tr></thead><tbody>' +
        done.map(function (o) {
          var ret = null;
          d.returnRecords.forEach(function (r) { if (r.outId === o.id) ret = r; });
          var c = col(o.regNo);
          return '<tr><td class="nowrap mono">' + esc(ret ? ret.id : '—') + '</td>' +
            '<td><b>' + esc(o.name) + '</b><span class="sub-line mono">' + esc(o.regNo) + '</span></td>' +
            '<td class="nowrap">' + esc(shortDate(o.returnedAt)) + '</td>' +
            '<td class="nowrap">' + esc(ret ? ret.result : '—') + '</td>' +
            '<td class="nowrap">' + (c ? storeText(c.store) : '—') + '</td>' +
            '<td class="nowrap">' + esc(ret ? ret.checker : '—') + '</td>' +
            '<td class="nowrap">' + (c ? statusPill(c.status) : '—') + '</td></tr>';
        }).join('') + '</tbody></table></div>' : '<p class="empty">还没有已归库记录。</p>';
    }

    el('page-in').innerHTML =
      '<div class="page-head"><div><h1><span class="code">P04</span>归库验收</h1>' +
      '<p class="sub">展陈结束后核对实物，登记验收结论与归库库位。归库成功后藏品状态由「出库中」改回「在库」，并同步更新库位。</p></div></div>' +
      '<div class="panel">' + tabsHtml + body + '</div>';
    el('page-in').querySelectorAll('[data-tab]').forEach(function (b) {
      b.addEventListener('click', function () {
        state.filters.inTab = b.getAttribute('data-tab');
        renderInList();
      });
    });
  }

  /* ============================================================
   * P03 出库点交单
   * ============================================================ */
  function openOutForm(regNo, reqNo) {
    var req = null;
    state.data.requests.forEach(function (r) { if (r.reqNo === reqNo) req = r; });
    if (!req) { state.data.requests.forEach(function (r) { if (r.regNo === regNo && r.status === '待出库') req = r; }); }
    if (!req) { flash('没有找到对应的提用申请', 'warn'); go('out'); return; }
    var c = colFor(req);
    state.form = { mode: 'out', regNo: regNo, reqNo: req.reqNo };
    hideFlash();

    var block = outBlockReason(req);
    var facts =
      '<div class="facts">' +
      '<div><dt>总登记号</dt><dd class="mono">' + esc(c && c.regNo ? c.regNo : '未建账') + '</dd></div>' +
      '<div><dt>藏品名称</dt><dd>' + esc(req.name) + '</dd></div>' +
      '<div><dt>类别 / 年代</dt><dd>' + esc(c ? c.category + ' / ' + c.era : '—') + '</dd></div>' +
      '<div><dt>当前库位</dt><dd>' + (c ? esc(c.store) : '—') + '</dd></div>' +
      '<div><dt>提用申请单号</dt><dd class="mono">' + esc(req.reqNo) + '</dd></div>' +
      '<div><dt>审批状态</dt><dd>' + approvalPill(req.approval) + ' <span class="muted">' + esc(req.approver || '') + '</span></dd></div>' +
      '<div><dt>提用事由</dt><dd>' + esc(req.purpose) + '</dd></div>' +
      '<div><dt>申请部门</dt><dd>' + esc(req.applicant) + '</dd></div>' +
      '</div>';

    var banner = block
      ? '<p class="flash warn">无法办理出库：' + esc(block) + '</p>'
      : '';

    var fields =
      '<div class="form-grid">' +
      '<div class="field"><label for="outId">出库单号</label><input id="outId" name="outId" readonly value="' + esc(makeId('CK', state.data.outRecords, 'id')) + '"><p class="hint">系统按「CK-日期-序号」自动生成</p><p class="err" data-e></p></div>' +
      '<div class="field"><label for="outTime">出库时间 *</label><input id="outTime" name="outTime" type="datetime-local" value="' + nowLocal() + '"><p class="err" data-e></p></div>' +
      '<div class="field"><label for="purpose">出库去向 *</label><select id="purpose" name="purpose">' +
      PURPOSES.map(function (p) { return '<option value="' + p + '"' + (req.purpose.indexOf(p) > -1 ? ' selected' : '') + '>' + p + '</option>'; }).join('') +
      '</select><p class="err" data-e></p></div>' +
      '<div class="field"><label for="voucher">提用凭证号 *</label><input id="voucher" name="voucher" value="' + esc(req.voucher) + '"><p class="hint">无凭证不得出库</p><p class="err" data-e></p></div>' +
      '<div class="field"><label for="handover">点交人（库房）*</label><input id="handover" name="handover" value="' + esc(cur().name) + '"><p class="err" data-e></p></div>' +
      '<div class="field"><label for="witness">监交人（另一名人员）*</label><input id="witness" name="witness" placeholder="请输入第二点交人姓名"><p class="hint">双人点交，不能与点交人相同</p><p class="err" data-e></p></div>' +
      '<div class="field"><label for="dueDate">预计归还日期 *</label><input id="dueDate" name="dueDate" type="date" value="' + esc(req.expectBack) + '"><p class="err" data-e></p></div>' +
      '<div class="field"><label for="storeNow">出库前库位</label><input id="storeNow" readonly value="' + esc(c ? c.store : '—') + '"><p class="hint">归库时默认回到该库位，可修改</p></div>' +
      '<div class="field full"><label for="note">点交备注</label><textarea id="note" name="note" placeholder="例如：现场点交无损伤，展柜钥匙移交陈列部"></textarea></div>' +
      '</div>';

    el('page-form').innerHTML =
      '<div class="page-head"><div><h1><span class="code">P03</span>出库点交单</h1>' +
      '<p class="sub">与另一名人员现场核验点交，确认后藏品状态改为「出库中」，并生成出库记录供 R04 盘点、R05 统计读取。</p></div>' +
      '<button class="btn" type="button" id="form-back">返回列表</button></div>' +
      '<div class="panel">' + facts + '</div>' +
      '<div class="panel">' + banner + '<form id="out-form" novalidate>' + fields +
      '<div class="form-actions">' +
      '<button class="btn btn-primary" type="submit"' + (block ? ' disabled' : '') + '>确认出库点交</button>' +
      '<button class="btn" type="button" id="form-cancel">取消</button>' +
      '</div></form></div>';

    el('form-back').addEventListener('click', function () { go('out'); });
    el('form-cancel').addEventListener('click', function () { go('out'); });
    el('out-form').addEventListener('submit', function (e) { e.preventDefault(); submitOut(); });
    go('form');
    if (!block) el('outTime').focus();
  }

  function clearErrors(form) {
    form.querySelectorAll('.field.bad').forEach(function (f) { f.classList.remove('bad'); });
    form.querySelectorAll('.err').forEach(function (p) { p.textContent = ''; });
  }
  function markErrors(form, errors) {
    errors.forEach(function (it) {
      var field = form.querySelector('[name="' + it[0] + '"]');
      if (!field) return;
      var wrap = field.closest('.field');
      if (wrap) wrap.classList.add('bad');
      var p = wrap ? wrap.querySelector('.err') : null;
      if (p) p.textContent = it[1];
    });
  }

  function submitOut() {
    var form = el('out-form');
    var f = state.form;
    clearErrors(form);
    var req = null;
    state.data.requests.forEach(function (r) { if (r.reqNo === f.reqNo) req = r; });
    var c = colFor(req);
    var block = outBlockReason(req);
    if (block) { flash('出库被拦截：' + block, 'warn'); renderOutList(); return; }

    var v = {
      outId: form.outId.value,
      outTime: form.outTime.value,
      purpose: form.purpose.value,
      voucher: form.voucher.value.trim(),
      handover: form.handover.value.trim(),
      witness: form.witness.value.trim(),
      dueDate: form.dueDate.value,
      note: form.note.value.trim()
    };
    var errors = [];
    if (!v.outTime) errors.push(['outTime', '请选择出库时间']);
    if (!v.purpose) errors.push(['purpose', '请选择出库去向']);
    if (!v.voucher) errors.push(['voucher', '提用凭证号不能为空，无凭证不得出库']);
    if (!v.handover) errors.push(['handover', '点交人不能为空']);
    if (!v.witness) errors.push(['witness', '监交人不能为空，出库须双人点交']);
    else if (v.witness === v.handover) errors.push(['witness', '监交人不能与点交人是同一人']);
    if (!v.dueDate) errors.push(['dueDate', '请填写预计归还日期']);
    else if (v.outTime && v.dueDate < v.outTime.slice(0, 10)) errors.push(['dueDate', '预计归还日期不能早于出库时间']);

    if (errors.length) {
      markErrors(form, errors);
      flash('还有 ' + errors.length + ' 处需要修正：' + errors[0][1], 'warn');
      var bad = form.querySelector('.field.bad input, .field.bad select');
      if (bad) bad.focus();
      return;
    }

    var rec = {
      id: v.outId, reqNo: req.reqNo, regNo: c.regNo, name: c.name,
      outTime: v.outTime, purpose: v.purpose, voucher: v.voucher,
      handover: v.handover, witness: v.witness, dueDate: v.dueDate,
      note: v.note, operator: cur().name, state: '未归库', returnedAt: '',
      createdAt: stamp()
    };
    c.status = '出库中';
    req.status = '已出库';
    state.data.outRecords.unshift(rec);
    save();
    renderDoneOut(rec);
  }

  function renderDoneOut(rec) {
    go('form');
    el('page-form').innerHTML =
      '<div class="page-head"><div><h1><span class="code">P03</span>出库点交完成</h1></div></div>' +
      '<div class="done"><h2>✓ 出库成功，藏品状态已更新为「出库中」</h2>' +
      '<p class="big">出库单号：<b class="mono">' + esc(rec.id) + '</b><br>' +
      '藏品：<b>' + esc(rec.name) + '</b>（' + esc(rec.regNo) + '）<br>' +
      '出库时间：' + esc(shortDate(rec.outTime)) + ' ｜ 去向：' + esc(rec.purpose) + ' ｜ 预计归还：' + esc(rec.dueDate) + '<br>' +
      '点交人 / 监交人：' + esc(rec.handover) + ' / ' + esc(rec.witness) + '</p>' +
      '<p class="jump-tip">已写入出入库记录，R04 盘点与 R05 统计可直接读取该藏品的「出库中」状态与出库单。</p>' +
      '<div class="form-actions">' +
      '<button class="btn btn-primary" type="button" id="done-in">去办理归库验收</button>' +
      '<button class="btn" type="button" id="done-records">查看出入库记录</button>' +
      '<button class="btn" type="button" id="done-back">返回出库列表</button>' +
      '</div></div>';
    flash('出库点交完成：' + rec.id, 'ok');
    el('done-in').addEventListener('click', function () { state.filters.inTab = 'todo'; go('in'); });
    el('done-records').addEventListener('click', function () { go('records'); });
    el('done-back').addEventListener('click', function () { go('out'); });
  }

  /* ============================================================
   * P05 归库验收单
   * ============================================================ */
  function openInForm(regNo) {
    var rec = openOut(regNo);
    if (!rec) { flash('该藏品没有未归库的出库单', 'warn'); go('in'); return; }
    var c = col(regNo);
    state.form = { mode: 'in', regNo: regNo, outId: rec.id };
    hideFlash();

    var over = rec.dueDate && rec.dueDate < today() ? dayGap(rec.dueDate, today()) : 0;
    var block = inBlockReason(rec);

    var facts =
      '<div class="facts">' +
      '<div><dt>出库单号</dt><dd class="mono">' + esc(rec.id) + '</dd></div>' +
      '<div><dt>藏品名称</dt><dd>' + esc(c.name) + '</dd></div>' +
      '<div><dt>总登记号</dt><dd class="mono">' + esc(regNo) + '</dd></div>' +
      '<div><dt>出库时间</dt><dd>' + esc(shortDate(rec.outTime)) + '</dd></div>' +
      '<div><dt>出库去向</dt><dd>' + esc(rec.purpose) + '</dd></div>' +
      '<div><dt>应还日期</dt><dd>' + esc(rec.dueDate) + (over > 0 ? ' <span class="pill bad">超期 ' + over + ' 天</span>' : '') + '</dd></div>' +
      '<div><dt>点交 / 监交</dt><dd>' + esc(rec.handover) + ' / ' + esc(rec.witness) + '</dd></div>' +
      '<div><dt>出库前库位</dt><dd>' + esc(c.store) + '</dd></div>' +
      '</div>';

    var banner = block ? '<p class="flash warn">无法归库：' + esc(block) + '</p>' : '';

    var fields =
      '<div class="form-grid">' +
      '<div class="field"><label for="retId">归库单号</label><input id="retId" name="retId" readonly value="' + esc(makeId('GK', state.data.returnRecords, 'id')) + '"><p class="hint">系统按「GK-日期-序号」自动生成</p></div>' +
      '<div class="field"><label for="returnTime">归还时间 *</label><input id="returnTime" name="returnTime" type="datetime-local" value="' + nowLocal() + '"><p class="err" data-e></p></div>' +
      '<div class="field"><label for="result">验收结论 *</label><select id="result" name="result">' +
      RESULTS.map(function (r) { return '<option value="' + r + '">' + r + '</option>'; }).join('') +
      '</select><p class="err" data-e></p></div>' +
      '<div class="field"><label for="checker">验收人 *</label><input id="checker" name="checker" value="' + esc(cur().name) + '"><p class="err" data-e></p></div>' +
      '<div class="field full"><label for="store">归库库位 *</label><input id="store" name="store" value="' + esc(c.store) + '"><p class="hint">默认回到出库前库位，如实际调柜请修改，例如「一号库房 A区 04架 02层」</p><p class="err" data-e></p></div>' +
      '<div class="field full"><label for="damage">损伤 / 差异说明</label><textarea id="damage" name="damage" placeholder="验收结论为「存在损伤」时必填，例如：口沿新增冲线 1cm，已拍照留档并转修复登记"></textarea><p class="err" data-e></p></div>' +
      '</div>';

    el('page-form').innerHTML =
      '<div class="page-head"><div><h1><span class="code">P05</span>归库验收单</h1>' +
      '<p class="sub">验收通过后藏品状态由「出库中」改回「在库」，同时更新库位；归库记录供 R04 盘点核对账物。</p></div>' +
      '<button class="btn" type="button" id="form-back">返回列表</button></div>' +
      '<div class="panel">' + facts + '</div>' +
      '<div class="panel">' + banner + '<form id="in-form" novalidate>' + fields +
      '<div class="form-actions">' +
      '<button class="btn btn-primary" type="submit"' + (block ? ' disabled' : '') + '>确认归库</button>' +
      '<button class="btn" type="button" id="form-cancel">取消</button>' +
      '</div></form></div>';

    el('form-back').addEventListener('click', function () { go('in'); });
    el('form-cancel').addEventListener('click', function () { go('in'); });
    el('result').addEventListener('change', function () {
      var d = el('damage');
      if (this.value === '存在损伤' && !d.value) d.focus();
    });
    el('in-form').addEventListener('submit', function (e) { e.preventDefault(); submitIn(); });
    go('form');
    if (!block) el('returnTime').focus();
  }

  function submitIn() {
    var form = el('in-form');
    var f = state.form;
    clearErrors(form);
    var rec = null;
    state.data.outRecords.forEach(function (o) { if (o.id === f.outId) rec = o; });
    if (!rec) { flash('出库单已不存在，请刷新列表', 'warn'); go('in'); return; }
    var block = inBlockReason(rec);
    if (block) { flash('归库被拦截：' + block, 'warn'); go('in'); return; }

    var v = {
      retId: form.retId.value,
      returnTime: form.returnTime.value,
      result: form.result.value,
      checker: form.checker.value.trim(),
      store: form.store.value.trim(),
      damage: form.damage.value.trim()
    };
    var errors = [];
    if (!v.returnTime) errors.push(['returnTime', '请选择归还时间']);
    else if (rec.outTime && v.returnTime < rec.outTime) errors.push(['returnTime', '归还时间不能早于出库时间 ' + shortDate(rec.outTime)]);
    if (!v.result) errors.push(['result', '请选择验收结论']);
    if (!v.checker) errors.push(['checker', '验收人不能为空']);
    if (!v.store) errors.push(['store', '归库库位不能为空']);
    if (v.result === '存在损伤' && !v.damage) errors.push(['damage', '验收结论为「存在损伤」时必须填写损伤说明']);

    if (errors.length) {
      markErrors(form, errors);
      flash('还有 ' + errors.length + ' 处需要修正：' + errors[0][1], 'warn');
      var bad = form.querySelector('.field.bad input, .field.bad select, .field.bad textarea');
      if (bad) bad.focus();
      return;
    }

    var c = col(rec.regNo);
    var over = rec.dueDate && v.returnTime.slice(0, 10) > rec.dueDate ? dayGap(rec.dueDate, v.returnTime.slice(0, 10)) : 0;
    var ret = {
      id: v.retId, outId: rec.id, regNo: rec.regNo, name: rec.name,
      returnTime: v.returnTime, result: v.result, damage: v.damage,
      store: v.store, checker: v.checker, operator: cur().name,
      overdueDays: over, createdAt: stamp()
    };
    c.status = '在库';
    c.store = v.store;
    rec.state = '已归库';
    rec.returnedAt = v.returnTime;
    var req = reqOf(rec.regNo);
    if (req) req.status = '已归库';
    state.data.returnRecords.unshift(ret);
    save();
    renderDoneIn(ret, c);
  }

  function renderDoneIn(ret, c) {
    go('form');
    el('page-form').innerHTML =
      '<div class="page-head"><div><h1><span class="code">P05</span>归库验收完成</h1></div></div>' +
      '<div class="done"><h2>✓ 归库成功，藏品状态已恢复为「在库」</h2>' +
      '<p class="big">归库单号：<b class="mono">' + esc(ret.id) + '</b><br>' +
      '藏品：<b>' + esc(ret.name) + '</b>（' + esc(ret.regNo) + '）<br>' +
      '归还时间：' + esc(shortDate(ret.returnTime)) + ' ｜ 验收结论：' + esc(ret.result) + '<br>' +
      '当前库位：<b>' + esc(c.store) + '</b>' + (ret.overdueDays > 0 ? ' ｜ <span class="pill bad">本次超期 ' + ret.overdueDays + ' 天</span>' : '') +
      (ret.damage ? '<br>差异说明：' + esc(ret.damage) : '') + '</p>' +
      '<p class="jump-tip">数据已回写：藏品状态与库位同步到 R02 档案，出库 / 归库记录供 R04 盘点核对账物、R05 统计在库数量。</p>' +
      '<div class="form-actions">' +
      '<button class="btn btn-primary" type="button" id="done-r02">返回藏品档案 R02</button>' +
      '<button class="btn" type="button" id="done-r04">跳转库房盘点 R04</button>' +
      '<button class="btn" type="button" id="done-records">查看出入库记录</button>' +
      '</div></div>';
    flash('归库完成：' + ret.id + '，藏品已恢复在库', 'ok');
    el('done-r02').addEventListener('click', function () { jumpTo('R02', ret.regNo); });
    el('done-r04').addEventListener('click', function () { jumpTo('R04', ret.regNo); });
    el('done-records').addEventListener('click', function () { go('records'); });
  }

  /* ============================================================
   * P06 出入库记录
   * ============================================================ */
  function renderRecords() {
    var d = state.data;
    var outs = d.outRecords;
    var rets = d.returnRecords;

    var outRows = outs.length ? outs.map(function (o) {
      var ret = null;
      d.returnRecords.forEach(function (r) { if (r.outId === o.id) ret = r; });
      var over = o.state === '未归库' && o.dueDate && o.dueDate < today() ? dayGap(o.dueDate, today()) : 0;
      var st = o.state === '已归库' ? '<span class="pill in">已归库</span>' : (over > 0 ? '<span class="pill bad">超期 ' + over + ' 天</span>' : '<span class="pill out">未归库</span>');
      return '<tr><td class="nowrap mono">' + esc(o.id) + '</td>' +
        '<td><b>' + esc(o.name) + '</b><span class="sub-line mono">' + esc(o.regNo) + '</span></td>' +
        '<td class="nowrap">' + esc(shortDate(o.outTime)) + '</td>' +
        '<td class="nowrap">' + esc(o.purpose) + '</td>' +
        '<td class="nowrap">' + esc(o.voucher) + '</td>' +
        '<td class="nowrap">' + esc(o.handover) + ' / ' + esc(o.witness) + '</td>' +
        '<td class="nowrap">' + esc(o.dueDate) + '</td>' +
        '<td class="nowrap">' + st + '</td>' +
        '<td class="nowrap">' + (ret ? esc(shortDate(ret.returnTime)) : '—') + '</td></tr>';
    }).join('') : '<tr><td colspan="9"><p class="empty">暂无出库记录。</p></td></tr>';

    var retRows = rets.length ? rets.map(function (r) {
      return '<tr><td class="nowrap mono">' + esc(r.id) + '</td>' +
        '<td><b>' + esc(r.name) + '</b><span class="sub-line mono">' + esc(r.regNo) + '</span></td>' +
        '<td class="nowrap mono">' + esc(r.outId) + '</td>' +
        '<td class="nowrap">' + esc(shortDate(r.returnTime)) + '</td>' +
        '<td class="nowrap">' + esc(r.result) + '</td>' +
        '<td>' + esc(r.damage || '—') + '</td>' +
        '<td class="nowrap">' + storeText(r.store) + '</td>' +
        '<td class="nowrap">' + esc(r.checker) + '</td></tr>';
    }).join('') : '<tr><td colspan="8"><p class="empty">暂无归库记录。</p></td></tr>';

    el('page-records').innerHTML =
      '<div class="page-head"><div><h1><span class="code">P06</span>出入库记录</h1>' +
      '<p class="sub">全部出库点交与归库验收记录，可导出 JSON 供 R04 盘点、R05 统计读取，也可用于交接核对。</p></div>' +
      '<button class="btn btn-primary" type="button" id="btn-export">导出记录 JSON</button></div>' +
      '<div class="panel"><h2>出库记录（' + outs.length + '）</h2><div class="scroll"><table><thead><tr><th class="nowrap">出库单号</th><th>藏品</th><th class="nowrap">出库时间</th><th class="nowrap">去向</th><th class="nowrap">凭证号</th><th class="nowrap">点交 / 监交</th><th class="nowrap">应还日期</th><th class="nowrap">状态</th><th class="nowrap">归库时间</th></tr></thead><tbody>' + outRows + '</tbody></table></div></div>' +
      '<div class="panel"><h2>归库验收记录（' + rets.length + '）</h2><div class="scroll"><table><thead><tr><th class="nowrap">归库单号</th><th>藏品</th><th class="nowrap">关联出库单</th><th class="nowrap">归库时间</th><th class="nowrap">验收结论</th><th>损伤 / 差异说明</th><th class="nowrap">归库库位</th><th class="nowrap">验收人</th></tr></thead><tbody>' + retRows + '</tbody></table></div></div>';

    el('btn-export').addEventListener('click', exportJSON);
  }

  function exportJSON() {
    var d = state.data;
    var payload = {
      module: 'R03',
      moduleName: '提用出库与验收归库',
      exportedAt: stamp(),
      exportedBy: cur().name,
      collections: d.collections,
      requests: d.requests,
      outRecords: d.outRecords,
      returnRecords: d.returnRecords
    };
    var str = JSON.stringify(payload, null, 2);
    var blob = new Blob([str], { type: 'application/json;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'R03_出入库记录_' + today() + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
    flash('已导出 R03 数据（JSON），可直接交给 R04 / R05 读取', 'ok');
  }

  /* ---------- 事件委托（全局只绑一次，避免重渲染后重复触发） ---------- */
  function bindActions() {
    if (bindActions.done) return;
    bindActions.done = true;
    document.addEventListener('click', function (e) {
      var t = e.target.closest('[data-block]');
      if (t) { flash(t.getAttribute('data-block'), 'warn'); return; }
      var o = e.target.closest('[data-out]');
      if (o) {
        var reqNo = o.getAttribute('data-out'), r = null;
        state.data.requests.forEach(function (x) { if (x.reqNo === reqNo) r = x; });
        if (r) openOutForm(r.regNo, r.reqNo);
        return;
      }
      var i = e.target.closest('[data-in]');
      if (i) { openInForm(i.getAttribute('data-in')); return; }
    });
  }

  init();
  bindActions();
})();
