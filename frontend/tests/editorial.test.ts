// Run: node_modules/.bin/esbuild tests/editorial.test.ts --bundle --platform=node --format=esm --outfile=.qa.mjs && node .qa.mjs
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rank,weights, classify,merge} from '../src/ops/model';
import {workProfiles} from '../src/ops/insights';
import {researchGap,route,editorial} from '../src/ops/editorial';
const data=JSON.parse(readFileSync('public/api/v1/ops.json','utf8'));
const profiles=workProfiles(data);
assert.equal(profiles.length,new Set(data.rows.map(r=>r.id)).size);
assert.equal(merge(data.rows,data.rows).length,data.rows.length);
const seven=data.rows.filter(r=>r.period==='7天'&&r.v[1]!=null);
assert.equal(profiles.filter(p=>p.income!=null).length,seven.length);
assert.equal(profiles.filter(p=>p.rpm!=null).length,seven.filter(r=>r.v[0]>0).length);
const rows=data.rows.map(r=>({...r,topic:r.topic||classify(r.title)}));
let n=0,fans=0;
for(const label of new Set(rows.map(r=>JSON.stringify([r.topic,r.type])))){
 const [topic,type]=JSON.parse(label);
 const scored=rank("核对",[50,50,50,50],topic,type,rows,weights,[]);
 n+=scored.n;fans+=scored.growthSamples;
}
assert.equal(n,seven.length);
assert.equal(fans,rows.filter(r=>r.period==='30天'&&r.v[3]!=null&&r.v[0]>0).length);
const title='海南自贸港发布封关一年成绩单';
const d={sufficiency:'partial',sources:[{url:'https://example.org'}],keyMetrics:[],rawNotesText:'',summaryOverview:title,coreHighlights:[]};
assert.ok(researchGap(title,d));
d.summaryOverview='测试样本：据称已发布年度成绩单，尚无具体统计结果。';
assert.match(researchGap(title,d),/指标/);
d.summaryOverview='测试样本：2025年度测试企业共计123家，与上一年度比较。';
assert.equal(researchGap(title,d),'');
assert.ok(researchGap(title,{...d,sources:[]}));
assert.ok(researchGap(title,{...d,summaryOverview:'来源冲突 '+d.summaryOverview}));
assert.notEqual(route(title).kind,route("飞机的窗户").kind);
assert.equal(editorial({title,summary:title},'','贴图','综合经营').stage,'待补原文');
console.log({works:profiles.length,n,fans,zeros:seven.filter(r=>r.v[1]===0).length,rpm:profiles.filter(p=>p.rpm!=null).length});
