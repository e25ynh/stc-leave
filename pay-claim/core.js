/* core.js — calculation + printable form rendering (no DOM access). */
(function (G) {
  'use strict';
  var MONTHS = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
  var MON_S = ['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'];
  var DOW_S = ['อา.','จ.','อ.','พ.','พฤ.','ศ.','ส.'];
  var DOW_L = ['อาทิตย์','จันทร์','อังคาร','พุธ','พฤหัสบดี','ศุกร์','เสาร์'];
  var NOTES = ['', 'ลากิจ', 'ลาป่วย', 'ไปราชการ', 'วันหยุดราชการ'];
  var TYPE_NAME = { 'ท': 'ทฤษฎี', 'ป': 'ปฏิบัติ' };

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : 0; }

  /* ---------- dates (ISO yyyy-mm-dd, Gregorian; shown in พ.ศ.) ---------- */
  function parts(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m) return null;
    return { y: +m[1], m: +m[2], d: +m[3] };
  }
  function toDate(iso) { var p = parts(iso); return p ? new Date(Date.UTC(p.y, p.m - 1, p.d)) : null; }
  function fromDate(dt) { return dt.toISOString().slice(0, 10); }
  function addDays(iso, n) { var d = toDate(iso); d.setUTCDate(d.getUTCDate() + n); return fromDate(d); }
  function dow(iso) { return toDate(iso).getUTCDay(); }
  function thLong(iso) { var p = parts(iso); return p ? p.d + ' ' + MONTHS[p.m - 1] + ' ' + (p.y + 543) : ''; }
  function thShort(iso) { var p = parts(iso); return p ? p.d + ' ' + MON_S[p.m - 1] + ' ' + String(p.y + 543).slice(2) : ''; }
  function thParts(iso) { var p = parts(iso); return p ? { d: p.d, month: MONTHS[p.m - 1], year: p.y + 543 } : { d: '', month: '', year: '' }; }
  function daysOf(week) {
    var out = [], d = week.start, guard = 0;
    while (d <= week.end && guard++ < 14) { out.push(d); d = addDays(d, 1); }
    return out;
  }

  /* ---------- money ---------- */
  var DIG = ['ศูนย์','หนึ่ง','สอง','สาม','สี่','ห้า','หก','เจ็ด','แปด','เก้า'];
  var POS = ['','สิบ','ร้อย','พัน','หมื่น','แสน'];
  function readInt(n, hasHigher) { // n: non-negative integer as string
    n = n.replace(/^0+/, '');
    if (!n) return '';
    if (n.length > 6) {
      var hi = n.slice(0, n.length - 6), lo = n.slice(n.length - 6);
      return readInt(hi, hasHigher) + 'ล้าน' + readInt(lo, true);
    }
    var s = '', L = n.length;
    for (var i = 0; i < L; i++) {
      var dgt = +n[i], p = L - i - 1;
      if (dgt === 0) continue;
      if (p === 1 && dgt === 1) s += 'สิบ';
      else if (p === 1 && dgt === 2) s += 'ยี่สิบ';
      else if (p === 0 && dgt === 1 && (L > 1 || hasHigher)) s += 'เอ็ด';
      else s += DIG[dgt] + POS[p];
    }
    return s;
  }
  function bahtText(amount) {
    amount = Math.round(num(amount) * 100) / 100;
    if (amount === 0) return 'ศูนย์บาทถ้วน';
    var neg = amount < 0; amount = Math.abs(amount);
    var baht = Math.floor(amount), sat = Math.round((amount - baht) * 100);
    var s = '';
    if (baht > 0) s += readInt(String(baht)) + 'บาท';
    if (sat > 0) s += readInt(String(sat)) + 'สตางค์'; else s += 'ถ้วน';
    return (neg ? 'ลบ' : '') + s;
  }
  function fmt(n, dec) {
    n = num(n);
    var d = dec == null ? (Math.round(n) === n ? 0 : 2) : dec;
    return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function fmtBlank(n, dec) { return num(n) ? fmt(n, dec) : ''; }
  function splitMoney(n) { n = Math.round(num(n) * 100); return { baht: fmt(Math.floor(n / 100), 0), sat: n % 100 ? String(n % 100).padStart(2, '0') : '-' }; }

  /* ---------- lookups ---------- */
  function normKey(s) { return String(s || '').replace(/[\s.]/g, '').toLowerCase(); }
  function buildIndex(data) {
    var g = {}, s = {};
    (data.groups || []).forEach(function (x) { if (x && x.name) g[normKey(x.name)] = x; });
    (data.subjects || []).forEach(function (x) { if (x && x.code) s[normKey(x.code)] = x; });
    return { group: function (n) { return g[normKey(n)] || null; }, subject: function (c) { return s[normKey(c)] || null; } };
  }
  function fullName(t) { return t ? (t.prefix || '') + (t.first || '') + ' ' + (t.last || '') : ''; }

  /* ---------- calculation (mirrors the Excel sheets) ----------
     Only out-of-hours (นอกเวลา) hours are paid. A row marked ไปราชการ/ลากิจ/ลาป่วย
     is listed but its hours are not claimed.
     Rate: if students >= threshold for (ประเภท+ระดับ) → full hourly rate of the level
     (ปวช 200 / ปวส 270); otherwise per-head rate × students. Threshold 0 = always full. */
  function calcRow(row, cfg, idx) {
    var r = { level: '', students: '', mode: '', rate: 0, hin: num(row.hin), hout: num(row.hout), off: 0, paid: 0, money: 0, warn: [] };
    if (row.note) { r.off = r.hin + r.hout; r.hin = 0; r.hout = 0; }
    var g = row.group ? idx.group(row.group) : null;
    if (row.group && !g) r.warn.push('ไม่พบกลุ่มผู้เรียน "' + row.group + '" ในข้อมูลหลัก');
    if (row.subject && !idx.subject(row.subject)) r.warn.push('ไม่พบรหัสวิชา ' + row.subject);
    if (!g) return r;
    r.level = g.level === 'ปวส' ? 'ปวส' : 'ปวช';
    r.students = g.count == null || g.count === '' ? '' : num(g.count);
    var key = (TYPE_NAME[row.type] || '') + r.level;
    var ph = (cfg.perhead || {})[key] || { min: 0, rate: 0 };
    var min = num(ph.min);
    r.mode = (min > 0 && num(r.students) < min) ? 'รายหัว' : 'เต็ม';
    if (min > 0 && r.students === '') r.warn.push('กลุ่ม ' + g.name + ' ยังไม่ได้ใส่จำนวนนักเรียน');
    if (!row.type && r.hout) r.warn.push('ยังไม่เลือกประเภท ท/ป');
    r.rate = r.mode === 'เต็ม' ? num((cfg.rates || {})[r.level]) : num(ph.rate);
    if (row.note) { r.off = r.hin + r.hout; r.hin = 0; r.hout = 0; }
    r.paid = r.hout;
    r.money = r.mode === 'เต็ม' ? r.paid * r.rate : r.paid * r.rate * num(r.students);
    return r;
  }
  function sumRows(rows, cfg, idx) {
    var t = { hin: 0, hout: 0, ded: 0, lv: { 'ปวช': { hin: 0, hout: 0, paid: 0, money: 0 }, 'ปวส': { hin: 0, hout: 0, paid: 0, money: 0 } }, money: 0, calc: [], warn: [] };
    (rows || []).forEach(function (row) {
      var c = calcRow(row, cfg, idx); t.calc.push(c);
      t.hin += c.hin; t.hout += c.hout;
      t.ded += c.off;
      if (c.level) { var L = t.lv[c.level]; L.hin += c.hin; L.hout += c.hout; L.paid += c.paid; L.money += c.money; }
      t.money += c.money;
      c.warn.forEach(function (w) { if (t.warn.indexOf(w) < 0) t.warn.push(w); });
    });
    return t;
  }

  /* ---------- rounds ---------- */
  function monthRounds(weeks) {
    var out = [], byKey = {};
    (weeks || []).slice().sort(function (a, b) { return a.no - b.no; }).forEach(function (w) {
      var p = parts(w.start); if (!p) return;
      var k = p.y + '-' + p.m;
      if (!byKey[k]) { byKey[k] = { key: k, label: MONTHS[p.m - 1] + ' ' + (p.y + 543), month: MONTHS[p.m - 1], year: p.y + 543, from: w.no, to: w.no }; out.push(byKey[k]); }
      byKey[k].to = Math.max(byKey[k].to, w.no); byKey[k].from = Math.min(byKey[k].from, w.no);
    });
    return out;
  }
  function weeksIn(weeks, from, to) { return (weeks || []).filter(function (w) { return w.no >= from && w.no <= to; }).sort(function (a, b) { return a.no - b.no; }); }

  /* ---------- printable forms ---------- */
  var FORM_CSS = [
    '.page{--lh:calc(1.3 * var(--ls, 1));width:794px;min-height:1123px;box-sizing:border-box;padding:46px 54px 40px;background:#fff;color:#000;font-family:Sarabun,"TH SarabunPSK",sans-serif;font-size:14px;line-height:var(--lh);position:relative;margin:0 auto}',
    '.page *{box-sizing:border-box}',
    '.page h1{font-size:20px;text-align:center;margin:0 0 6px;font-weight:700}',
    '.page .c{text-align:center}.page .r{text-align:right}.page .b{font-weight:700}',
    '.page .ln{display:flex;gap:6px;align-items:baseline;flex-wrap:wrap;margin:2px 0}',
    '.page .fill{border-bottom:1px dotted #000;min-width:40px;padding:0 6px;text-align:center;display:inline-block}',
    '.page table.f{width:100%;border-collapse:collapse;font-size:12.5px;line-height:1.3}',
    '.page table.f th,.page table.f td{border:1px solid #000;padding:2px 4px;vertical-align:middle}',
    '.page table.f th{font-weight:700;text-align:center}',
    '.page table.f td.n{text-align:right;white-space:nowrap}.page table.f td.m{text-align:center;white-space:nowrap}',
    '.page table.wk td.lv{background:#ffff66}.page table.wk td.nt{text-align:center;vertical-align:middle;font-size:13px;background:#fff}.page{-webkit-print-color-adjust:exact;print-color-adjust:exact}',
    '.page table.f tr.e td{height:22px}.page table.wk tr.e td{height:auto}.page table.wk td.nb{border:none}.page table.wk tr.tt td{height:24px}',
    '.page .sig{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin-top:26px;text-align:center}',
    '.page .sig3{display:grid;grid-template-columns:repeat(3,1fr);gap:10px 14px;text-align:center;font-size:13px}',
    '.page .sig3>div{min-height:150px;padding-top:6px}',
    '.page .sig3 .lb{height:58px;font-size:12.5px;line-height:var(--lh)}',
    '.page table.wk{table-layout:fixed}.page table.wk th{font-size:11px;line-height:1.15;padding:2px 1px}.page table.wk td{padding:2px 3px;overflow:hidden}',
    '.page .box{border:1px solid #000;padding:10px 14px}',
    '.page .tick{display:inline-flex;justify-content:space-between;align-items:baseline;width:1.85em;padding:0 .1em;box-sizing:border-box;white-space:nowrap;vertical-align:baseline}.page .tick .tv{font-size:1em;line-height:1;font-weight:700}',
    '.page .grid2{display:grid;grid-template-columns:auto 1fr;gap:2px 10px}',
    '.page table.sg{width:100%;border-collapse:collapse;table-layout:fixed;margin-top:26px;font-size:14.5px}',
    '.page table.sg td{border:1px solid #000;vertical-align:top;padding:0;height:186px}.page table.sg .cw{display:flex;flex-direction:column;height:186px;box-sizing:border-box;padding:6px 8px 6px}',
    '.page table.sg .pr{line-height:var(--lh);min-height:50px}.page table.sg .pr div{white-space:nowrap}.page table.sg .pr.c{text-align:center}',
    '.page table.sg .sn{text-align:center;line-height:var(--lh);margin-top:auto}.page .fit{white-space:nowrap;overflow:hidden}.page table.sg .sl{display:flex;gap:4px;white-space:nowrap}.page table.sg .sl .sd{flex:1;overflow:hidden;min-width:0}',
    '.page .wh{display:grid;grid-template-columns:78px 1fr 290px;gap:0 6px;line-height:var(--lh);margin-top:6px}',
    '.page .wh2{display:grid;grid-template-columns:78px 1fr 1fr;gap:0 6px;line-height:var(--lh)}',
    '.page.cv{font-size:16px;line-height:var(--lh);padding:94px 76px 60px 113px}.page.pt-sum{padding-left:95px;padding-right:68px}.page.cv h1{font-size:22px}',
    '.page table.cvt{margin-top:12px;font-size:15px;line-height:var(--lh)}.page table.cvt th{padding:2px 4px}',
    '.page table.cvt td.it{padding:4px 10px}.page table.cvt td.mv{vertical-align:bottom;padding-bottom:4px;font-size:15px}',
    '.page table.cvt tr.tot td{height:30px;font-size:15px}.page table.cvt td.n{text-align:center}',
    '.page .cvs{margin:48px 0 0 auto;width:max-content;display:grid;grid-template-columns:max-content 220px max-content;column-gap:6px;line-height:var(--lh);white-space:nowrap}.page .cvs .dl{overflow:hidden}.page .cvs .dl2{display:inline-block;width:180px;overflow:hidden;vertical-align:bottom}.page .cvs .nm{text-align:center;overflow:hidden}.page .cvs .nm.pay{display:flex;gap:4px}.page .cvs .nm.pay .pd{flex:1;overflow:hidden;white-space:nowrap}.page .cvs .gap{grid-column:1/-1;height:calc(34px + 2 * var(--lh) * 1em)}',
    '.page .rq{display:grid;grid-template-columns:78px 52px 64px 92px 1fr 102px 58px 38px 1fr 60px 80px 36px;row-gap:6px;font-size:15px;line-height:var(--lh);align-items:end}',
    '.page .rq .fl{border-bottom:1px dotted #000;text-align:center;margin:0 4px}',
    '.page .foot{position:absolute;bottom:14px;right:54px;font-size:10px;color:#666}'
  ].join('\n');

  function tick(on, sq) { return '<span class="tick"><span>' + (sq ? '[' : '(') + '</span><span class="tv">' + (on ? '✓' : '') + '</span><span>' + (sq ? ']' : ')') + '</span></span>'; }
  function sgCell(lines, name, title, o) {
    o = o || {};
    function fs(txt, base) { return base; } // lines carry class "fit": fitText() shrinks any that overflow once fonts are in
    return '<td><div class="cw"><div class="pr' + (o.center ? ' c' : '') + '">' + lines.map(function (l) { return '<div class="fit" style="font-size:' + fs(l, 14.5) + 'px">' + (o.raw ? l : esc(l)) + '</div>'; }).join('') + '</div>' +
      '<div class="sn"><div class="sl"><span>ลงชื่อ</span><span class="sd">' + '.'.repeat(80) + '</span>' + (o.self ? '<span>ผู้ขอเบิก</span>' : '') + '</div>' + '<div class="fit" style="font-size:' + fs(name, 14.5) + 'px">( ' + esc(name || '..........................................') + ' )</div>' +
      '<div class="fit" style="font-size:' + fs(title, 14.5) + 'px">' + esc(title || '') + '</div></div></div></td>';
  }
  function sigBlock(lines, name, title) {
    return '<div><div class="lb">' + lines.map(function (l) { return '<div>' + esc(l) + '</div>'; }).join('') + '</div>' +
      '<div style="margin-top:20px">ลงชื่อ ...............................................</div>' +
      '<div>( ' + esc(name || '..........................................') + ' )</div><div>' + esc(title || '') + '</div></div>';
  }

  /* ctx = {cfg, teacher, idx, weeks:[{no,start,end}], sheets:{weekNo: rows[]}} */
  function computeRound(ctx) {
    var res = { weeks: [], lv: { 'ปวช': { paid: 0, money: 0, hin: 0, hout: 0 }, 'ปวส': { paid: 0, money: 0, hin: 0, hout: 0 } }, money: 0, warn: [], bySubject: {}, subjOrder: [], levels: {}, years: { 'ปวช': {}, 'ปวส': {} } };
    ctx.weeks.forEach(function (w) {
      var rows = ctx.sheets[w.no] || [];
      var t = sumRows(rows, ctx.cfg, ctx.idx);
      res.weeks.push({ week: w, rows: rows, t: t });
      ['ปวช', 'ปวส'].forEach(function (L) { ['paid', 'money', 'hin', 'hout'].forEach(function (k) { res.lv[L][k] += t.lv[L][k]; }); });
      res.money += t.money;
      t.warn.forEach(function (x) { var m = 'สัปดาห์ ' + w.no + ': ' + x; if (res.warn.indexOf(m) < 0) res.warn.push(m); });
      rows.forEach(function (row, i) {
        var c = t.calc[i];
        if (row.subject) {
          var k = normKey(row.subject);
          if (!res.bySubject[k]) { res.bySubject[k] = { code: row.subject, hin: 0, hout: 0 }; res.subjOrder.push(k); }
          res.bySubject[k].hin += c.hin; res.bySubject[k].hout += c.hout;
        }
        if (c.level) {
          res.levels[c.level] = true;
          var m = /(\d)\s*\/\s*\d/.exec(row.group || '');
          if (m) { var y = +m[1]; if (c.level === 'ปวส' && y >= 4) y -= 3; res.years[c.level][y] = true; }
        }
      });
    });
    return res;
  }

  function weekHeader(ctx) {
    var t = ctx.teacher, a = ctx.cfg.approvers || [];
    return { name: fullName(t), head: a[0] || {} };
  }

  function renderCover(ctx, R) {
    var t = ctx.teacher, cfg = ctx.cfg;
    var a = splitMoney(R.lv['ปวช'].money), b = splitMoney(R.lv['ปวส'].money), tot = splitMoney(R.money);
    var addr = t.address || cfg.address || '', cut = addr.search(/\s(อำเภอ|อ\.)/), a1 = cut > 0 ? addr.slice(0, cut) : addr, a2 = cut > 0 ? addr.slice(cut + 1) : '';
    function item(L, m) {
      return '<tr><td class="it"><div>ค่าตอบแทนค่าสอนเกินภาระงาน ระดับ ' + L + '.</div>' +
        '<div class="ln" style="padding-left:20px;flex-wrap:nowrap;white-space:nowrap;margin:0">รวม <span class="fill" style="min-width:46px">' + fmt(R.lv[L].paid) + '</span> หน่วย หน่วยชั่วโมงละ <span class="fill" style="min-width:44px">' + fmt(cfg.rates[L]) + '</span> บาท ขอเบิกเป็นเงิน</div></td>' +
        '<td class="n mv">' + m.baht + '</td><td class="m mv">' + m.sat + '</td></tr>';
    }
    return '<div class="page cv pt-cover">' +
      '<h1>ใบสำคัญรับเงิน</h1>' +
      '<div class="r" style="margin:10px 0 16px">วันที่ ..................... เดือน .................................. พ.ศ. ...............</div>' +
      '<div class="fit" style="text-indent:56px">ข้าพเจ้า <span class="fill" style="min-width:230px;text-indent:0">' + esc(fullName(t)) + '</span> ' + esc(a1) + '</div>' +
      (a2 ? '<div>' + esc(a2) + '</div>' : '') +
      '<div>ได้รับเงินจากแผนกการเงิน ' + esc(cfg.college || '') + ' ' + esc(cfg.province || '') + ' ดังรายการต่อไปนี้</div>' +
      '<table class="f cvt"><colgroup><col><col style="width:80px"><col style="width:48px"></colgroup>' +
      '<tr><th rowspan="2">รายการ</th><th colspan="2">จำนวนเงิน</th></tr><tr><th>บาท</th><th>สต.</th></tr>' +
      item('ปวช', a) + item('ปวส', b) +
      '<tr class="tot"><td class="c b">รวม</td><td class="n b">' + tot.baht + '</td><td class="m b">' + tot.sat + '</td></tr></table>' +
      '<div class="ln" style="margin-top:12px">จำนวนเงิน <span class="fill" style="min-width:380px">(' + esc(bahtText(R.money)) + ')</span></div>' +
      '<div class="cvs">' +
      '<div>(ลงชื่อ)</div><div class="dl">' + '.'.repeat(90) + '</div><div>ผู้รับเงิน</div><div></div><div class="nm fit">( ' + esc(fullName(t)) + ' )</div><div></div>' +
      '<div class="gap"></div>' +
      '<div>(ลงชื่อ)</div><div class="dl">' + '.'.repeat(90) + '</div><div>ผู้จ่ายเงิน</div><div></div><div class="nm pay"><span>(</span><span class="pd">' + '.'.repeat(90) + '</span><span>)</span></div><div></div>' +
      '</div></div>';
  }

  function renderSecondary(ctx, R) {
    var t = ctx.teacher, cfg = ctx.cfg, a = cfg.approvers || [], w = ctx.weeks;
    var last = w.length ? thParts(w[w.length - 1].end) : thParts('');
    var me = fullName(t), pos = 'ตำแหน่ง ' + (t.position || '');
    function ap(i) { return a[i] || {}; }
    function money(v) { return fmt(v, v % 1 ? 2 : 0); }
    function line(L) {
      return '<div>ระดับ ' + L + '.</div><div class="c">จำนวน</div><div class="fl">' + fmt(R.lv[L].paid) + '</div><div>หน่วยชั่วโมง</div><div></div>' +
        '<div class="r">อัตราชั่วโมงละ</div><div class="fl">' + fmt(cfg.rates[L]) + '</div><div class="c">บาท</div><div></div>' +
        '<div class="c">เป็นเงิน</div><div class="fl">' + money(R.lv[L].money) + '</div><div class="c">บาท</div>';
    }
    return '<div class="page pt-sec">' +
      '<div class="r">สัปดาห์ที่ ' + (w.length ? w[0].no + (w.length > 1 ? '-' + w[w.length - 1].no : '') : '') + '</div>' +
      '<div style="font-size:15px;margin:4px 0 6px">จำนวนที่ขอเบิก</div>' +
      '<div class="rq">' + line('ปวช') + line('ปวส') +
      '<div class="r b" style="grid-column:6/11">รวมเป็นเงินทั้งสิ้น</div><div class="fl">' + money(R.money) + '</div><div class="c">บาท</div></div>' +
      '<div class="c" style="margin:40px 0 0 auto;width:360px;line-height:var(--lh);font-size:15px">ลงชื่อ ..................................................... ผู้ขอเบิก<br>( ' + esc(me) + ' )<br>' + esc(pos) + '<br>วันที่ ' + last.d + ' เดือน ' + last.month + ' พ.ศ. ' + last.year + '</div>' +
      '<table class="sg"><tr>' +
      sgCell(['ขอรับรองว่าได้สอนจริงตามหลักฐาน', 'เอกสารงานทุกประการ'], me, pos, { self: true }) +
      sgCell(['ได้ตรวจสอบการเรียนการสอนตรง', 'ตามตารางและแผนการเรียนที่กำหนด'], ap(0).name, ap(0).title) +
      sgCell(['ได้ตรวจชั่วโมงการสอนแล้ว'], ap(1).name, ap(1).title, { center: true }) + '</tr><tr>' +
      sgCell(['ได้ตรวจสอบรายละเอียดการเรียนการสอน', 'แล้ว'], ap(4).name, ap(4).title) +
      sgCell(['ได้ตรวจสอบการลากิจ ลาป่วย การไปราชการ', 'แล้ว'], ap(2).name, ap(2).title) +
      sgCell(['ได้ตรวจสอบเอกสารการเบิกค่าตอบแทน', 'การสอนแล้ว'], ap(3).name, ap(3).title) + '</tr><tr>' +
      '<td></td>' +
      sgCell(['ได้ตรวจสอบเอกสารการเบิกค่าตอบแทน', 'แล้ว'], ap(5).name, ap(5).title) +
      sgCell(['<b>อนุมัติให้จ่ายได้</b>'], ap(6).name, ap(6).title, { center: true, raw: true }) +
      '</tr></table></div>';
  }

  function renderSummary(ctx, R, monthLabel) {
    var t = ctx.teacher, cfg = ctx.cfg, w = ctx.weeks, idx = ctx.idx;
    var keys = R.subjOrder.slice();
    if (!keys.length) (t.subjects || []).forEach(function (c) { keys.push(normKey(c)); R.bySubject[normKey(c)] = { code: c, hin: 0, hout: 0 }; });
    var rows = '', totIn = 0, totOut = 0, n = Math.max(keys.length, 12);
    for (var i = 0; i < n; i++) {
      var s = R.bySubject[keys[i]];
      if (s) { totIn += s.hin; totOut += s.hout; }
      var sub = s ? idx.subject(s.code) : null;
      rows += '<tr class="e">' +
        (i === 0 ? '<td class="m" rowspan="' + n + '" style="vertical-align:top">' + (w.length ? w[0].no + ' - ' + w[w.length - 1].no : '') + '</td><td class="m" rowspan="' + n + '" style="vertical-align:top">' + (w.length ? thShort(w[0].start) + '<br>ถึง<br>' + thShort(w[w.length - 1].end) : '') + '</td>' : '') +
        '<td class="m">' + (s ? esc(s.code) : '') + '</td><td>' + (sub ? esc(sub.name) : '') + '</td>' +
        '<td class="m">' + (s ? fmt(s.hin) : '') + '</td><td class="m">' + (s ? fmt(s.hout) : '') + '</td></tr>';
    }
    var H = effHdr(ctx, R), pvc = H.c1 || H.c2 || H.c3, pvs = H.s1 || H.s2;
    var gov = t.kind === 'ข้าราชการครู', emp = t.kind === 'พนักงานราชการครู', sp = t.kind === 'ครูพิเศษ';
    return '<div class="page pt-sum">' +
      '<h1>แบบใบเบิกค่าสอนเกินภาระงาน</h1>' +
      '<div class="c b" style="font-size:16px">' + esc(cfg.college || '') + '</div>' +
      '<div class="c" style="margin-bottom:8px">แผนกวิชา' + esc(cfg.dept || '') + '</div>' +
      '<div class="grid2" style="margin-left:40px"><div>ระดับชั้น</div><div>' +
      tick(pvc, 1) + ' ปวช. &nbsp; ' + tick(H.c1) + ' ปีที่ 1 ' + tick(H.c2) + ' ปีที่ 2 ' + tick(H.c3) + ' ปีที่ 3<br>' +
      tick(pvs, 1) + ' ปวส. &nbsp; ' + tick(H.s1) + ' ปีที่ 1 ' + tick(H.s2) + ' ปีที่ 2<br>' + tick(H.sp, 1) + ' หลักสูตรพิเศษ</div>' +
      '<div>ประจำเดือน</div><div>' + esc(monthLabel || '') + '</div></div>' +
      '<div style="display:grid;grid-template-columns:1fr 1fr;margin:8px 0 8px 40px">' +
      '<div>' + tick(gov, 1) + ' ข้าราชการครู<br>' + tick(emp, 1) + ' พนักงานราชการครู<br>' + tick(sp, 1) + ' ครูพิเศษ</div>' +
      '<div>ระดับชั้น<br>' + tick(H.rs, 1) + ' สูงกว่ามัธยมศึกษาตอนปลาย (ปวส., ปทส.)<br>' + tick(H.rc, 1) + ' มัธยมศึกษาตอนปลาย (ปวช.)<br>' + tick(H.rsp, 1) + ' หลักสูตรพิเศษ</div></div>' +
      '<div class="ln" style="margin:6px 0 10px">ชื่อ <span class="fill" style="min-width:240px">' + esc(fullName(t)) + '</span> ตำแหน่ง <span class="fill" style="min-width:200px">' + esc(t.position || '') + '</span></div>' +
      '<table class="f" style="font-size:13px"><colgroup><col style="width:70px"><col style="width:92px"><col style="width:96px"><col><col style="width:60px"><col style="width:60px"></colgroup>' +
      '<tr><th rowspan="2">สัปดาห์ที่</th><th rowspan="2">ระยะเวลาที่สอน</th><th rowspan="2">รหัสวิชา</th><th rowspan="2">ชื่อวิชา</th><th colspan="2">รวมชั่วโมงสอน</th></tr><tr><th>ในเวลา</th><th>นอกเวลา</th></tr>' +
      rows + '<tr><td colspan="4" class="c b">รวมจำนวนคาบที่สอน</td><td class="m b">' + fmt(totIn) + '</td><td class="m b">' + fmt(totOut) + '</td></tr></table>' +
      '</div>';
  }

  function renderWeek(ctx, W) {
    var t = ctx.teacher, cfg = ctx.cfg, w = W.week, rows = W.rows, T = W.t, h = weekHeader(ctx);
    var s = thParts(w.start), e = thParts(w.end);
    var K = effWk(ctx, W), RQ = effReq(ctx, W);
    var body = '', n = Math.max(rows.length, 15), rh = Math.max(20, Math.min(32, Math.floor(440 / n))), tro = '<tr class="e" style="height:' + rh + 'px">';
    function same(i, j, k) { var x = rows[i], y = rows[j]; return x && y && k(x) === k(y); }
    var dKey = function (x) { return x.date || ''; }, nKey = function (x) { return x.note ? (x.date || '') + '|' + x.note + '|' + (x.noteText || '') + '|' + (x.sub ? x.sub + '|' + subModeOf(x) : '') : null; };
    for (var i = 0; i < n; i++) {
      var r = rows[i], c = T.calc[i];
      if (!r) { body += tro + '<td></td>'.repeat(13) + '</tr>'; continue; }
      var cells = '';
      if (!(i > 0 && r.date && same(i, i - 1, dKey))) {
        var ds = 1; while (r.date && same(i, i + ds, dKey)) ds++;
        cells += '<td class="m"' + (ds > 1 ? ' rowspan="' + ds + '" style="vertical-align:top;padding-top:4px"' : '') + '>' + esc(r.date ? DOW_S[dow(r.date)] + ' ' + thShort(r.date) : '') + '</td>';
      }
      var lv = r.note ? ' lv' : '';
      cells += '<td class="m' + lv + '">' + esc(r.type || '') + '</td><td class="m' + lv + '">' + esc(r.subject || '') + '</td><td class="' + lv.trim() + '">' + esc(r.group || '') + '</td><td class="m' + lv + '">' + esc(r.time || '') + '</td>';
      if (r.note) {
        if (!(i > 0 && same(i, i - 1, nKey))) {
          var ns = 1; while (same(i, i + ns, nKey)) ns++;
          cells += '<td colspan="8" class="nt"' + (ns > 1 ? ' rowspan="' + ns + '"' : '') + '>' + esc(r.note + (r.noteText ? ' ' + r.noteText : '') + subHrsText(rows.slice(i, i + ns))) + '</td>';
        }
      } else {
        cells += '<td class="m">' + fmtBlank(c.hin) + '</td><td class="m">' + fmtBlank(c.hout) + '</td>' +
          '<td class="m">' + (c.hout && c.mode === 'เต็ม' ? fmt(c.rate) : '') + '</td><td class="m">' + (c.hout && c.mode === 'รายหัว' ? fmt(c.rate) : '') + '</td>' +
          '<td class="n">' + fmtBlank(c.money) + '</td><td class="n">' + (c.level === 'ปวช' ? fmtBlank(c.money) : '') + '</td><td class="n">' + (c.level === 'ปวส' ? fmtBlank(c.money) : '') + '</td><td style="text-align:center;padding:2px 1px">' + (r.subFrom ? '<div style="font-size:10.5px;line-height:1.1">สอนแทน<br>' + esc(r.subFrom) + '</div>' : '') + '</td>';
      }
      body += tro + cells + '</tr>';
    }
    var A = T.lv['ปวช'], B = T.lv['ปวส'];
    return '<div class="page pt-week" style="padding-top:36px">' +
      '<div style="position:relative"><h1 style="margin:0">ใบเบิกค่าตอบแทนค่าสอนเกินภาระงาน</h1><div style="position:absolute;right:0;top:2px;font-size:16px">สัปดาห์ที่ <b style="display:inline-block;min-width:30px;border-bottom:1px dotted #000;text-align:center">' + w.no + '</b></div></div>' +
      '<div class="wh"><div>ข้าพเจ้า</div><div>' + esc(h.name) + '</div><div>ขอยื่นคำขอรับเงินค่าสอนเกินภาระงาน</div>' +
      '<div>ทำหน้าที่</div><div>' + esc(t.duty || '') + '</div><div>ต่อ ผู้อำนวยการ' + esc(cfg.college || '') + '</div>' +
      '<div></div><div></div><div>ดังต่อไปนี้</div></div>' +
      '<div class="wh2"><div></div><div>ทำการสอน &nbsp;&nbsp; ' + tick(K.one) + ' ระดับเดียว</div><div>' + tick(K.two) + ' 2 ระดับ</div>' +
      '<div></div><div>ระดับ &nbsp;ปวช. &nbsp;' + tick(K.pvc) + ' ในเวลาบังคับ &nbsp;' + esc(RQ.pvc) + ' &nbsp;ชม.</div><div>' + tick(K.pvs) + ' ระดับ &nbsp;ปวส.ในบังคับ &nbsp;' + esc(RQ.pvs) + ' &nbsp;ชม.</div>' +
      '<div></div><div>วันที่ ' + s.d + ' เดือน ' + s.month + ' พ.ศ. ' + s.year + '</div><div>ถึงวันที่ ' + e.d + ' เดือน ' + e.month + ' พ.ศ. ' + e.year + '</div></div>' +
      '<table class="f wk" style="margin-top:6px"><colgroup><col style="width:84px"><col style="width:38px"><col style="width:72px"><col style="width:92px"><col style="width:72px"><col style="width:28px"><col style="width:28px"><col style="width:32px"><col style="width:32px"><col style="width:52px"><col style="width:48px"><col style="width:48px"><col></colgroup>' +
      '<tr><th rowspan="2">ว/ด/ป</th><th rowspan="2">ประเภท</th><th rowspan="2">รหัสวิชา</th><th rowspan="2">กลุ่มผู้เรียน</th><th rowspan="2">เวลาที่สอน</th><th colspan="2">จำนวนชม.</th><th colspan="2">ขอเบิก</th><th rowspan="2">จำนวนเงิน</th><th colspan="2">รวมเบิก</th><th rowspan="2">หมายเหตุ</th></tr>' +
      '<tr><th>ใน</th><th>นอก</th><th>เต็ม</th><th>ราย หัว</th><th>ปวช.</th><th>ปวส.</th></tr>' + body +
      '<tr class="tt"><td colspan="5" class="nb r">รวม</td><td class="m">' + fmt(T.hin) + '</td><td class="m">' + fmt(T.hout) + '</td><td colspan="3" class="nb"></td><td class="n">' + fmt(A.money) + '</td><td class="n">' + fmt(B.money) + '</td><td class="nb"></td></tr>' +
      '<tr class="tt"><td colspan="5" class="nb r">รวมขอเบิก ปวช.</td><td class="m">' + fmt(A.hin) + '</td><td class="m">' + fmt(A.paid) + '</td><td colspan="3" class="nb"></td><td class="n">' + fmt(A.money) + '</td><td class="nb"></td><td class="nb"></td></tr>' +
      '<tr class="tt"><td colspan="5" class="nb r">รวมขอเบิก ปวส.</td><td class="m">' + fmt(B.hin) + '</td><td class="m">' + fmt(B.paid) + '</td><td colspan="3" class="nb"></td><td class="nb"></td><td class="n">' + fmt(B.money) + '</td><td class="nb"></td></tr>' +
      '<tr class="tt"><td colspan="10" class="nb r">รวมเงินขอเบิก</td><td class="n">' + fmt(A.money) + '</td><td class="n">' + fmt(B.money) + '</td><td class="n">' + fmt(T.money) + '</td></tr></table>' +
      '<div style="margin-top:8px;display:grid;grid-template-columns:90px 160px 1fr 120px 40px;gap:0 8px;align-items:baseline;line-height:var(--lh)">' +
      '<div>ระดับ ปวช.</div><div>จำนวน &nbsp;' + fmt(A.paid) + ' &nbsp;หน่วยชั่วโมง</div><div>เป็นเงิน</div><div class="r">' + fmt(A.money, 2) + '</div><div>บาท</div>' +
      '<div>ระดับ ปวส.</div><div>จำนวน &nbsp;' + fmt(B.paid) + ' &nbsp;หน่วยชั่วโมง</div><div>เป็นเงิน</div><div class="r">' + fmt(B.money, 2) + '</div><div>บาท</div>' +
      '<div></div><div></div><div class="r">รวมเป็นเงินทั้งสิ้น</div><div class="r b" style="border-bottom:1px dotted #000">' + fmt(T.money, 2) + '</div><div>บาท</div>' +
      '</div><div style="display:flex;justify-content:flex-end;gap:24px;font-weight:700;margin-right:40px"><span>ตัวอักษร</span><span>(' + esc(bahtText(T.money)) + ')</span></div>' +
      '<div style="margin-top:14px;text-indent:40px">ข้าพเจ้าขอรับรองว่ารายการที่กล่าวมาข้างต้นเป็นความจริง รวมทั้งจำนวนเงินที่ขอเบิกถูกต้องตามกฎหมายทุกประการ</div>' +
      '<div class="sig"><div>ลงชื่อ ...............................................<br>( ' + esc(h.head.name || '') + ' )<br>' + esc(h.head.title || '') + '</div>' +
      '<div>ลงชื่อ ...............................................<br>( ' + esc(h.name) + ' )<br>ผู้ขอเบิก</div></div></div>';
  }

  /* All pages for one teacher in one round. opts.includeEmpty: print week sheets with no rows. */
  /* ticks on the hours-summary header: worked out from the groups taught, or set by hand (ctx.hdr) */
  var HDR_KEYS = ['c1', 'c2', 'c3', 's1', 's2', 'sp', 'rs', 'rc', 'rsp'];
  function autoHdr(R) {
    var y = R.years;
    return { c1: !!y['ปวช'][1], c2: !!y['ปวช'][2], c3: !!y['ปวช'][3], s1: !!y['ปวส'][1], s2: !!y['ปวส'][2], sp: false, rs: !!R.levels['ปวส'], rc: !!R.levels['ปวช'], rsp: false };
  }
  function effHdr(ctx, R) {
    var a = autoHdr(R), m = ctx.hdr; if (!m) return a;
    var o = {}; HDR_KEYS.forEach(function (k) { o[k] = k in m ? !!m[k] : a[k]; }); return o;
  }

  var WK_KEYS = ['one', 'two', 'pvc', 'pvs'];
  function autoWk(W) {
    var A = W.t.lv['ปวช'], B = W.t.lv['ปวส'], a = A.hin + A.hout > 0, b = B.hin + B.hout > 0;
    return { one: !(a && b), two: a && b, pvc: a, pvs: b };
  }
  function effWk(ctx, W) {
    var a = autoWk(W), m = ctx.whdr && ctx.whdr[W.week.no]; if (!m) return a;
    var o = {}; WK_KEYS.forEach(function (k) { o[k] = k in m ? !!m[k] : a[k]; }); return o;
  }

  function baseReq(ctx) { // the teacher's usual required in-hours: set in the weekly panel; older data kept them on the teacher record
    var t = ctx.teacher || {}, r = ctx.req || {}, g = function (k) { var v = k in r ? r[k] : t[k]; return v == null ? '' : String(v); };
    return { pvc: g('reqPvc'), pvs: g('reqPvs') };
  }
  function effReq(ctx, W) { // this week's override, else the usual value
    var b = baseReq(ctx), m = (ctx.whdr && ctx.whdr[W.week.no]) || {};
    return { pvc: 'reqPvc' in m ? String(m.reqPvc) : b.pvc, pvs: 'reqPvs' in m ? String(m.reqPvs) : b.pvs };
  }
  /* shrink one-line texts (class "fit") until they fit their box; run after the pages are in the DOM and fonts loaded */
  function fitText(root) {
    Array.prototype.forEach.call(root.querySelectorAll('.page .fit'), function (el) {
      var base = el.getAttribute('data-fs'); if (base == null) { base = el.style.fontSize || ''; el.setAttribute('data-fs', base); }
      el.style.fontSize = base;
      var fs = parseFloat(getComputedStyle(el).fontSize), n = 0;
      while (el.scrollWidth > el.clientWidth + 0.5 && fs > 9 && n++ < 30) { fs -= 0.5; el.style.fontSize = fs + 'px'; }
    });
  }

  /* substitute hours on a leave row: how they are claimed in the substitute's own sheet */
  function subModeOf(r) { return r.subMode || (r.subIn ? 'in' : 'out'); }
  function subHrsText(rs) {
    if (!rs.length || !rs[0].sub) return '';
    var hin = 0, hout = 0;
    rs.forEach(function (r) {
      var md = subModeOf(r), tot = (Number(r.hin) || 0) + (Number(r.hout) || 0);
      if (md === 'split') { hin += Number(r.subHin) || 0; hout += Number(r.subHout) || 0; } else if (md === 'in') hin += tot; else hout += tot;
    });
    var parts = []; if (hin) parts.push('ใน ' + fmt(hin)); if (hout) parts.push('นอก ' + fmt(hout));
    return parts.length ? ' ' + parts.join(' ') : '';
  }

  function renderTeacherPacket(ctx, monthLabel, opts) {
    var R = computeRound(ctx);
    var pages = [{ type: 'cover', html: renderCover(ctx, R) }, { type: 'sec', html: renderSecondary(ctx, R) }, { type: 'sum', html: renderSummary(ctx, R, monthLabel) }];
    R.weeks.forEach(function (W) { if (W.rows.length || (opts && opts.includeEmpty)) pages.push({ type: 'week', html: renderWeek(ctx, W) }); });
    return { html: pages.map(function (p) { return p.html; }).join(''), pages: pages, R: R };
  }

  G.Core = {
    MONTHS: MONTHS, MON_S: MON_S, DOW_S: DOW_S, DOW_L: DOW_L, NOTES: NOTES, TYPE_NAME: TYPE_NAME, FORM_CSS: FORM_CSS,
    esc: esc, num: num, parts: parts, addDays: addDays, dow: dow, thLong: thLong, thShort: thShort, thParts: thParts, daysOf: daysOf,
    bahtText: bahtText, fmt: fmt, normKey: normKey, buildIndex: buildIndex, fullName: fullName,
    calcRow: calcRow, sumRows: sumRows, monthRounds: monthRounds, weeksIn: weeksIn, computeRound: computeRound,
    renderTeacherPacket: renderTeacherPacket, autoHdr: autoHdr, effHdr: effHdr, HDR_KEYS: HDR_KEYS, autoWk: autoWk, effReq: effReq, baseReq: baseReq, effWk: effWk, WK_KEYS: WK_KEYS, fitText: fitText
  };
})(typeof window !== 'undefined' ? window : globalThis);
