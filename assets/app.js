'use strict';

var MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
var MON = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
var DAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
var CHIPS = ['work','leave','half day','absent','holiday'];
var CHECKOUT_MIN = 17 * 60;   /* auto check-out 5:00 pm */
var HOLIDAY_OT_START = '08:00';

var DB = {};
var view = { y: 0, m: 0, mode: 'today' };
var editDay = 0;
var editAtt = '';
var editOts = [];

function $(id) { return document.getElementById(id); }
function pad(n) { return (n < 10 ? '0' : '') + n; }
function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/* ---------- storage ---------- */
function loadDB() {
  var raw = '';
  try { if (window.AndroidBridge && AndroidBridge.loadData) raw = AndroidBridge.loadData(); } catch (e) { raw = ''; }
  if (!raw) { try { raw = localStorage.getItem('attendance_data') || ''; } catch (e) { raw = ''; } }
  try { DB = raw ? JSON.parse(raw) : {}; } catch (e) { DB = {}; }
  if (!DB || typeof DB !== 'object') DB = {};
  migrate();
}
function saveDB() {
  var raw = JSON.stringify(DB);
  try { if (window.AndroidBridge && AndroidBridge.saveData) AndroidBridge.saveData(raw); } catch (e) {}
  try { localStorage.setItem('attendance_data', raw); } catch (e) {}
}

/* ---------- dates ---------- */
function mKey(y, m) { return y + '-' + pad(m + 1); }
function daysInMonth(y, m) {
  var d = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m];
  if (m === 1 && ((y % 4 === 0 && y % 100 !== 0) || y % 400 === 0)) d = 29;
  return d;
}
function weekdayName(y, m, d) { return DAYS[new Date(y, m, d).getDay()]; }
function isSunday(y, m, d) { return new Date(y, m, d).getDay() === 0; }
function dateLabel(y, m, d) { return d + '-' + MON[m] + '-' + String(y).slice(2); }
function nowHM() { var n = new Date(); return pad(n.getHours()) + ':' + pad(n.getMinutes()); }
function nowMin() { var n = new Date(); return n.getHours() * 60 + n.getMinutes(); }

/* ---------- records ---------- */
function dayStore(y, m, create) {
  var k = mKey(y, m);
  if (!DB[k]) { if (!create) return null; DB[k] = { days: {} }; }
  if (!DB[k].days) { if (!create) return null; DB[k].days = {}; }
  return DB[k].days;
}
function getDay(y, m, d) {
  var s = dayStore(y, m, false);
  return (s && s[d]) || null;
}
function setDay(y, m, d, obj) {
  var s = dayStore(y, m, true);
  if (obj) s[d] = obj; else delete s[d];
  saveDB();
}
function patchDay(y, m, d, patch) {
  var cur = getDay(y, m, d) || {};
  for (var k in patch) if (Object.prototype.hasOwnProperty.call(patch, k)) cur[k] = patch[k];
  setDay(y, m, d, cur);
  return cur;
}


/* ---------- holidays (gazetted 2027 list) ---------- */
var BUILTIN = {
  '2027-01-15': 'Tamil Thai Pongal Day',
  '2027-01-22': 'Duruthu Full Moon Poya Day',
  '2027-02-04': 'Independence Day',
  '2027-02-20': 'Navam Full Moon Poya Day',
  '2027-03-06': 'Mahasivarathri Day',
  '2027-03-10': 'Eid-Ul-Fitr',
  '2027-03-22': 'Medin Full Moon Poya Day',
  '2027-03-26': 'Good Friday',
  '2027-04-13': 'Day prior to Sinhala & Tamil New Year',
  '2027-04-14': 'Sinhala & Tamil New Year Day',
  '2027-04-20': 'Bak Full Moon Poya Day',
  '2027-05-01': 'May Day',
  '2027-05-17': 'Eid-Ul-Allha (Hadji Festival Day)',
  '2027-05-19': 'Vesak Full Moon Poya Day',
  '2027-05-20': 'Day following Vesak Full Moon Poya Day',
  '2027-06-18': 'Poson Full Moon Poya Day',
  '2027-07-18': 'Esala Full Moon Poya Day',
  '2027-08-15': "Milad-Un-Nabi (Holy Prophet's Birthday)",
  '2027-08-16': 'Nikini Full Moon Poya Day',
  '2027-09-15': 'Binara Full Moon Poya Day',
  '2027-10-15': 'Vap Full Moon Poya Day',
  '2027-10-28': 'Deepawali Festival Day',
  '2027-11-13': 'Ill Full Moon Poya Day',
  '2027-12-13': 'Unduwap Full Moon Poya Day',
  '2027-12-25': 'Christmas Day'
};
function dateKey(y, m, d) { return y + '-' + pad(m + 1) + '-' + pad(d); }
function holidayName(y, m, d) {
  var k = dateKey(y, m, d);
  if (DB._hOff && DB._hOff[k]) return '';
  if (DB._h && DB._h[k]) return DB._h[k];
  if (BUILTIN[k]) return BUILTIN[k];
  return '';
}
function isOffDay(y, m, d) { return isSunday(y, m, d) || !!holidayName(y, m, d); }
function autoReason(y, m, d) {
  var hn = holidayName(y, m, d);
  if (hn) return hn;
  if (isSunday(y, m, d)) return 'Sunday';
  return '';
}
/* what a day shows: his own entry wins, otherwise the holiday / Sunday default */
function effDay(y, m, d) {
  var r = getDay(y, m, d) || {};
  var att = r.att || (isOffDay(y, m, d) ? 'leave' : '');
  var late = att === 'work' && !!r.in && hhmm(r.in) > 540;   /* after 9:00 AM */
  var reason = r.reason || (att === 'leave' ? autoReason(y, m, d) : (late ? 'late' : ''));
  return { r: r, att: att, reason: reason, red: att === 'leave', late: late };
}

/* auto check-out at 5:00 pm, applied to any day that has a check-in */
function normalizeAll() {
  var changed = false;
  var t = new Date();
  for (var key in DB) {
    if (!DB[key] || !DB[key].days) continue;
    var parts = key.split('-');
    var y = parseInt(parts[0], 10), m = parseInt(parts[1], 10) - 1;
    for (var d in DB[key].days) {
      var r = DB[key].days[d];
      if (!r || !r.in || r.out) continue;
      var day = parseInt(d, 10);
      var isPast = (y < t.getFullYear()) ||
        (y === t.getFullYear() && m < t.getMonth()) ||
        (y === t.getFullYear() && m === t.getMonth() && day < t.getDate());
      if (isPast || (y === t.getFullYear() && m === t.getMonth() && day === t.getDate() && nowMin() >= CHECKOUT_MIN)) {
        r.out = '17:00'; changed = true;
      }
    }
  }
  if (changed) saveDB();
}

/* ---------- formatting ---------- */
function fmt12(t) {
  if (!t) return '';
  var p = String(t).split(':');
  var h = parseInt(p[0], 10), mi = p[1] || '00';
  if (isNaN(h)) return '';
  var ap = h >= 12 ? 'PM' : 'AM';
  var hh = h % 12; if (hh === 0) hh = 12;
  return hh + '.' + mi + ap;
}
function fmtClock(t) {
  if (!t) return '';
  var p = String(t).split(':');
  var h = parseInt(p[0], 10), mi = p[1] || '00';
  if (isNaN(h)) return '';
  var ap = h >= 12 ? 'PM' : 'AM';
  var hh = h % 12; if (hh === 0) hh = 12;
  return hh + ':' + mi + ' ' + ap;
}
function hhmm(t) { var p = String(t).split(':'); return parseInt(p[0], 10) * 60 + parseInt(p[1] || '0', 10); }
/* morning bucket: before 8:30 AM · evening bucket: 5:00 PM to midnight */
function bucketOf(t) {
  if (!t) return '';
  var m = hhmm(t);
  if (m < 510) return 'Morning';
  if (m >= 1020) return 'Evening';
  return 'Day';
}
function otEntries(r) { return (r && r.ots && r.ots.length) ? r.ots : []; }
function otText(r) {
  var a = otEntries(r), out = [];
  for (var i = 0; i < a.length; i++) {
    if (a[i].start && a[i].end) out.push(fmt12(a[i].start) + '-' + fmt12(a[i].end));
    else if (a[i].text) out.push(a[i].text);
  }
  return out.join(', ');
}
function otReasons(r) {
  var a = otEntries(r), out = [];
  for (var i = 0; i < a.length; i++) if (a[i].reason) out.push(a[i].reason);
  return out.join(', ');
}
function runningOt(r) {
  var a = otEntries(r);
  for (var i = 0; i < a.length; i++) if (a[i].start && !a[i].end) return a[i];
  return null;
}
/* old single-range records become a list of overtime entries */
function migrate() {
  var changed = false;
  for (var k in DB) {
    if (!DB[k] || !DB[k].days) continue;
    for (var d in DB[k].days) {
      var r = DB[k].days[d];
      if (!r) continue;
      if (!r.ots && (r.otStart || r.otText)) {
        r.ots = [{ start: r.otStart || '', end: r.otEnd || '', reason: r.otReason || '', text: r.otText || '' }];
        delete r.otStart; delete r.otEnd; delete r.otReason; delete r.otText;
        changed = true;
      }
      if (r.ots) for (var i = 0; i < r.ots.length; i++) {
        var b = bucketOf(r.ots[i].start);
        if (r.ots[i].bucket !== b) { r.ots[i].bucket = b; changed = true; }
      }
    }
  }
  if (changed) saveDB();
}
function parseRange(v) {
  var m = /^(\d{1,2})[.:](\d{2})\s*(am|pm)?\s*-\s*(\d{1,2})[.:](\d{2})\s*(am|pm)?$/i.exec(String(v).trim());
  if (!m) return null;
  function to24(h, mi, ap) {
    h = parseInt(h, 10);
    if (ap) { ap = ap.toLowerCase(); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; }
    return pad(h) + ':' + mi;
  }
  return { start: to24(m[1], m[2], m[3]), end: to24(m[4], m[5], m[6]) };
}

/* ---------- render: today ---------- */
function renderToday() {
  var t = new Date();
  var y = t.getFullYear(), m = t.getMonth(), d = t.getDate();
  var r = getDay(y, m, d) || {};
  var sun = isSunday(y, m, d);
  var hname = holidayName(y, m, d);
  var eff = effDay(y, m, d);
  var isLeave = eff.att === 'leave';
  var checkedIn = !!r.in;
  var checkedOut = !!r.out;
  var past5 = nowMin() >= CHECKOUT_MIN;

  var html = '<div class="card">';
  html += '<div class="todayDate">' + d + ' ' + MONTHS[m] + ' ' + y + '</div>';
  html += '<div class="todayWeek">' + weekdayName(y, m, d) + (sun ? '  ·  weekend' : '') + '</div>';

  if (isLeave) {
    html += '<div class="status">' + (hname ? 'Holiday' : 'Sunday') + ' <span class="pill red">leave</span><span class="sub">' +
      (hname ? esc(hname) + ' - marked as leave.' : 'Weekly holiday - marked as leave.') +
      ' Overtime can start from 8:00 AM.</span></div>';
  } else if (checkedIn) {
    var lateIn = hhmm(r.in) > 540;
    html += '<div class="status">Checked in ' + fmtClock(r.in) + ' ' +
      (lateIn ? '<span class="pill amber">late</span>' : '<span class="pill green">on time</span>') +
      '<span class="sub">' +
      (checkedOut ? 'Checked out ' + fmtClock(r.out) + ' (auto at 5:00 PM)' : 'Auto check-out at 5:00 PM, no need to tap') +
      '</span></div>';
  } else {
    html += '<div class="status">Not checked in yet<span class="sub">Tap below for today\'s attendance</span></div>';
  }

  if (!isLeave && !checkedIn) {
    html += '<button class="bigbtn" id="btnCheckIn">Check in now</button>';
  }
  if (!isLeave && checkedIn && !checkedOut) {
    html += '<button class="bigbtn grey" id="btnChecked">Checked in ' + fmtClock(r.in) + '</button>';
  }

  /* overtime box */
  var run = runningOt(r);
  var done = otEntries(r).filter(function (e) { return e.start && e.end; });
  var morningOk = nowMin() < 510;            /* before 8:30 AM */
  var canStart = isLeave || morningOk || past5;
  if (isLeave || past5 || morningOk || run || done.length) {
    html += '<div class="otbox"><h4>Overtime</h4>';
    if (run) {
      html += '<div class="status">' + (run.bucket || '') + ' overtime since ' + fmtClock(run.start) +
        '<span class="sub">' + esc(run.reason || '') + ' &middot; running</span></div>';
      html += '<button class="bigbtn ot" id="btnOtEnd">Overtime check-out</button>';
    } else if (canStart) {
      html += '<button class="bigbtn ot" id="btnOtStart">' + (morningOk && !isLeave ? 'Morning overtime check-in' : 'Overtime check-in') + '</button>';
      html += '<div class="hint">A reason is needed: parcel collection, parcel delivery or other office work.</div>';
    } else {
      html += '<div class="status" style="font-weight:400;color:#6b7a72">Overtime opens after 5:00 PM, or before 8:30 AM</div>';
    }
    for (var oi = 0; oi < done.length; oi++) {
      html += '<div class="otline"><span class="pill">' + esc(done[oi].bucket || '') + '</span> ' +
        fmt12(done[oi].start) + '-' + fmt12(done[oi].end) +
        ' <span class="otsub">' + esc(done[oi].reason || '') + '</span></div>';
    }
    html += '</div>';
  }

  html += '<div class="linkrow">';
  if (!hname) html += '<button class="link" id="btnHoliday">Mark today as holiday</button>';
  else html += '<button class="link" id="btnUnHoliday">Remove holiday mark</button>';
  html += '<button class="link" id="btnEditToday">Edit today</button>';
  html += '</div></div>';

  /* list of this month's days, today first */
  html += '<div class="row head"><div class="c nu">Nu</div><div class="c day">Day</div><div class="c week">Week</div><div class="c val">Attendance</div><div class="c reason">Over Time</div></div>';
  var list = '';
  var work = 0, leave = 0, otDays = 0;
  for (var dd = d; dd >= 1; dd--) {
    var rr = getDay(y, m, dd) || {};
    var e2 = effDay(y, m, dd);
    var val = e2.att;
    var ot = otText(rr);
    if (val === 'leave') leave++; else if (val) work++;
    if (ot) otDays++;
    var cls = 'val' + (val === 'work' ? ' work' : (val === 'leave' ? ' leave' : ''));
    list += '<div class="row' + (val === 'leave' ? ' red' : '') + (dd === d ? ' today' : '') + '" data-day="' + dd + '">' +
      '<div class="c nu">' + dd + '</div>' +
      '<div class="c day">' + dateLabel(y, m, dd) + '</div>' +
      '<div class="c week">' + weekdayName(y, m, dd) + '</div>' +
      '<div class="c ' + cls + '">' + esc(val) + (rr.in ? ' ' + fmtClock(rr.in) : '') + '</div>' +
      '<div class="c reason">' + esc(ot) + '</div></div>';
  }
  $('rows').innerHTML = html + list;
  $('summary').textContent = MONTHS[m] + ':  work ' + work + '   ·   leave ' + leave + '   ·   overtime ' + otDays + ' days';

  var bind = function (id, fn) { var el = $(id); if (el) el.addEventListener('click', fn); };
  bind('btnCheckIn', function () { checkIn(); });
  bind('btnOtStart', function () { openOtModal(); });
  bind('btnOtEnd', function () { otEnd(); });
  bind('btnOtEdit', function () { openEditor(d); });
  bind('btnHoliday', function () { markHoliday(true); });
  bind('btnUnHoliday', function () { markHoliday(false); });
  bind('btnEditToday', function () { openEditor(d); });
  var rows = $('rows').querySelectorAll('.row[data-day]');
  for (var i = 0; i < rows.length; i++) {
    rows[i].addEventListener('click', function () { openEditor(parseInt(this.getAttribute('data-day'), 10)); });
  }
}

/* ---------- render: month sheets ---------- */
function renderSheet() {
  $('monthLabel').textContent = MONTHS[view.m] + ' ' + view.y;
  $('valHead').textContent = view.mode === 'work' ? 'Attendance' : 'Over Time';
  var n = daysInMonth(view.y, view.m);
  var html = '', work = 0, leave = 0, otDays = 0;
  for (var d = 1; d <= n; d++) {
    var r = getDay(view.y, view.m, d) || {};
    var e = effDay(view.y, view.m, d);
    var val = view.mode === 'work' ? e.att : otText(r);
    var reason = view.mode === 'work' ? e.reason : otReasons(r);
    if (view.mode === 'work') { if (val === 'leave') leave++; else if (val) work++; }
    else if (val) otDays++;
    var red = view.mode === 'work' ? (val === 'leave') : isSunday(view.y, view.m, d);
    var cls = 'val' + (val === 'work' ? ' work' : (val === 'leave' ? ' leave' : ''));
    html += '<div class="row' + (red ? ' red' : '') + '" data-day="' + d + '">' +
      '<div class="c nu">' + d + '</div>' +
      '<div class="c day">' + dateLabel(view.y, view.m, d) + '</div>' +
      '<div class="c week">' + weekdayName(view.y, view.m, d) + '</div>' +
      '<div class="c ' + cls + '">' + esc(val) + '</div>' +
      '<div class="c reason">' + esc(reason) + '</div></div>';
  }
  $('rows').innerHTML = html;
  var rows = $('rows').querySelectorAll('.row[data-day]');
  for (var i = 0; i < rows.length; i++) {
    rows[i].addEventListener('click', function () { openEditor(parseInt(this.getAttribute('data-day'), 10)); });
  }
  if (view.mode === 'work') $('summary').textContent = MONTHS[view.m] + ' ' + view.y + ':  work ' + work + '   ·   leave ' + leave + ' of ' + n + ' days';
  else $('summary').textContent = MONTHS[view.m] + ' ' + view.y + ':  overtime ' + otDays + ' days';
}


/* ---------- render: holidays ---------- */
function renderHolidays() {
  $('monthLabel').textContent = view.y + ' holidays';
  var card = '<div class="card"><div class="todayDate">Public holidays ' + view.y + '</div>' +
    '<div class="todayWeek">Sri Lankan gazetted list, plus any day you add. Every holiday and every Sunday counts as leave. Tap a day to switch it off or back on.</div>' +
    '<label>Add your own holiday</label>' +
    '<input type="date" id="newHolDate">' +
    '<input type="text" id="newHolName" placeholder="Holiday name (goes in the Reason column)" style="margin-top:8px">' +
    '<button class="bigbtn" id="addHol">Add holiday</button></div>';
  var list = '';
  var count = 0;
  for (var m = 0; m < 12; m++) {
    var n = daysInMonth(view.y, m);
    for (var d = 1; d <= n; d++) {
      var k = dateKey(view.y, m, d);
      var name = (DB._h && DB._h[k]) ? DB._h[k] : BUILTIN[k];
      if (!name) continue;
      var off = !!(DB._hOff && DB._hOff[k]);
      if (!off) count++;
      list += '<div class="row hol' + (off ? ' off' : '') + '" data-key="' + k + '">' +
        '<div class="c nu">' + d + '</div>' +
        '<div class="c day">' + dateLabel(view.y, m, d) + '</div>' +
        '<div class="c week">' + weekdayName(view.y, m, d) + '</div>' +
        '<div class="c val" style="grid-column: span 2">' + esc(name) + (off ? ' <span class="pill">removed</span>' : '') + '</div>' +
        '</div>';
    }
  }
  $('rows').innerHTML = card + list;
  $('summary').textContent = view.y + ':  ' + count + ' holidays counted as leave, plus every Sunday';

  var rows = $('rows').querySelectorAll('.row.hol');
  for (var i = 0; i < rows.length; i++) {
    rows[i].addEventListener('click', function () {
      var k = this.getAttribute('data-key');
      var custom = !!(DB._h && DB._h[k]);
      var off = !!(DB._hOff && DB._hOff[k]);
      if (off) {
        if (DB._hOff) delete DB._hOff[k];
      } else if (custom) {
        delete DB._h[k];
        if (!DB._hOff) DB._hOff = {};
        DB._hOff[k] = true;
      } else {
        if (!DB._hOff) DB._hOff = {};
        DB._hOff[k] = true;
      }
      saveDB();
      render();
    });
  }
  var addBtn = $('addHol');
  if (addBtn) addBtn.addEventListener('click', function () {
    var dv = ($('newHolDate').value || '').trim();
    var nm = ($('newHolName').value || '').trim();
    if (!dv) { toast('Pick a date first'); return; }
    if (!nm) nm = 'Holiday';
    var parts = dv.split('-');
    var k = dateKey(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
    if (!DB._h) DB._h = {};
    DB._h[k] = nm;
    if (DB._hOff) delete DB._hOff[k];
    saveDB();
    toast('Added ' + k + ' - ' + nm);
    render();
  });
}

function render() {
  var tabs = document.querySelectorAll('.tab');
  for (var t = 0; t < tabs.length; t++) tabs[t].className = 'tab' + (tabs[t].getAttribute('data-mode') === view.mode ? ' active' : '');
  var today = new Date();
  if (view.mode === 'today') {
    $('monthbar').className = 'monthbar hidden';
    $('colHead').style.display = 'none';
    view.y = today.getFullYear(); view.m = today.getMonth();
    renderToday();
  } else if (view.mode === 'holidays') {
    $('monthbar').className = 'monthbar';
    $('colHead').style.display = 'none';
    renderHolidays();
  } else {
    $('monthbar').className = 'monthbar';
    $('colHead').style.display = 'grid';
    renderSheet();
  }
}

/* ---------- quick actions ---------- */
function today() { var t = new Date(); return { y: t.getFullYear(), m: t.getMonth(), d: t.getDate() }; }
function checkIn() {
  var t = today();
  patchDay(t.y, t.m, t.d, { in: nowHM(), holiday: false, att: 'work' });
  toast('Checked in at ' + fmtClock(nowHM()));
  render();
}
function otStart(reason) {
  var t = today();
  var r = getDay(t.y, t.m, t.d) || {};
  var start = r.holiday ? HOLIDAY_OT_START : nowHM();
  var entries = otEntries(r).slice();
  entries.push({ start: start, end: '', reason: reason || '', bucket: bucketOf(start) });
  patchDay(t.y, t.m, t.d, { ots: entries });
  toast('Overtime started at ' + fmtClock(start));
  render();
}
function otEnd() {
  var t = today();
  var r = getDay(t.y, t.m, t.d) || {};
  var entries = otEntries(r).slice();
  var closed = false;
  for (var i = entries.length - 1; i >= 0; i--) {
    if (entries[i].start && !entries[i].end) { entries[i].end = nowHM(); closed = true; break; }
  }
  if (!closed) { toast('No overtime is running'); return; }
  patchDay(t.y, t.m, t.d, { ots: entries });
  toast('Overtime ended at ' + fmtClock(nowHM()));
  render();
}
function markHoliday(on) {
  var t = today();
  var k = dateKey(t.y, t.m, t.d);
  if (on) {
    if (!DB._h) DB._h = {};
    DB._h[k] = 'Holiday';
    if (DB._hOff) delete DB._hOff[k];
  } else {
    if (DB._h && DB._h[k]) delete DB._h[k];
    if (!DB._hOff) DB._hOff = {};
    DB._hOff[k] = true;
  }
  saveDB();
  patchDay(t.y, t.m, t.d, { holiday: false, att: '', reason: '', in: '', out: '' });
  render();
}



function renderOtList() {
  var box = $('otList');
  if (!box) return;
  var html = '';
  for (var i = 0; i < editOts.length; i++) {
    var e = editOts[i];
    html += '<div class="otrow" data-i="' + i + '">' +
      '<input type="time" class="ots" value="' + (e.start || '') + '">' +
      '<span class="otdash">to</span>' +
      '<input type="time" class="ote" value="' + (e.end || '') + '">' +
      '<button class="otdel" type="button" data-i="' + i + '">&#10005;</button>' +
      '<input type="text" class="otr" placeholder="reason (parcel collection, parcel delivery, other office work)" value="' + esc(e.reason || '') + '">' +
      '</div>';
  }
  box.innerHTML = html;
  var dels = box.querySelectorAll('.otdel');
  for (var k = 0; k < dels.length; k++) {
    dels[k].addEventListener('click', function () {
      editOts.splice(parseInt(this.getAttribute('data-i'), 10), 1);
      renderOtList();
    });
  }
}
function collectOtList() {
  var box = $('otList');
  if (!box) return [];
  var rows = box.querySelectorAll('.otrow');
  var out = [];
  for (var i = 0; i < rows.length; i++) {
    var s = rows[i].querySelector('.ots').value;
    var e = rows[i].querySelector('.ote').value;
    var rr = rows[i].querySelector('.otr').value.trim();
    if (!s && !e && !rr) continue;
    out.push({ start: s, end: e, reason: rr, bucket: bucketOf(s) });
  }
  return out;
}

/* ---------- overtime reason modal ---------- */
var OT_REASONS = ['parcel collection', 'parcel delivery', 'other office work'];
function openOtModal() {
  $('otReason').value = '';
  var chips = $('otChips').querySelectorAll('.chip');
  for (var i = 0; i < chips.length; i++) chips[i].className = 'chip';
  $('otOverlay').className = 'overlay open';
}
function closeOtModal() { $('otOverlay').className = 'overlay'; }
function confirmOt() {
  var v = ($('otReason').value || '').trim();
  if (!v) { toast('A reason is needed for overtime'); return; }
  closeOtModal();
  otStart(v);
}

/* ---------- editor ---------- */
function openEditor(d) {
  editDay = d;
  var y = view.y, m = view.m;
  if (view.mode === 'today') { var t = today(); y = t.y; m = t.m; d = t.d; editDay = t.d; }
  var r = getDay(y, m, d) || {};
  var att = r.holiday ? 'holiday' : (r.att || '');
  editAtt = att;
  $('editTitle').textContent = 'Day ' + d + '  ·  ' + dateLabel(y, m, d) + '  ·  ' + weekdayName(y, m, d);
  var body = '<label>Attendance</label><div class="chips">';
  for (var i = 0; i < CHIPS.length; i++) {
    body += '<button class="chip' + (att === CHIPS[i] ? ' on' : '') + '" data-chip="' + CHIPS[i] + '">' + CHIPS[i] + '</button>';
  }
  body += '</div>';
  body += '<div class="timeRow"><input type="time" id="inTime" value="' + (r.in || '') + '"><span>check-in</span><input type="time" id="outTime" value="' + (r.out || '') + '"><span>out</span></div>';
  body += '<div class="hint">Check-out fills itself at <b>5:00 PM</b>. Leave the times empty if you only want the word.</div>';
  body += '<label>Reason</label><input type="text" id="reasonInput" value="' + esc(r.reason || '') + '" placeholder="Reason (optional)">';
  body += '<label>Overtime</label><div id="otList"></div>';
  body += '<button class="chip" id="addOtEntry" type="button">+ Add overtime entry</button>';
  body += '<div class="hint">Morning entries (before 8:30 AM) and evening entries (after 5:00 PM) are counted separately. A reason is required.</div>';
  $('editBody').innerHTML = body;

  var chips = $('editBody').querySelectorAll('.chip');
  for (var c = 0; c < chips.length; c++) {
    chips[c].addEventListener('click', function () {
      editAtt = this.getAttribute('data-chip');
      var all = $('editBody').querySelectorAll('.chip');
      for (var k = 0; k < all.length; k++) all[k].className = 'chip' + (all[k] === this ? ' on' : '');
    });
  }
  editOts = JSON.parse(JSON.stringify(otEntries(r)));
  renderOtList();
  $('addOtEntry').addEventListener('click', function () {
    editOts.push({ start: '', end: '', reason: '', bucket: '' });
    renderOtList();
  });
  $('overlay').className = 'overlay open';
}

function closeEditor() { $('overlay').className = 'overlay'; }

function saveEditor() {
  var y = view.y, m = view.m, d = editDay;
  if (view.mode === 'today') { var t = today(); y = t.y; m = t.m; d = t.d; }
  var att = editAtt;
  var holiday = att === 'holiday';
  if (holiday) {
    att = 'leave';
    var hk = dateKey(y, m, d);
    if (!DB._h) DB._h = {};
    DB._h[hk] = 'Holiday';
    if (DB._hOff) delete DB._hOff[hk];
    saveDB();
  }
  var reason = $('reasonInput').value.trim();
  var inT = $('inTime').value, outT = $('outTime').value;
  var ots = collectOtList();
  var empty = !att && !reason && !inT && !outT && !ots.length;
  if (empty) setDay(y, m, d, null);
  else setDay(y, m, d, {
    att: att, reason: reason, in: holiday ? '' : inT, out: holiday ? '' : outT, holiday: holiday,
    ots: ots
  });
  closeEditor();
  normalizeAll();
  render();
}

function clearDay() {
  var y = view.y, m = view.m, d = editDay;
  if (view.mode === 'today') { var t = today(); y = t.y; m = t.m; d = t.d; }
  setDay(y, m, d, null);
  closeEditor();
  render();
}

/* ---------- export ---------- */
function toast(msg) {
  var el = $('toast');
  el.textContent = msg;
  el.className = 'toast show';
  setTimeout(function () { el.className = 'toast'; }, 3400);
}

function buildWorkbook() {
  var n = daysInMonth(view.y, view.m);
  var rowsW = [], rowsO = [];
  for (var d = 1; d <= n; d++) {
    var r = getDay(view.y, view.m, d) || {};
    var sun = isSunday(view.y, view.m, d);
    var e = effDay(view.y, view.m, d);
    rowsW.push({ n: d, date: dateLabel(view.y, view.m, d), week: weekdayName(view.y, view.m, d), value: e.att, reason: e.reason, red: e.att === 'leave' });
    rowsO.push({ n: d, date: dateLabel(view.y, view.m, d), week: weekdayName(view.y, view.m, d), value: otText(r), reason: otReasons(r), red: sun });
  }
  return XLSXW.build([
    { name: 'Month working Sheet', title: 'Month working Sheet', valueHeader: 'Attendance', rows: rowsW },
    { name: 'Only Over Time', title: 'Only Over Time', valueHeader: 'Over Time', rows: rowsO }
  ]);
}

function exportXlsx() {
  var bytes = buildWorkbook();
  var fname = 'NatEx-Attendance-' + MON[view.m] + '-' + view.y + '.xlsx';
  var mime = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (window.AndroidBridge && AndroidBridge.saveFile) {
    var res = AndroidBridge.saveFile(XLSXW.base64(bytes), fname, mime);
    if (String(res).indexOf('ERR') === 0) toast('Could not save: ' + res);
    else toast('Saved to ' + res + ' - share sheet opened');
    return;
  }
  var blob = new Blob([bytes], { type: mime });
  var a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = fname;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  toast('Downloaded ' + fname);
}

/* ---------- wiring ---------- */
function shiftMonth(delta) {
  if (view.mode === 'holidays') { view.y += delta; render(); return; }
  var m = view.m + delta, y = view.y;
  if (m < 0) { m = 11; y--; }
  if (m > 11) { m = 0; y++; }
  view.m = m; view.y = y;
  render();
}

document.addEventListener('DOMContentLoaded', function () {
  loadDB();
  normalizeAll();
  var n = new Date();
  view.y = n.getFullYear();
  view.m = n.getMonth();
  $('prevM').addEventListener('click', function () { shiftMonth(-1); });
  $('nextM').addEventListener('click', function () { shiftMonth(1); });
  $('monthLabel').addEventListener('click', function () {
    var t = new Date(); view.y = t.getFullYear(); view.m = t.getMonth(); render();
  });
  var tabs = document.querySelectorAll('.tab');
  for (var i = 0; i < tabs.length; i++) {
    tabs[i].addEventListener('click', function () { view.mode = this.getAttribute('data-mode'); render(); });
  }
  $('exportBtn').addEventListener('click', exportXlsx);
  $('closeEdit').addEventListener('click', closeEditor);
  $('overlay').addEventListener('click', function (e) { if (e.target === this) closeEditor(); });
  $('saveRow').addEventListener('click', saveEditor);
  $('otClose').addEventListener('click', closeOtModal);
  $('otConfirm').addEventListener('click', confirmOt);
  $('otOverlay').addEventListener('click', function (e) { if (e.target === this) closeOtModal(); });
  var otc = $('otChips').querySelectorAll('.chip');
  for (var q = 0; q < otc.length; q++) {
    otc[q].addEventListener('click', function () {
      var all = $('otChips').querySelectorAll('.chip');
      for (var z = 0; z < all.length; z++) all[z].className = 'chip' + (all[z] === this ? ' on' : '');
      $('otReason').value = this.getAttribute('data-r');
    });
  }
  $('clearRow').addEventListener('click', clearDay);
  setInterval(function () { normalizeAll(); if (view.mode === 'today') render(); }, 60000);
  render();
});
