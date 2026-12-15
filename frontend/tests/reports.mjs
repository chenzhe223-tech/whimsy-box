
import assert from 'node:assert/strict'
import {utils,write} from '@e965/xlsx'
import {parseFile,aggregate,stats,slots,shift} from '../src/ops/reports.ts'
import {initial} from '../src/ops/model.ts'
const x="2025-01-01",y=shift(x,1),z=shift(y,1)
const header=['日期','渠道','阅读人数','','日期','分享人数','跳转阅读原文人数','微信收藏人数','发表篇数','','传播渠道','发表日期','内容标题','阅读人数','阅读人数占比']
const data=[[],header,[x,'全部',100,'',x,3,0,4,1,'','全部','20250101','测试一',98,0.98],[x,'推荐',81,'',y,1,1,1,1,'','推荐','20250101','测试一',79,0.97],[y,'全部',200,'',z,1,1,0,0],[z,'全部',100]]
const book=utils.book_new()
utils.book_append_sheet(book,utils.aoa_to_sheet(data),'Test')
const csv=(a)=>new File(['\uFEFF',a.map(r=>r.join(',')).join('\r\n')],'sample.csv')
const inc=['日期','总收入（元）',...slots.map(t=>t+'（元）')]
const one=await parseFile(csv([inc,[x,2,0,1,0,0,1],[z,0,0,0,0,0,0]]))
const two=await parseFile(csv([['时间','拉取量','曝光量','曝光率','点击量','点击率','eCPM（元）','收入（元）'],[x,50,20,'40%',1,'5%',30,.6]]))
for(const bookType of ['xls','xlsx']){
const t=await parseFile(new File([write(book,{type:'buffer',bookType})],'input.'+bookType))
const d=aggregate({...initial,batches:[one,t,t,two,one]})
assert.equal(d.days.length,3)
assert.equal(d.windows.length,1)
assert.equal(d.days[1].income,undefined)
assert.equal(d.days[2].income,0)
assert.equal(d.ads[0].ctr,.05)
assert.equal(d.windows[0].works[0].counts.推荐,79)
assert.equal(stats(d.days).reads,400)
assert.equal(stats(d.days).income,2)
assert.equal(stats(d.days).rpm,10)
assert.equal(stats(d.days).posts,2)
assert.equal(stats(d.days).matched,2)
}
await assert.rejects(parseFile(csv([inc,[x,1,1,0,0,0,0],[x,1,1,0,0,0,0]])))
await assert.rejects(parseFile(csv([inc,[x,'bad',1,0,0,0,0]])))
console.log("Report tests passed")

