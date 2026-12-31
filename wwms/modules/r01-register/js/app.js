/* ============================================================
 * R01 基础资料登记 —— 交互逻辑
 * 纯原生 JS，无框架、无网络请求，双击 index.html 即可运行
 * ============================================================ */
(function () {
  'use strict';

  /* 统一 key 前缀：wwms:模块:表名（对应《集成约定》二·2） */
  var LS_KEY = 'wwms:r01:registrations';

  /* 角色：
   * canEdit   能否新增 / 修改 / 删除登记资料（只有保管人员有登记权）
   * seeSource 能否看到来源单位与来源说明（征集来源属敏感信息，仅保管与库房角色可见）
   */
  var ROLES = {
    curator: { name: '李静', title: '保管人员', bind: '资料登记与建档', canEdit: true, seeSource: true },
    keeper: { name: '张卫东', title: '库房管理员', bind: '一号库房', canEdit: false, seeSource: true },
    staff: { name: '李梅', title: '陈列部人员', bind: '陈列部', canEdit: false, seeSource: false },
    analyst: { name: '赵敏', title: '统计人员', bind: '全部库房', canEdit: false, seeSource: false }
  };

  var NAV = [
    ['dashboard', '工作台首页'],
    ['list', '待入藏资料'],
    ['records', '登记簿与导出']
  ];

  var CATEGORIES = ['瓷器', '陶器', '金属器', '竹木器', '织绣', '书画', '玉石器', '其他'];
  var SOURCE_TYPES = ['旧藏', '征集', '拨交', '捐赠', '考古发掘', '其他'];
  var MAX_IMG = 2.5 * 1024 * 1024;
  /* 判定「资料是否齐全」的关键字段 */
  var KEY_FIELDS = [
    ['era', '年代'],
    ['texture', '质地'],
    ['sourceUnit', '来源单位'],
    ['source', '来源说明']
  ];

  var state = {
    role: 'curator',
    page: 'dashboard',
    data: null,
    current: '',
    form: null,
    pending: '',
    filters: { kw: '', category: '全部', status: '全部' }
  };

  /* ============================================================
   * 工具
   * ============================================================ */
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
  function nowMinute() {
    var d = new Date();
    return today() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function stamp() {
    var d = new Date();
    return today() + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  }
  function fv(form, name) {
    var f = form.elements[name];
    return f ? String(f.value == null ? '' : f.value).trim() : '';
  }
  function cur() { return ROLES[state.role] || ROLES.curator; }

  /* 全组统一状态：《集成约定》二·3 只允许 在库 / 出库中 / 未建账 三个值。
   * R01 的「资料是否齐全」不再写成状态，改用布尔字段 ready，状态字段保持约定三值。 */
  function statusPill(s, ready) {
    if (s === '未建账') {
      return ready === false
        ? '<span class="pill wait">未建账 · 待补全</span>'
        : '<span class="pill out">未建账 · 待入藏</span>';
    }
    if (s === '在库') return '<span class="pill in">在库</span>';
    if (s === '出库中') return '<span class="pill out">出库中</span>';
    return '<span class="pill gray">' + esc(s || '—') + '</span>';
  }
  function statusPillOf(r) { return statusPill(r && r.status, r && r.ready); }
  /* 仅用于界面上的表格排序、筛选项与提示文案，不写进数据 */
  function stageOf(r) {
    if (!r) return '';
    if (r.status === '未建账') return (r.ready === false ? '待补全' : '待入藏');
    return '在库';
  }
  function isReady(r) { return !!r && r.status === '未建账' && r.ready !== false; }
  function sourceText(v) {
    if (!cur().seeSource) return '<span class="muted">授权后可见</span>';
    return esc(v || '—');
  }
  function thumb(img, alt) {
    if (img) return '<img class="thumb" src="' + img + '" alt="' + esc(alt || '藏品图片') + '">';
    return '<div class="thumb empty">无<br>图片</div>';
  }

  /* ============================================================
   * 数据存取
   * ============================================================ */
  /* 旧版本把「待补全 / 待入藏 / 已入藏」写在 status 里，和《集成约定》二·3 冲突。
   * 读到旧缓存时自动折算成 在库 / 未建账 + ready，避免历史数据把非法状态带回界面。 */
  function migrate(d) {
    d.registrations.forEach(function (r) {
      if (r.status === '已入藏') { r.status = '在库'; if (typeof r.ready !== 'boolean') r.ready = true; }
      else if (r.status === '待入藏') { r.status = '未建账'; r.ready = true; }
      else if (r.status === '待补全') { r.status = '未建账'; r.ready = false; }
      else if (r.status === '未建账' && typeof r.ready !== 'boolean') {
        r.ready = missingOf(r).length === 0;
      }
      delete r.regStatus;
    });
    return d;
  }
  function loadData() {
    try {
      var raw = localStorage.getItem(LS_KEY);
      if (raw) {
        var d = JSON.parse(raw);
        if (d && Array.isArray(d.registrations)) return migrate(d);
      }
    } catch (e) { /* 缓存损坏则回落到初始数据 */ }
    return JSON.parse(JSON.stringify(window.R01_SEED));
  }
  function save() {
    try { localStorage.setItem(LS_KEY, JSON.stringify(state.data)); return true; }
    catch (e) { return false; }
  }
  function rec(tempNo) {
    if (!tempNo) return null;
    var list = state.data.registrations;
    for (var i = 0; i < list.length; i++) if (list[i].tempNo === tempNo) return list[i];
    return null;
  }
  function missingOf(r) {
    var out = [];
    KEY_FIELDS.forEach(function (f) { if (!String(r[f[0]] || '').trim()) out.push(f[1]); });
    return out;
  }
  function nextTempNo() {
    var max = Number(state.data.lastSeq || 0);
    state.data.registrations.forEach(function (r) {
      var m = /^LS-\d{4}-(\d+)$/.exec(r.tempNo || '');
      if (m) max = Math.max(max, parseInt(m[1], 10));
    });
    return 'LS-' + today().slice(0, 4) + '-' + ('000' + (max + 1)).slice(-4);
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
    flashTimer = setTimeout(function () { f.hidden = true; }, 8000);
  }
  function hideFlash() { var f = el('flash'); if (f) f.hidden = true; }

  /* ============================================================
   * 登录 / 外框
   * ============================================================ */
  function init() {
    state.data = loadData();
    var q = new URLSearchParams(location.search);
    if (q.get('role') && ROLES[q.get('role')]) el('login-role').value = q.get('role');
    /* 入参只用约定里的名字：regNo（未建账时放临时编号 LS-…），兼容旧的 tempNo */
    var pno = q.get('regNo') || q.get('tempNo');
    if (pno) state.pending = pno;

    el('login-form').addEventListener('submit', function (e) {
      e.preventDefault();
      state.role = el('login-role').value;
      el('view-login').hidden = true;
      el('view-app').hidden = false;
      renderChrome();
      if (state.pending) {
        var no = state.pending;
        state.pending = '';
        openDetail(no, true);
      } else {
        var pg = q.get('page');
        if (pg === 'form') { openForm(''); }
        else { go(['dashboard', 'list', 'records'].indexOf(pg) > -1 ? pg : 'dashboard'); }
      }
    });

    el('btn-logout').addEventListener('click', function () {
      hideFlash();
      el('view-app').hidden = true;
      el('view-login').hidden = false;
    });

    el('btn-new').addEventListener('click', function () { openForm(''); });

    el('btn-goto-r02').addEventListener('click', function () {
      jumpR02(rec(state.current));
    });

    el('btn-goto-home').addEventListener('click', function () {
      location.href = '../../index.html?role=' + encodeURIComponent(state.role);
    });

    el('btn-reset').addEventListener('click', function () {
      if (!confirm('确定恢复初始演示数据？本次新增与修改的登记资料将被清空。')) return;
      localStorage.removeItem(LS_KEY);
      state.data = JSON.parse(JSON.stringify(window.R01_SEED));
      state.current = '';
      save();
      go('dashboard');
      flash('演示数据已恢复初始状态', 'ok');
    });

    /* 演示直达：index.html?autologin=1&role=curator&page=list */
    if (q.get('autologin') === '1') {
      el('login-role').value = (q.get('role') && ROLES[q.get('role')]) ? q.get('role') : 'curator';
      el('login-form').requestSubmit();
    }
  }

  function renderChrome() {
    var r = cur();
    el('who').innerHTML = '当前角色：<b>' + esc(r.title) + '</b>（' + esc(r.name) + '） ｜ ' + esc(r.bind) +
      (r.canEdit ? ' ｜ 可登记' : ' ｜ 只读');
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
    ['dashboard', 'list', 'form', 'detail', 'records'].forEach(function (p) {
      var sec = el('page-' + p);
      if (sec) sec.hidden = true;
    });
    var target = el('page-' + page);
    if (target) target.hidden = false;
    var navKey = (page === 'form' || page === 'detail') ? 'list' : page;
    el('nav').querySelectorAll('button').forEach(function (b) {
      b.classList.toggle('on', b.getAttribute('data-page') === navKey);
    });
    if (page === 'dashboard') renderDashboard();
    if (page === 'list') renderList();
    if (page === 'records') renderRecords();
    window.scrollTo(0, 0);
  }

  /* ============================================================
   * P01 工作台首页
   * ============================================================ */
  function renderDashboard() {
    var list = state.data.registrations;
    var todo = list.filter(function (r) { return stageOf(r) === '待补全'; });
    var ready = list.filter(function (r) { return stageOf(r) === '待入藏'; });
    var done = list.filter(function (r) { return stageOf(r) === '在库'; });
    var recent = list.slice().sort(function (a, b) {
      return String(b.regTime).localeCompare(String(a.regTime));
    }).slice(0, 5);

    var todoRows = todo.length ? todo.map(function (r) {
      return '<tr>' +
        '<td class="nowrap mono">' + esc(r.tempNo) + '</td>' +
        '<td><b>' + esc(r.name) + '</b><span class="sub-line">' + esc(r.category) + ' ｜ ' + esc(r.era || '年代待补') + '</span></td>' +
        '<td>' + esc(missingOf(r).join('、')) + '<span class="sub-line">补全后可提交 R02 建账</span></td>' +
        '<td class="nowrap">' + statusPillOf(r) + '</td>' +
        '<td class="nowrap"><button class="btn btn-sm btn-primary" type="button" data-act="edit" data-no="' + esc(r.tempNo) + '">补全资料</button></td>' +
        '</tr>';
    }).join('') : '<tr><td colspan="5"><p class="empty">所有登记资料的关键字段都已齐全，没有待补全项。</p></td></tr>';

    var readyRows = ready.length ? ready.map(function (r) {
      return '<tr>' +
        '<td class="nowrap mono">' + esc(r.tempNo) + '</td>' +
        '<td><b>' + esc(r.name) + '</b><span class="sub-line">' + esc(r.category) + ' ｜ ' + esc(r.era) + ' ｜ ' + esc(r.texture) + '</span></td>' +
        '<td class="nowrap">' + sourceText(r.sourceType + ' ｜ ' + r.sourceUnit) + '</td>' +
        '<td class="nowrap">' + statusPillOf(r) + '</td>' +
        '<td class="nowrap">' +
        '<button class="btn btn-sm" type="button" data-act="detail" data-no="' + esc(r.tempNo) + '">打开核对</button> ' +
        '<button class="btn btn-sm btn-primary" type="button" data-act="toR02" data-no="' + esc(r.tempNo) + '">提交 R02 建账</button>' +
        '</td></tr>';
    }).join('') : '<tr><td colspan="5"><p class="empty">当前没有资料齐全、等待入藏建账的登记资料。</p></td></tr>';

    var recentRows = recent.length ? recent.map(function (r) {
      return '<tr>' +
        '<td class="nowrap mono">' + esc(r.tempNo) + '</td>' +
        '<td>' + esc(r.name) + '</td>' +
        '<td class="nowrap">' + esc(r.category) + '</td>' +
        '<td class="nowrap">' + esc(r.regTime) + '</td>' +
        '<td class="nowrap">' + esc(r.keeper) + '</td>' +
        '<td class="nowrap">' + statusPillOf(r) + '</td>' +
        '<td class="nowrap"><button class="btn btn-sm" type="button" data-act="detail" data-no="' + esc(r.tempNo) + '">打开</button></td>' +
        '</tr>';
    }).join('') : '<tr><td colspan="7"><p class="empty">还没有登记任何资料，点左上「＋ 新建基础资料登记」开始。</p></td></tr>';

    el('page-dashboard').innerHTML =
      '<div class="page-head"><div><h1><span class="code">P01</span>工作台首页</h1>' +
      '<p class="sub">' + esc(cur().title) + ' ' + esc(cur().name) + '，欢迎回来。本页汇总 R01 登记进度：待补全资料、资料齐全可提交建账的资料，以及最近登记。</p></div>' +
      '<div class="head-ops"><button class="btn btn-primary" type="button" data-act="new">＋ 新建基础资料登记</button></div></div>' +
      '<div class="cards">' +
      '<div class="card blue"><p class="num">' + ready.length + '</p><p class="lb">未建账 · 待入藏（资料齐全）</p></div>' +
      '<div class="card amber"><p class="num">' + todo.length + '</p><p class="lb">未建账 · 待补全</p></div>' +
      '<div class="card green"><p class="num">' + done.length + '</p><p class="lb">在库（已建账）</p></div>' +
      '</div>' +
      '<div class="panel"><h2>需要补全的资料</h2><div class="scroll"><table>' +
      '<thead><tr><th class="nowrap">临时编号</th><th>藏品</th><th>缺项</th><th class="nowrap">状态</th><th class="nowrap">操作</th></tr></thead>' +
      '<tbody>' + todoRows + '</tbody></table></div></div>' +
      '<div class="panel"><h2>资料齐全，等待入藏建账</h2><div class="scroll"><table>' +
      '<thead><tr><th class="nowrap">临时编号</th><th>藏品</th><th class="nowrap">来源</th><th class="nowrap">状态</th><th class="nowrap">操作</th></tr></thead>' +
      '<tbody>' + readyRows + '</tbody></table></div></div>' +
      '<div class="panel"><h2>最近登记</h2><div class="scroll"><table>' +
      '<thead><tr><th class="nowrap">临时编号</th><th>藏品</th><th class="nowrap">类别</th><th class="nowrap">登记时间</th><th class="nowrap">登记人</th><th class="nowrap">状态</th><th class="nowrap">操作</th></tr></thead>' +
      '<tbody>' + recentRows + '</tbody></table></div></div>';
  }

  /* ============================================================
   * P02 待入藏资料列表
   * ============================================================ */
  function renderList() {
    var f = state.filters;
    var list = state.data.registrations.slice();
    if (f.category !== '全部') list = list.filter(function (r) { return r.category === f.category; });
    if (f.status !== '全部') list = list.filter(function (r) { return stageOf(r) === f.status; });
    var kw = f.kw.trim().toLowerCase();
    if (kw) {
      list = list.filter(function (r) {
        return (r.tempNo + r.name + r.category + r.era + r.texture + r.sourceUnit + r.regNo).toLowerCase().indexOf(kw) > -1;
      });
    }
    var weight = { '待补全': 0, '待入藏': 1, '在库': 2 };
    list.sort(function (a, b) {
      var d = (weight[a.status] === undefined ? 9 : weight[a.status]) - (weight[b.status] === undefined ? 9 : weight[b.status]);
      return d !== 0 ? d : String(b.regTime).localeCompare(String(a.regTime));
    });

    var rows = list.map(function (r) {
      var canEditThis = cur().canEdit;
      var ops = '<button class="btn btn-sm" type="button" data-act="detail" data-no="' + esc(r.tempNo) + '">打开</button> ';
      if (canEditThis && stageOf(r) !== '在库') ops += '<button class="btn btn-sm" type="button" data-act="edit" data-no="' + esc(r.tempNo) + '">修改</button> ';
      if (stageOf(r) === '待入藏') {
        ops += '<button class="btn btn-sm btn-primary" type="button" data-act="toR02" data-no="' + esc(r.tempNo) + '">提交 R02</button> ';
      } else if (stageOf(r) === '待补全') {
        ops += '<button class="btn btn-sm btn-block" type="button" data-act="blocked" data-no="' + esc(r.tempNo) + '" data-msg="该资料还缺：' + esc(missingOf(r).join('、')) + '，补全后才能提交 R02 入藏建账">待补全</button> ';
      } else {
        ops += '<button class="btn btn-sm" type="button" data-act="toR02" data-no="' + esc(r.tempNo) + '">查看档案</button> ';
      }
      if (canEditThis && stageOf(r) !== '在库') {
        ops += '<button class="btn btn-sm btn-danger" type="button" data-act="del" data-no="' + esc(r.tempNo) + '">删除</button>';
      }
      return '<tr>' +
        '<td><div class="cell-photo">' + thumb(r.image, r.name) +
        '<div><b>' + esc(r.name) + '</b><span class="sub-line mono">' + esc(r.tempNo) + '</span></div></div></td>' +
        '<td class="nowrap">' + esc(r.category) + '<span class="sub-line">' + esc(r.era || '年代待补') + ' ｜ ' + esc(r.texture || '质地待补') + '</span></td>' +
        '<td>' + esc(r.sourceType) + '<span class="sub-line">' + sourceText(r.sourceUnit) + '</span></td>' +
        '<td class="nowrap">' + esc(r.regTime) + '<span class="sub-line">' + esc(r.keeper) + '</span></td>' +
        '<td class="nowrap">' + statusPillOf(r) + '</td>' +
        '<td class="nowrap">' + (r.regNo ? '<span class="mono">' + esc(r.regNo) + '</span>' : '<span class="muted">未建账</span>') + '</td>' +
        '<td class="nowrap"><div class="ops">' + ops + '</div></td>' +
        '</tr>';
    }).join('');

    var catOpts = ['全部'].concat(CATEGORIES).map(function (c) {
      return '<option value="' + c + '"' + (f.category === c ? ' selected' : '') + '>' + c + '</option>';
    }).join('');
    var stOpts = [['全部', '全部'], ['待补全', '未建账（待补全）'], ['待入藏', '未建账（待入藏）'], ['在库', '在库']].map(function (p) {
      return '<option value="' + p[0] + '"' + (f.status === p[0] ? ' selected' : '') + '>' + p[1] + '</option>';
    }).join('');
    var all = state.data.registrations;

    el('page-list').innerHTML =
      '<div class="page-head"><div><h1><span class="code">P02</span>待入藏资料列表</h1>' +
      '<p class="sub">登记保存后形成的待入藏资料都在这里，可按名称 / 临时编号搜索、按类别与状态筛选，点「打开」查看核对单，点「提交 R02」进入入藏建账。</p></div>' +
      '<div class="head-ops">' + (cur().canEdit ? '<button class="btn btn-primary" type="button" data-act="new">＋ 新建登记</button>' : '') + '</div></div>' +
      '<div class="panel">' +
      '<form class="tools" id="list-filter">' +
      '<label>关键词<input id="f-kw" type="search" placeholder="名称 / 临时编号 / 来源单位" value="' + esc(f.kw) + '"></label>' +
      '<label>类别<select id="f-category">' + catOpts + '</select></label>' +
      '<label>状态<select id="f-status">' + stOpts + '</select></label>' +
      '<button class="btn" type="submit">查询</button>' +
      '<button class="btn" type="button" id="f-clear">清除筛选</button>' +
      '</form>' +
      '<div class="summary-line"><span>当前显示 <b>' + list.length + '</b> 条</span>' +
      '<span>全部登记 <b>' + all.length + '</b> 条</span>' +
      '<span>未建账 · 待补全 <b>' + all.filter(function (r) { return stageOf(r) === '待补全'; }).length + '</b></span>' +
      '<span>未建账 · 待入藏 <b>' + all.filter(function (r) { return stageOf(r) === '待入藏'; }).length + '</b></span>' +
      '<span>在库（已建账）<b>' + all.filter(function (r) { return stageOf(r) === '在库'; }).length + '</b></span></div>' +
      (list.length ? '<div class="scroll"><table><thead><tr><th>藏品</th><th class="nowrap">类别 / 年代</th><th>征集方式 / 来源</th><th class="nowrap">登记时间</th><th class="nowrap">状态</th><th class="nowrap">总登记号</th><th class="nowrap">操作</th></tr></thead><tbody>' +
        rows + '</tbody></table></div>'
        : '<p class="empty">当前筛选条件下没有登记资料，试试清除筛选条件，或新建一条基础资料登记。</p>') +
      '</div>';

    el('list-filter').addEventListener('submit', function (e) {
      e.preventDefault();
      state.filters.kw = el('f-kw').value;
      state.filters.category = el('f-category').value;
      state.filters.status = el('f-status').value;
      renderList();
    });
    el('f-clear').addEventListener('click', function () {
      state.filters.kw = '';
      state.filters.category = '全部';
      state.filters.status = '全部';
      renderList();
    });
  }

  /* ============================================================
   * P03 基础资料登记表
   * ============================================================ */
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

  function openForm(tempNo) {
    if (!cur().canEdit) {
      flash('当前角色（' + cur().title + '）只有查看权限，登记与修改须由保管人员完成', 'warn');
      if (tempNo) openDetail(tempNo); else go('list');
      return;
    }
    var isEdit = !!tempNo;
    var r = null;
    if (isEdit) {
      r = rec(tempNo);
      if (!r) { flash('没有找到临时编号为 ' + tempNo + ' 的资料', 'warn'); go('list'); return; }
      if (stageOf(r) === '在库') {
        flash('该资料已在 R02 完成入藏建账（' + r.regNo + '），不得再修改，如需更正请在 R02 档案中更正', 'warn');
        openDetail(tempNo);
        return;
      }
    }
    state.form = {
      tempNo: isEdit ? r.tempNo : nextTempNo(),
      image: isEdit ? (r.image || '') : '',
      isEdit: isEdit
    };
    hideFlash();
    go('form');

    var d = {
      name: r ? r.name : '', category: r ? r.category : '', era: r ? r.era : '',
      texture: r ? r.texture : '', sourceType: r ? r.sourceType : '旧藏',
      sourceUnit: r ? r.sourceUnit : '', source: r ? r.source : '',
      size: r ? r.size : '', condition: r ? r.condition : '', note: r ? r.note : ''
    };

    var catOpts = ['<option value="">请选择</option>'].concat(CATEGORIES).map(function (c) {
      return '<option value="' + c + '"' + (d.category === c ? ' selected' : '') + '>' + c + '</option>';
    }).join('');
    var srcOpts = SOURCE_TYPES.map(function (s) {
      return '<option value="' + s + '"' + (d.sourceType === s ? ' selected' : '') + '>' + s + '</option>';
    }).join('');

    var fields =
      '<div class="form-grid">' +
      '<div class="field"><label for="tempNo">临时编号</label><input id="tempNo" name="tempNo" readonly value="' + esc(state.form.tempNo) + '"><p class="hint">系统按「LS-年份-序号」自动生成；总登记号在 R02 入藏建账时生成</p></div>' +
      '<div class="field"><label for="regTime">登记时间</label><input id="regTime" name="regTime" readonly value="' + esc(r ? r.regTime : nowMinute()) + '"><p class="hint">登记人：' + esc(cur().name) + '</p></div>' +
      '<div class="field"><label for="name">藏品名称 *</label><input id="name" name="name" value="' + esc(d.name) + '" placeholder="例如：清代粉彩笔筒"><p class="err" data-e></p></div>' +
      '<div class="field"><label for="category">藏品类别 *</label><select id="category" name="category">' + catOpts + '</select><p class="err" data-e></p></div>' +
      '<div class="field"><label for="era">年代</label><input id="era" name="era" value="' + esc(d.era) + '" placeholder="例如：清光绪 / 战国 / 民国"><p class="hint">资料齐全判定项，缺失则标记为「待补全」，不可提交 R02</p></div>' +
      '<div class="field"><label for="texture">质地</label><input id="texture" name="texture" value="' + esc(d.texture) + '" placeholder="例如：瓷质 / 青铜 / 丝质"><p class="hint">资料齐全判定项</p></div>' +
      '<div class="field"><label for="sourceType">征集方式</label><select id="sourceType" name="sourceType">' + srcOpts + '</select></div>' +
      '<div class="field"><label for="sourceUnit">来源单位 / 持有人</label><input id="sourceUnit" name="sourceUnit" value="' + esc(d.sourceUnit) + '" placeholder="例如：省博物馆调拨 / 市民 王女士 捐赠"><p class="hint">资料齐全判定项；统计与陈列角色看不到该字段</p></div>' +
      '<div class="field full"><label for="source">来源说明</label><textarea id="source" name="source" placeholder="入馆经过、原编号、随附材料等，例如：省馆 2026 年度调拨，原编号 省博-藏-4471，附调拨清单一份">' + esc(d.source) + '</textarea><p class="hint">资料齐全判定项</p></div>' +
      '<div class="field"><label for="size">尺寸 / 重量</label><input id="size" name="size" value="' + esc(d.size) + '" placeholder="例如：高 12.5cm，口径 9.8cm"></div>' +
      '<div class="field"><label for="condition">完残程度</label><input id="condition" name="condition" value="' + esc(d.condition) + '" placeholder="例如：口沿有 0.5cm 冲线"></div>' +
      '<div class="field full"><label for="note">备注</label><textarea id="note" name="note" placeholder="例如：提用申请已通过，须先建账">' + esc(d.note) + '</textarea></div>' +
      '<div class="field full"><label>藏品图片（可附 1 张，选填）</label>' +
      '<div class="photo-pick">' +
      '<div class="img-preview" id="img-preview">' + (state.form.image ? '<img src="' + state.form.image + '" alt="藏品图片">' : '未选择图片') + '</div>' +
      '<div class="photo-tools">' +
      '<input id="photo" name="photo" type="file" accept="image/*">' +
      '<p class="hint">支持 jpg / png，建议 1MB 以内（图片超过 2.5MB 会被拦截）。图片保存在本机浏览器里，不上传到任何服务器。</p>' +
      '<button class="btn btn-sm" type="button" id="photo-clear">移除图片</button>' +
      '</div></div></div>' +
      '</div>';

    el('page-form').innerHTML =
      '<div class="page-head"><div><h1><span class="code">P03</span>' + (isEdit ? '修改基础资料' : '基础资料登记表') + '</h1>' +
      '<p class="sub">登记藏品名称、类别、年代、质地与来源，可附图片。保存后形成「待入藏资料」，藏品状态统一记为「未建账」，资料是否齐全另用 ready 字段标记，供 R02 核对建账。</p></div>' +
      '<div class="head-ops"><button class="btn" type="button" id="form-back">返回</button></div></div>' +
      '<div class="panel"><form id="reg-form" novalidate>' + fields +
      '<div class="form-actions">' +
      '<button class="btn btn-primary" type="submit">' + (isEdit ? '保存修改' : '保存登记') + '</button>' +
      '<button class="btn" type="button" id="form-cancel">取消</button>' +
      '</div></form></div>';

    el('form-back').addEventListener('click', function () { isEdit ? openDetail(tempNo) : go('list'); });
    el('form-cancel').addEventListener('click', function () { isEdit ? openDetail(tempNo) : go('list'); });
    el('reg-form').addEventListener('submit', function (e) { e.preventDefault(); submitForm(); });

    el('photo').addEventListener('change', function () {
      var input = this;
      var file = input.files && input.files[0];
      if (!file) return;
      if (!/^image\//.test(file.type)) { flash('只能选择图片文件（jpg / png）', 'warn'); input.value = ''; return; }
      if (file.size > MAX_IMG) { flash('图片大小为 ' + (file.size / 1048576).toFixed(1) + 'MB，超过 2.5MB，请压缩后再选择', 'warn'); input.value = ''; return; }
      var reader = new FileReader();
      reader.onload = function () {
        state.form.image = String(reader.result);
        var box = el('img-preview');
        if (box) box.innerHTML = '<img src="' + state.form.image + '" alt="藏品图片">';
        flash('图片已载入预览，保存后随资料一起登记', 'ok');
      };
      reader.onerror = function () { flash('图片读取失败，请换一张再试', 'warn'); };
      reader.readAsDataURL(file);
    });
    el('photo-clear').addEventListener('click', function () {
      state.form.image = '';
      var box = el('img-preview');
      if (box) box.textContent = '未选择图片';
      var input = el('photo');
      if (input) input.value = '';
    });

    var first = el('name');
    if (first) first.focus();
  }

  function submitForm() {
    var form = el('reg-form');
    var f = state.form;
    clearErrors(form);

    var v = {};
    ['tempNo', 'name', 'category', 'era', 'texture', 'sourceType', 'sourceUnit', 'source', 'size', 'condition', 'note'].forEach(function (k) {
      v[k] = fv(form, k);
    });

    var errors = [];
    if (!v.name) errors.push(['name', '请补充藏品名称（必填），其他已填写内容已为你保留']);
    if (!v.category) errors.push(['category', '请选择藏品类别（必填）']);
    if (v.name && v.name.length > 40) errors.push(['name', '藏品名称不超过 40 个字']);
    if (v.sourceType === '其他' && !v.source) errors.push(['source', '征集方式选择「其他」时，请补充来源说明']);

    if (errors.length) {
      markErrors(form, errors);
      flash('还有 ' + errors.length + ' 处需要修正：' + errors[0][1], 'warn');
      var bad = form.querySelector('.field.bad input, .field.bad select, .field.bad textarea');
      if (bad) bad.focus();
      return; /* 不重渲染表单，已填内容全部保留 */
    }

    var dup = state.data.registrations.filter(function (r) {
      return r.tempNo !== v.tempNo && r.name === v.name && stageOf(r) !== '在库';
    });
    if (dup.length) {
      var go_on = confirm('已存在同名待入藏资料：' + dup[0].tempNo + '（' + dup[0].name + '）。\n\n点「确定」继续另建一条登记，点「取消」返回修改当前表单。');
      if (!go_on) return;
    }

    var missing = [];
    KEY_FIELDS.forEach(function (k) { if (!v[k[0]]) missing.push(k[1]); });

    var r = f.isEdit ? rec(v.tempNo) : null;
    var isNew = !r;
    if (isNew) {
      r = { tempNo: v.tempNo, keeper: cur().name, regTime: nowMinute(), status: '未建账', ready: false, regNo: '' };
      state.data.registrations.unshift(r);
    }
    r.name = v.name;
    r.category = v.category;
    r.era = v.era;
    r.texture = v.texture;
    r.sourceType = v.sourceType;
    r.sourceUnit = v.sourceUnit;
    r.source = v.source;
    r.size = v.size;
    r.condition = v.condition;
    r.note = v.note;
    r.image = f.image || '';
    r.status = '未建账';
    r.ready = missing.length === 0;
    r.updatedAt = stamp();
    if (isNew) {
      var maxSeq = parseInt(String(v.tempNo).slice(-4), 10);
      if (!isNaN(maxSeq)) state.data.lastSeq = Math.max(Number(state.data.lastSeq || 0), maxSeq);
    }

    var stored = save();
    state.current = r.tempNo;
    renderDone(r, missing, isNew, stored);
  }

  function renderDone(r, missing, isNew, stored) {
    go('form');
    var ok = missing.length === 0;
    el('page-form').innerHTML =
      '<div class="page-head"><div><h1><span class="code">P03</span>' + (isNew ? '登记已保存' : '修改已保存') + '</h1></div></div>' +
      '<div class="done' + (ok ? '' : ' warnbox') + '">' +
      '<h2>' + (ok ? '✓ 登记成功，资料已形成「待入藏资料」（未建账）' : '⚠ 已保存为「未建账」，但资料不完整，标记为待补全') + '</h2>' +
      '<p class="big">临时编号：<b class="mono">' + esc(r.tempNo) + '</b><br>' +
      '藏品：<b>' + esc(r.name) + '</b>（' + esc(r.category) + ' ｜ ' + esc(r.era || '年代待补') + ' ｜ ' + esc(r.texture || '质地待补') + '）<br>' +
      '状态：' + statusPillOf(r) + ' ｜ 登记人：' + esc(r.keeper) + ' ｜ 登记时间：' + esc(r.regTime) +
      (missing.length ? '<br>还缺：<b>' + esc(missing.join('、')) + '</b>（补全后才能提交 R02 入藏建账）' : '') +
      (stored ? '' : '<br><span class="pill bad">浏览器本地存储写入失败</span> 图片过大时可先移除图片再保存') +
      '</p>' +
      '<p class="jump-tip">R01 只产出「待入藏资料」，不生成总登记号。点「提交 R02 入藏建账」把临时编号带到 R02，由 R02 生成总登记号并回写本表状态。</p>' +
      '<div class="form-actions">' +
      (missing.length ? '<button class="btn btn-primary" type="button" id="done-fill">立即补全资料</button>' : '<button class="btn btn-primary" type="button" id="done-r02">提交 R02 入藏建账</button>') +
      '<button class="btn" type="button" id="done-detail">打开资料核对单</button>' +
      '<button class="btn" type="button" id="done-new">继续登记下一件</button>' +
      '<button class="btn" type="button" id="done-list">返回资料列表</button>' +
      '</div></div>';
    if (ok) flash('登记成功：' + r.tempNo + ' ' + r.name + '，状态「未建账 · 待入藏」', 'ok');
    else flash('登记已保存，但资料不完整：还缺 ' + missing.join('、'), 'warn');

    if (el('done-fill')) el('done-fill').addEventListener('click', function () { openForm(r.tempNo); });
    if (el('done-r02')) el('done-r02').addEventListener('click', function () { jumpR02(r); });
    el('done-detail').addEventListener('click', function () { openDetail(r.tempNo); });
    el('done-new').addEventListener('click', function () { openForm(''); });
    el('done-list').addEventListener('click', function () { go('list'); });
  }

  /* ============================================================
   * P04 资料核对单（详情）
   * ============================================================ */
  function openDetail(tempNo, silent) {
    var r = rec(tempNo);
    if (!r) {
      go('list');
      flash('没有找到临时编号为 ' + (tempNo || '（空）') + ' 的资料，可能已被删除或恢复为初始数据', 'warn');
      return;
    }
    state.current = r.tempNo;
    hideFlash();
    if (!silent) go('detail');
    else {
      state.page = 'detail';
      ['dashboard', 'list', 'form', 'records'].forEach(function (p) { var s = el('page-' + p); if (s) s.hidden = true; });
      el('page-detail').hidden = false;
      el('nav').querySelectorAll('button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-page') === 'list'); });
    }

    var missing = missingOf(r);
    var canEditThis = cur().canEdit && stageOf(r) !== '在库';

    var facts =
      '<div class="facts">' +
      '<div><dt>临时编号</dt><dd class="mono">' + esc(r.tempNo) + '</dd></div>' +
      '<div><dt>总登记号</dt><dd>' + (r.regNo ? '<span class="mono">' + esc(r.regNo) + '</span>' : '<span class="muted">未建账（R02 生成）</span>') + '</dd></div>' +
      '<div><dt>藏品类别</dt><dd>' + esc(r.category) + '</dd></div>' +
      '<div><dt>年代</dt><dd>' + esc(r.era || '待补') + '</dd></div>' +
      '<div><dt>质地</dt><dd>' + esc(r.texture || '待补') + '</dd></div>' +
      '<div><dt>征集方式</dt><dd>' + sourceText(r.sourceType) + '</dd></div>' +
      '<div class="wide"><dt>来源单位 / 持有人</dt><dd>' + sourceText(r.sourceUnit) + '</dd></div>' +
      '<div><dt>当前状态</dt><dd>' + statusPillOf(r) + '</dd></div>' +
      '<div><dt>尺寸 / 重量</dt><dd>' + esc(r.size || '—') + '</dd></div>' +
      '<div><dt>完残程度</dt><dd>' + esc(r.condition || '—') + '</dd></div>' +
      '<div><dt>登记人</dt><dd>' + esc(r.keeper) + '</dd></div>' +
      '<div><dt>登记时间</dt><dd>' + esc(r.regTime) + '</dd></div>' +
      '<div class="full"><dt>来源说明</dt><dd>' + sourceText(r.source) + '</dd></div>' +
      '<div class="full"><dt>备注</dt><dd>' + esc(r.note || '—') + '</dd></div>' +
      '</div>';

    var banner = missing.length
      ? '<p class="flash warn">资料不完整，还缺：' + esc(missing.join('、')) + '。补全后才能提交 R02 入藏建账。</p>'
      : (stageOf(r) === '在库'
        ? '<p class="flash ok">该资料已在 R02 完成入藏建账（' + esc(r.regNo) + '），可到 R02 查看正式档案，或到 R03 办理提用出库。</p>'
        : '<p class="flash">资料关键字段齐全，可以提交 R02 入藏建账。</p>');

    var toR02Btn = missing.length
      ? '<button class="btn btn-block" type="button" data-act="blocked" data-no="' + esc(r.tempNo) +
        '" data-msg="资料还缺：' + esc(missing.join('、')) + '，补全后才能提交 R02 入藏建账">提交 R02（需先补全）</button>'
      : '<button class="btn btn-primary" type="button" data-act="toR02" data-no="' + esc(r.tempNo) + '">' +
        (stageOf(r) === '在库' ? '到 R02 查看正式档案' : '提交 R02 入藏建账') + '</button>';

    var ops = toR02Btn +
      (canEditThis ? '<button class="btn" type="button" data-act="edit" data-no="' + esc(r.tempNo) + '">' +
        (missing.length ? '补全资料' : '修改资料') + '</button>' : '') +
      '<button class="btn" type="button" data-act="list">返回资料列表</button>' +
      (cur().canEdit && stageOf(r) !== '在库' ? '<button class="btn btn-danger" type="button" data-act="del" data-no="' + esc(r.tempNo) + '">删除本条登记</button>' : '');

    el('page-detail').innerHTML =
      '<div class="page-head"><div><h1><span class="code">P04</span>资料核对单</h1>' +
      '<p class="sub">' + esc(r.name) + '（' + esc(r.tempNo) + '）。核对无误后带临时编号到 R02 办理入藏建账，一件一号、总登记号确认后不得复用。</p></div></div>' +
      '<div class="panel">' + banner +
      '<div class="detail-photo">' +
      '<div class="pic">' + (r.image ? '<img src="' + r.image + '" alt="藏品图片">' : '暂无藏品图片<br>（登记时可附 1 张）') + '</div>' +
      '<div class="txt"><h2 style="font-size:16px;color:#16324f;margin-bottom:10px;">' + esc(r.name) + '</h2>' + facts + '</div>' +
      '</div></div>' +
      '<div class="panel"><div class="ops">' + ops + '</div>' +
      '<p class="jump-tip" style="margin-top:14px;background:#f5f9ff;border:1px dashed #c9dcf1;padding:10px 12px;font-size:12.5px;color:#3a6ea5;border-radius:3px;">' +
      '跨模块参数：<span class="mono">regNo=' + esc(r.regNo || r.tempNo) + '&amp;from=R01</span>（未建账时 regNo 放临时编号 LS-…）。R02 建档后把总登记号回写到本表，状态由「未建账」变为「在库」。</p>' +
      '</div>';
  }

  /* ============================================================
   * P05 登记簿与导出
   * ============================================================ */
  function renderRecords() {
    var list = state.data.registrations.slice().sort(function (a, b) {
      return String(b.regTime).localeCompare(String(a.regTime));
    });
    var rows = list.length ? list.map(function (r) {
      return '<tr>' +
        '<td class="nowrap mono">' + esc(r.tempNo) + '</td>' +
        '<td><b>' + esc(r.name) + '</b><span class="sub-line">' + esc(r.category) + ' ｜ ' + esc(r.era || '年代待补') + '</span></td>' +
        '<td class="nowrap">' + esc(r.texture || '待补') + '</td>' +
        '<td class="nowrap">' + esc(r.sourceType) + '</td>' +
        '<td>' + sourceText(r.sourceUnit) + '</td>' +
        '<td class="nowrap">' + esc(r.regTime) + '</td>' +
        '<td class="nowrap">' + esc(r.keeper) + '</td>' +
        '<td class="nowrap">' + statusPillOf(r) + '</td>' +
        '<td class="nowrap">' + (r.regNo ? '<span class="mono">' + esc(r.regNo) + '</span>' : '<span class="muted">—</span>') + '</td>' +
        '<td class="nowrap"><button class="btn btn-sm" type="button" data-act="detail" data-no="' + esc(r.tempNo) + '">打开</button></td>' +
        '</tr>';
    }).join('') : '<tr><td colspan="10"><p class="empty">还没有任何登记记录。</p></td></tr>';

    var byCat = {};
    list.forEach(function (r) { byCat[r.category] = (byCat[r.category] || 0) + 1; });
    var chips = Object.keys(byCat).map(function (k) {
      return '<span class="chip">' + esc(k) + '<b>' + byCat[k] + '</b></span>';
    }).join('') || '<span class="chip">暂无数据</span>';

    el('page-records').innerHTML =
      '<div class="page-head"><div><h1><span class="code">P05</span>登记簿与导出</h1>' +
      '<p class="sub">全部登记资料台账，可按类别汇总件数；导出 JSON 交给 R02 建账核对、R05 统计使用。</p></div>' +
      '<div class="head-ops"><button class="btn btn-primary" type="button" id="btn-export">导出登记簿 JSON</button></div></div>' +
      '<div class="panel"><h2>按类别汇总</h2><div class="chips">' + chips + '</div></div>' +
      '<div class="panel"><h2>登记簿（共 ' + list.length + ' 条）</h2><div class="scroll"><table>' +
      '<thead><tr><th class="nowrap">临时编号</th><th>藏品</th><th class="nowrap">质地</th><th class="nowrap">征集方式</th><th>来源单位</th><th class="nowrap">登记时间</th><th class="nowrap">登记人</th><th class="nowrap">状态</th><th class="nowrap">总登记号</th><th class="nowrap">操作</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div></div>';

    el('btn-export').addEventListener('click', exportJSON);
  }

  function exportJSON() {
    var payload = {
      module: 'R01',
      moduleName: '基础资料登记',
      exportedAt: stamp(),
      exportedBy: cur().name,
      registrations: state.data.registrations.map(function (r) {
        var o = {};
        Object.keys(r).forEach(function (k) { if (k !== 'image') o[k] = r[k]; });
        o.hasImage = !!r.image;
        return o;
      })
    };
    var str = JSON.stringify(payload, null, 2);
    var blob = new Blob([str], { type: 'application/json;charset=utf-8' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'R01_待入藏资料_' + today() + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
    flash('已导出 R01 登记簿（JSON，图片不导出，仅标记 hasImage）', 'ok');
  }

  /* ============================================================
   * 跨模块跳转
   * ============================================================ */
  function jumpR02(r) {
    if (!r) { flash('请先打开一条登记资料，再跳转 R02 入藏建账', 'warn'); return; }
    if (stageOf(r) === '待补全') {
      flash('该资料还缺：' + missingOf(r).join('、') + '，补全后才能提交 R02 入藏建账', 'warn');
      return;
    }
    /* 只用约定参数名：regNo + from + role。
     * 未建账阶段没有总登记号，regNo 里放临时编号（LS- 前缀），R02 按前缀识别后去 tempNo 字段匹配。 */
    var url = '../r02-archive/index.html?regNo=' + encodeURIComponent(r.regNo || r.tempNo) +
      '&from=R01&role=' + encodeURIComponent(state.role);
    location.href = url;
  }

  /* ============================================================
   * 事件委托（全局只绑一次，重渲染后依然有效）
   * ============================================================ */
  function bindActions() {
    if (bindActions.done) return;
    bindActions.done = true;

    document.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-act]') : null;
      if (!t) return;
      var act = t.getAttribute('data-act');
      var no = t.getAttribute('data-no') || '';
      if (act === 'new') { openForm(''); return; }
      if (act === 'detail') { openDetail(no); return; }
      if (act === 'edit') { openForm(no); return; }
      if (act === 'toR02') { jumpR02(rec(no)); return; }
      if (act === 'list') { go('list'); return; }
      if (act === 'blocked') { flash(t.getAttribute('data-msg') || '当前不可操作', 'warn'); return; }
      if (act === 'del') {
        var r = rec(no);
        if (!r) return;
        if (!cur().canEdit) { flash('当前角色只有查看权限，删除须由保管人员完成', 'warn'); return; }
        if (stageOf(r) === '在库') { flash('已建账、状态为「在库」的资料不能删除', 'warn'); return; }
        if (!confirm('确定删除登记资料「' + r.name + '」（' + r.tempNo + '）？删除后不可恢复。')) return;
        state.data.registrations = state.data.registrations.filter(function (x) { return x.tempNo !== no; });
        save();
        go('list');
        flash('已删除登记资料：' + r.tempNo + ' ' + r.name, 'ok');
      }
    });

    /* 表单回车提交、筛选表单按键等由各页面自行绑定，此处只处理列表页筛选的 Enter */
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        var f = el('flash');
        if (f) f.hidden = true;
      }
    });
  }

  init();
  bindActions();
})();
