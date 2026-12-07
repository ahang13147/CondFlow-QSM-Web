'use strict';
const $=id=>document.getElementById(id);
const locale = document.documentElement.lang;
const catalog = JSON.parse($('workstationTranslations')?.textContent || '{}');
function t(value) {
  return catalog.messages?.[value] ?? value;
}

function serverText(value) {
  if (!value || locale !== 'en') return value;
  if (Object.hasOwn(catalog.messages || {}, value)) return t(value);
  for (const [prefix, translated] of Object.entries(catalog.prefixes || {})) {
    if (value.startsWith(prefix)) {
      const rest = value.slice(prefix.length);
      return translated + (/\p{Script=Han}/u.test(rest) ? serverText(rest) : rest);
    }
  }
  const unitNote = value.match(/^TE 原值为 (.+)，文件未注明单位；请按扫描记录换成毫秒。$/u);
  if (unitNote) return 'Recorded TE ' + unitNote[1] + ' has no unit. Check the scan record and enter the values in milliseconds.';
  return /\p{Script=Han}/u.test(value)
    ? t('工作站返回了无法识别的提示。请检查输入或联系管理员。')
    : value;
}
for(const input of document.querySelectorAll('.inputs input[type=file]')){
  const card=input.closest('label'),caption=card.querySelector('.pickedName'),action=card.querySelector('.pickAction');
  const update=()=>{
    const file=input.files[0];
    action.textContent=file?t('更换文件'):t('选择文件');
    caption.textContent=file?.name||t('或拖入此处');
    card.classList.toggle('picked',Boolean(file));
  };
  input.addEventListener('change',update);
  card.addEventListener('dragover',event=>{event.preventDefault();card.classList.add('over');});
  card.addEventListener('dragleave',()=>card.classList.remove('over'));
  card.addEventListener('drop',event=>{
    event.preventDefault();card.classList.remove('over');
    const incoming=event.dataTransfer.files;
    if(incoming.length!==1){caption.textContent=t('每个位置请选择一个文件');return;}
    input.files=incoming;input.dispatchEvent(new Event('change',{bubbles:true}));
  });
}
let job=sessionStorage.getItem('qsm-task'), shape=null, timer=null, uploading=false;
const fmt=n=>n>=60?(n/60).toFixed(1)+t(' 分钟'):n.toFixed(1)+t(' 秒');
function estimate(){
  if(!shape)return;
  const model=document.querySelector('[name=model]:checked').value;
  const offsets=model==='teacher'?[[0,0],[24,0],[0,24],[24,24]]:[[0,0]];
  const tiles=(s)=>offsets.reduce((a,o)=>a+s.reduce((p,n,i)=>p*(1+Math.max(0,Math.ceil((n+(o[i]||0)-64)/48))),1),0);
  const base=shape[0]*shape[1]<=240*240?[240,240,40]:[480,480,40];
  const ref=model==='teacher'?(base[0]===240?85.725:310.810):(base[0]===240?1.618:6.261);
  $('geometry').textContent=shape.join(' × ')+' · '+$('geometry').dataset.spacing+' mm · '+$('geometry').dataset.echoes+t(' 回波。按滑窗数折算，双 A6000 反演参考约 ')+fmt(ref*tiles(shape)/tiles(base))+t('；本工作站完整时间见任务结果。');
}
async function header(file){
  let stream=file.stream();
  if(file.name.toLowerCase().endsWith('.gz'))stream=stream.pipeThrough(new DecompressionStream('gzip'));
  const reader=stream.getReader(), bytes=new Uint8Array(348);
  let used=0;
  try{while(used<348){const {done,value}=await reader.read();if(done)throw Error();const n=Math.min(value.length,348-used);bytes.set(value.slice(0,n),used);used+=n;}}finally{reader.cancel().catch(()=>{});}
  const view=new DataView(bytes.buffer), le=view.getInt32(0,true)===348;
  if(view.getInt32(0,le)!==348||view.getInt16(40,le)!==4)throw Error(t('请选择同次扫描的四维多回波 NIfTI。'));
  const dims=[0,1,2,3].map(i=>view.getInt16(42+2*i,le));
  const spacing=[0,1,2].map(i=>Number(view.getFloat32(80+4*i,le).toFixed(5)));
  if(dims.some(v=>v<1)||spacing.some(v=>!Number.isFinite(v)||v<=0))throw Error(t('NIfTI 网格无效。'));
  return {dims,spacing,b0:direction(view,le,spacing)};
}
$('mag').onchange=async()=>{
  shape=null;imageHeader=null;
  try{
    const file=$('mag').files[0],h=await header(file);
    if(file!==$('mag').files[0])return;
    shape=h.dims.slice(0,3);$('geometry').dataset.echoes=h.dims[3];
    $('geometry').dataset.spacing=h.spacing.join(' × ');
    imageHeader=h;if(!imported?.spacing)$('protocolForm').elements.spacing.value=h.spacing.join(', ');describe();
    estimate();
  }catch{$('geometry').textContent=t('图像网格将在提交时由工作站核验。');}
};
document.querySelectorAll('[name=model]').forEach(x=>x.onchange=estimate);
let imported=null, importFile=null, importPromise=null, imageHeader=null, protocolRevision=0;
// Local preview for classic MATLAB files on GitHub Pages and earlier localhost services.
async function classicMat(file){
  const bytes=new Uint8Array(await file.arrayBuffer()),names=new Set(['TE_ms','TE_s','TE','TE_unit','vox','voxel_size_mm','voxel_size','resolution','zprjs','z_prjs','B0','B0_T','center_frequency_Hz','phase_unit','phase_sign','fat_suppressed','example_only','nEcho']);
  const decode=b=>new TextDecoder().decode(b).replace(/\0+$/g,'');
  if(decode(bytes.slice(0,64)).includes('MATLAB 7.3')||bytes[0]===137)throw Error(t('此文件为 MATLAB v7.3，请在新版工作站导入。'));
  const out={},DV=a=>new DataView(a.buffer,a.byteOffset,a.byteLength);
  let le=true,expanded=0;
  const types={1:['getInt8',1],2:['getUint8',1],3:['getInt16',2],4:['getUint16',2],5:['getInt32',4],6:['getUint32',4],7:['getFloat32',4],9:['getFloat64',8],12:['getBigInt64',8],13:['getBigUint64',8],16:['getUint8',1],17:['getUint16',2]};
  function vals(tag,chars){
    const t=types[tag.type];if(!t||tag.b.length%t[1]||tag.b.length/t[1]>64)throw Error(t('参数类型或尺寸不受支持。'));
    const v=DV(tag.b),a=Array.from({length:tag.b.length/t[1]},(_,i)=>Number(v[t[0]](i*t[1],le)));
    if(!a.every(Number.isFinite)||([12,13].includes(tag.type)&&!a.every(Number.isSafeInteger)))throw Error(t('参数含非有限值。'));
    return chars?String.fromCharCode(...a).replace(/\0+$/g,''):a;
  }
  function tag(a,pos){
    const v=DV(a);if(pos+8>a.length)throw Error(t('MAT 标签不完整。'));
    const word=v.getUint32(pos,le),small=word>>>16,type=small?(word&65535):word;
    const n=small||v.getUint32(pos+4,le),start=pos+(small?4:8);
    if((small&&small>4)||start+n>a.length)throw Error(t('MAT 标签长度不正确。'));
    return {b:a.subarray(start,start+n),type,next:small?pos+8:start+(type===15?n:Math.ceil(n/8)*8)};
  }
  const put=(k,v)=>{if(Object.hasOwn(out,k))throw Error(t('MAT 字段重复：')+k);out[k]=v;};
  async function elements(a,depth){
    for(let i=0;i<a.length;){
      const e=tag(a,i);i=e.next;
      if(e.type===15){
        if(depth)throw Error(t('MAT 压缩层级不受支持。'));
        const reader=new Blob([e.b]).stream().pipeThrough(new DecompressionStream('deflate')).getReader(),chunks=[];let count=0;
        try{for(;;){const {done,value}=await reader.read();if(done)break;expanded+=value.length;if(expanded>8*1024*1024)throw Error(t('参数 MAT 解压过大。'));chunks.push(value);count+=value.length;}}
        finally{reader.cancel().catch(()=>{});}
        const flat=new Uint8Array(count);let pos=0;for(const c of chunks){flat.set(c,pos);pos+=c.length;}
        await elements(flat,depth+1);
      }else if(e.type===14){
        const flags=tag(e.b,0),dims=tag(e.b,flags.next),name=tag(e.b,dims.next),k=decode(name.b);
        const f=DV(flags.b).getUint32(0,le),kind=f&255,shape=vals(dims,false);
        const extra=extraKey(k)&&kind>=6&&kind<=15&&!(f&2048)&&shape.filter(x=>x>1).length<=1&&shape.reduce((n,x)=>n*x,1)<=32;
        if(names.has(k)||guessField(k)||extra){if(f&2048)throw Error(t('不支持复数采集参数。'));put(k,vals(tag(e.b,name.next),(f&255)===4));}
      }
    }
  }
  if(bytes.length>=128&&['IM','MI'].includes(decode(bytes.subarray(126,128)))){
    le=decode(bytes.subarray(126,128))==='IM';await elements(bytes.subarray(128),0);
  }else{
    const v=DV(bytes);for(let pos=0;pos<bytes.length;){
      if(pos+20>bytes.length)throw Error(t('MAT 文件头无效。'));
      le=v.getUint32(pos,true)<1000;const m=v.getUint32(pos,le),t=[9,7,5,3,4,2][Math.floor(m/10)%10],count=v.getUint32(pos+4,le)*v.getUint32(pos+8,le),nl=v.getUint32(pos+16,le);
      if(!t||m>1052||v.getUint32(pos+12,le)!==0||nl<2||nl>128)throw Error(t('请选择常规采集参数 MAT。'));
      const begin=pos+20+nl,end=begin+count*types[t][1];if(end>bytes.length)throw Error(t('MAT 文件数据不完整。'));
      const k=decode(bytes.subarray(pos+20,begin));if(names.has(k)||guessField(k)||(extraKey(k)&&count<=32&&m%10===0&&(v.getUint32(pos+4,le)===1||v.getUint32(pos+8,le)===1)))put(k,vals({type:t,b:bytes.subarray(begin,end)},m%10===1));
      pos=end;
    }
  }
  const d={format:'MAT',notes:[]},one=k=>out[k]?.[0];
  function consistent(keys){
    const found=keys.filter(k=>Object.hasOwn(out,k));
    if(!found.length)return undefined;
    const first=out[found[0]];
    if(found.some(k=>JSON.stringify(out[k])!==JSON.stringify(first)))throw Error(t('MAT 字段冲突，请核对 ')+found.join(' / ')+'。');
    return first;
  }
  d.spacing=consistent(['voxel_size_mm','vox','voxel_size','resolution']);d.b0=consistent(['zprjs','z_prjs']);
  d.hz=one('center_frequency_Hz');d.field=consistent(['B0_T','B0'])?.[0];d.unit=out.phase_unit;d.sign=one('phase_sign');d.fat=one('fat_suppressed');d.echoes=one('nEcho');d.example=one('example_only')===1;
  const tes=[];if(out.TE_ms)tes.push(out.TE_ms);if(out.TE_s)tes.push(out.TE_s.map(v=>1000*v));
  if(out.TE){
    let unit=out.TE_unit;
    if(!unit&&out.B0&&out.vox&&out.z_prjs){unit='s';d.notes.push(t('本项目的四字段格式中 TE 以秒存储，已换算为毫秒。'));}
    if(unit==='s'||unit==='ms')tes.push(out.TE.map(v=>v*(unit==='s'?1000:1)));else d.notes.push(t('TE 原值 ')+out.TE.join(', ')+t(' 未注明单位，请按扫描记录填写毫秒。'));
  }
  if(tes.some(v=>v.length!==tes[0].length||v.some((x,i)=>Math.abs(x-tes[0][i])>1e-6)))throw Error(t('多组 TE 不一致。'));
  d.te=tes[0];if(d.te&&Math.min(...d.te)<.05){d.te=undefined;d.notes.push(t('首个 TE 小于 0.05 ms，请核对原始单位。'));}
  d.candidates=Object.fromEntries(Object.entries(out).filter(([k])=>!names.has(k)&&guessField(k)||(k==='TE'&&!d.te&&!d.notes.some(x=>x.includes('0.05')))));
  d.extraFields=Object.fromEntries(Object.entries(out).filter(([k,v])=>!names.has(k)&&!guessField(k)&&Array.isArray(v)).slice(0,32));
  if(!Object.keys(d.extraFields).length&&!Object.keys(d.candidates).length&&!d.te&&!d.spacing&&!d.field&&!d.b0&&!d.hz)throw Error(t('未找到可用的顶层采集参数；嵌套 MAT 请在新版工作站导入。'));
  return d;
}

const mappingTargets = {
  teMs:[t('回波时间 TE · 原单位 ms'),'te',1], teSec:[t('回波时间 TE · 原单位 s'),'te',1000],
  teUs:[t('回波时间 TE · 原单位 µs'),'te',0.001], spacing:[t('体素尺寸 · mm'),'spacing',1],
  b0:[t('B0 方向 · 原图像三轴单位向量'),'b0',1], field:[t('磁场强度 · T'),'field',1],
  hz:[t('中心频率 · 原单位 Hz'),'hz',1], mhz:[t('中心频率 · 原单位 MHz'),'hz',1e6],
  unit:[t('相位单位 · rad 或 deg'),'unit',1], sign:[t('相位符号 · +1 或 −1'),'sign',1],
  fat:[t('抑脂状态 · 0 或 1'),'fat',1], echoes:[t('回波数'),'echoes',1]
};
function extraKey(k){
  return /^[a-z][a-z0-9_]{0,62}$/i.test(k)&&!/patient|subject|birth|date|time.?stamp|identifier|accession|name|^id$/i.test(k);
}
function guessField(name){
  const k=name.toLowerCase().replace(/[^a-z0-9]/g,'');
  if(/^(?:te|echotimes?|echotiming)(?:ms|msec)$/.test(k))return 'teMs';
  if(/^(?:te|echotimes?|echotiming)[_ ]s$/i.test(name)||/^(?:te|echotimes?|echotiming)(?:sec|seconds)$/.test(k)||k==='tes')return 'teSec';
  if(/^(?:te|echotimes?|echotiming)us$/.test(k))return 'teUs';
  if(/^(?:te|echotimes?|echotiming)$/.test(k))return 'askTe';
  if(/^(?:voxel|vox|pixel)(?:size|sizes|spacing|dim|dims|dimension|dimensions|resolution)(?:mm)?$/.test(k))return 'spacing';
  if(/^(?:b0(?:direction|dir|orientation|vector)|zprojections?|zprojs?|zprjs?)$/.test(k))return 'b0';
  if(/^(?:b0t|(?:b0|field|magneticfield)(?:strengtht?|tesla))$/.test(k))return 'field';
  if(/^(?:center|central|centre|imaging|larmor|resonance)frequency/.test(k))return k.endsWith('mhz')?'mhz':k.endsWith('hz')?'hz':'askHz';
  if(/^phaseunits?$/.test(k))return 'unit';
  if(/^phase(?:sign|polarity)$/.test(k))return 'sign';
  if(/^fat(?:sat|suppression|suppressed)$/.test(k))return 'fat';
  if(k==='echocount')return 'echoes';
  return '';
}
function mapValue(key,raw){
  const [,target,factor]=mappingTargets[key];
  if(target==='unit'){
    const val=String(raw).toLowerCase().trim();
    if(['rad','radian','radians'].includes(val))return 'rad';
    if(['deg','degree','degrees'].includes(val))return 'deg';
    throw Error(t('相位单位需为 rad 或 deg。'));
  }
  if(!Array.isArray(raw)||!raw.every(Number.isFinite))throw Error(t('此字段需要数值。'));
  const a=raw.map(x=>x*factor);
  if(target==='te'&&a.length>=3&&a.length<=32&&a[0]>=0.05&&a.at(-1)<=500&&a.every((v,i)=>!i||v>a[i-1]))return a;
  if(target==='spacing'&&a.length===3&&a.every(v=>v>0))return a;
  if(target==='b0'&&a.length===3&&Math.abs(Math.hypot(...a)-1)<=.001)return a;
  if(a.length===1){
    const v=a[0];
    if(target==='field'&&v*42.57747892>40&&v*42.57747892<350||target==='hz'&&v>40e6&&v<350e6||
       target==='sign'&&[1,-1].includes(v)||target==='fat'&&[0,1].includes(v)||
       target==='echoes'&&Number.isInteger(v)&&v>=3&&v<=32)return v;
  }
  throw Error(t('数值的形状、范围或单位与所选参数不符。'));
}
let pendingMapping=false;
function reviewFields(d){
  const rows=$('mapRows');rows.replaceChildren();$('mapError').textContent='';
  const entries=Object.entries(d?.candidates||{});
  const extra=$('extraSelect');extra.replaceChildren(new Option(t('选择 MAT 中的字段'),''));
  for(const k of Object.keys(d?.extraFields||{}))extra.add(new Option(k,k));
  $('extraBox').hidden=extra.options.length<=1;
  pendingMapping=entries.length>0;$('reviewButton').hidden=!pendingMapping;
  if(!pendingMapping){if($('mapDialog').open)$('mapDialog').close();return;}
  for(const [name,value] of entries){
    const row=document.createElement('label'),title=document.createElement('strong'),raw=document.createElement('code'),sel=document.createElement('select');
    title.textContent=name;raw.textContent=Array.isArray(value)?value.map(x=>+x.toPrecision(9)).join(', '):value;
    const guess=guessField(name);
    sel.setAttribute('aria-label',name+t(' 的含义和单位'));sel.dataset.source=name;
    sel.add(new Option(guess==='askTe'?t('回波时间 · 请选择原始单位'):guess==='askHz'?t('中心频率 · 请选择原始单位'):t('请选择字段含义'),''));
    for(const [key,[label]] of Object.entries(mappingTargets))sel.add(new Option(label,key));
    sel.add(new Option(t('忽略此项，保留已有值或手工填写'),'skip'));
    sel.value=mappingTargets[guess]?guess:'';
    row.append(title,raw,sel);rows.append(row);
  }
  $('mapDialog').showModal();
}
$('reviewButton').onclick=()=>$('mapDialog').showModal();
$('extraAdd').onclick=()=>{
  const k=$('extraSelect').value,d=imported;if(!k||!d)return;
  d.candidates={...d.candidates,[k]:d.extraFields[k]};delete d.extraFields[k];reviewFields(d);
};
$('mapLater').onclick=()=>$('mapDialog').close();
$('mapApply').onclick=()=>{
  try{
    const d=imported;if(!d)return;
    const patch={};
    for(const sel of $('mapRows').querySelectorAll('select')){
      const key=sel.value,name=sel.dataset.source;
      if(!key)throw Error(t('请确认 ')+name+t(' 的含义和原始单位，或选择忽略。'));
      if(key==='skip')continue;
      const target=mappingTargets[key][1],value=mapValue(key,d.candidates[name]);
      const old=patch[target]??d[target];
      const same=(a,b)=>typeof a==='number'&&typeof b==='number'?Math.abs(a-b)<=1e-7*Math.max(1,Math.abs(a),Math.abs(b)):a===b;
      if(old!=null&&!(Array.isArray(old)&&Array.isArray(value)?old.length===value.length&&old.every((x,i)=>same(x,value[i])):same(old,value)))
        throw Error(name+t(' 与同一参数的另一记录冲突。请选择忽略其中一项，或核对文件后修改。'));
      patch[target]=value;
    }
    const checked={...d,...patch};
    if(checked.field&&checked.hz&&Math.abs(checked.hz/(checked.field*42.57747892e6)-1)>.02)throw Error(t('场强与中心频率不符，请检查 T、MHz 或 Hz。'));
    if(checked.echoes&&checked.te&&checked.echoes!==checked.te.length)throw Error(t('记录的回波数与 TE 个数不符，请核对两项。'));
    Object.assign(d,patch);d.candidates={};pendingMapping=false;$('reviewButton').hidden=true;$('mapDialog').close();
    const f=form.elements;
    for(const [key,val] of Object.entries(patch)){
      if(key==='echoes')continue;
      if(key==='field'||key==='hz'){f.freqtype.value=d.hz!=null?'center_frequency_Hz':'B0_T';f.freq.value=d.hz??d.field;}
      else f[key].value=Array.isArray(val)?val.map(x=>+x.toPrecision(9)).join(', '):String(val);
    }
    describe();$('editor').open=true;$('matmsg').textContent=t('已按确认结果填写。可在此修改数值，再下载或开始重建。');
    $('editor').scrollIntoView({block:'start'});
  }catch(e){$('mapError').textContent=e.message;}
};

const form=$('protocolForm');
$('editSource').onclick=()=>{$('editor').open=true;};
function parseSin(text){
  const rows=new Map(), mixes=new Set();
  const relevant=new Set(['nr_echoes','echo_times','voxel_sizes','output_resolutions']);
  for(const line of text.split(/\r?\n/)){
    const m=line.match(/^\s*(\d+)\s+(\d+)\s+(\d+):\s*(\w+)\s*:\s*(.*?)\s*$/);
    if(!m||!relevant.has(m[4]))continue;
    const key=[+m[1],+m[2],+m[3],m[4]].join('/'),v=m[5].split(/\s+/).map(Number);
    if(!v.every(Number.isFinite)||!m[5]||(rows.has(key)&&String(rows.get(key))!==String(v)))throw Error(t('SIN 字段无效或重复值冲突。'));
    rows.set(key,v);if(m[4]==='echo_times')mixes.add(+m[1]);
  }
  if(mixes.size!==1)throw Error(t('请选择只含一组多回波采集的 Philips SIN。'));
  const mix=[...mixes][0],get=(e,k)=>rows.get([mix,e,0,k].join('/'))||[],n=get(0,'nr_echoes')[0];
  if(!Number.isInteger(n)||n<3||n>32||[...rows.keys()].filter(k=>k.endsWith('/echo_times')).length!==n)throw Error(t('SIN 回波数量不完整。'));
  const te=Array.from({length:n},(_,i)=>get(i+1,'echo_times')[0]),sp=get(0,'voxel_sizes'),sz=get(0,'output_resolutions').slice(0,3);
  if(!te.every((v,i)=>Number.isFinite(v)&&v>0&&(!i||v>te[i-1]))||sp.length!==3||!sp.every(x=>x>0)||sz.length!==3||!sz.every(x=>Number.isInteger(x)&&x>0))throw Error(t('SIN 的 TE、分辨率或输出矩阵无效。'));
  return {format:'SIN',example:text.includes('CondFlow: synthetic field-only format example'),te,echoes:n,spacing:sp,shape:sz,notes:[t('请确认导出 NIfTI 的 B0 方向、场强或中心频率、相位单位、相位符号及抑脂方式。')]};
}
function populate(d){
  const f=form.elements,assign=(k,v)=>{f[k].value=v==null?'':Array.isArray(v)?v.map(x=>+Number(x).toPrecision(9)).join(', '):String(v);};
  assign('te',d.te);assign('spacing',d.spacing||imageHeader?.spacing);assign('b0',d.b0);
  assign('freqtype',d.hz!=null?'center_frequency_Hz':'B0_T');assign('freq',d.hz??d.field);
  assign('unit',d.unit);assign('sign',d.sign);assign('fat',d.fat);
}
function crosscheck(d,h,fields){
  if(!h)return;
  const n=h.dims[3],te=fields?.TE_ms||d?.te;
  if((d?.echoes&&n!==d.echoes)||(te&&n!==te.length))throw Error(t('回波数不匹配：图像有 ')+n+t(' 个回波，参数记录了 ')+(d?.echoes||te.length)+t(' 个。请选择同一次采集。'));
  if(d?.shape&&d.shape.some((v,i)=>v!==h.dims[i]))throw Error(t('SIN 输出矩阵 ')+d.shape.join(' × ')+t(' 与 NIfTI ')+h.dims.slice(0,3).join(' × ')+t(' 不一致。若已另行重建，请使用最终图像对应的参数 MAT。'));
  const sp=fields?.voxel_size_mm||d?.spacing;
  if(sp&&sp.some((v,i)=>Math.abs(v-h.spacing[i])>.001+.002*h.spacing[i]))throw Error(t('参数体素尺寸与 NIfTI 不一致，请核实实际输出网格。'));
}
function describe(){
  if(!imported)return;
  const d=imported;let msg=[d.format+t(' 已读取'),d.te?t('TE（ms） ')+d.te.map(v=>+v.toPrecision(8)).join(', '):'',d.spacing?t('体素（mm） ')+d.spacing.join(' × '):'',d.shape?t('矩阵 ')+d.shape.join(' × '):'',...(d.notes||[]).map(serverText)].filter(Boolean).join(' · ');
  try{crosscheck(d,imageHeader);}catch(e){msg+=' '+e.message;}
  $('sourceStatus').textContent=msg;
  $('protocolInfo').textContent=msg;
}
async function chooseProtocol(file){
  const rev=++protocolRevision;reviewFields(null);
  imported=null;importFile=file||null;$('matmsg').textContent='';populate({});
  $('sourceStatus').textContent=$('protocolInfo').textContent=file?t('正在读取协议…'):'';
  if(!file)return;
  try{
    if(file.size>1048576)throw Error(t('请选择不超过 1 MiB 的采集参数文件。'));
    let d;
    if(/\.sin$/i.test(file.name))d=parseSin(await file.text());
    else if(/\.mat$/i.test(file.name)){
      if(location.hostname.endsWith('github.io')||location.protocol==='file:')d=await classicMat(file);
      else{
        const r=await fetch('/api/protocol/mat',{method:'POST',headers:{'X-QSM':'workstation'},body:file});
        if(r.status===404)d=await classicMat(file);
        else{
          const v=await r.json();
          if(!r.ok)throw Error(serverText(v.error)||t('无法解析 MAT。'));
          d=v;
        }
      }
    }else throw Error(t('请选择 .mat 或 Philips .sin。'));
    if(rev!==protocolRevision)return;
    imported=d;populate(d);describe();
    if(d.example)throw Error(t('这是字段示例，请选择本次采集的实际参数。'));
    reviewFields(d);
    if(!d.te||!d.b0||(!d.hz&&!d.field)||!d.unit||d.sign==null||d.fat==null){
      $('editor').open=true;$('protocolInfo').textContent+=t(' 请在下方采集参数区补齐空项。');
    }
  }catch(e){
    if(rev!==protocolRevision)return;
    imported=null;$('sourceStatus').textContent=$('protocolInfo').textContent=e.message;
  }
}
$('params').onchange=()=>{importPromise=chooseProtocol($('params').files[0]);};
$('protocolSource').onchange=()=>{
  const file=$('protocolSource').files[0];if(!file)return;
  const dt=new DataTransfer();dt.items.add(file);$('params').files=dt.files;
  $('params').dispatchEvent(new Event('change',{bubbles:true}));
};
$('directionFromHeader').onclick=()=>{
  if(!imageHeader?.b0){$('matmsg').textContent=t('请先选择含有效 sform 或 qform 的幅度图，或从重建记录填写方向。');return;}
  form.elements.b0.value=imageHeader.b0.join(', ');$('matmsg').textContent=t('采用 NIfTI 定义的头脚轴；请确认本次扫描的 B0 与该轴平行。');
};
function direction(view,le,spacing){
  let row;
  if(view.getInt16(254,le)>0){
    const norm=[0,1,2].map(i=>Math.hypot(...[0,1,2].map(j=>view.getFloat32(280+16*j+4*i,le))));
    if(norm.some(x=>!(x>0)))return null;
    row=norm.map((v,i)=>view.getFloat32(312+4*i,le)/v);
  }else if(view.getInt16(252,le)>0){
    let [b,c,d]=[256,260,264].map(i=>view.getFloat32(i,le)),sum=b*b+c*c+d*d;
    if(sum>1){const scale=Math.sqrt(sum);b/=scale;c/=scale;d/=scale;}
    const a=Math.sqrt(Math.max(0,1-sum)),q=view.getFloat32(76,le)<0?-1:1;
    row=[2*(b*d-a*c),2*(c*d+a*b),(a*a-b*b-c*c+d*d)*q];
  }
  if(!row||Math.abs(Math.hypot(...row)-1)>.001)return null;
  return row.map(x=>+x.toFixed(7));
}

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
function readFields(){
  const f=new FormData($('protocolForm'));
  const vec=k=>String(f.get(k)).trim().split(/[\s,，;；]+/).map(Number);
  const te=vec('te'),sp=vec('spacing'),b=vec('b0'),freq=Number(f.get('freq')),delta=te.slice(1).map((x,i)=>x-te[i]),avg=(te.at(-1)-te[0])/(te.length-1);
  const hz=f.get('freqtype')==='B0_T'?freq*42.57747892e6:freq;
  if(![...te,...sp,...b,hz].every(Number.isFinite)||te.length<3||te.length>32||te[0]<=0||te.at(-1)>500||delta.some(x=>x<=0||Math.abs(x-avg)>.005)||sp.length!==3||sp.some(x=>x<=0)||b.length!==3||Math.abs(Math.hypot(...b)-1)>.001||hz<=40e6||hz>=350e6){
    throw Error(t('请检查等间隔 TE、三轴正分辨率、单位方向向量及磁场参数。'));
  }
  if(!['rad','deg'].includes(f.get('unit'))||!['1','-1'].includes(f.get('sign'))||!['0','1'].includes(f.get('fat')))throw Error(t('请确认相位单位、相位符号及抑脂方式。'));
  return {TE_ms:te,voxel_size_mm:sp,zprjs:b,[f.get('freqtype')]:[freq],phase_unit:f.get('unit'),phase_sign:[+f.get('sign')],fat_suppressed:[+f.get('fat')]};
}
function normalizedMat(){
  if(pendingMapping){if(!$('mapDialog').open)$('mapDialog').showModal();throw Error(t('请先确认医院字段的含义和单位。'));}
  if(importFile&&!imported)throw Error($('sourceStatus').textContent||t('请重新选择参数文件。'));
  if(imported?.example)throw Error(t('请选择本次采集的实际参数。'));
  crosscheck(imported,imageHeader);
  const fields=readFields();crosscheck(imported,imageHeader,fields);
  return new File(Object.entries(fields).map(([k,v])=>matrix(k,v)),'params.mat');
}
$('protocolForm').onsubmit=e=>{
  e.preventDefault();
  let blob;
  try{blob=normalizedMat();}catch(err){$('matmsg').textContent=err.message;return;}

  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='params.mat';a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
  $('matmsg').textContent=t('已生成。本协议可供相同采集设置重复使用。');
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
      req.ontimeout=()=>reject(Error(t('此段上传超时。')));
    }
    req.upload.onprogress=e=>{
      if(!e.lengthComputable)return;
      const loaded=(chunk?.start||0)+e.loaded,total=chunk?.total||e.total;const pct=Math.floor(100*loaded/total);
      const rate=loaded/Math.max((performance.now()-(chunk?.began||start))/1000,.1);
      const remaining=rate>0&&pct<100
        ? t(' · 约剩 {time}').replace('{time}',fmt((total-loaded)/rate))
        : '';
      info(name+t(' 上传 ')+pct+'%'+remaining,0);
    };
    req.onload=()=>{try{const d=JSON.parse(req.responseText);if(req.status<200||req.status>=300)throw Error(serverText(d.error)||t('上传失败'));resolve(d);}catch(e){reject(e);}};
    req.onerror=()=>reject(Error(t('上传连接中断，请重新提交。')));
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
        info(name+t(' 网络波动，正在重传当前分段…'),0);
        await new Promise(r=>setTimeout(r,1000*(attempt+1)));
      }
    }
  }
}
async function post(path,body){
  const r=await fetch(path,{method:'POST',headers:{'X-QSM':'workstation'},body});
  const data=await r.json();if(!r.ok)throw Error(serverText(data.error)||t('请求未能完成。'));return data;
}
function info(msg,step){$('result').hidden=false;$('progress').textContent=serverText(msg);taskStep(msg,step);}
async function poll(){
  clearTimeout(timer);const requested=job;if(!requested)return;
  try{
    const r=await fetch('/api/'+requested+'/status',{cache:'no-store'});if(job!==requested)return;if(r.status===404){info(t('任务已过期或已删除。'));$('go').disabled=false;$('clear').hidden=true;return;}
    if(r.status===401&&online){goToLogin();return;}if(!r.ok)throw Error(t('暂时无法读取任务。'));
    const d=await r.json();if(job!==requested)return;info(d.error||d.stage);
    if(d.done||d.error){refreshHistory().catch(()=>{});$('go').disabled=false;$('clear').hidden=false;
      if(d.done){$('download').href='/api/'+job+'/qsm.nii';$('download').hidden=false;
        $('elapsed').textContent=t('预处理 ')+fmt(d.pre)+t(' · 反演进程（含加载和写盘） ')+fmt(d.inversion)+t(' · 完整处理 ')+fmt(d.total);}
      return;
    }
  }catch(e){if(job!==requested)return;info(t('暂时连不上工作站，正在重新查询已提交的任务…'));timer=setTimeout(poll,5000);return;}
  timer=setTimeout(poll,2000);
}
$('study').onsubmit=async e=>{
  e.preventDefault();if(uploading)return;
  $('elapsed').textContent='';$('download').hidden=$('clear').hidden=true;$('go').disabled=true;
  uploading=true;clearTimeout(timer);job=null;sessionStorage.removeItem('qsm-task');$('activeTitle').textContent=$('caseTitle').value.trim()||t('本次重建');
  try{
    const m=$('mag').files[0],ph=$('ph').files[0],source=$('params').files[0];
    if(!m||!ph||!source)throw Error(t('请选择幅度图、相位图和参数文件。'));
    if(importFile!==source)importPromise=chooseProtocol(source);
    await importPromise;
    imageHeader=await header(m);const phHead=await header(ph);
    if(phHead.dims.some((v,i)=>v!==imageHeader.dims[i]))throw Error(t('两份 NIfTI 的矩阵或回波数不一致。'));
    const files=[m,ph,normalizedMat()];
    if(!files.slice(0,2).every(f=>/\.nii(\.gz)?$/i.test(f.name))||!files[2].name.toLowerCase().endsWith('.mat'))throw Error(t('请选择两份 NIfTI 和一份 MAT 文件。'));
    const title=$('caseTitle').value.trim(),model=document.querySelector('[name=model]:checked').value,keep=online&&$('keepResult').checked;
    job=(await post('/api/new',online?JSON.stringify({title,keep:$('keepResult').checked}):undefined)).id;
    showDetail({title:title||t('重建任务 ')+job.slice(-6).toUpperCase(),created:Date.now()/1000,model,keep});
    for(const [i,key] of ['mag','ph','params'].entries()){
      info(t('正在传输 ')+key+t(' 到工作站…'),0);
      const ext=key==='params'?'.mat':files[i].name.toLowerCase().endsWith('.gz')?'.nii.gz':'.nii';
      await uploadFile('/api/'+job+'/'+key+ext,files[i],key);
    }
    await post('/api/'+job+'/run',JSON.stringify({model}));
    rememberLocal({id:job,title:$('activeTitle').textContent,model,created:Math.floor(Date.now()/1000),status:'queued'});
    sessionStorage.setItem('qsm-task',job);refreshHistory().catch(()=>{});await poll();
  }catch(err){
    if(job){await post('/api/'+job+'/clear').catch(()=>{});job=null;}
    if(!job&&pane!=='task'){$('workspace').querySelector('.upload-sheet').append($('result'));}
    info(err.message);$('go').disabled=false;
  }finally{uploading=false;if(pane==='compose')$('go').disabled=false;renderRows();}
};
let records=[],filter='all',limit=12,pane='compose',removeId=null,account=null;
const online=location.hostname==='desktop-vgno2o1-1.tail9508d8.ts.net';
function clearSessionView(){
  clearTimeout(timer);
  job=null;
  sessionStorage.removeItem('qsm-task');
}
function goToLogin(){
  clearSessionView();
  location.replace('/login');
}
if(online){
  // An authenticated document restored by Back must check the current session.
  window.addEventListener('pagehide',event=>{
    if(event.persisted)document.body.style.visibility='hidden';
  });
  window.addEventListener('pageshow',async event=>{
    if(!event.persisted)return;
    try{
      const response=await fetch('/api/account',{cache:'no-store'});
      if(response.status===401){goToLogin();return;}
      if(response.ok&&(await response.json()).username===account){
        document.body.style.removeProperty('visibility');
        return;
      }
    }catch{}
    location.reload();
  });
}
const states={upload:t('上传中'),queued:t('排队中'),running:t('重建中'),done:t('已完成'),error:t('失败'),expired:t('文件已清理')};
const paneNames={compose:t('新建重建'),library:t('我的结果箱'),guide:t('使用手册'),task:t('任务详情')};
function activate(next){
  if(!Object.hasOwn(paneNames,next))next='compose';
  if(next==='task'&&!job)next='library';
  pane=next;document.body.dataset.pane=next;$('paneTitle').textContent=$('breadName').textContent=paneNames[next];
  $('guideManual').hidden=next!=='guide';
  $('taskDetail').hidden=next!=='task';$('resultsBox').hidden=next!=='library';$('workspace').hidden=next!=='compose';
  for(const btn of $('deskRail').querySelectorAll('[data-pane]')){
    if(btn.dataset.pane===(next==='task'?'library':next))btn.setAttribute('aria-current','page');else btn.removeAttribute('aria-current');
  }
  if(next==='compose'&&!uploading){$('go').disabled=false;}
  if(next==='library')refreshHistory().catch(showArchiveError);
}
function navigate(next){
  if(location.hash==='#'+next)activate(next);else location.hash=next;
  window.scrollTo({top:0,behavior:'instant'});
}
for(const btn of document.querySelectorAll('[data-pane]'))btn.onclick=()=>navigate(btn.dataset.pane);
const guide = $('guideManual');
const guideSections = [...guide.querySelectorAll('.guide-section')];
const guideLinks = [...guide.querySelectorAll('.guide-toc a')];
let guideScrollFrame = 0;
let anchorScrollY = null;

function openLocation(){
  const anchor=location.hash.slice(1);
  const target=$(anchor);
  const section=target?.closest('.guide-section');
  if(section&&guide.contains(section)){
    activate('guide');
    target.scrollIntoView({block:'start',behavior:'instant'});
    anchorScrollY=window.scrollY;
    markGuideSection(section.id);
  }else if(anchor==='editor'){
    activate('compose');
    target.open=true;
    target.scrollIntoView({block:'start'});
  }else if(Object.hasOwn(paneNames,anchor)||!anchor||anchor==='workspace'){
    activate(anchor);
    if(anchor==='guide'){
      markGuideSection('guide-quick');
      window.scrollTo({top:0,behavior:'instant'});
      anchorScrollY=window.scrollY;
    }
  }
}
function markGuideSection(id){
  for(const link of guideLinks){
    if(link.hash==='#'+id)link.setAttribute('aria-current','location');
    else link.removeAttribute('aria-current');
  }
}
function updateGuidePosition(){
  if(pane!=='guide'||guideScrollFrame)return;
  guideScrollFrame=requestAnimationFrame(()=>{
    guideScrollFrame=0;
    if(pane!=='guide'||window.scrollY===anchorScrollY)return;
    anchorScrollY=null;
    const readingLine=Math.min(144,window.innerHeight*.23);
    const atEnd=window.scrollY>0&&Math.ceil(window.scrollY+window.innerHeight)>=document.scrollingElement.scrollHeight-2;
    let section=guideSections[0];
    if(atEnd)section=guideSections.at(-1);
    else{
      for(const candidate of guideSections){
        if(candidate.getBoundingClientRect().top>readingLine)break;
        section=candidate;
      }
    }
    markGuideSection(section.id);
  });
}
window.addEventListener('scroll',updateGuidePosition,{passive:true});
window.addEventListener('resize',updateGuidePosition);
for(const link of guideLinks){
  link.addEventListener('click',event=>{
    if(pane==='guide'&&link.hash===location.hash){
      event.preventDefault();
      openLocation();
      $(link.hash.slice(1)).focus({preventScroll:true});
    }
  });
}
window.addEventListener('hashchange',()=>{
  if(document.body.classList.contains('connected'))openLocation();
});
$('returnBox').onclick=()=>navigate('library');
$('toLibrary').onclick=()=>navigate('library');
function showArchiveError(){$('archiveStatus').textContent=t('暂时无法读取任务记录，请点击刷新。');}
function localList(){
  try{return JSON.parse(localStorage.getItem('condflow-local-results')||'[]');}catch{return [];}
}
function rememberLocal(entry){
  if(online)return;
  const rows=localList().filter(r=>r.id!==entry.id);
  localStorage.setItem('condflow-local-results',JSON.stringify([entry,...rows]));
}
function stateOf(d){return d.error?'error':d.done?'done':d.stage?.includes('排队')?'queued':'running';}
function el(tag,cls,txt){const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e;}
function localizedTaskTitle(row) {
  const suffix = row.id?.slice(-6).toUpperCase();
  return suffix && row.title === '重建任务 ' + suffix ? t('重建任务 ') + suffix : row.title;
}
function renderRows(){
  const rows=$('archiveRows');rows.replaceChildren();
  const visible=records.filter(r=>filter==='all'||(filter==='active'?['queued','running','upload'].includes(r.status):r.status==='done'));
  $('archiveStatus').textContent=visible.length?t('共 ')+visible.length+t(' 项任务'):filter==='all'?t('结果箱里还没有任务。提交一次重建后，可以在这里查看进度并下载 QSM。'):t('当前筛选下没有任务。');
  $('moreRows').hidden=visible.length<=limit;
  for(const r of visible.slice(0,limit)){
    const row=el('article','record'),main=el('div','record-name'),meta=el('p','record-meta');
    const when=new Date(r.created*1000).toLocaleString(locale,{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
    main.append(el('h3','',localizedTaskTitle(r)));meta.textContent=[when,r.model==='teacher'?t('D48 教师'):r.model==='current'?t('R1 蒸馏'):null,r.total!=null?t('用时 ')+fmt(r.total):null].filter(Boolean).join('　');main.append(meta);
    const status=el('span','record-state '+r.status,states[r.status]||r.status);
    const data=el('div','record-files');data.append(status);
    if(r.ready)data.append(el('small','',r.saved?t('QSM 已长期保存'):t('临时文件 · 约 24 小时')));
    if(r.stage&&['running','error'].includes(r.status))data.append(el('small','',serverText(r.stage)));
    const actions=el('div','record-actions');
    if(r.ready){const a=el('a','record-download',t('下载 QSM'));a.href='/api/'+r.id+'/qsm.nii';a.download='qsm.nii';actions.append(a);}
    if(['queued','running','done','error'].includes(r.status)){
      const inspect=el('button','quiet',t('查看进度'));inspect.disabled=uploading;inspect.onclick=()=>openRecord(r);actions.append(inspect);
    }
    if(['expired','error','done'].includes(r.status)){
      const del=el('button','quiet',t('删除'));del.onclick=()=>askRemove(r.id);actions.append(del);
    }
    row.append(main,data,actions);rows.append(row);
  }
}
$('refreshBox').onclick=()=>refreshHistory().catch(showArchiveError);
$('moreRows').onclick=()=>{limit+=12;renderRows();};
for(const btn of document.querySelectorAll('[data-filter]'))btn.onclick=()=>{
  filter=btn.dataset.filter;limit=12;
  for(const b of document.querySelectorAll('[data-filter]'))b.setAttribute('aria-pressed',String(b===btn));
  renderRows();
};
let archiveTick=0;
async function refreshHistory(){
  const seq=++archiveTick;let items;
  if(online){
    const r=await fetch('/api/mine',{cache:'no-store',signal:AbortSignal.timeout(6000)});
    if(r.status===401){goToLogin();return;}
    if(!r.ok)throw Error(t('结果箱暂时无法读取'));
    items=(await r.json()).items;
    if(!Array.isArray(items))throw Error(t('工作站正在更新'));
  }else{
    const list=localList();
    items=await Promise.all(list.map(async row=>{
      const r=await fetch('/api/'+row.id+'/status',{cache:'no-store'});
      if(r.status===404)return {...row,status:'expired',ready:false};
      if(!r.ok)return row;
      const d=await r.json();return {...row,...d,status:stateOf(d),ready:!!d.done};
    }));
  }
  if(seq!==archiveTick)return;records=items;renderRows();
}
function showDetail(row){
  $('activeTitle').textContent=localizedTaskTitle(row);
  $('detailModel').textContent=row.model==='teacher'?t('D48 教师'):row.model==='current'?t('R1 蒸馏'):t('历史任务未记录');
  $('detailDate').textContent=row.created?new Date(row.created*1000).toLocaleString(locale,{hour12:false}):'—';
  $('detailKeep').textContent=row.keep?t('最终 QSM 长期保存，删除任务时移除'):t('结果文件约 24 小时后清理');
  $('detailMount').append($('result'));$('result').hidden=false;navigate('task');
}
function openRecord(row){
  if(uploading)return;
  clearTimeout(timer);job=row.id;sessionStorage.setItem('qsm-task',job);$('activeTitle').textContent=localizedTaskTitle(row);
  $('download').hidden=$('clear').hidden=true;$('elapsed').textContent='';$('go').disabled=true;
  showDetail(row);poll();
}
function askRemove(id){if(!id)return;$('removeDialog').querySelector('p').textContent=t('该任务的影像、已保存的 QSM 和结果箱记录将一并删除。');removeId=id;$('removeDialog').showModal();}
$('cancelRemove').onclick=()=>$('removeDialog').close();
$('confirmRemove').onclick=async()=>{
  const id=removeId;if(!id)return;$('confirmRemove').disabled=true;
  try{
    if(online||!localList().some(r=>r.id===id)||!records.some(r=>r.id===id&&r.status==='expired'))await post('/api/'+id+'/clear');
    if(!online)localStorage.setItem('condflow-local-results',JSON.stringify(localList().filter(r=>r.id!==id)));
    if(job===id){job=null;clearTimeout(timer);sessionStorage.removeItem('qsm-task');$('result').hidden=true;$('go').disabled=false;}
    await refreshHistory();$('removeDialog').close();if(pane==='task'&&!job)navigate('library');
  }catch(err){$('removeDialog').querySelector('p').textContent=err.message;}finally{$('confirmRemove').disabled=false;}
};
$('clear').onclick=()=>askRemove(job);
function taskStep(msg,override){
  const step=override??(/完成/.test(msg)?4:/反演|写入/.test(msg)?3:/分割|拟合|检查输入|背景场|局部场|定向/.test(msg)?2:/排队/.test(msg)?1 :/上传|传输|重传/.test(msg)?0:-1);
  $('taskTrack').hidden=step<0;
  [...$('taskTrack').children].forEach((li,i)=>li.className=i===step?'now':i<step?'passed':'');
}

const statusBadge=document.querySelector('#deskHead .systemState');
const heartbeatMs=30000;
let healthCheck=null;

function setConnectionStatus(state){
  const labels={
    checking:t('正在检查工作站连接'),
    online:t('工作站已连接'),
    offline:t('暂时无法连接工作站'),
  };
  if(statusBadge.dataset.state===state)return;
  statusBadge.dataset.state=state;
  statusBadge.textContent=labels[state];
}

async function readHealth(){
  const response=await fetch('/api/health',{cache:'no-store',signal:AbortSignal.timeout(6000)});
  if(response.status===401&&online){goToLogin();return null;}
  if(!response.ok)return null;
  const service=await response.json();
  return service.ready===true?service:null;
}
function checkConnection(){
  if(healthCheck)return healthCheck;
  healthCheck=readHealth().catch(()=>null).then(service=>{
    setConnectionStatus(service?'online':'offline');
    return service;
  }).finally(()=>{healthCheck=null;});
  return healthCheck;
}

if(location.hash==='#editor')$('editor').open=true;
async function connect(){
  if(location.hostname.endsWith('github.io')||location.protocol==='file:')return;
  const checking=checkConnection();
  if(online){
    try{
      const response=await fetch('/api/account',{cache:'no-store',signal:AbortSignal.timeout(6000)});
      if(response.status===401){goToLogin();return;}
      if(!response.ok)return;
      account=(await response.json()).username;
    }catch{return;}
  }
  const service=online?{protocolImport:true}:await checking;
  if(!service)return;
  if(!['127.0.0.1','localhost'].includes(location.hostname)||service.protocolImport)document.querySelectorAll('[data-input]').forEach(a=>{a.href='/example-input/'+a.dataset.input;});
  if(['127.0.0.1','localhost'].includes(location.hostname)&&!service.protocolImport){for(const a of document.querySelectorAll('a[href="hospital_example.mat"],a[href="philips_example.sin"]'))a.href='https://ahang13147.github.io/CondFlow-QSM-Web/'+a.getAttribute('href');}
  $('workspace').hidden=false;$('entry').href='#workspace';$('entry').textContent=t('选择影像文件 ↓');
  $('entryHelp').textContent=t('本工作站接收影像。可下载后立即删除任务，运行期间关闭浏览器不会中止重建。');
  document.body.classList.add('connected');$('result').before($('editor'));
  $('scanHolder').append(document.querySelector('.hero figure'));
  if(online){
    $('exitForm').hidden=$('keepRow').hidden=false;
    $('keepHint')?.removeAttribute('hidden');
    $('exitForm').addEventListener('submit',clearSessionView);
  }
  if(!online)$('identityLabel').textContent=t('单用户模式');
  $('identityName').textContent=account||t('本机工作站');$('avatar').textContent=(account||t('本')).slice(0,1).toUpperCase();
  $('deskRail').hidden=$('deskHead').hidden=false;
  document.querySelectorAll('[data-guide-workspace]').forEach(link=>{link.hidden=false;});
  activate('compose');
  openLocation();
  const loadingHistory=refreshHistory().then(()=>{
    if(!job)return;
    const record=records.find(item=>item.id===job);
    if(!record){clearSessionView();return;}
    if(location.hash==='#task')showDetail(record);
    else $('activeTitle').textContent=localizedTaskTitle(record);
    poll();
  }).catch(showArchiveError);
  if(location.hash==='#task')await loadingHistory;
  setInterval(()=>{if(document.visibilityState==='visible'&&pane==='library')refreshHistory().catch(showArchiveError);},15000);
  setInterval(checkConnection,heartbeatMs);
  window.addEventListener('online',checkConnection);
  if(online)window.addEventListener('offline',()=>setConnectionStatus('offline'));
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState==='visible')checkConnection();
  });
  return true;
}

async function openWorkbench(){
  const entry=document.body.dataset.workstationEntry;
  if(!entry){await connect();return;}
  const opening=$('workstationOpening');
  const began=performance.now();
  const slow=setTimeout(()=>{
    $('openingMessage').textContent=t('连接稍慢，正在准备工作台。');
  },4500);
  let ready=false;
  try{ready=await connect();}
  catch(error){console.error('Could not open the workstation.',error);}
  finally{clearTimeout(slow);}
  if(!ready){
    $('openingHeading').textContent=t('暂时无法打开工作台');
    $('openingMessage').textContent=t('请确认网络连接后重新加载。');
    opening.classList.add('opening-error');
    return;
  }
  if(entry==='welcome'){
    $('openingMessage').textContent=t('工作台已就绪');
    const firstPaint=performance.getEntriesByName('first-contentful-paint','paint')[0]?.startTime;
    const remaining=1900-(performance.now()-(firstPaint??began));
    if(remaining>0)await new Promise(resolve=>setTimeout(resolve,remaining));
    const url=new URL(location.href);
    url.searchParams.delete('welcome');
    history.replaceState(history.state,'',url);
  }
  delete document.body.dataset.workstationEntry;
  if(matchMedia('(prefers-reduced-motion: reduce)').matches){
    opening.hidden=true;
  }else{
    opening.classList.add('opening-exit');
    setTimeout(()=>{opening.hidden=true;},180);
  }
}
openWorkbench();
