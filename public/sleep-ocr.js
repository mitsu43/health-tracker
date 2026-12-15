const SLEEP_METRICS={
 sleep_previous_nap_min:['前日の仮眠','分'],
 sleep_bed_at:['就寝日時',''],sleep_wake_at:['起床日時',''],sleep_awakenings:['中途覚醒','回'],
 sleep_deep_min:['深い睡眠','分'],sleep_light_min:['浅い睡眠','分'],sleep_rem_min:['レム睡眠','分'],
 sleep_deep_pct:['深い睡眠の割合','%'],sleep_light_pct:['浅い睡眠の割合','%'],sleep_rem_pct:['レム睡眠の割合','%'],
 sleep_continuity:['深い睡眠の持続性','点'],sleep_breath_quality:['呼吸の質','点'],sleep_avg_hr:['睡眠中の平均心拍数','bpm'],
 sleep_resp_rate:['睡眠中の平均呼吸数','brpm'],sleep_hrv:['睡眠中の平均心拍変動','ms'],sleep_spo2:['睡眠中の平均血中酸素','%']
};
const sleepFields={sleep_minutes:['夜間の睡眠','分'],slpscore:['睡眠スコア','点'],...SLEEP_METRICS};
function parseSleepReport(text,reference){
 const s=text.normalize('NFKC').replace(/[^\S\n]+/g,'');
 const values={};
 const duration='(?:(\\d{1,2})時[間呂](?:(\\d{1,2})分)?|(\\d{1,3})分)';
 for(const [key,label] of Object.entries({sleep_minutes:'夜間の睡眠',sleep_deep_min:'深い睡(?:眠)?',sleep_light_min:'浅い睡(?:眠)?',sleep_rem_min:'レム睡眠'})){
  const m=s.match(new RegExp(label+'[:：。・●]?\\n*'+duration));
  if(m){const min=m[1]?60*Number(m[1])+Number(m[2]||0):Number(m[3]);if(min<=1440&&Number(m[2]||0)<60)values[key]=min;}
 }
 for(const [key,label,unit] of [
  ['sleep_awakenings','目が覚めた回数','回'],['sleep_deep_pct','深い睡眠','%'],['sleep_light_pct','浅い睡眠','%'],
  ['sleep_rem_pct','レム睡眠','%'],['sleep_continuity','深い睡眠の持続性','点'],['sleep_breath_quality','呼吸の質','点'],
  ['sleep_avg_hr','平均心拍数','bpm'],['sleep_resp_rate','平均呼吸数','brpm'],['sleep_hrv','平均心拍変動','ms'],['sleep_spo2','平均血中酸素','%']
 ]){
  const m=s.match(new RegExp(label+'[:：]?\\n*(\\d{1,3}(?:\\.\\d+)?)'+(key==='sleep_breath_quality'?'(?:点|=)':unit),'i'));
  if(m)values[key]=Number(m[1]);
 }
 // This report describes the nap on the calendar day before the sleep record.
 const nap=s.match(/昨日(?:は|の仮眠(?:は|[:：])?)(\d{1,4})分(?:間)?(?:仮眠)?(?:をとり|とり|[。\n])/);
 if(nap&&Number(nap[1])<=1440)values.sleep_previous_nap_min=Number(nap[1]);
 const score=s.match(/(?:^|\n)(\d{1,3})点(?:\n|$)/)||s.match(/(?:^|\n)(\d{1,3})[点上]目が覚めた回数/);if(score&&Number(score[1])<=100)values.slpscore=Number(score[1]);
 const day=s.match(/目が覚めた回数\(\d{1,2}\/\d{1,2}[-–~]([0-9]{1,2})\/([0-9]{1,2})\)/)||s.match(/(\d{1,2})月(\d{1,2})日/);
 const parts=(label)=>s.match(new RegExp(label+'[:：]?\\n*(\\d{1,2}):(\\d{2})'));
 const wake=parts('起床(?:時間)?'),bed=parts('就寝時間');
 const wakeDay=s.match(/(\d{1,2})\/(\d{1,2})\n?起床/);
 const detected=day||wakeDay;
 const make=(m,d,end)=>{for(const y of [+end.slice(0,4),+end.slice(0,4)-1]){const date=y+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0');if(scaleValidDate(date)&&date<=end)return date;}return ''};
 const date=detected?make(+detected[1],+detected[2],reference):'';
 const clock=(m)=>m&&+m[1]<24&&+m[2]<60?m[1].padStart(2,'0')+':'+m[2]:'';
 const wakeTime=clock(wake),bedTime=clock(bed);
 if(date&&wakeTime)values.sleep_wake_at=date+'T'+wakeTime;
 if(date&&bedTime&&wakeTime)values.sleep_bed_at=(bedTime>wakeTime?addDaysStr(date,-1):date)+'T'+bedTime;
 return {date,values};
}
function sleepEl(id){return document.getElementById('sleep-'+id)}
function sleepNotice(){if(typeof refreshVisibleTrends==='function')refreshVisibleTrends()}
window.addEventListener('DOMContentLoaded',()=>{
 let previewUrl;
 for(const [key,[label,unit]] of Object.entries(sleepFields)){
  const row=document.createElement('label');row.textContent=label+(unit?' ('+unit+')':'')+' ';
  const input=document.createElement('input');input.id='sleep-'+key;input.type=key.endsWith('_at')?'datetime-local':'number';
  if(input.type==='number'){input.min=0;input.max=key==='sleep_minutes'||key.endsWith('_min')?1440:key.endsWith('_pct')||['slpscore','sleep_continuity','sleep_breath_quality','sleep_spo2'].includes(key)?100:999;input.step=['sleep_hrv','sleep_resp_rate','sleep_spo2'].includes(key)?'any':1;}
  row.append(input);sleepEl('fields').append(row);
 }
 sleepEl('file').addEventListener('change',async()=>{
  const file=sleepEl('file').files[0];if(!file)return;
  const form=sleepEl('review'),status=sleepEl('status');form.hidden=true;sleepEl('file').disabled=true;
  let worker,timer,expired=false;
  try{
   if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>15*1024*1024)throw Error('15MB以下のJPEG・PNG・WebPを選択してください。');
   status.textContent='端末内で読み取り中…';
   const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{expired=true;reject(Error('読み取りがタイムアウトしました。'))},90000)});
   if(previewUrl)URL.revokeObjectURL(previewUrl);
   previewUrl=URL.createObjectURL(file);sleepEl('preview').src=previewUrl;await Promise.race([sleepEl('preview').decode(),timeout]);
   const img=sleepEl('preview');if(img.naturalWidth*img.naturalHeight>40000000)throw Error('画像は40メガピクセル以下にしてください。');
   await Promise.race([scaleLoad(),timeout]);
   worker=await Promise.race([Tesseract.createWorker('eng+jpn',1,{workerPath:'/ocr/worker.min.js',corePath:'/ocr',langPath:'/ocr',workerBlobURL:false,logger:m=>{if(!expired&&m.status==='recognizing text')status.textContent='端末内で読み取り中… '+Math.round(m.progress*100)+'%';}}).then(w=>{if(expired){w.terminate();throw Error('読み取りを中止しました。');}return w;}),timeout]);
   const recognize=async([x,y,width,height],binarize=false)=>{
    const canvas=document.createElement('canvas');
    const ratio=Math.min(1,1440/img.naturalWidth);
    canvas.width=Math.round(img.naturalWidth*width*ratio);
    canvas.height=Math.round(img.naturalHeight*height*ratio);
    const context=canvas.getContext('2d',{willReadFrequently:binarize});
    context.drawImage(img,Math.round(img.naturalWidth*x),Math.round(img.naturalHeight*y),
     Math.round(img.naturalWidth*width),Math.round(img.naturalHeight*height),0,0,canvas.width,canvas.height);
    if(binarize){
     const bitmap=context.getImageData(0,0,canvas.width,canvas.height);
     const pixels=bitmap.data;
     for(let i=0;i<pixels.length;i+=4){
      const light=.299*pixels[i]+.587*pixels[i+1]+.114*pixels[i+2];
      pixels[i]=pixels[i+1]=pixels[i+2]=light>110?0:255;
     }
     context.putImageData(bitmap,0,0);
    }
    return (await worker.recognize(canvas)).data.text;
   };
   // Read the two card columns independently so values stay paired with their labels.
   const raw=await Promise.race([(async()=>{
    const textBlocks=[];
    for(const region of [[.75,.005,.24,.025],[.04,.239,.46,.027],[.77,.23,.22,.027]]){
     textBlocks.push(await recognize(region));
    }
    await worker.setParameters({tessedit_pageseg_mode:'6'});
    for(const region of [[.37,.351,.47,.051],[.105,.412,.38,.34],[.53,.412,.37,.285],[.045,.766,.91,.136]]){
     textBlocks.push(await recognize(region,true));
    }
    return textBlocks.join('\n');
   })(),timeout]);
   const result=parseSleepReport(raw,fmtD(new Date()));
   const hasSleepData=result.values.sleep_minutes!=null||result.values.sleep_bed_at!=null;
   if(!hasSleepData||Object.keys(result.values).length<8){
    await Promise.race([worker.setParameters({tessedit_pageseg_mode:'3'}),timeout]);
    const fallback=parseSleepReport(await Promise.race([recognize([0,.285,1,.54]),timeout]),fmtD(new Date()));
    result.date||=fallback.date;
    result.values={...fallback.values,...result.values};
   }
   if(result.values.slpscore==null&&(result.values.sleep_minutes!=null||result.values.sleep_bed_at!=null)){
    await Promise.race([worker.setParameters({tessedit_pageseg_mode:'7',tessedit_char_whitelist:'0123456789'}),timeout]);
    const score=(await Promise.race([recognize([.422,.038,.113,.023]),timeout])).trim();
    if(/^\d{1,3}$/.test(score)&&Number(score)<=100)result.values.slpscore=Number(score);
   }
   sleepEl('date').value=result.date;
   for(const key of Object.keys(sleepFields))sleepEl(key).value=result.values[key]??'';
   form.hidden=false;status.textContent=Object.keys(result.values).length+'項目を読み取りました。画像と照合して保存してください。';
  }catch(e){status.textContent=e.message}
  finally{clearTimeout(timer);if(worker)await worker.terminate().catch(()=>{});sleepEl('file').value='';sleepEl('file').disabled=false;sleepNotice();}
 });
 sleepEl('review').addEventListener('submit',async(event)=>{
  event.preventDefault();const status=sleepEl('status'),date=sleepEl('date').value,values={};
  try{
   if(!scaleValidDate(date)||date>fmtD(new Date()))throw Error('起床日を確認してください。');
   for(const key of Object.keys(sleepFields)){const input=sleepEl(key);if(input.value!=='')values[key]=input.type==='number'?Number(input.value):input.value;}
   if(!Object.keys(values).length)throw Error('睡眠の項目を1つ以上入力してください。');
   if(values.sleep_wake_at&&values.sleep_wake_at.slice(0,10)!==date)throw Error('起床日時の日付と保存日を一致させてください。');
   if(values.sleep_bed_at&&values.sleep_wake_at){
    const elapsed=(Date.parse(values.sleep_wake_at+'Z')-Date.parse(values.sleep_bed_at+'Z'))/60000;
    if(!(elapsed>0&&elapsed<=1440))throw Error('就寝・起床日時の順序を確認してください。');
    if(values.sleep_minutes>elapsed)throw Error('夜間の睡眠が床上時間を超えています。');
    values.bed_time=elapsed/60;
   }
   if('sleep_minutes' in values){values.slp=values.sleep_minutes/60;delete values.sleep_minutes;}
   const day=DB[date]||{v:{},c:{}};
   if(Object.keys(values).some(k=>day.v[k]!=null&&day.v[k]!==values[k])&&!sleepEl('overwrite').checked)throw Error('既存の睡眠値を更新する場合はチェックしてください。');
   sleepEl('save').disabled=true;DB[date]={...day,v:{...day.v,...values}};await saveDay(date);
   sleepEl('review').hidden=true;sleepEl('overwrite').checked=false;
   if(typeof refreshLoadedForms==='function')refreshLoadedForms();
   status.textContent=date+(getPending().some(p=>p.date===date)?' の睡眠を端末に保存しました。同期を待っています。':' の睡眠を保存し、トレンドへ反映しました。');sleepNotice();
  }catch(e){status.textContent=e.message}finally{sleepEl('save').disabled=false;}
 });
});
