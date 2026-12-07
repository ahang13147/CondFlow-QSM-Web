'use strict';
const $=id=>document.getElementById(id);
const atlas=new Image();
atlas.onload=()=>{
  const canvas=$('slicepair'),ctx=canvas.getContext('2d');
  if(!ctx)return;
  function renderSlice(){
    const k=Number($('slice').value)-1;
    ctx.drawImage(atlas,(k%5)*480,Math.floor(k/5)*240,480,240,0,0,480,240);
    $('sliceNumber').value=(k+1)+' / 40';
  }
  renderSlice();$('slice').oninput=renderSlice;
  $('sliceControl').hidden=canvas.hidden=false;$('poster').hidden=true;
};
atlas.src='phantom_slices.png';
let job=sessionStorage.getItem('qsm-task'), shape=null, timer=null, uploading=false;
const fmt=n=>n>=60?(n/60).toFixed(1)+' 分钟':n.toFixed(1)+' 秒';
function estimate(){
  if(!shape)return;
  const model=document.querySelector('[name=model]:checked').value;
  const offsets=model==='teacher'?[[0,0],[24,0],[0,24],[24,24]]:[[0,0]];
  const tiles=(s)=>offsets.reduce((a,o)=>a+s.reduce((p,n,i)=>p*(1+Math.max(0,Math.ceil((n+(o[i]||0)-64)/48))),1),0);
  const base=shape[0]*shape[1]<=240*240?[240,240,40]:[480,480,40];
  const ref=model==='teacher'?(base[0]===240?85.725:310.810):(base[0]===240?1.618:6.261);
  $('geometry').textContent=shape.join(' × ')+' · '+$('geometry').dataset.spacing+' mm · '+$('geometry').dataset.echoes+' 回波。按滑窗数折算，双 A6000 反演参考约 '+fmt(ref*tiles(shape)/tiles(base))+'；本工作站完整时间见任务结果。';
}
async function header(file){
  let stream=file.stream();
  if(file.name.toLowerCase().endsWith('.gz'))stream=stream.pipeThrough(new DecompressionStream('gzip'));
  const reader=stream.getReader(), bytes=new Uint8Array(348);
  let used=0;
  try{while(used<348){const {done,value}=await reader.read();if(done)throw Error();const n=Math.min(value.length,348-used);bytes.set(value.slice(0,n),used);used+=n;}}finally{reader.cancel().catch(()=>{});}
  const view=new DataView(bytes.buffer), le=view.getInt32(0,true)===348;
  if(view.getInt32(0,le)!==348||view.getInt16(40,le)!==4)throw Error();
  const dims=[0,1,2,3].map(i=>view.getInt16(42+2*i,le));
  const spacing=[0,1,2].map(i=>Number(view.getFloat32(80+4*i,le).toFixed(5)));
  return {dims,spacing};
}
$('mag').onchange=async()=>{
  shape=null;
  try{
    const file=$('mag').files[0],h=await header(file);
    if(file!==$('mag').files[0])return;
    shape=h.dims.slice(0,3);$('geometry').dataset.echoes=h.dims[3];
    $('geometry').dataset.spacing=h.spacing.join(' × ');
    $('protocolForm').elements.spacing.value=h.spacing.join(', ');
    estimate();
  }catch{$('geometry').textContent='图像网格将在提交时由工作站核验。';}
};
document.querySelectorAll('[name=model]').forEach(x=>x.onchange=estimate);
function matrix(name,value){
  const chars=typeof value==='string',v=chars?[...value].map(c=>c.charCodeAt(0)):value;
  const width=chars?1:8, buffer=new ArrayBuffer(20+name.length+1+width*v.length);
  const dv=new DataView(buffer);
  [chars?51:0,1,v.length,0,name.length+1].forEach((x,i)=>dv.setInt32(i*4,x,true));
  const off=21+name.length;
  [...name].forEach((c,i)=>dv.setUint8(20+i,c.charCodeAt(0)));
  v.forEach((x,i)=>chars?dv.setUint8(off+i,x):dv.setFloat64(off+8*i,x,true));
  return buffer;
}
$('protocolForm').onsubmit=e=>{
  e.preventDefault();
  const f=new FormData(e.target);
  const vec=k=>String(f.get(k)).trim().split(/[\s,，;；]+/).map(Number);
  const te=vec('te'),sp=vec('spacing'),b=vec('b0'),freq=Number(f.get('freq')),delta=te.slice(1).map((x,i)=>x-te[i]),avg=(te.at(-1)-te[0])/(te.length-1);
  const hz=f.get('freqtype')==='B0_T'?freq*42.57747892e6:freq;
  if(![...te,...sp,...b,hz].every(Number.isFinite)||te.length<3||te.length>32||te[0]<=0||te.at(-1)>500||delta.some(x=>x<=0||Math.abs(x-avg)>.005)||sp.length!==3||sp.some(x=>x<=0)||b.length!==3||Math.abs(Math.hypot(...b)-1)>.001||hz<=40e6||hz>=350e6){
    $('matmsg').textContent='请检查等间隔 TE、三轴正分辨率、单位方向向量及磁场参数。';return;
  }
  const fields={TE_ms:te,voxel_size_mm:sp,zprjs:b,[f.get('freqtype')]:[freq],phase_unit:f.get('unit'),phase_sign:[+f.get('sign')],fat_suppressed:[+f.get('fat')]};
  const blob=new Blob(Object.entries(fields).map(([k,v])=>matrix(k,v)));
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='params.mat';a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
  $('matmsg').textContent='已生成。本协议可供相同采集设置重复使用。';
};
function upload(path,file,name,chunk=null){
  return new Promise((resolve,reject)=>{
    const req=new XMLHttpRequest(),start=performance.now();
    req.open('POST',path);req.setRequestHeader('X-QSM','workstation');
    if(chunk){
      req.setRequestHeader('X-Chunk-Offset',String(chunk.start));
      req.setRequestHeader('X-File-Size',String(chunk.total));
      req.setRequestHeader('X-Chunk-Sha256',chunk.sha);
      req.timeout=90000;
      req.ontimeout=()=>reject(Error('此段上传超时。'));
    }
    req.upload.onprogress=e=>{
      if(!e.lengthComputable)return;
      const loaded=(chunk?.start||0)+e.loaded,total=chunk?.total||e.total;const pct=Math.floor(100*loaded/total);
      const rate=loaded/Math.max((performance.now()-(chunk?.began||start))/1000,.1);
      const remaining=rate>0&&pct<100?' · 约剩 '+fmt((total-loaded)/rate):'';
      info(name+' 上传 '+pct+'%'+remaining);
    };
    req.onload=()=>{try{const d=JSON.parse(req.responseText);if(req.status<200||req.status>=300)throw Error(d.error||'上传失败');resolve(d);}catch(e){reject(e);}};
    req.onerror=()=>reject(Error('上传连接中断，请重新提交。'));
    req.send(file);
  });
}
async function uploadFile(path,file,name){
  const block=256*1024;
  if(location.hostname!=='desktop-vgno2o1-1.tail9508d8.ts.net'||file.size<=block||name==='params')return upload(path,file,name);
  const began=performance.now();
  for(let start=0;start<file.size;start+=block){
    const part=file.slice(start,start+block);
    const digest=await crypto.subtle.digest('SHA-256',await part.arrayBuffer());
    const sha=Array.from(new Uint8Array(digest),x=>x.toString(16).padStart(2,'0')).join('');
    for(let attempt=0;;attempt++){
      try{await upload(path,part,name,{start,total:file.size,sha,began});break;}
      catch(e){
        if(attempt>=3)throw e;
        info(name+' 网络波动，正在重传当前分段…');
        await new Promise(r=>setTimeout(r,1000*(attempt+1)));
      }
    }
  }
}
async function post(path,body){
  const r=await fetch(path,{method:'POST',headers:{'X-QSM':'workstation'},body});
  const data=await r.json();if(!r.ok)throw Error(data.error||'请求未能完成。');return data;
}
function info(msg){$('result').hidden=false;$('progress').textContent=msg;}
async function poll(){
  clearTimeout(timer);const requested=job;if(!requested)return;
  try{
    const r=await fetch('/api/'+requested+'/status',{cache:'no-store'});if(job!==requested)return;if(r.status===404){info('任务已过期或已删除。');$('go').disabled=false;$('clear').hidden=true;return;}
    if(!r.ok)throw Error('暂时无法读取任务。');
    const d=await r.json();if(job!==requested)return;info(d.error||d.stage);
    if(d.done||d.error){$('go').disabled=false;$('clear').hidden=false;
      if(d.done){$('download').href='/api/'+job+'/qsm.nii';$('download').hidden=false;
        $('elapsed').textContent='预处理 '+fmt(d.pre)+' · 反演进程（含加载和写盘） '+fmt(d.inversion)+' · 完整处理 '+fmt(d.total);}
      return;
    }
  }catch(e){if(job!==requested)return;info('暂时连不上工作站，正在重新查询已提交的任务…');timer=setTimeout(poll,5000);return;}
  timer=setTimeout(poll,2000);
}
$('study').onsubmit=async e=>{
  e.preventDefault();if(uploading)return;
  $('elapsed').textContent='';$('download').hidden=$('clear').hidden=true;$('go').disabled=true;
  uploading=true;job=null;sessionStorage.removeItem('qsm-task');
  try{
    const files=['mag','ph','params'].map(k=>$(k).files[0]);
    if(!files.slice(0,2).every(f=>/\.nii(\.gz)?$/i.test(f.name))||!files[2].name.toLowerCase().endsWith('.mat'))throw Error('请选择两份 NIfTI 和一份 MAT 文件。');
    job=(await post('/api/new')).id;
    for(const [i,key] of ['mag','ph','params'].entries()){
      info('正在传输 '+key+' 到工作站…');
      const ext=key==='params'?'.mat':files[i].name.toLowerCase().endsWith('.gz')?'.nii.gz':'.nii';
      await uploadFile('/api/'+job+'/'+key+ext,files[i],key);
    }
    await post('/api/'+job+'/run',JSON.stringify({model:document.querySelector('[name=model]:checked').value}));
    sessionStorage.setItem('qsm-task',job);refreshHistory().catch(()=>{});await poll();
  }catch(err){
    if(job){await post('/api/'+job+'/clear').catch(()=>{});job=null;}
    info(err.message);$('go').disabled=false;
  }finally{uploading=false;}
};
$('clear').onclick=async()=>{if(job){try{await post('/api/'+job+'/clear');}catch(e){info(e.message);return;}}
  sessionStorage.removeItem('qsm-task');job=null;refreshHistory().catch(()=>{});$('result').hidden=true;$('go').disabled=false;};
async function refreshHistory(){
  if(location.hostname!=='desktop-vgno2o1-1.tail9508d8.ts.net')return;
  const resp=await fetch('/api/mine',{cache:'no-store'});
  if(!resp.ok)return;
  const data=await resp.json(),select=$('pastJobs');
  select.replaceChildren();
  for(const [i,token] of data.jobs.entries()){
    const opt=document.createElement('option');opt.value=token;
    const stamp=data.dates?.[token];opt.textContent=(stamp?new Date(stamp*1000).toLocaleString('zh-CN'):(i===0?'最近一次':'较早任务'))+' · '+token.slice(-8);select.append(opt);
  }
  $('history').hidden=!data.jobs.length;
}
$('reopen').onclick=()=>{
  const selected=$('pastJobs').value;if(!selected||uploading)return;
  clearTimeout(timer);job=selected;sessionStorage.setItem('qsm-task',job);
  $('elapsed').textContent='';$('download').hidden=$('clear').hidden=true;$('go').disabled=true;poll();
};
async function connect(){
  if(location.hostname.endsWith('github.io')||location.protocol==='file:')return;
  try{const r=await fetch('/api/health',{cache:'no-store'});if(!(await r.json()).ready)return;}catch{return;}
  $('workspace').hidden=false;$('entry').href='#workspace';$('entry').textContent='选择影像文件 ↓';
  $('entryHelp').textContent='本工作站接收影像。可下载后立即删除任务，运行期间关闭浏览器不会中止重建。';
  refreshHistory().catch(()=>{});if(job){$('go').disabled=true;poll();}
}
connect();
