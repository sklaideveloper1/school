/* Shared screen helpers and the connection to the database. */
var UI = (function () {
  'use strict';
  var KEY = 'schoolManagerDB';
  var online = !!APP_CONFIG.API_URL;

  function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
  function rand() { var a = new Uint32Array(3); crypto.getRandomValues(a); return Array.prototype.map.call(a, function (x) { return x.toString(36); }).join(''); }
  function local(action, data, token) {
    var db = load(), dirty = false;
    function save() { if (dirty) localStorage.setItem(KEY, JSON.stringify(db)); }
    var store = {
      all: function (t) { return (db[t] || []).map(function (r) { return JSON.parse(JSON.stringify(r)); }); },
      put: function (t, row) { var l = db[t] = db[t] || [], copy = JSON.parse(JSON.stringify(row)); dirty = true;
        for (var i = 0; i < l.length; i++) if (l[i].id === copy.id) { l[i] = copy; return; } l.push(copy); },
      del: function (t, id) { dirty = true; db[t] = (db[t] || []).filter(function (r) { return r.id !== id; }); }
    };
    var core = SchoolCore.create({ store: store, uid: rand, now: function () { return Date.now(); } });
    try { var out = core.handle(action, JSON.parse(JSON.stringify(data || {})), token); save(); return out; }
    catch (e) {
      /* a wrong password must still be counted */
      if (action === 'login') save();
      if (e.name === 'QuotaExceededError') throw new Error('Browser storage is full. Take a backup.');
      throw e;
    }
  }

  var tokenKey = 'schoolToken';
  function setRole(k) { tokenKey = k; }
  function token() { return sessionStorage.getItem(tokenKey) || ''; }
  function setToken(t) { if (t) sessionStorage.setItem(tokenKey, t); else sessionStorage.removeItem(tokenKey); }

  var onExpired = function () {};
  function api(action, data) {
    document.body.classList.add('busy');
    var job = online
      ? fetch(APP_CONFIG.API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: action, data: data || {}, token: token() }) })
          .then(function (r) { return r.json(); }, function () { throw new Error('No connection to the server. Check the internet and the API_URL.'); })
          .then(function (r) { if (!r.ok) throw new Error(r.error); return r.data; })
      : new Promise(function (res) { res(local(action, data, token())); });
    return job.finally(function () { document.body.classList.remove('busy'); }).catch(function (e) {
      if (/^SESSION: /.test(e.message)) { setToken(''); onExpired(); e = new Error(e.message.slice(9)); }
      toast(e.message, true); throw e;
    });
  }

  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]; }); }
  function $(s, el) { return (el || document).querySelector(s); }
  function $$(s, el) { return Array.prototype.slice.call((el || document).querySelectorAll(s)); }
  function money(n) { return '₹' + Number(n || 0).toLocaleString('en-IN'); }
  function toast(msg, bad) {
    var t = document.createElement('div'); t.className = 'toast' + (bad ? ' bad' : ''); t.textContent = msg;
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, 4500);
  }
  function badge(text) {
    var c = /Active|PASS|Published|^P$/.test(text) ? 'ok' : /soon|Incomplete|^L$|Draft/.test(text) ? 'warn' : /Blocked|Expired|FAIL|^A$|Off/.test(text) ? 'no' : '';
    return '<span class="badge ' + c + '">' + esc(text) + '</span>';
  }
  /* cols: [label, function(row) -> safe HTML] */
  function table(cols, rows, empty) {
    if (!rows.length) return '<p class="empty">' + esc(empty || 'Nothing here yet.') + '</p>';
    return '<div class="scroll"><table><thead><tr>' + cols.map(function (c) { return '<th>' + esc(c[0]) + '</th>'; }).join('') +
      '</tr></thead><tbody>' + rows.map(function (r) { return '<tr>' + cols.map(function (c) { return '<td data-label="' + esc(c[0]) + '">' + c[1](r) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
  }
  function btn(label, act, id, cls) { return '<button type="button" class="' + (cls || '') + '" data-act="' + act + '" data-id="' + esc(id || '') + '">' + esc(label) + '</button>'; }
  function options(list, sel) { return list.map(function (o) { var v = Array.isArray(o) ? o[0] : o, t = Array.isArray(o) ? o[1] : o; return '<option value="' + esc(v) + '"' + (String(v) === String(sel) ? ' selected' : '') + '>' + esc(t) + '</option>'; }).join(''); }

  function field(f, v) {
    var n = f[0], label = f[1], type = f[2] || 'text', extra = f[3];
    if (type === 'checks') return '<fieldset class="wide"><legend>' + esc(label) + '</legend>' + extra.map(function (o) {
      return '<label class="check"><input type="checkbox" data-group="' + n + '" value="' + esc(o[0]) + '"' + (v && v[o[0]] ? ' checked' : '') + '> ' + esc(o[1]) + '</label>'; }).join('') + '</fieldset>';
    if (type === 'checkbox') return '<label class="check wide"><input type="checkbox" name="' + n + '"' + (v ? ' checked' : '') + '> ' + esc(label) + '</label>';
    var input = type === 'select' ? '<select name="' + n + '">' + options(extra, v) + '</select>'
      : type === 'textarea' ? '<textarea name="' + n + '" rows="5" placeholder="' + esc(extra || '') + '">' + esc(v) + '</textarea>'
      : '<input name="' + n + '" type="' + type + '" value="' + esc(v) + '" placeholder="' + esc(extra || '') + '"' + (type === 'number' ? ' step="any"' : '') + (type === 'password' ? ' autocomplete="new-password"' : '') + '>';
    return '<label' + (type === 'textarea' ? ' class="wide"' : '') + '>' + esc(label) + input + '</label>';
  }
  function values(form) {
    var o = {};
    $$('input[name],select[name],textarea[name]', form).forEach(function (i) { o[i.name] = i.type === 'checkbox' ? i.checked : i.value; });
    $$('input[data-group]', form).forEach(function (i) { (o[i.dataset.group] = o[i.dataset.group] || {})[i.value] = i.checked; });
    return o;
  }
  function modal(title, inner) {
    closeModal();
    var d = document.createElement('div'); d.className = 'overlay';
    d.innerHTML = '<div class="modal" role="dialog" aria-modal="true"><header><h2>' + esc(title) + '</h2><button type="button" class="ghost noprint" data-close>Close</button></header>' + inner + '</div>';
    d.addEventListener('click', function (e) { if (e.target.hasAttribute('data-close')) closeModal(); });
    document.body.appendChild(d); return d;
  }
  function closeModal() { $$('.overlay').forEach(function (x) { x.remove(); }); }
  function form(title, fields, vals, onSave) {
    var d = modal(title, '<form class="grid">' + fields.map(function (f) { return field(f, vals[f[0]]); }).join('') + '<div class="wide"><button class="primary">Save</button></div></form>');
    $('form', d).addEventListener('submit', function (e) {
      e.preventDefault(); var b = $('button.primary', d); b.disabled = true;
      Promise.resolve(onSave(values(e.target))).then(closeModal).catch(function () { b.disabled = false; });
    });
  }
  function printable(title, inner) {
    var d = modal(title, '<div class="sheet">' + inner + '</div><button type="button" class="primary noprint" data-print>Print</button>');
    $('[data-print]', d).addEventListener('click', function () { window.print(); });
  }
  function download(name, text, type) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type || 'application/json' })); a.download = name; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  function csv(name, rows) {
    download(name, '\ufeff' + rows.map(function (r) { return r.map(function (v) {
      var s = String(v == null ? '' : v); if (/^[=+\-@]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; }).join(','); }).join('\r\n'), 'text/csv');
  }

  var FOOT = '<footer class="credit noprint">Made with love by Sklai Khuman (Sanjoy)</footer>';
  function authScreen(title, sub, fields, button, submit, extra) {
    document.body.innerHTML = '<main class="auth"><form class="card"><h1>' + esc(title) + '</h1><p>' + esc(sub) + '</p>' +
      fields.map(function (f) { return field(f, ''); }).join('') + '<button class="primary">' + esc(button) + '</button>' + (extra || '') +
      '<p class="mode">' + (online ? 'Online mode' : 'Offline mode: data is saved in this browser only') + '</p></form>' + FOOT + '</main>';
    $('form').addEventListener('submit', function (e) { e.preventDefault(); submit(values(e.target)).catch(function () {}); });
  }
  function shell(brand, sub, tabs, go) {
    document.body.innerHTML = '<div class="app"><nav class="noprint"><div class="brand"><strong>' + esc(brand) + '</strong><span>' + esc(sub) + '</span></div>' +
      tabs.map(function (t) { return '<button type="button" data-tab="' + t[0] + '">' + esc(t[1]) + '</button>'; }).join('') +
      '<div class="spacer"></div><button type="button" data-tab="_pw">Change password</button><button type="button" data-tab="_out">Log out</button></nav>' +
      '<div class="page"><main id="view"></main>' + FOOT + '</div></div>';
    $('nav').addEventListener('click', function (e) {
      var t = e.target.dataset.tab; if (!t) return;
      if (t === '_out') return api('logout').finally(function () { setToken(''); location.reload(); });
      if (t === '_pw') return form('Change password', [['oldPassword','Old password','password'],['newPassword','New password (6 or more)','password']], {},
        function (v) { return api('changePassword', v).then(function () { toast('Password changed.'); }); });
      open(t);
    });
    function open(t) {
      closeModal(); $$('nav [data-tab]').forEach(function (b) { b.classList.toggle('on', b.dataset.tab === t); });
      /* a fresh element drops the old page's click handlers */
      var old = $('#view'), v = old.cloneNode(false); old.replaceWith(v); go(t, v);
    }
    open(tabs[0][0]);
    return open;
  }
  /* click handlers for data-act buttons inside a page */
  function actions(v, map) { v.onclick = function (e) { var b = e.target.closest('[data-act]'); if (b && map[b.dataset.act]) map[b.dataset.act](b.dataset.id, b); }; }

  return { online: online, api: api, setRole: setRole, token: token, setToken: setToken, esc: esc, $: $, $$: $$, money: money, toast: toast, badge: badge, table: table, btn: btn, options: options,
    field: field, values: values, form: form, modal: modal, closeModal: closeModal, printable: printable, download: download, csv: csv, authScreen: authScreen, shell: shell, actions: actions,
    expired: function (f) { onExpired = f; }, local: local, rand: rand };
})();
