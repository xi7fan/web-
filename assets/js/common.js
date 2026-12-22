/* ===========================================================
 * 文物藏品管理系统 · 全组共用脚本
 * 只用原生 JS，无依赖。各模块页面这样引用：
 *   <script src="../../assets/js/common.js"></script>
 * =========================================================== */
(function (global) {
  'use strict';

  var ROLE_KEY = 'wwms:role';
  var ROLES = {
    keeper: { name: '张卫东', title: '库房管理员' },
    curator: { name: '李静', title: '保管人员' },
    staff: { name: '李梅', title: '陈列部人员' },
    approver: { name: '王建国', title: '审批人员' },
    analyst: { name: '赵敏', title: '统计人员' }
  };

  /* ---------- URL 参数：全组统一用这几个名字 ---------- */
  function getParam(name) {
    return new URLSearchParams(location.search).get(name) || '';
  }

  /* ---------- 角色：读 ?role= 优先，其次 localStorage ---------- */
  function getRole() {
    var r = getParam('role');
    if (r && ROLES[r]) return r;
    try { r = localStorage.getItem(ROLE_KEY); } catch (e) { r = ''; }
    return (r && ROLES[r]) ? r : 'keeper';
  }
  function setRole(key) {
    if (!ROLES[key]) return;
    try { localStorage.setItem(ROLE_KEY, key); } catch (e) { /* ignore */ }
  }
  function roleInfo(key) {
    return ROLES[key || getRole()] || ROLES.keeper;
  }

  /* ---------- 模块地址（相对 modules/xxx/ 页面） ---------- */
  var PATHS = {
    R01: '../r01-register/index.html',
    R02: '../r02-archive/index.html',
    R03: '../r03-out-in/index.html',
    R04: '../r04-stocktake/index.html',
    R05: '../r05-query/index.html'
  };

  /* 跳转到某模块，可带藏品编号 / 申请单号 */
  function goModule(code, params) {
    var base = PATHS[code];
    if (!base) return;
    var q = [];
    if (params && params.regNo) q.push('regNo=' + encodeURIComponent(params.regNo));
    if (params && params.reqNo) q.push('reqNo=' + encodeURIComponent(params.reqNo));
    q.push('from=' + encodeURIComponent(params && params.from ? params.from : ''));
    q.push('role=' + encodeURIComponent(getRole()));
    location.href = base + '?' + q.join('&');
  }

  /* ---------- 统一存储前缀，避免各模块相互覆盖 ---------- */
  function save(module, table, value) {
    try { localStorage.setItem('wwms:' + module + ':' + table, JSON.stringify(value)); } catch (e) {}
  }
  function load(module, table) {
    try {
      var raw = localStorage.getItem('wwms:' + module + ':' + table);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  /* ---------- 状态文字 → 标签样式 ---------- */
  function pill(text) {
    var t = String(text || '');
    var cls = 'gray';
    if (t === '在库' || t === '已通过' || t === '已归库' || t === '完好无损') cls = 'in';
    else if (t === '出库中' || t === '已出库' || t === '待出库') cls = 'out';
    else if (t === '待审批' || t === '轻微磨损') cls = 'wait';
    else if (t === '已驳回' || t === '存在损伤' || t === '未建账') cls = 'bad';
    return '<span class="pill ' + cls + '">' + escapeHtml(t) + '</span>';
  }

  function escapeHtml(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* ---------- 未实现模块的占位提示，统一文案 ---------- */
  function comingSoon(code, ownerName, points) {
    var box = document.getElementById('main');
    if (!box) return;
    var html = '<p class="note">本页为「' + code + '」占位页，由 ' + ownerName +
      ' 按《集成约定》实现后替换本文件，路径和参数名不要改。</p>';
    if (points && points.length) {
      html += '<div class="panel"><h2>' + code + ' 需要实现的内容</h2><ul class="todo-list">' +
        points.map(function (p) { return '<li>' + escapeHtml(p) + '</li>'; }).join('') + '</ul></div>';
    }
    var actions = box.querySelector('.actions');
    if (actions) {
      actions.insertAdjacentHTML('beforebegin', html);
    } else {
      box.insertAdjacentHTML('beforeend', html);
    }
  }

  global.WWMS = {
    ROLES: ROLES,
    getParam: getParam,
    getRole: getRole,
    setRole: setRole,
    roleInfo: roleInfo,
    goModule: goModule,
    save: save,
    load: load,
    pill: pill,
    escapeHtml: escapeHtml,
    comingSoon: comingSoon
  };
})(window);
