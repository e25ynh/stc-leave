require('./site/core.js'); const C=globalThis.Core; const seed=require('./seed.json');
const cases=[[0,'ศูนย์บาทถ้วน'],[1,'หนึ่งบาทถ้วน'],[11,'สิบเอ็ดบาทถ้วน'],[21,'ยี่สิบเอ็ดบาทถ้วน'],[101,'หนึ่งร้อยเอ็ดบาทถ้วน'],[1600,'หนึ่งพันหกร้อยบาทถ้วน'],[2970,'สองพันเก้าร้อยเจ็ดสิบบาทถ้วน'],[1000001,'หนึ่งล้านเอ็ดบาทถ้วน'],[12.5,'สิบสองบาทห้าสิบสตางค์'],[10000000,'สิบล้านบาทถ้วน'],[21000000,'ยี่สิบเอ็ดล้านบาทถ้วน']];
let bad=0; for(const [n,e] of cases){const g=C.bahtText(n); if(g!==e){bad++;console.log('BAHT FAIL',n,g,e)}} console.log('baht ok', cases.length-bad,'/',cases.length);
const idx=C.buildIndex(seed); const cfg=seed.config;
const rows=[
 {date:'2026-10-12',type:'ท',subject:'20001-1001',group:'ชก.1/4',time:'08.00-10.00',hin:2,hout:0},
 {date:'2026-10-12',type:'ป',subject:'20100-1006',group:'ชก .1/3',time:'16.00-19.00',hin:0,hout:3},
 {date:'2026-10-13',type:'ป',subject:'30100-0001',group:'ชบ.4/2 (ม.6)',time:'16.00-18.00',hin:0,hout:2},
 {date:'2026-10-14',type:'ป',subject:'20100-1006',group:'ชก.1/2',time:'16.00-18.00',hin:0,hout:2,note:'ลากิจ'},
 {date:'2026-10-15',type:'ท',subject:'XXX',group:'ไม่มีกลุ่ม',hin:0,hout:1},
];
const t=C.sumRows(rows,cfg,idx);
console.log(JSON.stringify(t.lv), t.money, t.ded, t.warn);
// expected: ปวช paid 3 (3h, leave row 2h excluded) money 600; ปวส paid 2 money 540; total 1140
console.assert(t.lv['ปวช'].paid===3 && t.lv['ปวช'].money===600,'pvc');
console.assert(t.lv['ปวส'].paid===2 && t.lv['ปวส'].money===540,'pvs');
// per-head
const cfg2=JSON.parse(JSON.stringify(cfg)); cfg2.perhead['ปฏิบัติปวช'].min=20;
const g=seed.groups.find(x=>x.name==='ชก.1/2'); g.count=15; const idx2=C.buildIndex(seed);
const r=C.calcRow({type:'ป',group:'ชก.1/2',hout:3},cfg2,idx2); console.log('perhead',r.mode,r.rate,r.money); console.assert(r.money===3*10*15);
console.log(C.monthRounds(cfg.weeks).map(x=>x.label+' '+x.from+'-'+x.to).join(' | '));
const ws=C.weeksIn(cfg.weeks,1,3);
const pk=C.renderTeacherPacket({cfg,teacher:seed.teachers[4],idx,weeks:ws,sheets:{1:rows}},'ตุลาคม 2569',{});
console.log('pages',(pk.html.match(/class="page"/g)||[]).length, pk.R.money, pk.R.warn);
require('fs').writeFileSync('/home/claude/app/preview.html','<!doctype html><meta charset=utf-8><style>body{background:#888}'+C.FORM_CSS+'.page{margin:10px auto}</style>'+pk.html);
