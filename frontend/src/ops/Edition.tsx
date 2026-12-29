import { useMemo, useState } from "react";
import { type Data,fmt, yuan } from "./model";
import { workProfiles } from "./insights";
export function Edition({d,hidden}:{d:Data;hidden:boolean}) {
  const profiles=useMemo(()=>workProfiles(d),[d]);
  const [series,S]=useState("");
  const [type,T]=useState("公众号贴图");
  const list=profiles.filter(p=>p.type===type && (!series||p.series===series));
  const count=(k:"income"|"reads30"|"fans30"|"save30")=>list.filter(p=>p[k]!=null).length;
  const n=count("income");
  const rows=list.filter(p=>p.reads30 && p.reads30>0);
  const stats=([["分享","share30"],["收藏","save30"],["关注","fans30"]] as const).map(([label,key])=>{
    const valid=rows.filter(p=>p[key]!=null);
    const sum=valid.reduce((s,p)=>s+p[key]!,0);
    const reads=valid.reduce((s,p)=>s+p.reads30!,0);
    const best=valid.filter(p=>p[key]!>0).sort((a,b)=>b[key]!/b.reads30!-a[key]!/a.reads30!)[0];
    return {label,n:valid.length,rate:reads?fmt(100*sum/reads)+"%":"—",best};
  });
  return <details style={{marginBlock:12}}>
    <summary>栏目复盘 · {profiles.length} 篇 · 作品最新发布日 {profiles[0]?.date||"—"}</summary>
    {hidden?<p>显示经营数据后查看</p>:<>
      <div className="orow">
        <select aria-label="复盘形式" value={type} onChange={e=>{T(e.target.value);S("")}}>
          {Array.from(new Set(["公众号贴图","公众号文章",...profiles.map(p=>p.type)])).map(t=><option key={t}>{t}</option>)}
        </select>
        <select aria-label="复盘栏目" value={series} onChange={e=>S(e.target.value)}>
          <option value="">全部栏目</option>
          {Array.from(new Set(profiles.filter(p=>p.type===type).map(p=>p.series).filter(Boolean))).map(t=><option key={t}>{t}</option>)}
        </select>
      </div>
      <p>{list.length} 篇 · 7天收入 {n} 篇合计 {n?yuan(list.reduce((s,p)=>s+(p.income??0),0)):"—"} · 同期千次收入可算 {list.filter(p=>p.rpm!=null).length} 篇 · 30天有阅读记录 {count("reads30")} 篇</p>
      {stats.map(s=><p key={s.label}>30天{s.label}率 <b>{s.rate}</b>（{s.n} 篇） {s.best && <> · 比率最高《{s.best.title}》 · 阅读 {fmt(s.best.reads30)}</>}</p>)}
      <small>各项按有对应指标且阅读大于零的作品汇总。仅供复盘，低阅读样本容易波动。缺失不补零，日收入不分摊。</small>
    </>}
  </details>;
}
