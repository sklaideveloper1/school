/* Developer panel: only for the software provider. */
(function () {
  'use strict';
  var U = UI, esc = U.esc, btn = U.btn, table = U.table, money = U.money, me, today, otpEmail, canMail;
  U.setRole('devToken'); U.expired(showLogin);

  function showLogin() {
    U.api('info').then(function (i) {
      if (i.needsSetup) {
        var f = [['name','Your name'],['username','Choose username'],['password','Choose password (6 or more)','password']];
        if (i.needsKey) f.push(['setupKey','Setup key (from Apps Script log)']);
        U.authScreen('Developer setup', 'Create your developer account. This is done only once.', f, 'Create account',
          function (v) { return U.api('setupDev', v).then(function () { U.toast('Account created. Now log in.'); showLogin(); }); });
      } else U.authScreen('Developer Panel', 'Software provider login', [['username','Username'],['password','Password','password']], 'Log in',
        function (v) { return U.api('login', v).then(function (r) { if (r.otp) return showCode(r); U.setToken(r.token); return start(); }); });
    }, function () { document.body.innerHTML = '<p style="padding:20px">Cannot reach the database. Check API_URL in js/config.js.</p>'; });
  }
  function showCode(c) {
    U.authScreen('Enter the code', 'A 6-digit code was sent to ' + c.to + '. It works for 5 minutes. Check Spam too.', [['code','Code']], 'Verify',
      function (v) { return U.api('verifyOtp', { challenge: c.challenge, code: v.code.trim() }).then(function (r) { U.setToken(r.token); return start(); }); },
      '<button type="button" id="back">Back to login</button>');
    U.$('#back').onclick = showLogin;
    var i = U.$('[name=code]'); i.inputMode = 'numeric'; i.maxLength = 6; i.autocomplete = 'one-time-code'; i.focus();
  }
  function start() {
    return U.api('me').then(function (r) {
      me = r.user; today = r.today; otpEmail = r.otpEmail; canMail = r.canMail;
      if (me.role !== 'developer') { U.setToken(''); showLogin(); return; }
      U.shell('Developer Panel', me.name, [['home','Dashboard'],['schools','Schools'],['payments','Payments'],['news','Announcements'],['log','Activity log'],['backup','Backup'],['security','Email OTP']], function (t, v) { pages[t](v); });
    });
  }
  function head(title, extra) { return '<div class="bar"><h1>' + esc(title) + '</h1>' + (extra || '') + '</div>'; }
  function stat(a, b) { return '<div class="stat"><b>' + esc(a) + '</b><span>' + esc(b) + '</span></div>'; }
  function addDays(d, n) { return new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10); }
  function password() { return U.rand().slice(0, 9); }

  function schoolForm(s, done) {
    var f = [['name','School name'],['code','School code (for login)','text','e.g. ABC01'],['address','Address'],['phone','Phone','tel'],['email','Email','email'],['plan','Plan','select',['Trial','Basic','Standard','Premium']],['price','Price for this term (₹)','number'],['studentLimit','Student limit (0 = no limit)','number'],['expiry','License valid till','date'],['status','Status','select',[['active','Active'],['blocked','Blocked']]]];
    if (!s.id) f.push(['adminName','Principal / office name'],['adminUser','Principal username'],['adminPassword','Principal password (6 or more)','text']);
    f.push(['features','Features this school gets','checks', Object.keys(SchoolCore.FEATURES).map(function (k) { return [k, SchoolCore.FEATURES[k]]; })]);
    var all = {}; Object.keys(SchoolCore.FEATURES).forEach(function (k) { all[k] = true; });
    var vals = s.id ? s : { plan: 'Trial', price: 0, studentLimit: 0, expiry: addDays(today, 30), status: 'active', features: all, adminPassword: password() };
    U.form(s.id ? 'Edit school' : 'Add school', f, vals, function (v) {
      v.id = s.id; return U.api('dev.saveSchool', v).then(function (r) {
        done();
        if (!s.id) setTimeout(function () { U.printable('Login details', '<p>Give these to the school. The password is not shown again.</p><p>School code: <strong>' + esc(r.code) + '</strong><br>Username: <strong>' + esc(v.adminUser.toLowerCase()) + '</strong><br>Password: <strong>' + esc(v.adminPassword) + '</strong></p>'); }, 50);
      });
    });
  }
  function paymentForm(schools, sid, done) {
    U.form('Record payment', [['schoolId','School','select', schools.map(function (s) { return [s.id, s.name]; })],['amount','Amount (₹)','number'],['date','Date','date'],['mode','Mode','select',['UPI','Cash','Bank','Cheque']],['renewTill','Renew license till (empty = no change)','date'],['note','Note']],
      { schoolId: sid, date: today }, function (v) { return U.api('dev.addPayment', v).then(function () { U.toast('Payment saved.'); done(); }); });
  }

  var pages = {};
  pages.home = function (v) {
    Promise.all([U.api('dev.schools'), U.api('dev.payments')]).then(function (r) {
      var s = r[0], p = r[1], month = today.slice(0, 7);
      function count(x) { return s.filter(function (a) { return a.state === x; }).length; }
      function sum(list, k) { return list.reduce(function (a, x) { return a + x[k]; }, 0); }
      v.innerHTML = head('Dashboard') + '<div class="stats">' + stat(s.length, 'Schools') + stat(count('Active'), 'Active') + stat(count('Expiring soon'), 'Expiring in 30 days') + stat(count('Expired') + count('Blocked'), 'Expired or blocked') +
        stat(sum(s, 'students'), 'Students in all schools') + stat(money(sum(p.filter(function (x) { return x.date.slice(0, 7) === month; }), 'amount')), 'Received this month') + stat(money(sum(p, 'amount')), 'Received in total') + stat(money(sum(s, 'due')), 'Due from schools') + '</div>' +
        '<h3>Needs your attention</h3>' + table([['School', function (x) { return esc(x.name); }], ['State', function (x) { return U.badge(x.state); }], ['Valid till', function (x) { return esc(x.expiry); }], ['Due', function (x) { return money(x.due); }], ['Phone', function (x) { return esc(x.phone); }]],
          s.filter(function (x) { return x.state !== 'Active' || x.due > 0; }), 'All schools are fine.');
    }, function () {});
  };

  pages.schools = function (v) {
    var list = [];
    function find(id) { return list.filter(function (s) { return s.id === id; })[0]; }
    function reload() {
      U.api('dev.schools').then(function (r) {
        list = r;
        v.innerHTML = head('Schools', (U.online ? '' : btn('Make a sample school', 'sample')) + btn('Add school', 'add', '', 'primary')) +
          table([['School', function (s) { return '<strong>' + esc(s.name) + '</strong><br><small>Code: ' + esc(s.code) + '</small>'; }], ['Plan', function (s) { return esc(s.plan); }], ['Students', function (s) { return s.students + (s.studentLimit ? ' / ' + s.studentLimit : ''); }], ['Valid till', function (s) { return esc(s.expiry); }], ['State', function (s) { return U.badge(s.state); }], ['Due', function (s) { return money(s.due); }],
            ['', function (s) { return btn('Edit / features', 'edit', s.id) + btn('Payment', 'pay', s.id) + btn(s.status === 'blocked' ? 'Unblock' : 'Block', 'block', s.id) + btn('Passwords', 'pw', s.id) + btn('Delete', 'del', s.id, 'danger'); }]], list, 'No school yet. Press "Add school".');
      }, function () {});
    }
    U.actions(v, {
      add: function () { schoolForm({}, reload); }, edit: function (id) { schoolForm(find(id), reload); },
      pay: function (id) { paymentForm(list, id, reload); },
      block: function (id) {
        var s = find(id), next = s.status === 'blocked' ? 'active' : 'blocked';
        if (!confirm((next === 'blocked' ? 'Block ' : 'Unblock ') + s.name + '?')) return;
        var data = JSON.parse(JSON.stringify(s)); data.status = next; U.api('dev.saveSchool', data).then(reload, function () {});
      },
      pw: function (id) {
        U.api('dev.users', { schoolId: id }).then(function (users) {
          U.form('Reset a principal / office password', [['userId','User','select', users.map(function (u) { return [u.id, u.name + ' (' + u.username + ')']; })],['password','New password','text']], { password: password() },
            function (val) { return U.api('dev.resetPassword', val).then(function () { alert('New password: ' + val.password); }); });
        }, function () {});
      },
      del: function (id) {
        var s = find(id), c = prompt('This deletes ' + s.name + ' and ALL its data. Type the school code ' + s.code + ' to confirm:');
        if (c !== null) U.api('dev.deleteSchool', { id: id, confirm: c }).then(reload, function () {});
      },
      sample: function () { sample().then(reload, function () {}); }
    });
    reload();
  };

  /* Offline only: a filled school to try every screen. */
  function sample() {
    var code = 'DEMO' + Math.floor(Math.random() * 900 + 100), pw = password(), features = {};
    Object.keys(SchoolCore.FEATURES).forEach(function (k) { features[k] = true; });
    var devToken = U.token();
    function as(token, a, d) { return U.local(a, d, token); }
    return new Promise(function (resolve) {
      as(devToken, 'dev.saveSchool', { name: 'Sample Public School', code: code, address: 'Sample address', plan: 'Trial', price: 5000, expiry: addDays(today, 90), features: features, adminName: 'Office', adminUser: 'office', adminPassword: pw });
      var t = as('', 'login', { schoolCode: code, username: 'office', password: pw }).token;
      ['Asha Devi','Bikram Singh','Chinglen Meitei','Diya Sharma','Ethan Roy'].forEach(function (n, i) { as(t, 'students.save', { admNo: String(101 + i), name: n, cls: '6', section: 'A', roll: String(i + 1) }); });
      as(t, 'users.save', { role: 'teacher', name: 'Sample Teacher', username: 'teacher', password: pw, classes: '6-A', active: true });
      as(t, 'users.save', { role: 'parent', name: 'Sample Parent', username: 'parent', password: pw, admNos: '101', active: true });
      as(t, 'fees.saveHead', { name: 'Tuition fee', cls: '6', amount: 6000 });
      as(t, 'exams.save', { name: 'Half Yearly', cls: '6', subjects: 'English:100:33\nMathematics:100:33\nScience:100:33' });
      as(t, 'notices.save', { title: 'Welcome', body: 'This is a sample notice.', audience: 'all' });
      as(t, 'logout');
      U.printable('Sample school is ready', '<p>Open <strong>index.html</strong> and log in. Note this password now.</p><p>School code: <strong>' + code + '</strong><br>Usernames: <strong>office</strong>, <strong>teacher</strong>, <strong>parent</strong><br>Password for all three: <strong>' + esc(pw) + '</strong></p>');
      resolve();
    }).catch(function (e) { U.toast(e.message, true); throw e; });
  }

  pages.payments = function (v) {
    var list = [], schools = [];
    function reload() {
      Promise.all([U.api('dev.payments'), U.api('dev.schools')]).then(function (r) {
        list = r[0]; schools = r[1];
        v.innerHTML = head('Payments from schools', btn('Export CSV', 'csv') + (schools.length ? btn('Record payment', 'add', '', 'primary') : '')) +
          table([['Date', function (p) { return esc(p.date); }], ['School', function (p) { return esc(p.school); }], ['Amount', function (p) { return money(p.amount); }], ['Mode', function (p) { return esc(p.mode); }], ['Note', function (p) { return esc(p.note); }], ['', function (p) { return btn('Delete', 'del', p.id, 'danger'); }]], list, 'No payment recorded.');
      }, function () {});
    }
    U.actions(v, {
      add: function () { paymentForm(schools, schools[0].id, reload); },
      del: function (id) { if (confirm('Delete this payment entry? A renewed expiry date stays as it is.')) U.api('dev.deletePayment', { id: id }).then(reload, function () {}); },
      csv: function () { U.csv('payments.csv', [['Date','School','Amount','Mode','Note']].concat(list.map(function (p) { return [p.date, p.school, p.amount, p.mode, p.note]; }))); }
    });
    reload();
  };

  pages.news = function (v) {
    function reload() {
      U.api('dev.broadcasts').then(function (l) {
        v.innerHTML = head('Announcements to all schools', btn('New announcement', 'add', '', 'primary')) + (l.length ? l.map(function (n) { return '<div class="notice"><strong>' + esc(n.title) + '</strong> <small>' + esc(n.date) + '</small><p>' + esc(n.body) + '</p>' + btn('Delete', 'del', n.id, 'danger') + '</div>'; }).join('') : '<p class="empty">No announcement. Principals see these on their dashboard.</p>');
      }, function () {});
    }
    U.actions(v, {
      add: function () { U.form('New announcement', [['title','Title'],['body','Message','textarea']], {}, function (val) { return U.api('dev.broadcast', val).then(reload); }); },
      del: function (id) { U.api('dev.deleteBroadcast', { id: id }).then(reload, function () {}); }
    });
    reload();
  };

  pages.log = function (v) {
    U.api('dev.log').then(function (l) {
      v.innerHTML = head('Activity log (last 200)') + table([['Time', function (x) { return esc(new Date(x.time).toLocaleString('en-IN')); }], ['Who', function (x) { return esc(x.who); }], ['Action', function (x) { return esc(x.action); }]], l);
    }, function () {});
  };

  pages.security = function (v) {
    v.innerHTML = head('Email OTP') + '<div class="card">' + (!canMail ? '<p>Email OTP works only in online mode (with Google Script).</p>' :
      otpEmail ? '<p>' + U.badge('Active') + ' At login, a code is sent to <strong>' + esc(otpEmail) + '</strong>.</p><p>' + btn('Change email', 'on', '', 'primary') + ' ' + btn('Switch off', 'off', '', 'danger') + '</p>' :
      '<p>Add your email. After this, login needs your password and a code from your email.</p><p>' + btn('Switch on', 'on', '', 'primary') + '</p>') + '</div>';
    U.actions(v, {
      on: function () {
        U.form('Send a test code', [['email','Your email','email'],['password','Your password','password']], { email: otpEmail }, function (val) {
          return U.api('dev.emailStart', val).then(function (c) {
            setTimeout(function () {
              U.form('Enter the code sent to ' + c.to, [['code','6-digit code']], {}, function (x) {
                return U.api('dev.emailConfirm', { challenge: c.challenge, code: x.code.trim() }).then(function () { otpEmail = val.email.trim().toLowerCase(); U.toast('Email OTP is on.'); pages.security(v); });
              });
            }, 0);
          });
        });
      },
      off: function () { U.form('Switch off email OTP', [['password','Your password','password']], {}, function (val) { return U.api('dev.emailOff', val).then(function () { otpEmail = ''; pages.security(v); }); }); }
    });
  };

  pages.backup = function (v) {
    v.innerHTML = head('Backup and restore') + '<div class="card"><p>Download all data as one file. Keep it private: it has student details. Never upload it to GitHub.</p><p>' + btn('Download backup', 'get', '', 'primary') +
      '</p><p>Restore replaces all school data with the file. Your developer login stays. Use this to move offline data to Google Sheets.</p><label>Backup file<input type="file" id="f" accept=".json"></label></div>';
    U.actions(v, { get: function () { U.api('dev.export').then(function (b) { U.download('school-backup-' + today + '.json', JSON.stringify(b)); }, function () {}); } });
    U.$('#f', v).onchange = function (e) {
      var file = e.target.files[0]; if (!file) return;
      file.text().then(function (t) {
        var b; try { b = JSON.parse(t); } catch (x) { U.toast('This file cannot be read.', true); return; }
        if (confirm('Replace all school data with this backup?')) return U.api('dev.import', { backup: b }).then(function () { U.toast('Restored.'); }, function () {});
      });
      e.target.value = '';
    };
  };

  document.body.classList.add('dev');
  if (U.token()) start().catch(showLogin); else showLogin();
})();
