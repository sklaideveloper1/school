/* School software: Principal/Office, Teacher and Parent. */
(function () {
  'use strict';
  var U = UI, esc = U.esc, btn = U.btn, table = U.table, money = U.money, me, school, children, today, nav;
  U.setRole('schoolToken'); U.expired(showLogin);

  function showLogin() {
    U.authScreen(APP_CONFIG.APP_NAME, 'Log in to your school', [['schoolCode','School code'],['username','Username'],['password','Password','password']], 'Log in',
      function (v) { return U.api('login', v).then(function (r) { U.setToken(r.token); return start(); }); },
      '<p class="mode">New school? Ask the software provider for a school code.</p>');
  }
  function start() {
    return U.api('me').then(function (r) {
      if (!r.school) { U.setToken(''); showLogin(); return; }
      me = r.user; school = r.school; children = r.children; today = r.today;
      var f = school.features, role = me.role, tabs = [['home','Dashboard']];
      if (role === 'principal') tabs.push(['students','Students']);
      if (role === 'teacher') tabs.push(['students','My students']);
      if (role === 'parent') tabs.push(['child','My child']);
      if (role !== 'parent' && f.attendance) tabs.push(['attendance','Attendance']);
      if (role === 'principal' && f.fees) tabs.push(['fees','Fees']);
      if (role !== 'parent' && f.exams) tabs.push(['exams','Exams']);
      if (role === 'principal') tabs.push(['users','Teachers and logins']);
      if (f.timetable && role !== 'parent') tabs.push(['timetable','Timetable']);
      if (f.notices) tabs.push(['notices','Notices']);
      var label = { principal: 'Principal / Office', teacher: 'Teacher', parent: 'Parent' }[role];
      nav = U.shell(school.name, me.name + ' · ' + label, tabs, function (t, v) { pages[t](v); });
    });
  }
  function head(title, extra) { return '<div class="bar"><h1>' + esc(title) + '</h1>' + (extra || '') + '</div>'; }
  function noticeHtml(list, canDelete) {
    if (!list.length) return '<p class="empty">No notices.</p>';
    return list.map(function (n) { return '<div class="notice"><strong>' + esc(n.title) + '</strong> <small>' + esc(n.date) + (n.fromProvider ? ' · from software provider' : '') + '</small><p>' + esc(n.body) + '</p>' +
      (canDelete && !n.fromProvider ? btn('Delete', 'del', n.id, 'danger') : '') + '</div>'; }).join('');
  }
  function stat(value, label) { return '<div class="stat"><b>' + esc(value) + '</b><span>' + esc(label) + '</span></div>'; }
  function schoolHead(title) { return '<div class="head"><h2>' + esc(school.name) + '</h2><p>' + esc([school.address, school.phone].filter(Boolean).join(' · ')) + '</p><p><strong>' + esc(title) + '</strong></p></div>'; }
  function classList(students) {
    if (me.role === 'teacher') return (me.classes || []).slice();
    var seen = {}; students.forEach(function (s) { seen[s.cls + '-' + s.section] = 1; });
    return Object.keys(seen).sort(function (a, b) { return a.localeCompare(b, undefined, { numeric: true }); });
  }
  function split(c) { var i = c.lastIndexOf('-'); return { cls: c.slice(0, i), section: c.slice(i + 1) }; }

  /* ---------- report card, receipt, attendance view ---------- */
  function showResult(examId, studentId) {
    U.api('marks.result', { examId: examId, studentId: studentId }).then(function (r) {
      U.printable('Marksheet', schoolHead('Marksheet: ' + r.exam.name) +
        '<p>Name: <strong>' + esc(r.student.name) + '</strong> · Class ' + esc(r.student.cls + '-' + r.student.section) + ' · Roll ' + esc(r.student.roll) + ' · Adm. No. ' + esc(r.student.admNo) + '</p>' +
        table([['Subject', function (x) { return esc(x.name); }], ['Full marks', function (x) { return x.max; }], ['Pass marks', function (x) { return x.pass; }], ['Obtained', function (x) { return esc(x.got); }]], r.rows) +
        '<p>Total: <strong>' + r.total + ' / ' + r.max + '</strong> · Percentage: <strong>' + r.percent + '%</strong> · Grade: <strong>' + esc(r.grade) + '</strong> · Result: ' + U.badge(r.result) + '</p>' +
        '<div class="sign"><span>Class teacher</span><span>Principal</span></div>');
    }, function () {});
  }
  function receipt(s, p) {
    U.printable('Fee receipt', schoolHead('Fee receipt No. ' + p.receiptNo) +
      '<p>Date: ' + esc(p.date) + '</p><p>Received from: <strong>' + esc(s.name) + '</strong> (Adm. No. ' + esc(s.admNo) + ', Class ' + esc(s.cls + '-' + s.section) + ')</p>' +
      '<p>Amount: <strong>' + money(p.amount) + '</strong> · Mode: ' + esc(p.mode) + (p.note ? ' · ' + esc(p.note) : '') + '</p><div class="sign"><span>Parent</span><span>Received by: ' + esc(p.by) + '</span></div>');
  }
  function feeView(box, id, canPay, refresh) {
    U.api('fees.account', { studentId: id }).then(function (a) {
      box.innerHTML = '<div class="stats">' + stat(money(a.total), 'Total fee') + stat(money(a.paid), 'Paid') + stat(money(a.due), 'Due') + '</div>' +
        (canPay && a.due > 0 ? '<p>' + btn('Collect fee', 'collect', id, 'primary') + '</p>' : '') +
        '<h3>Fee details</h3>' + table([['Fee', function (h) { return esc(h.name); }], ['Amount', function (h) { return money(h.amount); }]], a.heads, 'No fee is set for this class.') +
        '<h3>Payments</h3>' + table([['Receipt', function (p) { return p.receiptNo; }], ['Date', function (p) { return esc(p.date); }], ['Amount', function (p) { return money(p.amount); }], ['Mode', function (p) { return esc(p.mode); }], ['', function (p) { return btn('Receipt', 'receipt', p.id); }]], a.payments, 'No payment yet.');
      U.actions(box, {
        receipt: function (pid) { receipt(a.student, a.payments.filter(function (p) { return p.id === pid; })[0]); },
        collect: function () { U.form('Collect fee: ' + a.student.name, [['amount','Amount (due ' + a.due + ')','number'],['date','Date','date'],['mode','Mode','select',['Cash','UPI','Bank','Cheque']],['note','Note']], { amount: a.due, date: today },
          function (v) { v.studentId = id; return U.api('fees.pay', v).then(function (p) { U.toast('Fee saved.'); feeView(box, id, canPay, refresh); if (refresh) refresh(); setTimeout(function () { receipt(a.student, p); }, 50); }); }); }
      });
    }, function () {});
  }
  function attView(box, id) {
    U.api('attendance.student', { studentId: id }).then(function (a) {
      box.innerHTML = '<div class="stats">' + stat(a.percent + '%', 'Attendance') + stat(a.present + ' / ' + a.total, 'Days present') + '</div><h3>Days</h3>' +
        table([['Date', function (d) { return esc(d.date); }], ['Status', function (d) { return U.badge({ P: 'Present', A: 'Absent', L: 'Late' }[d.mark]).replace('class="badge ', 'class="badge ' + (d.mark === 'P' ? 'ok' : d.mark === 'A' ? 'no' : 'warn') + ' '); }]], a.days.slice(0, 60), 'No attendance marked yet.');
    }, function () {});
  }
  function ttView(box, cls, section, edit) {
    var days = ['Mon','Tue','Wed','Thu','Fri','Sat'], periods = [1,2,3,4,5,6,7,8];
    U.api('timetable.get', { cls: cls, section: section }).then(function (r) {
      box.innerHTML = table([['Day', function (d) { return '<strong>' + d + '</strong>'; }]].concat(periods.map(function (p) {
        return ['Period ' + p, function (d) { var k = d + p, val = r.grid[k] || ''; return edit ? '<input data-k="' + k + '" value="' + esc(val) + '" aria-label="' + d + ' period ' + p + '">' : esc(val || '-'); }];
      })), days) + (edit ? '<p>' + btn('Save timetable', 'save', '', 'primary') + '</p>' : '');
      U.actions(box, { save: function () {
        var grid = {}; U.$$('[data-k]', box).forEach(function (i) { if (i.value.trim()) grid[i.dataset.k] = i.value.trim(); });
        U.api('timetable.save', { cls: cls, section: section, grid: grid }).then(function () { U.toast('Timetable saved.'); }, function () {});
      } });
    }, function () {});
  }

  var pages = {};
  pages.home = function (v) {
    U.api('school.dashboard').then(function (d) {
      var warn = Math.round((Date.parse(school.expiry) - Date.parse(today)) / 86400000);
      var stats = me.role === 'principal' ? '<div class="stats">' + stat(d.students, 'Students') + stat(d.teachers, 'Teachers') +
        (school.features.attendance ? stat(d.marked ? d.present + ' / ' + d.marked : 'Not marked', 'Present today') : '') +
        (school.features.fees ? stat(money(d.collected), 'Fee collected') + stat(money(d.pending), 'Fee pending') : '') + '</div>' : '';
      v.innerHTML = head('Welcome, ' + me.name) + (me.role === 'principal' && warn <= 30 ? '<div class="notice">' + U.badge('Expiring soon') + ' Your license ends on ' + esc(school.expiry) + '. Please renew.</div>' : '') +
        stats + (me.role === 'teacher' ? '<p>Your classes: <strong>' + esc((me.classes || []).join(', ') || 'none yet') + '</strong></p>' : '') + '<h3>Latest notices</h3>' + noticeHtml(d.notices);
    }, function () {});
  };

  pages.students = function (v) {
    var list = [], edit = me.role === 'principal';
    function draw() {
      var q = U.$('#q', v).value.toLowerCase(), c = U.$('#c', v).value;
      var rows = list.filter(function (s) { return (!c || s.cls + '-' + s.section === c) && (s.name + ' ' + s.admNo + ' ' + s.father).toLowerCase().indexOf(q) >= 0; });
      U.$('#list', v).innerHTML = table([['Adm. No.', function (s) { return esc(s.admNo); }], ['Name', function (s) { return esc(s.name); }], ['Class', function (s) { return esc(s.cls + '-' + s.section); }], ['Roll', function (s) { return esc(s.roll); }], ['Father', function (s) { return esc(s.father); }], ['Phone', function (s) { return esc(s.phone); }],
        ['', function (s) { return btn('View', 'view', s.id) + (edit ? btn('Edit', 'edit', s.id) + btn('Remove', 'del', s.id, 'danger') : ''); }]], rows, 'No students found.');
    }
    function reload() {
      return U.api('students.list').then(function (r) {
        list = r; var keep = U.$('#c', v).value;
        U.$('#c', v).innerHTML = U.options([['', 'All classes']].concat(classList(r)), keep); draw();
      }, function () {});
    }
    function edit_(s) {
      U.form(s.id ? 'Edit student' : 'Add student', [['admNo','Admission number'],['name','Student name'],['cls','Class','text','e.g. 6'],['section','Section','text','e.g. A'],['roll','Roll number'],['dob','Date of birth','date'],['gender','Gender','select',['','Male','Female','Other']],['father',"Father's name"],['mother',"Mother's name"],['phone','Phone','tel'],['address','Address']], s,
        function (val) { val.id = s.id; return U.api('students.save', val).then(reload); });
    }
    v.innerHTML = head(edit ? 'Students' : 'My students', '<input id="q" placeholder="Search name, adm. no." aria-label="Search"><select id="c" aria-label="Class"></select>' + (edit ? btn('Export CSV', 'csv') + btn('Add student', 'add', '', 'primary') : '')) + '<div id="list"></div>';
    v.oninput = draw;
    function find(id) { return list.filter(function (s) { return s.id === id; })[0]; }
    U.actions(v, {
      add: function () { edit_({}); }, edit: function (id) { edit_(find(id)); },
      del: function (id) { if (confirm('Remove ' + find(id).name + ' from the school list?')) U.api('students.delete', { id: id }).then(reload, function () {}); },
      csv: function () { U.csv('students.csv', [['Adm No','Name','Class','Section','Roll','DOB','Gender','Father','Mother','Phone','Address']].concat(list.map(function (s) { return [s.admNo,s.name,s.cls,s.section,s.roll,s.dob,s.gender,s.father,s.mother,s.phone,s.address]; }))); },
      view: function (id) {
        var s = find(id), d = U.modal(s.name, '<p>Class ' + esc(s.cls + '-' + s.section) + ' · Roll ' + esc(s.roll) + ' · Adm. No. ' + esc(s.admNo) + '<br>Father: ' + esc(s.father) + ' · Mother: ' + esc(s.mother) + '<br>Phone: ' + esc(s.phone) + ' · ' + esc(s.address) + '</p><div id="att"></div>');
        if (school.features.attendance) attView(U.$('#att', d), id);
      }
    });
    reload();
  };

  pages.child = function (v) {
    if (!children.length) { v.innerHTML = head('My child') + '<p class="empty">No child is linked to this login. Ask the school office.</p>'; return; }
    var f = school.features, id = children[0].id, tab = f.attendance ? 'att' : f.fees ? 'fee' : f.exams ? 'res' : 'tt';
    function draw() {
      var s = children.filter(function (c) { return c.id === id; })[0];
      v.innerHTML = head(s.name + ' (Class ' + s.cls + '-' + s.section + ')', children.length > 1 ? '<select id="kid" aria-label="Child">' + U.options(children.map(function (c) { return [c.id, c.name]; }), id) + '</select>' : '') +
        '<div class="bar">' + [['att','Attendance',f.attendance],['fee','Fees',f.fees],['res','Results',f.exams],['tt','Timetable',f.timetable]].filter(function (x) { return x[2]; }).map(function (x) { return btn(x[1], 'tab', x[0], x[0] === tab ? 'primary' : ''); }).join('') + '</div><div id="box"></div>';
      var box = U.$('#box', v), k = U.$('#kid', v); if (k) k.onchange = function () { id = k.value; draw(); };
      U.$$('[data-act=tab]', v).forEach(function (b) { b.onclick = function () { tab = b.dataset.id; draw(); }; });
      if (tab === 'att' && f.attendance) attView(box, id);
      if (tab === 'fee' && f.fees) feeView(box, id, false);
      if (tab === 'tt' && f.timetable) ttView(box, s.cls, s.section, false);
      if (tab === 'res' && f.exams) U.api('exams.list').then(function (list) {
        box.innerHTML = table([['Exam', function (e) { return esc(e.name); }], ['', function (e) { return btn('View marksheet', 'res', e.id); }]], list.filter(function (e) { return e.cls === s.cls; }), 'No result is published yet.');
        U.actions(box, { res: function (eid) { showResult(eid, id); } });
      }, function () {});
    }
    draw();
  };

  pages.attendance = function (v) {
    U.api('students.list').then(function (studs) {
      var classes = classList(studs);
      if (!classes.length) { v.innerHTML = head('Attendance') + '<p class="empty">Add students (or assign a class to the teacher) first.</p>'; return; }
      v.innerHTML = head('Attendance', '<select id="c" aria-label="Class">' + U.options(classes) + '</select><input type="date" id="d" aria-label="Date" value="' + today + '" max="' + today + '">') + '<div id="box"></div>';
      var box = U.$('#box', v), shown;
      function loadDay() {
        shown = split(U.$('#c', v).value); shown.date = U.$('#d', v).value; box.innerHTML = '';
        U.api('attendance.get', shown).then(function (r) {
          box.innerHTML = '<p>' + (r.saved ? U.badge('Active').replace('Active', 'Already saved') : U.badge('Not saved yet')) + '</p>' +
            table([['Roll', function (s) { return esc(s.roll); }], ['Name', function (s) { return esc(s.name); }], ['Status', function (s) {
              return '<span class="marks" data-s="' + esc(s.id) + '">' + [['P','Present'],['A','Absent'],['L','Late']].map(function (m) { return '<label><input type="radio" name="m' + esc(s.id) + '" value="' + m[0] + '"' + ((r.marks[s.id] || 'P') === m[0] ? ' checked' : '') + '> ' + m[1] + '</label>'; }).join('') + '</span>'; }]], r.students, 'No students in this class.') +
            (r.students.length ? '<p>' + btn('Save attendance', 'save', '', 'primary') + '</p>' : '');
        }, function () {});
      }
      v.onchange = function (e) { if (e.target.id === 'c' || e.target.id === 'd') loadDay(); };
      U.actions(v, { save: function () {
        var marks = {}; U.$$('.marks', box).forEach(function (m) { marks[m.dataset.s] = U.$('input:checked', m).value; });
        U.api('attendance.save', { cls: shown.cls, section: shown.section, date: shown.date, marks: marks }).then(function () { U.toast('Attendance saved.'); loadDay(); }, function () {});
      } });
      loadDay();
    }, function () {});
  };

  pages.fees = function (v) {
    var dues = [], heads = [];
    v.innerHTML = head('Fees', '<input id="q" placeholder="Search student" aria-label="Search">' + btn('Export dues CSV', 'csv') + btn('Add class fee', 'add', '', 'primary')) + '<h3>Class fee (for the year)</h3><div id="heads"></div><h3>Students</h3><div id="dues"></div>';
    function draw() {
      var q = U.$('#q', v).value.toLowerCase();
      U.$('#dues', v).innerHTML = table([['Adm. No.', function (s) { return esc(s.admNo); }], ['Name', function (s) { return esc(s.name); }], ['Class', function (s) { return esc(s.cls); }], ['Total', function (s) { return money(s.total); }], ['Paid', function (s) { return money(s.paid); }], ['Due', function (s) { return '<strong>' + money(s.due) + '</strong>'; }], ['', function (s) { return btn('Open', 'open', s.id); }]],
        dues.filter(function (s) { return (s.name + ' ' + s.admNo).toLowerCase().indexOf(q) >= 0; }), 'No students.');
    }
    function reload() {
      Promise.all([U.api('fees.heads'), U.api('fees.dues')]).then(function (r) {
        heads = r[0]; dues = r[1];
        U.$('#heads', v).innerHTML = table([['Class', function (h) { return esc(h.cls === 'ALL' ? 'All classes' : h.cls); }], ['Fee', function (h) { return esc(h.name); }], ['Amount', function (h) { return money(h.amount); }], ['', function (h) { return btn('Edit', 'edit', h.id) + btn('Delete', 'del', h.id, 'danger'); }]], heads, 'No fee set. Press "Add class fee".');
        draw();
      }, function () {});
    }
    function editHead(h) { U.form('Class fee', [['name','Fee name','text','e.g. Tuition fee'],['cls','Class (or ALL)'],['amount','Amount for the year','number']], h, function (val) { val.id = h.id; return U.api('fees.saveHead', val).then(reload); }); }
    v.oninput = draw;
    U.actions(v, {
      add: function () { editHead({ cls: 'ALL' }); },
      edit: function (id) { editHead(heads.filter(function (h) { return h.id === id; })[0]); },
      del: function (id) { if (confirm('Delete this fee? Due amounts will change.')) U.api('fees.deleteHead', { id: id }).then(reload, function () {}); },
      open: function (id) { var d = U.modal('Fee account: ' + dues.filter(function (s) { return s.id === id; })[0].name, '<div id="fee"></div>'); feeView(U.$('#fee', d), id, true, reload); },
      csv: function () { U.csv('fee-dues.csv', [['Adm No','Name','Class','Total','Paid','Due']].concat(dues.map(function (s) { return [s.admNo, s.name, s.cls, s.total, s.paid, s.due]; }))); }
    });
    reload();
  };

  pages.exams = function (v) {
    var list = [], edit = me.role === 'principal';
    function find(id) { return list.filter(function (e) { return e.id === id; })[0]; }
    function reload() {
      U.api('exams.list').then(function (r) {
        list = r;
        v.innerHTML = head('Exams and marksheets', edit ? btn('Add exam', 'add', '', 'primary') : '') +
          table([['Exam', function (e) { return esc(e.name); }], ['Class', function (e) { return esc(e.cls); }], ['Subjects', function (e) { return esc(e.subjects.map(function (s) { return s.name; }).join(', ')); }], ['Parents see it', function (e) { return U.badge(e.published ? 'Published' : 'Draft'); }],
            ['', function (e) { return btn('Marks', 'marks', e.id) + (edit ? btn('Edit', 'edit', e.id) + btn('Delete', 'del', e.id, 'danger') : ''); }]], list, 'No exam yet.') + '<div id="box"></div>';
      }, function () {});
    }
    function editExam(e) {
      U.form('Exam', [['name','Exam name','text','e.g. Half yearly'],['cls','Class'],['subjects','Subjects: one per line as Name:Full marks:Pass marks','textarea','English:100:33\nScience:80:27'],['published','Publish result (parents can see it)','checkbox']],
        { name: e.name, cls: e.cls, published: e.published, subjects: (e.subjects || []).map(function (s) { return s.name + ':' + s.max + ':' + s.pass; }).join('\n') },
        function (val) { val.id = e.id; return U.api('exams.save', val).then(reload); });
    }
    function marks(id) {
      U.api('marks.get', { examId: id }).then(function (r) {
        var box = U.$('#box', v);
        box.innerHTML = '<h3>' + esc(r.exam.name) + ' · Class ' + esc(r.exam.cls) + '</h3>' +
          table([['Roll', function (s) { return esc(s.section + '-' + s.roll); }], ['Name', function (s) { return esc(s.name); }]].concat(r.exam.subjects.map(function (sub, i) {
            return [sub.name + ' /' + sub.max, function (s) { var val = (r.scores[s.id] || {})[sub.name]; return '<input type="number" min="0" max="' + sub.max + '" data-s="' + esc(s.id) + '" data-i="' + i + '" value="' + esc(val) + '" aria-label="' + esc(sub.name + ' ' + s.name) + '">'; }];
          }), [['', function (s) { return btn('Marksheet', 'sheet', s.id); }]]), r.students, 'No students in this class.') +
          (r.students.length ? '<p>' + btn('Save marks', 'save', id, 'primary') + '</p>' : '');
        box.dataset.exam = id; box.subjects = r.exam.subjects; box.scrollIntoView();
      }, function () {});
    }
    U.actions(v, {
      add: function () { editExam({}); }, edit: function (id) { editExam(find(id)); }, marks: marks,
      del: function (id) { if (confirm('Delete this exam and all its marks?')) U.api('exams.delete', { id: id }).then(reload, function () {}); },
      sheet: function (sid) { showResult(U.$('#box', v).dataset.exam, sid); },
      save: function (id) {
        var box = U.$('#box', v), scores = {};
        U.$$('input[data-s]', box).forEach(function (i) { (scores[i.dataset.s] = scores[i.dataset.s] || {})[box.subjects[i.dataset.i].name] = i.value; });
        U.api('marks.save', { examId: id, scores: scores }).then(function () { U.toast('Marks saved.'); }, function () {});
      }
    });
    reload();
  };

  pages.users = function (v) {
    var list = [], studs = [];
    var roles = { principal: 'Office', teacher: 'Teacher', parent: 'Parent' };
    function reload() {
      Promise.all([U.api('users.list'), U.api('students.list')]).then(function (r) {
        list = r[0]; studs = r[1];
        v.innerHTML = head('Teachers and logins', btn('Add office user', 'add', 'principal') + btn('Add parent', 'add', 'parent') + btn('Add teacher', 'add', 'teacher', 'primary')) +
          '<p>School code for login: <strong>' + esc(school.code) + '</strong></p>' +
          table([['Name', function (u) { return esc(u.name); }], ['Role', function (u) { return roles[u.role]; }], ['Username', function (u) { return esc(u.username); }], ['Phone', function (u) { return esc(u.phone); }], ['Classes / child', function (u) { return esc(u.role === 'parent' ? admNos(u) : u.classes.join(', ')); }], ['Login', function (u) { return U.badge(u.active ? 'Active' : 'Off'); }],
            ['', function (u) { return btn('Edit', 'edit', u.id) + (u.id !== me.id ? btn('Delete', 'del', u.id, 'danger') : ''); }]], list);
      }, function () {});
    }
    function admNos(u) { return studs.filter(function (s) { return u.studentIds.indexOf(s.id) >= 0; }).map(function (s) { return s.admNo; }).join(', '); }
    function editUser(u, role) {
      var f = [['name','Full name']];
      if (!u.id) f.push(['username','Username'], ['password','Password (6 or more)','password']); else f.push(['password','New password (leave empty to keep)','password']);
      f.push(['phone','Phone','tel']);
      if (role === 'teacher') f.push(['subject','Subject'], ['classes','Classes, e.g. 6-A, 7-B']);
      if (role === 'parent') f.push(['admNos',"Child's admission number(s)"]);
      f.push(['active','Login is active','checkbox']);
      U.form((u.id ? 'Edit ' : 'Add ') + roles[role].toLowerCase(), f, { name: u.name, phone: u.phone, subject: u.subject, classes: (u.classes || []).join(', '), admNos: u.id ? admNos(u) : '', active: u.id ? u.active : true },
        function (val) { val.id = u.id; val.role = role; return U.api('users.save', val).then(reload); });
    }
    function find(id) { return list.filter(function (u) { return u.id === id; })[0]; }
    U.actions(v, {
      add: function (role) { editUser({}, role); }, edit: function (id) { editUser(find(id), find(id).role); },
      del: function (id) { if (confirm('Delete the login of ' + find(id).name + '?')) U.api('users.delete', { id: id }).then(reload, function () {}); }
    });
    reload();
  };

  pages.timetable = function (v) {
    U.api('students.list').then(function (studs) {
      var classes = classList(studs);
      if (!classes.length) { v.innerHTML = head('Timetable') + '<p class="empty">Add students first.</p>'; return; }
      v.innerHTML = head('Timetable', '<select id="c" aria-label="Class">' + U.options(classes) + '</select>') + '<div id="box"></div>';
      function show() { var c = split(U.$('#c', v).value); ttView(U.$('#box', v), c.cls, c.section, me.role === 'principal'); }
      U.$('#c', v).onchange = show; show();
    }, function () {});
  };

  pages.notices = function (v) {
    var edit = me.role === 'principal';
    function reload() { U.api('notices.list').then(function (l) { v.innerHTML = head('Notices', edit ? btn('New notice', 'add', '', 'primary') : '') + noticeHtml(l, edit); }, function () {}); }
    U.actions(v, {
      add: function () { U.form('New notice', [['title','Title'],['audience','For','select',[['all','Teachers and parents'],['teacher','Teachers only'],['parent','Parents only']]],['body','Message','textarea']], {}, function (val) { return U.api('notices.save', val).then(reload); }); },
      del: function (id) { if (confirm('Delete this notice?')) U.api('notices.delete', { id: id }).then(reload, function () {}); }
    });
    reload();
  };

  if (U.token()) start().catch(showLogin); else showLogin();
})();
