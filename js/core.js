/* School Manager - all rules in one place.
   The same file runs in the browser (offline) and in Google Apps Script (online). */
var SchoolCore = (function () {
  'use strict';
  var TABLES = ['users','schools','payments','notices','students','attendance','feeHeads','feePayments','exams','marks','timetable','log','sessions'];
  var FEATURES = { attendance:'Attendance', fees:'Fees', exams:'Exams and marksheets', timetable:'Timetable', notices:'Notices', teachers:'Teacher login', parents:'Parent login' };

  var SHA = (function () {
    var K = [], H = [], n = 2, c = 0, i;
    function frac(x) { return ((x - Math.floor(x)) * 4294967296) | 0; }
    while (c < 64) {
      var prime = true;
      for (i = 2; i * i <= n; i++) if (n % i === 0) { prime = false; break; }
      if (prime) { if (c < 8) H[c] = frac(Math.pow(n, 1/2)); K[c] = frac(Math.pow(n, 1/3)); c++; }
      n++;
    }
    return { K: K, H: H };
  })();
  function sha256(str) {
    var b = unescape(encodeURIComponent(str)), words = [], i, j;
    for (i = 0; i < b.length; i++) words[i >> 2] |= b.charCodeAt(i) << (24 - (i % 4) * 8);
    words[b.length >> 2] |= 0x80 << (24 - (b.length % 4) * 8);
    words[(((b.length + 8) >> 6) << 4) + 15] = b.length * 8;
    var K = SHA.K, H = SHA.H.slice();
    function r(x, s) { return (x >>> s) | (x << (32 - s)); }
    for (j = 0; j < words.length; j += 16) {
      var w = [], v = H.slice();
      for (i = 0; i < 64; i++) {
        w[i] = i < 16 ? (words[j + i] | 0) :
          (w[i-16] + (r(w[i-15],7) ^ r(w[i-15],18) ^ (w[i-15] >>> 3)) + w[i-7] + (r(w[i-2],17) ^ r(w[i-2],19) ^ (w[i-2] >>> 10))) | 0;
        var t1 = (v[7] + (r(v[4],6) ^ r(v[4],11) ^ r(v[4],25)) + ((v[4] & v[5]) ^ (~v[4] & v[6])) + K[i] + w[i]) | 0;
        var t2 = ((r(v[0],2) ^ r(v[0],13) ^ r(v[0],22)) + ((v[0] & v[1]) ^ (v[0] & v[2]) ^ (v[1] & v[2]))) | 0;
        v = [(t1 + t2) | 0, v[0], v[1], v[2], (v[3] + t1) | 0, v[4], v[5], v[6]];
      }
      for (i = 0; i < 8; i++) H[i] = (H[i] + v[i]) | 0;
    }
    return H.map(function (x) { return ('00000000' + (x >>> 0).toString(16)).slice(-8); }).join('');
  }
  function hashPw(pw, salt) { var h = salt + pw; for (var i = 0; i < 1000; i++) h = sha256(h + salt); return h; }

  function create(env) {
    var S = env.store;
    function all(t) { return S.all(t); }
    function get(t, id) { return all(t).filter(function (r) { return r.id === id; })[0]; }
    function put(t, row) { if (!row.id) row.id = env.uid(); S.put(t, row); return row; }
    function del(t, id) { S.del(t, id); }
    function today() { return new Date(env.now() + 19800000).toISOString().slice(0, 10); } /* India time */
    function fail(m) { throw new Error(m); }
    function str(v, max) { return String(v == null ? '' : v).trim().slice(0, max || 200); }
    function need(v, label, max) { var s = str(v, max); if (!s) fail(label + ' is required.'); return s; }
    function num(v, label, min, max) { var n = Number(v); if (v === '' || v == null || !isFinite(n) || n < min || n > max) fail(label + ' must be a number from ' + min + ' to ' + max + '.'); return Math.round(n * 100) / 100; }
    function date(v, label) { var s = str(v, 10); if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || isNaN(Date.parse(s))) fail((label || 'Date') + ' is not valid.'); return s; }
    function pick(o, keys) { var r = {}; keys.forEach(function (k) { r[k] = str(o[k]); }); return r; }
    function by(list, key) { return list.sort(function (a, b) { return String(a[key]).localeCompare(String(b[key]), undefined, { numeric: true }); }); }
    function publicUser(u) { return { id: u.id, schoolId: u.schoolId, role: u.role, username: u.username, name: u.name, phone: u.phone || '', subject: u.subject || '', classes: u.classes || [], studentIds: u.studentIds || [], active: u.active !== false }; }
    function setPassword(u, pw) { pw = String(pw || ''); if (pw.length < 6) fail('Password must be at least 6 characters.'); u.salt = env.uid(); u.hash = hashPw(pw, u.salt); u.fails = 0; u.lockedUntil = 0; }
    function endSessions(userId) { all('sessions').filter(function (s) { return s.userId === userId; }).forEach(function (s) { del('sessions', s.id); }); }
    function log(me, action, schoolId) {
      put('log', { schoolId: schoolId || me.schoolId || '', time: env.now(), who: me.username + ' (' + me.role + ')', action: action });
      var l = all('log'); if (l.length > 1000) del('log', l[0].id);
    }
    function licenseProblem(sc) {
      if (!sc) return 'School not found.';
      if (sc.status === 'blocked') return 'This school account is blocked. Please contact the software provider.';
      if (sc.expiry < today()) return 'The license expired on ' + sc.expiry + '. Please contact the software provider to renew.';
      return '';
    }
    function newUser(schoolId, role, username, name, pw) {
      username = need(username, 'Username', 40).toLowerCase();
      if (all('users').some(function (u) { return u.schoolId === schoolId && u.username === username; })) fail('Username "' + username + '" is already used.');
      var u = { schoolId: schoolId, role: role, username: username, name: need(name, 'Name', 80), active: true };
      setPassword(u, pw); return u;
    }

    var A = {}; /* action name -> {roles, feature, fn} */
    function def(name, roles, feature, fn) { A[name] = { roles: roles, feature: feature, fn: fn }; }
    var DEV = ['developer'], P = ['principal'], PT = ['principal','teacher'], ANY = ['principal','teacher','parent'], EVERY = ['developer','principal','teacher','parent'];

    /* ---------- login ---------- */
    function info() { return { needsSetup: !all('users').some(function (u) { return u.role === 'developer'; }), needsKey: !!env.setupKey }; }
    function setupDev(d) {
      if (!info().needsSetup) fail('Developer account already exists.');
      if (env.setupKey && d.setupKey !== env.setupKey) fail('Wrong setup key.');
      put('users', newUser('', 'developer', d.username, d.name, d.password));
      return { ok: true };
    }
    function login(d) {
      var code = str(d.schoolCode).toUpperCase(), name = str(d.username).toLowerCase(), schoolId = '';
      var bad = 'Wrong school code, username or password.';
      if (code) { var sc = all('schools').filter(function (s) { return s.code === code; })[0]; if (!sc) fail(bad); schoolId = sc.id; }
      var u = all('users').filter(function (x) { return x.schoolId === schoolId && x.username === name; })[0];
      if (!u || u.active === false) fail(bad);
      if (u.lockedUntil > env.now()) fail('Too many wrong tries. Wait 5 minutes.');
      if (hashPw(String(d.password || ''), u.salt) !== u.hash) {
        u.fails = (u.fails || 0) + 1; if (u.fails >= 5) { u.lockedUntil = env.now() + 300000; u.fails = 0; }
        put('users', u); fail(bad);
      }
      if (schoolId) {
        var sch = get('schools', schoolId), p = licenseProblem(sch); if (p) fail(p);
        if (u.role === 'teacher' && !sch.features.teachers) fail('Teacher login is not switched on for this school.');
        if (u.role === 'parent' && !sch.features.parents) fail('Parent login is not switched on for this school.');
      }
      u.fails = 0; put('users', u);
      if (u.role === 'developer' && u.email && env.sendMail) return sendCode(u, u.email, 'login');
      clearOld();
      return { token: newSession(u) };
    }
    function clearOld() { all('sessions').filter(function (s) { return s.expires < env.now(); }).forEach(function (s) { del('sessions', s.id); });
    }
    function newSession(u) {
      var token = env.uid() + env.uid();
      put('sessions', { id: sha256(token), schoolId: u.schoolId, userId: u.id, expires: env.now() + 12 * 3600000 });
      return token;
    }

    /* ---------- email OTP (developer, online only) ---------- */
    function sendCode(u, email, purpose) {
      clearOld();
      var old = all('sessions').filter(function (s) { return s.otpFor === u.id; });
      if (old.some(function (s) { return env.now() - s.sent < 60000; })) fail('A code was just sent. Wait one minute and try again.');
      old.forEach(function (s) { del('sessions', s.id); });
      var challenge = env.uid() + env.uid(), code = ('00000' + (parseInt(sha256(env.uid() + env.uid()).slice(0, 8), 16) % 1000000)).slice(-6);
      put('sessions', { id: sha256(challenge), kind: 'otp', purpose: purpose, otpFor: u.id, email: email, code: sha256(challenge + code), tries: 0, sent: env.now(), expires: env.now() + 300000 });
      env.sendMail(email, 'School Manager code: ' + code, 'Your code is ' + code + '. It works for 5 minutes.\n\nIf you did not try to log in, change your password now.');
      return { otp: true, challenge: challenge, to: email.replace(/^(.{2})[^@]*/, '$1***') };
    }
    function checkCode(d, purpose) {
      var r = get('sessions', sha256(String(d.challenge || '')));
      if (!r || r.kind !== 'otp' || r.purpose !== purpose || r.expires < env.now()) fail('The code has expired. Start again.');
      if (sha256(String(d.challenge) + str(d.code, 10)) !== r.code) {
        r.tries++; if (r.tries >= 5) del('sessions', r.id); else put('sessions', r);
        fail(r.tries >= 5 ? 'Too many wrong codes. Start again.' : 'Wrong code.');
      }
      del('sessions', r.id); return r;
    }
    function verifyOtp(d) {
      var r = checkCode(d, 'login'), u = get('users', r.otpFor);
      if (!u || u.active === false) fail('Login not allowed.');
      return { token: newSession(u) };
    }
    def('me', EVERY, null, function (d, me, sc) {
      var out = { user: publicUser(me), today: today(), features: FEATURES };
      if (me.role === 'developer') { out.otpEmail = me.email || ''; out.canMail = !!env.sendMail; }
      if (sc) { out.school = sc; out.children = me.role === 'parent' ? myStudents(me) : []; }
      return out;
    });
    def('logout', EVERY, null, function (d, me, sc, token) { del('sessions', sha256(token)); return {}; });
    def('changePassword', EVERY, null, function (d, me) {
      if (hashPw(String(d.oldPassword || ''), me.salt) !== me.hash) fail('Old password is wrong.');
      setPassword(me, d.newPassword); put('users', me); return {};
    });

    /* ---------- developer panel ---------- */
    function checkPassword(me, pw) { if (hashPw(String(pw || ''), me.salt) !== me.hash) fail('Password is wrong.'); }
    def('dev.emailStart', DEV, null, function (d, me) {
      if (!env.sendMail) fail('Email OTP works only in online mode.');
      checkPassword(me, d.password);
      var email = str(d.email, 80).toLowerCase(); if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail('Enter a correct email address.');
      return sendCode(me, email, 'email');
    });
    def('dev.emailConfirm', DEV, null, function (d, me) {
      var r = checkCode(d, 'email'); if (r.otpFor !== me.id) fail('Start again.');
      me.email = r.email; put('users', me); log(me, 'Switched on email OTP'); return {};
    });
    def('dev.emailOff', DEV, null, function (d, me) { checkPassword(me, d.password); me.email = ''; put('users', me); log(me, 'Switched off email OTP'); return {}; });
    function schoolRow(s) {
      var days = Math.round((Date.parse(s.expiry) - Date.parse(today())) / 86400000);
      var paid = all('payments').filter(function (p) { return p.schoolId === s.id; }).reduce(function (a, p) { return a + p.amount; }, 0);
      var o = JSON.parse(JSON.stringify(s));
      o.daysLeft = days; o.paid = paid; o.due = Math.max(0, (s.price || 0) - (s.paidThisTerm || 0));
      o.students = all('students').filter(function (x) { return x.schoolId === s.id && x.active !== false; }).length;
      o.state = s.status === 'blocked' ? 'Blocked' : days < 0 ? 'Expired' : days <= 30 ? 'Expiring soon' : 'Active';
      return o;
    }
    def('dev.schools', DEV, null, function () { return by(all('schools').map(schoolRow), 'name'); });
    def('dev.saveSchool', DEV, null, function (d, me) {
      var old = d.id ? get('schools', d.id) : null; if (d.id && !old) fail('School not found.');
      var s = old || { created: today(), paidThisTerm: 0 };
      s.name = need(d.name, 'School name', 120);
      s.code = need(d.code, 'School code', 12).toUpperCase().replace(/[^A-Z0-9]/g, ''); if (!s.code) fail('School code must use letters or numbers.');
      if (all('schools').some(function (x) { return x.code === s.code && x.id !== s.id; })) fail('This school code is already used.');
      s.address = str(d.address); s.phone = str(d.phone, 20); s.email = str(d.email, 80); s.plan = str(d.plan, 40);
      s.price = num(d.price || 0, 'Price', 0, 1e8); s.studentLimit = num(d.studentLimit || 0, 'Student limit', 0, 100000);
      s.expiry = date(d.expiry, 'Expiry date'); s.status = d.status === 'blocked' ? 'blocked' : 'active';
      s.features = {}; Object.keys(FEATURES).forEach(function (k) { s.features[k] = !!(d.features && d.features[k]); });
      var user = null;
      if (!old) { s.id = env.uid(); user = newUser(s.id, 'principal', d.adminUser, d.adminName, d.adminPassword); }
      put('schools', s); if (user) { user.schoolId = s.id; put('users', user); }
      log(me, (old ? 'Edited school ' : 'Added school ') + s.name, s.id);
      return s;
    });
    def('dev.deleteSchool', DEV, null, function (d, me) {
      var s = get('schools', d.id); if (!s) fail('School not found.');
      if (str(d.confirm).toUpperCase() !== s.code) fail('Type the school code exactly to delete.');
      TABLES.filter(function (t) { return t !== 'schools' && t !== 'log'; }).forEach(function (t) {
        all(t).filter(function (r) { return r.schoolId === s.id; }).forEach(function (r) { del(t, r.id); });
      });
      del('schools', s.id); log(me, 'Deleted school ' + s.name); return {};
    });
    def('dev.users', DEV, null, function (d) { return all('users').filter(function (u) { return u.schoolId === d.schoolId && u.role === 'principal'; }).map(publicUser); });
    def('dev.resetPassword', DEV, null, function (d, me) {
      var u = get('users', d.userId); if (!u || u.role !== 'principal') fail('User not found.');
      setPassword(u, d.password); put('users', u); endSessions(u.id); log(me, 'Reset password of ' + u.username, u.schoolId); return {};
    });
    def('dev.payments', DEV, null, function () {
      return all('payments').map(function (p) { var s = get('schools', p.schoolId); return { id: p.id, date: p.date, school: s ? s.name : '-', amount: p.amount, mode: p.mode, note: p.note }; })
        .sort(function (a, b) { return b.date.localeCompare(a.date); });
    });
    def('dev.addPayment', DEV, null, function (d, me) {
      var s = get('schools', d.schoolId); if (!s) fail('Choose a school.');
      var p = { schoolId: s.id, date: date(d.date), amount: num(d.amount, 'Amount', 1, 1e8), mode: str(d.mode, 30), note: str(d.note) };
      if (d.renewTill) { var t = date(d.renewTill, 'Renew till'); if (t <= s.expiry) fail('New expiry must be after ' + s.expiry + '.'); s.expiry = t; s.paidThisTerm = 0; }
      s.paidThisTerm = (s.paidThisTerm || 0) + p.amount;
      put('payments', p); put('schools', s); log(me, 'Payment ' + p.amount + ' from ' + s.name, s.id); return p;
    });
    def('dev.deletePayment', DEV, null, function (d, me) {
      var p = get('payments', d.id); if (!p) fail('Payment not found.');
      var s = get('schools', p.schoolId); if (s) { s.paidThisTerm = Math.max(0, (s.paidThisTerm || 0) - p.amount); put('schools', s); }
      del('payments', p.id); log(me, 'Deleted payment ' + p.amount, p.schoolId); return {};
    });
    def('dev.broadcasts', DEV, null, function () { return all('notices').filter(function (n) { return !n.schoolId; }).reverse(); });
    def('dev.broadcast', DEV, null, function (d) { return put('notices', { schoolId: '', title: need(d.title, 'Title', 120), body: need(d.body, 'Message', 2000), audience: 'principal', date: today() }); });
    def('dev.deleteBroadcast', DEV, null, function (d) { var n = get('notices', d.id); if (n && !n.schoolId) del('notices', n.id); return {}; });
    def('dev.log', DEV, null, function () { return all('log').slice(-200).reverse(); });
    def('dev.export', DEV, null, function () {
      var out = { app: 'school-manager', version: 1, tables: {} };
      TABLES.filter(function (t) { return t !== 'sessions'; }).forEach(function (t) { out.tables[t] = all(t); });
      return out;
    });
    def('dev.import', DEV, null, function (d, me) {
      var b = d.backup; if (!b || b.app !== 'school-manager' || !b.tables) fail('This is not a School Manager backup file.');
      TABLES.filter(function (t) { return t !== 'sessions'; }).forEach(function (t) {
        all(t).slice().forEach(function (r) { if (!(t === 'users' && r.role === 'developer')) del(t, r.id); });
        (b.tables[t] || []).forEach(function (r) { if (r && r.id && !(t === 'users' && r.role === 'developer')) put(t, r); });
      });
      log(me, 'Restored a backup'); return {};
    });

    /* ---------- school helpers ---------- */
    function mine(t, sc) { return all(t).filter(function (r) { return r.schoolId === sc.id; }); }
    function own(t, id, sc) { var r = get(t, id); if (!r || r.schoolId !== sc.id) fail('Record not found.'); return r; }
    function myStudents(me) { return all('students').filter(function (s) { return s.schoolId === me.schoolId && (me.studentIds || []).indexOf(s.id) >= 0 && s.active !== false; }); }
    function classKey(s) { return s.cls + '-' + s.section; }
    function allowClass(me, cls, section) { if (me.role === 'teacher' && (me.classes || []).indexOf(cls + '-' + section) < 0) fail('This class is not assigned to you.'); }
    function inClass(sc, cls, section) { return by(mine('students', sc).filter(function (s) { return s.active !== false && s.cls === cls && (!section || s.section === section); }), 'roll'); }
    function student(id, me, sc) {
      var s = own('students', id, sc);
      if (me.role === 'parent' && (me.studentIds || []).indexOf(s.id) < 0) fail('Not allowed.');
      if (me.role === 'teacher') allowClass(me, s.cls, s.section);
      return s;
    }

    def('school.dashboard', ANY, null, function (d, me, sc) {
      var studs = mine('students', sc).filter(function (s) { return s.active !== false; });
      var out = { notices: noticesFor(me, sc).slice(0, 5) };
      if (me.role === 'principal') {
        var att = mine('attendance', sc).filter(function (a) { return a.date === today(); }), p = 0, t = 0;
        att.forEach(function (a) { Object.keys(a.marks).forEach(function (k) { t++; if (a.marks[k] !== 'A') p++; }); });
        out.students = studs.length; out.teachers = mine('users', sc).filter(function (u) { return u.role === 'teacher'; }).length;
        out.present = p; out.marked = t;
        if (sc.features.fees) {
          out.collected = mine('feePayments', sc).reduce(function (a, x) { return a + x.amount; }, 0);
          out.pending = studs.reduce(function (a, s) { return a + account(s, sc).due; }, 0);
        }
      }
      return out;
    });

    def('students.list', PT, null, function (d, me, sc) {
      return by(by(mine('students', sc).filter(function (s) { return s.active !== false && (me.role !== 'teacher' || (me.classes || []).indexOf(classKey(s)) >= 0); }), 'roll'), 'section').sort(function (a, b) { return a.cls.localeCompare(b.cls, undefined, { numeric: true }); });
    });
    def('students.save', P, null, function (d, me, sc) {
      var s = d.id ? own('students', d.id, sc) : { schoolId: sc.id, active: true };
      var v = pick(d, ['admNo','name','cls','section','roll','dob','gender','father','mother','phone','address']);
      need(v.admNo, 'Admission number'); need(v.name, 'Student name'); need(v.cls, 'Class'); need(v.section, 'Section');
      v.section = v.section.toUpperCase(); v.cls = v.cls.toUpperCase();
      var others = mine('students', sc).filter(function (x) { return x.active !== false && x.id !== d.id; });
      if (others.some(function (x) { return x.admNo === v.admNo; })) fail('This admission number is already used.');
      if (!d.id && sc.studentLimit && others.length >= sc.studentLimit) fail('Student limit of your plan (' + sc.studentLimit + ') is reached.');
      Object.keys(v).forEach(function (k) { s[k] = v[k]; });
      put('students', s); log(me, (d.id ? 'Edited' : 'Added') + ' student ' + s.name); return s;
    });
    def('students.delete', P, null, function (d, me, sc) { var s = own('students', d.id, sc); s.active = false; put('students', s); log(me, 'Removed student ' + s.name); return {}; });

    def('users.list', P, null, function (d, me, sc) { return by(mine('users', sc).map(publicUser), 'name'); });
    def('users.save', P, null, function (d, me, sc) {
      var role = ['principal','teacher','parent'].indexOf(d.role) >= 0 ? d.role : fail('Choose a role.');
      var u;
      if (d.id) { u = own('users', d.id, sc); role = u.role; u.name = need(d.name, 'Name', 80); if (d.password) { setPassword(u, d.password); endSessions(u.id); } }
      else u = newUser(sc.id, role, d.username, d.name, d.password);
      u.phone = str(d.phone, 20); u.subject = str(d.subject, 60);
      u.active = d.active !== false; if (u.id === me.id) u.active = true;
      u.classes = role === 'teacher' ? str(d.classes, 300).toUpperCase().split(/[,\s]+/).filter(Boolean) : [];
      u.studentIds = [];
      if (role === 'parent') {
        str(d.admNos, 300).split(/[,\s]+/).filter(Boolean).forEach(function (n) {
          var s = mine('students', sc).filter(function (x) { return x.admNo === n && x.active !== false; })[0];
          if (!s) fail('No student with admission number ' + n + '.'); u.studentIds.push(s.id);
        });
        if (!u.studentIds.length) fail('Enter the admission number of the child.');
      }
      put('users', u); if (!u.active) endSessions(u.id); log(me, 'Saved ' + role + ' login ' + u.username); return publicUser(u);
    });
    def('users.delete', P, null, function (d, me, sc) {
      var u = own('users', d.id, sc); if (u.id === me.id) fail('You cannot delete your own login.');
      endSessions(u.id); del('users', u.id); log(me, 'Deleted login ' + u.username); return {};
    });

    /* ---------- attendance ---------- */
    function attRec(sc, dt, cls, section) { return mine('attendance', sc).filter(function (a) { return a.date === dt && a.cls === cls && a.section === section; })[0]; }
    def('attendance.get', PT, 'attendance', function (d, me, sc) {
      var cls = need(d.cls, 'Class').toUpperCase(), sec = need(d.section, 'Section').toUpperCase(); allowClass(me, cls, sec);
      var r = attRec(sc, date(d.date), cls, sec);
      return { students: inClass(sc, cls, sec), marks: r ? r.marks : {}, saved: !!r };
    });
    def('attendance.save', PT, 'attendance', function (d, me, sc) {
      var cls = need(d.cls, 'Class').toUpperCase(), sec = need(d.section, 'Section').toUpperCase(), dt = date(d.date); allowClass(me, cls, sec);
      if (dt > today()) fail('You cannot mark attendance for a future date.');
      var r = attRec(sc, dt, cls, sec) || { schoolId: sc.id, date: dt, cls: cls, section: sec };
      r.marks = {}; inClass(sc, cls, sec).forEach(function (s) { var m = (d.marks || {})[s.id]; if (['P','A','L'].indexOf(m) >= 0) r.marks[s.id] = m; });
      put('attendance', r); log(me, 'Attendance ' + cls + '-' + sec + ' ' + dt); return {};
    });
    def('attendance.student', ANY, 'attendance', function (d, me, sc) {
      var s = student(d.studentId, me, sc), days = [];
      mine('attendance', sc).forEach(function (a) { if (a.marks[s.id]) days.push({ date: a.date, mark: a.marks[s.id] }); });
      days.sort(function (a, b) { return b.date.localeCompare(a.date); });
      var present = days.filter(function (x) { return x.mark !== 'A'; }).length;
      return { days: days, total: days.length, present: present, percent: days.length ? Math.round(present * 100 / days.length) : 0 };
    });

    /* ---------- fees ---------- */
    function account(s, sc) {
      var heads = mine('feeHeads', sc).filter(function (h) { return h.cls === s.cls || h.cls === 'ALL'; });
      var pays = mine('feePayments', sc).filter(function (p) { return p.studentId === s.id; });
      var total = heads.reduce(function (a, h) { return a + h.amount; }, 0), paid = pays.reduce(function (a, p) { return a + p.amount; }, 0);
      return { student: s, heads: heads, payments: pays, total: total, paid: paid, due: Math.max(0, Math.round((total - paid) * 100) / 100) };
    }
    def('fees.heads', P, 'fees', function (d, me, sc) { return by(mine('feeHeads', sc), 'cls'); });
    def('fees.saveHead', P, 'fees', function (d, me, sc) {
      var h = d.id ? own('feeHeads', d.id, sc) : { schoolId: sc.id };
      h.name = need(d.name, 'Fee name', 80); h.cls = need(d.cls, 'Class', 10).toUpperCase(); h.amount = num(d.amount, 'Amount', 1, 1e7);
      return put('feeHeads', h);
    });
    def('fees.deleteHead', P, 'fees', function (d, me, sc) { own('feeHeads', d.id, sc); del('feeHeads', d.id); return {}; });
    def('fees.account', ['principal','parent'], 'fees', function (d, me, sc) { return account(student(d.studentId, me, sc), sc); });
    def('fees.dues', P, 'fees', function (d, me, sc) {
      return by(mine('students', sc).filter(function (s) { return s.active !== false; }), 'name').map(function (s) { var a = account(s, sc); return { id: s.id, admNo: s.admNo, name: s.name, cls: classKey(s), total: a.total, paid: a.paid, due: a.due }; });
    });
    def('fees.pay', P, 'fees', function (d, me, sc) {
      var s = student(d.studentId, me, sc), a = account(s, sc), amt = num(d.amount, 'Amount', 1, 1e7);
      if (amt > a.due) fail('Amount is more than the due fee (' + a.due + ').');
      sc.receiptNo = (sc.receiptNo || 0) + 1; put('schools', sc);
      var p = put('feePayments', { schoolId: sc.id, studentId: s.id, receiptNo: sc.receiptNo, date: date(d.date), amount: amt, mode: str(d.mode, 30), note: str(d.note), by: me.name });
      log(me, 'Fee receipt ' + p.receiptNo + ' amount ' + amt); return p;
    });

    /* ---------- exams ---------- */
    function teachesClass(me, cls) { return (me.classes || []).some(function (c) { return c.split('-')[0] === cls; }); }
    def('exams.list', ANY, 'exams', function (d, me, sc) {
      var list = mine('exams', sc);
      if (me.role === 'teacher') list = list.filter(function (e) { return teachesClass(me, e.cls); });
      if (me.role === 'parent') { var cl = myStudents(me).map(function (s) { return s.cls; }); list = list.filter(function (e) { return e.published && cl.indexOf(e.cls) >= 0; }); }
      return list.slice().reverse();
    });
    def('exams.save', P, 'exams', function (d, me, sc) {
      var e = d.id ? own('exams', d.id, sc) : { schoolId: sc.id };
      e.name = need(d.name, 'Exam name', 80); e.cls = need(d.cls, 'Class', 10).toUpperCase(); e.published = !!d.published;
      var seen = {};
      e.subjects = str(d.subjects, 1000).split(/\n|,/).filter(function (x) { return x.trim(); }).map(function (line) {
        var p = line.split(':'), n = need(p[0], 'Subject', 40); if (seen[n]) fail('Subject "' + n + '" is written twice.'); seen[n] = 1;
        var max = num(p[1] === undefined ? 100 : p[1], 'Full marks', 1, 1000);
        return { name: n, max: max, pass: num(p[2] === undefined ? Math.ceil(max * 0.33) : p[2], 'Pass marks', 0, max) };
      });
      if (!e.subjects.length) fail('Add at least one subject.');
      return put('exams', e);
    });
    def('exams.delete', P, 'exams', function (d, me, sc) { var e = own('exams', d.id, sc); mine('marks', sc).filter(function (m) { return m.examId === e.id; }).forEach(function (m) { del('marks', m.id); }); del('exams', e.id); return {}; });
    function marksOf(sc, examId, sid) { return mine('marks', sc).filter(function (m) { return m.examId === examId && m.studentId === sid; })[0]; }
    function examStudents(me, sc, e) { return inClass(sc, e.cls).filter(function (s) { return me.role !== 'teacher' || (me.classes || []).indexOf(classKey(s)) >= 0; }); }
    def('marks.get', PT, 'exams', function (d, me, sc) {
      var e = own('exams', d.examId, sc), studs = examStudents(me, sc, e), scores = {};
      studs.forEach(function (s) { var m = marksOf(sc, e.id, s.id); if (m) scores[s.id] = m.scores; });
      return { exam: e, students: studs, scores: scores };
    });
    def('marks.save', PT, 'exams', function (d, me, sc) {
      var e = own('exams', d.examId, sc); if (me.role === 'teacher' && e.published) fail('Result is published. Ask the office to change marks.');
      var rows = examStudents(me, sc, e).filter(function (s) { return (d.scores || {})[s.id]; }).map(function (s) {
        var out = {}; e.subjects.forEach(function (sub) { var v = d.scores[s.id][sub.name]; if (v !== '' && v != null) out[sub.name] = num(v, sub.name + ' of ' + s.name, 0, sub.max); });
        return { s: s, scores: out };
      }); /* every row is checked before anything is saved */
      rows.forEach(function (r) { var m = marksOf(sc, e.id, r.s.id) || { schoolId: sc.id, examId: e.id, studentId: r.s.id }; m.scores = r.scores; put('marks', m); });
      log(me, 'Marks saved for ' + e.name); return {};
    });
    def('marks.result', ANY, 'exams', function (d, me, sc) {
      var e = own('exams', d.examId, sc), s = student(d.studentId, me, sc);
      if (s.cls !== e.cls) fail('This exam is for another class.');
      if (me.role === 'parent' && !e.published) fail('Result is not published yet.');
      var m = marksOf(sc, e.id, s.id), total = 0, max = 0, passed = true, complete = true;
      var rows = e.subjects.map(function (sub) {
        var v = m ? m.scores[sub.name] : undefined; max += sub.max;
        if (v === undefined) complete = false; else { total += v; if (v < sub.pass) passed = false; }
        return { name: sub.name, max: sub.max, pass: sub.pass, got: v === undefined ? '-' : v };
      });
      var pc = max ? Math.round(total * 1000 / max) / 10 : 0;
      var grade = pc >= 90 ? 'A+' : pc >= 80 ? 'A' : pc >= 70 ? 'B+' : pc >= 60 ? 'B' : pc >= 45 ? 'C' : pc >= 33 ? 'D' : 'E';
      return { exam: e, student: s, rows: rows, total: total, max: max, percent: pc, grade: complete ? (passed ? grade : 'E') : '-', result: !complete ? 'Incomplete' : passed ? 'PASS' : 'FAIL' };
    });

    /* ---------- timetable and notices ---------- */
    function ttRec(sc, cls, sec) { return mine('timetable', sc).filter(function (t) { return t.cls === cls && t.section === sec; })[0]; }
    def('timetable.get', ANY, 'timetable', function (d, me, sc) {
      var cls = need(d.cls, 'Class').toUpperCase(), sec = need(d.section, 'Section').toUpperCase();
      if (me.role === 'parent' && !myStudents(me).some(function (s) { return s.cls === cls && s.section === sec; })) fail('Not allowed.');
      var r = ttRec(sc, cls, sec); return { grid: r ? r.grid : {} };
    });
    def('timetable.save', P, 'timetable', function (d, me, sc) {
      var cls = need(d.cls, 'Class').toUpperCase(), sec = need(d.section, 'Section').toUpperCase();
      var r = ttRec(sc, cls, sec) || { schoolId: sc.id, cls: cls, section: sec }; r.grid = {};
      Object.keys(d.grid || {}).slice(0, 100).forEach(function (k) { r.grid[str(k, 10)] = str(d.grid[k], 40); });
      put('timetable', r); return {};
    });
    function noticesFor(me, sc) {
      return all('notices').filter(function (n) {
        if (!n.schoolId) return me.role === 'principal';
        if (n.schoolId !== sc.id || !sc.features.notices) return false;
        return me.role === 'principal' || n.audience === 'all' || n.audience === me.role;
      }).map(function (n) { return { id: n.id, title: n.title, body: n.body, date: n.date, audience: n.audience, fromProvider: !n.schoolId }; }).reverse();
    }
    def('notices.list', ANY, 'notices', function (d, me, sc) { return noticesFor(me, sc); });
    def('notices.save', P, 'notices', function (d, me, sc) {
      return put('notices', { schoolId: sc.id, title: need(d.title, 'Title', 120), body: need(d.body, 'Message', 2000), audience: ['all','teacher','parent'].indexOf(d.audience) >= 0 ? d.audience : 'all', date: today() });
    });
    def('notices.delete', P, 'notices', function (d, me, sc) { own('notices', d.id, sc); del('notices', d.id); return {}; });

    function handle(action, data, token) {
      data = data || {};
      if (action === 'info') return info();
      if (action === 'setupDev') return setupDev(data);
      if (action === 'login') return login(data);
      if (action === 'verifyOtp') return verifyOtp(data);
      var a = A.hasOwnProperty(action) ? A[action] : null; if (!a) fail('Unknown action.');
      var ses = token ? get('sessions', sha256(token)) : null;
      var me = ses && !ses.kind && ses.expires > env.now() ? get('users', ses.userId) : null;
      if (!me || me.active === false) fail('SESSION: Please log in again.');
      if (a.roles.indexOf(me.role) < 0) fail('You do not have permission for this.');
      var sc = null;
      if (me.schoolId) {
        sc = get('schools', me.schoolId); var p = licenseProblem(sc); if (p) fail('SESSION: ' + p);
        if ((me.role === 'teacher' && !sc.features.teachers) || (me.role === 'parent' && !sc.features.parents)) fail('SESSION: This login is switched off.');
        if (a.feature && !sc.features[a.feature]) fail(FEATURES[a.feature] + ' is not switched on for this school.');
      }
      return a.fn(data, me, sc, token);
    }
    return { handle: handle };
  }
  return { create: create, TABLES: TABLES, FEATURES: FEATURES, sha256: sha256 };
})();
if (typeof module !== 'undefined') module.exports = SchoolCore;
