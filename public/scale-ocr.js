// On-device OCR only: all code/models are served from this origin.
const SCALE_FIELDS={"wt": {"label": "体重", "unit": "kg", "min": 20, "max": 350, "group": "基本・体組成"}, "bmi": {"label": "BMI", "unit": "", "min": 5, "max": 100, "group": "基本・体組成", "match": "BMI"}, "bf": {"label": "体脂肪率", "unit": "%", "min": 1, "max": 75, "group": "基本・体組成", "match": "体脂肪率"}, "skeletal_muscle": {"label": "骨格筋量", "unit": "kg", "min": 1, "max": 150, "group": "基本・体組成", "match": "骨格筋量"}, "vis": {"label": "内臓脂肪レベル", "unit": "", "min": 1, "max": 60, "group": "基本・体組成", "match": "内臓脂肪"}, "asm_index": {"label": "四肢骨格筋指数", "unit": "kg/m²", "min": 1, "max": 30, "group": "基本・体組成", "match": "四肢骨格筋"}, "waist_ratio": {"label": "推定ウエスト比", "unit": "", "min": 0.1, "max": 3, "group": "基本・体組成", "match": "推定ウエス"}, "body_frame": {"label": "体格", "unit": "", "min": 0, "max": 0, "group": "基本・体組成", "text": true, "match": "体格"}, "body_shape": {"label": "体型", "unit": "", "min": 0, "max": 0, "group": "基本・体組成", "text": true, "match": "体型"}, "bmr": {"label": "基礎代謝率", "unit": "kcal/日", "min": 100, "max": 6000, "group": "基本・体組成", "match": "基礎代謝率"}, "body_water": {"label": "体内水分率", "unit": "%", "min": 1, "max": 90, "group": "基本・体組成", "match": "体内水分率"}, "bone_mineral": {"label": "骨塩量", "unit": "kg", "min": 0.1, "max": 15, "group": "基本・体組成", "match": "骨塩量"}, "protein": {"label": "タンパク質率", "unit": "%", "min": 1, "max": 50, "group": "基本・体組成", "match": "タンパク質"}, "lean_mass": {"label": "除脂肪体重", "unit": "kg", "min": 1, "max": 300, "group": "基本・体組成", "match": "除脂肪体重"}, "body_age": {"label": "体年齢", "unit": "歳", "min": 1, "max": 130, "group": "基本・体組成", "match": "体年齢"}, "pulse_am": {"label": "測定時心拍数", "unit": "bpm", "min": 20, "max": 250, "group": "基本・体組成", "match": "心拍数"}, "water_mass": {"label": "水分量", "unit": "kg", "min": 0, "max": 300, "group": "身体組成（kg）"}, "protein_mass": {"label": "タンパク質量", "unit": "kg", "min": 0, "max": 300, "group": "身体組成（kg）"}, "fat_mass": {"label": "脂肪量", "unit": "kg", "min": 0, "max": 300, "group": "身体組成（kg）"}, "composition_bone": {"label": "骨塩量（身体組成欄）", "unit": "kg", "min": 0, "max": 300, "group": "身体組成（kg）"}, "fat_total": {"label": "部位別体脂肪 合計", "unit": "kg", "min": 0, "max": 300, "group": "部位別体脂肪"}, "fat_right_arm": {"label": "右腕", "unit": "kg", "min": 0, "max": 150, "group": "部位別体脂肪"}, "fat_left_arm": {"label": "左腕", "unit": "kg", "min": 0, "max": 150, "group": "部位別体脂肪"}, "fat_trunk": {"label": "胴体", "unit": "kg", "min": 0, "max": 150, "group": "部位別体脂肪"}, "fat_right_leg": {"label": "右脚", "unit": "kg", "min": 0, "max": 150, "group": "部位別体脂肪"}, "fat_left_leg": {"label": "左脚", "unit": "kg", "min": 0, "max": 150, "group": "部位別体脂肪"}, "muscle_total": {"label": "部位別骨格筋 合計", "unit": "kg", "min": 0, "max": 300, "group": "部位別骨格筋"}, "muscle_right_arm": {"label": "右腕", "unit": "kg", "min": 0, "max": 150, "group": "部位別骨格筋"}, "muscle_left_arm": {"label": "左腕", "unit": "kg", "min": 0, "max": 150, "group": "部位別骨格筋"}, "muscle_trunk": {"label": "胴体", "unit": "kg", "min": 0, "max": 150, "group": "部位別骨格筋"}, "muscle_right_leg": {"label": "右脚", "unit": "kg", "min": 0, "max": 150, "group": "部位別骨格筋"}, "muscle_left_leg": {"label": "左脚", "unit": "kg", "min": 0, "max": 150, "group": "部位別骨格筋"}};
let scaleJob=0,scaleBusy=false,scaleWorker=null,scalePreviewURL=null,scaleScriptPromise=null;
function scaleMessage(text){document.getElementById('scale-message').textContent=text}
function scaleLines(data){return (data.blocks||[]).flatMap(b=>(b.paragraphs||[]).flatMap(p=>p.lines||[]))}
function scaleClean(text){return String(text||'').normalize('NFKC').replace(/\s/g,'')}
function scaleValue(text,key){const f=SCALE_FIELDS[key],s=scaleClean(text).replace(/%|kg/gi,'').replace(/,/g,'');if(f.text)return s&&s.length<=30?s:null;if(!/^\d{1,4}(?:\.\d{1,2})?$/.test(s))return null;const n=Number(s);return n>=f.min&&n<=f.max?n:null}
function scaleNumericBox(line){const word=(line.words||[]).find(w=>/^\d/.test(scaleClean(w.text)));return word?.bbox||line.bbox}
function scaleFindBoxes(data){const lines=scaleLines(data),found={};for(const [key,label]of [['bf','体脂肪率'],['vis','内臓脂肪']]){const labels=lines.filter(l=>scaleClean(l.text).includes(label));if(labels.length!==1)continue;const a=labels[0].bbox,h=a.y1-a.y0;const candidates=lines.filter(l=>l.bbox.y0>=a.y1&&l.bbox.y0<a.y1+3*h&&Math.abs(l.bbox.x0-a.x0)<h&&/[0-9①-⑳]/.test(l.text)).sort((a,b)=>a.bbox.y0-b.bbox.y0);if(candidates[0])found[key]=scaleNumericBox(candidates[0]);}return found}
function scaleWeightBox(data){const lines=scaleLines(data);const units=lines.filter(l=>/^kg$/i.test(scaleClean(l.text)));if(units.length!==1)return null;const u=units[0].bbox,h=u.y1-u.y0;const nums=lines.filter(l=>/^\d{2,3}\.\d{1,2}$/.test(scaleClean(l.text))&&l.bbox.y1<=u.y0&&u.y0-l.bbox.y1<4*h&&l.bbox.x0<u.x1&&l.bbox.x1>u.x0);if(nums.length===1)return nums[0].bbox;const center=(u.x0+u.x1)/2;return {x0:center-2*h,x1:center+2*h,y0:u.y0-3*h,y1:u.y0-.6*h}}
// The Huawei report's gauge can confuse page OCR. Locate its central value
// from the recognized card grid, only when this exact report layout is present.
function scaleHuaweiWeightBox(data,width){const lines=scaleLines(data),text=scaleClean(data.text);if(!/HUAWEI/i.test(text))return null;const bf=lines.find(l=>scaleClean(l.text)==='体脂肪率')?.bbox,vis=lines.find(l=>scaleClean(l.text)==='内臓脂肪')?.bbox,bmi=lines.find(l=>scaleClean(l.text)==='BMI')?.bbox,muscle=lines.find(l=>scaleClean(l.text)==='骨格筋量')?.bbox;if(!bf||!vis||!bmi||!muscle)return null;const row=vis.y0-bf.y0;if(row<50||row>width*.4||Math.abs(bmi.y0-bf.y0)>row*.15||Math.abs(muscle.y0-bf.y0)>row*.15||bf.x0<width*.3||bf.x0>width*.5)return null;return {x0:width/2-row*.5,x1:width/2+row*.5,y0:bf.y0-row*2.25,y1:bf.y0-row*1.8}}
// Locate a visible decimal dot. Never assume a missing decimal by dividing by ten.
function scaleDecimal(data,width,height){const visited=new Uint8Array(width*height),components=[];const fg=i=>data[i*4]<128;for(let i=0;i<visited.length;i++){if(visited[i]||!fg(i))continue;const stack=[i];visited[i]=1;let x0=width,y0=height,x1=0,y1=0,count=0;while(stack.length){const n=stack.pop(),x=n%width,y=Math.floor(n/width);x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);count++;for(const [dx,dy]of [[1,0],[-1,0],[0,1],[0,-1]]){const xx=x+dx,yy=y+dy;if(xx<0||xx>=width||yy<0||yy>=height)continue;const m=yy*width+xx;if(!visited[m]&&fg(m)){visited[m]=1;stack.push(m)}}}if(count>=3)components.push({x0,y0,x1,y1,count})}const tallest=Math.max(0,...components.map(c=>c.y1-c.y0+1));const dots=components.filter(c=>c.y1-c.y0+1<tallest*.34&&c.x1-c.x0+1<tallest*.34&&c.y1>height*.55&&components.some(d=>(d.x0+d.x1)/2<c.x0&&d.y1-d.y0>tallest*.6)&&components.some(d=>d.x0>=c.x0&&d.x1>c.x1&&d.y1-d.y0>tallest*.6));if(dots.length!==1)return null;const dot=dots[0];dot.before=components.filter(c=>(c.x0+c.x1)/2<dot.x0&&c.y1-c.y0+1>tallest*.6).length;dot.digits=components.filter(c=>c.y1-c.y0+1>tallest*.6).length;return dot}
function scaleCrop(source,box){const pad=8,x=Math.max(0,Math.floor(box.x0-pad)),y=Math.max(0,Math.floor(box.y0-pad)),w=Math.min(source.width-x,Math.ceil(box.x1-x+pad)),h=Math.min(source.height-y,Math.ceil(box.y1-y+pad));const c=document.createElement('canvas');c.width=w;c.height=h;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(source,x,y,w,h,0,0,w,h);return c}
function scaleMonochrome(source,threshold=false){const c=document.createElement('canvas');c.width=source.width;c.height=source.height;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(source,0,0);const im=ctx.getImageData(0,0,c.width,c.height),d=im.data;const samples=[];for(let gy=0;gy<9;gy++)for(let gx=0;gx<7;gx++){const i=(Math.min(c.height-1,Math.floor((gy+.5)*c.height/9))*c.width+Math.min(c.width-1,Math.floor((gx+.5)*c.width/7)))*4;samples.push((d[i]+d[i+1]+d[i+2])/3)}samples.sort((a,b)=>a-b);const dark=samples[Math.floor(samples.length/2)]<128;for(let i=0;i<d.length;i+=4){let v=(d[i]+d[i+1]+d[i+2])/3;if(dark)v=255-v;if(threshold)v=v<145?0:255;d[i]=d[i+1]=d[i+2]=v;d[i+3]=255}ctx.putImageData(im,0,0);return c}
function scalePad(source,targetHeight=160){const c=document.createElement('canvas'),factor=Math.max(1,Math.min(4,targetHeight/source.height));c.width=Math.round(source.width*factor)+40;c.height=Math.round(source.height*factor)+40;const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(source,20,20,c.width-40,c.height-40);return c}
async function scaleReadNumber(worker,source,box,key){
 const votes=new Map();
 const variants=key==='wt'?[[false,400,'7'],[false,400,'13'],[false,100,'7'],[false,160,'7']]:[[false,100,'13'],[false,100,'7'],[true,100,'13'],[false,160,'13'],[true,160,'7'],[true,100,'7']];
 for(const batch of [variants,[[true,300,'7'],[false,300,'13']]]){
 for(const [threshold,height,mode]of batch){
  const crop=scaleMonochrome(scaleCrop(source,box),threshold),ctx=crop.getContext('2d');
  const dot=scaleDecimal(ctx.getImageData(0,0,crop.width,crop.height).data,crop.width,crop.height);
  await worker.setParameters({tessedit_pageseg_mode:mode,tessedit_char_whitelist:'0123456789.,%'});
  const result=(await worker.recognize(scalePad(crop,height))).data;if(result.confidence<35)continue;let raw=scaleClean(result.text).replace(/%$/,'').replace(/,/g,'');
  if(dot&&/^\d{2,4}$/.test(raw)&&dot.before>0&&dot.before<raw.length){const corrected=raw.slice(0,dot.before)+'.'+raw.slice(dot.before);if(scaleValue(corrected,key)!==null)raw=corrected;}
  if(dot&&SCALE_FIELDS[key].unit!=='%'&&raw.replace(/\D/g,'').length<dot.digits)continue;
  const n=scaleValue(raw,key);if(n!==null)votes.set(n,[...(votes.get(n)||[]),result.confidence]);
 }
 const avg=a=>a.reduce((x,y)=>x+y,0)/a.length;
 const ranked=[...votes].sort((a,b)=>b[1].length-a[1].length||avg(b[1])-avg(a[1]));
 if(ranked.length&&ranked[0][1].length>=2&&(!ranked[1]||ranked[0][1].length>ranked[1][1].length||avg(ranked[0][1])-avg(ranked[1][1])>10))return ranked[0][0];
 }
 return null;
}

function scaleBelow(lines,label,text=false){
 const a=label.bbox,h=a.y1-a.y0;
 const candidate=lines.filter(l=>l.bbox.y0>=a.y1&&l.bbox.y0<a.y1+h*3&&Math.abs(l.bbox.x0-a.x0)<h&& (text||/[0-9]/.test(scaleClean(l.text)))).sort((a,b)=>a.bbox.y0-b.bbox.y0)[0];
 if(!candidate)return null;
 const box={...(text?candidate.bbox:scaleNumericBox(candidate))};
 // Occasionally OCR merges the numeric row with the assessment beneath it.
 box.y1=Math.min(box.y1,box.y0+h*1.65);
 return {box,text:scaleClean(candidate.text)};
}
function scaleLocate(data,width){
 const lines=scaleLines(data),boxes={},texts={};
 const grid=lines.find(l=>scaleClean(l.text)==='BMI')?.bbox;
 for(const [key,f]of Object.entries(SCALE_FIELDS)){
  if(!f.match)continue;
  const matches=lines.filter(l=>scaleClean(l.text).startsWith(f.match)&&(!grid||l.bbox.y0>=grid.y0-20&&l.bbox.y0<grid.y0+width*1.1));
  if(matches.length!==1)continue;
  const result=scaleBelow(lines,matches[0],f.text);
  if(result){boxes[key]=result.box;if(f.text)texts[key]=result.text;}
 }
 const composition=lines.find(l=>scaleClean(l.text)==='身体組成');
 const fat=lines.find(l=>/^体脂肪(?:[:：]|$)/.test(scaleClean(l.text)));
 const muscle=lines.find(l=>/^骨格筋(?:[:：]|$)/.test(scaleClean(l.text)));
 if(composition&&fat){
  for(const [key,label]of [['water_mass','水分量'],['protein_mass','タンパク質'],['fat_mass','脂肪'],['composition_bone','骨塩量']]){
   const lab=lines.find(l=>l.bbox.y0>composition.bbox.y1&&l.bbox.y0<fat.bbox.y0&&scaleClean(l.text).replace(/^[e%*•●]+/,'')===label);
   if(!lab)continue;
   const h=lab.bbox.y1-lab.bbox.y0;
   const nums=lines.filter(l=>l.bbox.x0>lab.bbox.x1&&Math.abs(l.bbox.y0-lab.bbox.y0)<h*.6&&/^\d/.test(scaleClean(l.text)));
   if(nums.length===1)boxes[key]=scaleNumericBox(nums[0]);
  }
 }
 for(const [prefix,header,end]of [['fat',fat,muscle?.bbox.y0||Infinity],['muscle',muscle,Infinity]]){
  if(!header)continue;
  const headerNumber=lines.find(l=>l.bbox.x0>header.bbox.x1&&Math.abs(l.bbox.y0-header.bbox.y0)<(header.bbox.y1-header.bbox.y0)&&/^\d/.test(scaleClean(l.text)));
  if(/[0-9]/.test(scaleClean(header.text)))boxes[prefix+'_total']=scaleNumericBox(header);
  else if(headerNumber)boxes[prefix+'_total']=scaleNumericBox(headerNumber);
  if(prefix==='fat'&&!muscle)continue;
  for(const [key,label]of [['right_arm','右腕'],['left_arm','左腕'],['trunk','胴体'],['right_leg','右脚'],['left_leg','左脚']]){
   const lab=lines.find(l=>l.bbox.y0>header.bbox.y1&&l.bbox.y0<end&&scaleClean(l.text).replace(/^史/,'右')===label);
   const result=lab&&scaleBelow(lines,lab);if(result)boxes[prefix+'_'+key]=result.box;
  }
 }
 boxes.wt=scaleWeightBox(data)||scaleHuaweiWeightBox(data,width);
 return {boxes,texts};
}
function scaleParseDate(text){
 const s=scaleClean(text),m=s.match(/(20\d{2})年(\d{1,2})月(\d{1,2})日(\d{1,2})[:：](\d{2})/);
 if(!m)return null;
 const date=m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0'),time=m[4].padStart(2,'0')+':'+m[5];
 return scaleValidDate(date)&&+m[4]<24&&+m[5]<60?{date,time}:null;
}
function scaleValidDate(date){return /^\d{4}-\d{2}-\d{2}$/.test(date)&&Number.isFinite(Date.parse(date))&&new Date(date).toISOString().slice(0,10)===date;}
async function scaleExtract(worker,source,progress=()=>{}){
 await worker.setParameters({tessedit_pageseg_mode:'11',tessedit_char_whitelist:''});
 const labels=(await worker.recognize(scaleMonochrome(source,true),{}, {text:true,blocks:true})).data;
 const normal=(await worker.recognize(scaleMonochrome(source),{}, {text:true,blocks:true})).data;
 const a=scaleLocate(labels,source.width),b=scaleLocate(normal,source.width);
 const boxes={...b.boxes,...Object.fromEntries(Object.entries(a.boxes).filter(([,v])=>v))};
 const values={...a.texts,...b.texts};
 const measured=scaleParseDate(normal.text)||scaleParseDate(labels.text);
 await worker.reinitialize('eng');
 let done=0;
 for(const [key,f]of Object.entries(SCALE_FIELDS)){
  if(!f.text)values[key]=boxes[key]?await scaleReadNumber(worker,source,boxes[key],key):null;
  else values[key]=scaleValue(values[key],key);
  progress(++done,Object.keys(SCALE_FIELDS).length);
 }
 return {values,measured};
}
async function scaleLoad(){if(window.Tesseract)return;if(!scaleScriptPromise)scaleScriptPromise=new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='/ocr/tesseract.min.js';s.onload=resolve;s.onerror=()=>{s.remove();scaleScriptPromise=null;reject(new Error('OCRの読み込みに失敗しました。通信を確認して再試行してください。'))};document.head.appendChild(s)});await scaleScriptPromise}
function scaleReset(){scaleJob++;if(scaleWorker){scaleWorker.terminate().catch(()=>{});scaleWorker=null}scaleBusy=false;document.getElementById('scale-file').disabled=false;if(scalePreviewURL){URL.revokeObjectURL(scalePreviewURL);scalePreviewURL=null}document.getElementById('scale-preview').removeAttribute('src');document.getElementById('scale-review').hidden=true;document.getElementById('scale-file').value='';scaleMessage('');}
async function chooseScaleImage(event){const file=event.target.files?.[0];if(!file)return;scaleReset();await scaleProcessFile(file)}
async function scaleProcessFile(file){
 const job=++scaleJob;let timer;scaleBusy=true;document.getElementById('scale-file').disabled=true;
 try{
  if(!/^image\/(jpeg|png|webp)$/.test(file.type))throw new Error('JPEG・PNG・WebPを選んでください。HEICはスクリーンショットやJPEGにしてください。');
  if(file.size>15*1024*1024)throw new Error('画像は15MB以下にしてください。');
  timer=setTimeout(()=>{if(job===scaleJob){scaleReset();scaleMessage('読み取りを中止しました。通信または画像を確認して再試行してください。')}},180000);
  scaleMessage('端末内で準備中… 初回はOCR辞書のダウンロードが必要です。');
  const img=new Image();scalePreviewURL=URL.createObjectURL(file);img.src=scalePreviewURL;await img.decode();if(job!==scaleJob)return;
  if(img.naturalWidth*img.naturalHeight>40000000)throw new Error('画像が大きすぎます。40メガピクセル以下の画像を選んでください。');
  const source=document.createElement('canvas'),ratio=Math.min(1,1440/img.naturalWidth,6500/img.naturalHeight);
  source.width=Math.round(img.naturalWidth*ratio);source.height=Math.round(img.naturalHeight*ratio);source.getContext('2d').drawImage(img,0,0,source.width,source.height);
  document.getElementById('scale-preview').src=scalePreviewURL;await scaleLoad();if(job!==scaleJob)return;
  const worker=await Tesseract.createWorker('eng+jpn',1,{workerPath:'/ocr/worker.min.js',corePath:'/ocr',langPath:'/ocr',workerBlobURL:false});
  if(job!==scaleJob){await worker.terminate();return}scaleWorker=worker;
  scaleMessage('端末内で項目名・測定日時を読み取り中…');
  const result=await scaleExtract(worker,source,(n,total)=>{if(job===scaleJob)scaleMessage(`端末内で数値を照合中… ${n}/${total}項目`)});if(job!==scaleJob)return;
  for(const key of Object.keys(SCALE_FIELDS)){const el=document.getElementById('scale-'+key);el.value=result.values[key]??'';document.getElementById('scale-state-'+key).textContent=result.values[key]==null?'未読・手入力可':'読み取り候補';}
  document.getElementById('scale-date').value=result.measured?.date||'';document.getElementById('scale-time').value=result.measured?.time||'';
  document.getElementById('scale-date-status').textContent=result.measured?'画像から読み取った測定日時（タイムゾーンの変換なし）':'測定日時を読み取れませんでした。画像を確認して入力してください。';
  document.getElementById('scale-review').hidden=false;scaleReview();
  const count=Object.values(result.values).filter(v=>v!=null).length;
  scaleMessage(`${count}/${Object.keys(SCALE_FIELDS).length}項目と測定日時${result.measured?'を読み取りました':'（未読）'}。候補を画像と照合・修正してください。空欄は保存せず、既存値も消しません。`);
 }catch(e){if(job===scaleJob)scaleMessage(e.message||'読み取れませんでした。画像を選び直すか、通常の入力欄をご利用ください。')}
 finally{clearTimeout(timer);if(job===scaleJob){if(scaleWorker){await scaleWorker.terminate().catch(()=>{});scaleWorker=null}scaleBusy=false;document.getElementById('scale-file').disabled=false}}
}
function scaleReview(){const date=document.getElementById('scale-date').value,v=DB[date]?.v||{},existing=Object.keys(SCALE_FIELDS).filter(k=>v[k]!=null);document.getElementById('scale-existing').textContent=existing.length?'この日には '+existing.length+' 項目の既存値があります。入力した項目だけ置き換えます。':'この日の体組成は未記録です。';document.getElementById('scale-overwrite-wrap').hidden=!existing.length&&!v.bodycomp_measured_at;document.getElementById('scale-overwrite').checked=false;}
let scaleSaving=false;
async function saveScaleValues(event){
 event.preventDefault();if(scaleSaving||scaleBusy)return;
 const date=document.getElementById('scale-date').value,time=document.getElementById('scale-time').value;
 try{
  if(!scaleValidDate(date)||date>todayStr)throw new Error('測定日を今日以前の正しい日付にしてください。');
  if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))throw new Error('画像の測定時刻を確認・入力してください。');
  const values={};for(const key of Object.keys(SCALE_FIELDS)){const s=document.getElementById('scale-'+key).value.trim();if(!s)continue;const n=scaleValue(s,key);if(n===null)throw new Error(SCALE_FIELDS[key].label+'の値を確認してください。');values[key]=n;}
  if(!Object.keys(values).length)throw new Error('少なくとも1項目を確認・入力してください。');
  const old=DB[date]?.v||{};
  if((Object.keys(values).some(k=>old[k]!=null)||old.bodycomp_measured_at)&&!document.getElementById('scale-overwrite').checked)throw new Error('既存値の置き換えを確認してください。');
  scaleSaving=true;document.getElementById('scale-save').disabled=true;
  DB[date]={...(DB[date]||{c:{}}),v:{...old,...values,bodycomp_measured_at:date+'T'+time}};
  await saveDay(date);
  if(date===recDateStr){for(const [key,value]of Object.entries(values))document.querySelectorAll('[data-vital="'+key+'"]').forEach(el=>el.value=value);updateVitalInputStatus();renderBodyCompositionAdvice(DB[date].v);}
  if(date===todayStr){renderQuickVitals();renderKPIs();renderTodayDashboard();}
  scaleReview();document.getElementById('scale-history-date').value=date;scaleRenderSaved();const pending=getPending().some(p=>p.date===date);
  scaleMessage(date+' '+time+' の'+Object.keys(values).length+'項目を'+(pending?'端末に保存しました。オンライン復帰時に同期します。':'保存しました。')+' 画像は保存・送信していません。');
 }catch(e){scaleMessage(e.message||'保存できませんでした。')}
 finally{scaleSaving=false;document.getElementById('scale-save').disabled=false;}
}
function scaleRenderSaved(){
 const date=document.getElementById('scale-history-date').value||recDateStr,v=DB[date]?.v||{},list=document.getElementById('scale-saved-values');
 list.replaceChildren();document.getElementById('scale-saved-time').textContent=v.bodycomp_measured_at?'測定日時：'+v.bodycomp_measured_at.replace('T',' '):'この日の画像取り込み記録はありません。';
 for(const [k,f]of Object.entries(SCALE_FIELDS)){if(v[k]==null)continue;const item=document.createElement('div');item.textContent=f.group+' / '+f.label+'：'+v[k]+' '+f.unit;list.appendChild(item);}
}
