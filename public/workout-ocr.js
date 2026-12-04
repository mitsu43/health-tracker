// Uses the same self-hosted, on-device OCR engine as body composition. No image POST.
const WORKOUT_OCR_NUMBERS={active_calories:[0,20000],total_calories:[0,20000],avg_hr:[20,250],max_hr:[20,250],stroke_count:[0,100000],avg_stroke_rate:[0,250],max_stroke_rate:[0,250],anaerobic_minutes:[0,1440],aerobic_minutes:[0,1440],fat_burn_minutes:[0,1440],warmup_minutes:[0,1440]};
function workoutDuration(s){s=String(s||'').normalize('NFKC').trim();if(/^\d+(?:\.\d+)?$/.test(s)){const n=Number(s)*60;return n>0&&n<=86400?Math.round(n):null;}const m=s.match(/^(?:(\d{1,2}):)?(\d{1,3}):(\d{2})$/);if(!m||Number(m[3])>59||m[1]&&Number(m[2])>59)return null;const n=(Number(m[1]||0)*3600)+Number(m[2])*60+Number(m[3]);return n>0&&n<=86400?n:null;}
function workoutDurationText(seconds){return seconds==null?'':String(Math.floor(seconds/3600)).padStart(2,'0')+':'+String(Math.floor(seconds%3600/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');}
function workoutCandidate(w){if(w.detected_type==='ウォーキング')return 'walk';if(w.detected_type!=='ローイング')return 'other';if(w.max_hr>=140&&w.anaerobic_minutes>0)return 'ergo_hiit';if(w.max_hr!=null&&w.max_hr<125)return 'ergo_zone2';return 'ergo_unclassified';}
function workoutLocate(data){
 const lines=scaleLines(data),words=lines.flatMap(l=>l.words||[]),clean=scaleClean,boxes={},zone_values={};
 const below=label=>{if(!label)return null;const a=label.bbox,h=a.y1-a.y0;return words.filter(w=>/^\d/.test(clean(w.text))&&w.bbox.y0>=a.y1&&w.bbox.y0<a.y1+h*3&&Math.abs(w.bbox.x0-a.x0)<h).sort((a,b)=>a.bbox.y0-b.bbox.y0)[0]?.bbox;};
 const active=lines.find(l=>clean(l.text)==='活動カロリー');boxes.active_calories=below(active);
 const count=lines.find(l=>clean(l.text)==='ストローク数');boxes.stroke_count=below(count);
 const total=lines.find(l=>/kcal/i.test(l.text)&&active&&l.bbox.y1<active.bbox.y0);if(total){const unit=total.words.find(w=>/kcal/i.test(w.text));if(unit)boxes.total_calories={...total.bbox,x1:unit.bbox.x0-12};}
 const heart=lines.find(l=>/^心拍数\(?bpm\)?$/i.test(clean(l.text)));
 const stroke=lines.find(l=>/^ストローク率(?:\(|$)/.test(clean(l.text))&&(!heart||l.bbox.y0>heart.bbox.y0));
 for(const [header,prefix]of [[heart,'hr'],[stroke,'stroke_rate']])if(header){
  for(const [label,mode]of [['平均','avg'],['最大','max']]){
   const lab=lines.find(l=>clean(l.text)===label&&l.bbox.y0>header.bbox.y1&&l.bbox.y0<header.bbox.y1+(header.bbox.y1-header.bbox.y0)*3);
   boxes[mode+'_'+prefix]=below(lab);
  }
 }
 const zones=[['anaerobic_minutes','無酸素'],['aerobic_minutes','有酸素'],['fat_burn_minutes','脂肪燃焼'],['warmup_minutes','ウォームアップ'],['extreme_zone','最大']];let extreme='';
 for(const [key,label]of zones){const labs=lines.filter(l=>clean(l.text).replace(/^[^一-龠ァ-ヶ]+/,'')===label);for(const lab of labs){const a=lab.bbox,h=a.y1-a.y0;const row=lines.find(l=>l.bbox.x0>a.x1&&Math.abs(l.bbox.y0-a.y0)<h*.5&&/^<?\d+(?:\.\d+)?分$/.test(clean(l.text)));if(row){if(key==='extreme_zone')extreme=clean(row.text);else {zone_values[key]=Number(clean(row.text).replace('分',''));boxes[key]=row.words.find(w=>/^\d/.test(clean(w.text)))?.bbox;}break;}}}
 const text=clean(data.text),date=String(data.text).normalize('NFKC').match(/(20\d{2})\/\s*(\d{1,2})\/\s*(\d{1,2})\s+(\d{1,2}):([0-5]\d)/),dur=text.match(/\d{2}:\d{2}:\d{2}/);
 let recorded_at=null;if(date){const day=date[1]+'-'+date[2].padStart(2,'0')+'-'+date[3].padStart(2,'0');if(scaleValidDate(day)&&+date[4]<24)recorded_at=day+'T'+date[4].padStart(2,'0')+':'+date[5];}
 return {boxes,zone_values,recorded_at,duration_seconds:dur?workoutDuration(dur[0]):null,extreme_zone:extreme,detected_type:text.includes('ローイング')?'ローイング':text.includes('ウォーキング')?'ウォーキング':null};
}
async function workoutReadNumeric(worker,source,box,key){
 const votes=new Map(),bounds=WORKOUT_OCR_NUMBERS[key];
 for(const batch of [[[false,120,'7'],[true,160,'7'],[false,160,'13'],[true,300,'7']],[[false,300,'13'],[true,160,'13']]]){
 for(const [threshold,size,mode]of batch){
  const crop=scaleMonochrome(scaleCrop(source,box),threshold);await worker.setParameters({tessedit_pageseg_mode:mode,tessedit_char_whitelist:'0123456789.'});
  const result=(await worker.recognize(scalePad(crop,size))).data,raw=scaleClean(result.text);if(!/^\d+(?:\.\d+)?$/.test(raw)||result.confidence<30)continue;
  const n=Number(raw);if(n<bounds[0]||n>bounds[1])continue;votes.set(n,(votes.get(n)||0)+1);
 }
 const ranked=[...votes].sort((a,b)=>b[1]-a[1]);if(ranked.length&&ranked[0][1]>=2&&(!ranked[1]||ranked[0][1]>ranked[1][1]))return ranked[0][0];
 }return null;
}
async function workoutExtract(worker,source,progress=()=>{}){
 await worker.setParameters({tessedit_pageseg_mode:'11',tessedit_char_whitelist:''});
 const a=workoutLocate((await worker.recognize(scaleMonochrome(source),{}, {text:true,blocks:true})).data),b=workoutLocate((await worker.recognize(scaleMonochrome(source,true),{}, {text:true,blocks:true})).data);
 const boxes={...b.boxes,...Object.fromEntries(Object.entries(a.boxes).filter(([,v])=>v))};if(b.boxes.max_stroke_rate)boxes.max_stroke_rate=b.boxes.max_stroke_rate;
 const values={detected_type:a.detected_type||b.detected_type,recorded_at:a.recorded_at||b.recorded_at,duration_seconds:a.duration_seconds||b.duration_seconds,extreme_zone:a.extreme_zone||b.extreme_zone};
 await worker.reinitialize('eng');let n=0;for(const key of Object.keys(WORKOUT_OCR_NUMBERS)){values[key]=key.endsWith('_minutes')?(a.zone_values[key]!=null&&a.zone_values[key]===b.zone_values[key]?a.zone_values[key]:null):boxes[key]?await workoutReadNumeric(worker,source,boxes[key],key):null;progress(++n,Object.keys(WORKOUT_OCR_NUMBERS).length);}
 values.candidate_type=workoutCandidate(values);return values;
}
let workoutOCRJob=0,workoutOCRWorker=null,workoutImageURL=null,workoutOCRBusy=false;
function workoutCancelOCR(){workoutOCRJob++;if(workoutOCRWorker){workoutOCRWorker.terminate().catch(()=>{});workoutOCRWorker=null;}workoutOCRBusy=false;document.getElementById('workout-image').disabled=false;if(workoutImageURL){URL.revokeObjectURL(workoutImageURL);workoutImageURL=null;}document.getElementById('workout-preview').removeAttribute('src');document.getElementById('workout-image').value='';}
async function workoutImageChosen(event){const file=event.target.files?.[0];if(!file)return;await workoutProcessImage(file);}
async function workoutProcessImage(file){
 workoutCancelOCR();const job=++workoutOCRJob;workoutOCRBusy=true;let timer;document.getElementById('workout-image').disabled=true;
 try{
  if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>15*1024*1024)throw Error('15MB以下のJPEG・PNG・WebPを選んでください。');
  timer=setTimeout(()=>{if(job===workoutOCRJob){workoutCancelOCR();workoutMessage('時間がかかったため中止しました。再試行してください。');}},180000);
  workoutMessage('端末内OCRを準備中… 初回は辞書をダウンロードします。');const img=new Image();workoutImageURL=URL.createObjectURL(file);img.src=workoutImageURL;await img.decode();if(job!==workoutOCRJob)return;
  if(img.naturalWidth*img.naturalHeight>40000000)throw Error('40メガピクセル以下の画像を選んでください。');
  const source=document.createElement('canvas'),ratio=Math.min(1,1440/img.naturalWidth,6500/img.naturalHeight);source.width=Math.round(img.naturalWidth*ratio);source.height=Math.round(img.naturalHeight*ratio);source.getContext('2d').drawImage(img,0,0,source.width,source.height);document.getElementById('workout-preview').src=workoutImageURL;
  const bytes=await file.arrayBuffer(),hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(v=>v.toString(16).padStart(2,'0')).join('');
  await scaleLoad();if(job!==workoutOCRJob)return;const worker=await Tesseract.createWorker('eng+jpn',1,{workerPath:'/ocr/worker.min.js',corePath:'/ocr',langPath:'/ocr',workerBlobURL:false});if(job!==workoutOCRJob){await worker.terminate();return;}workoutOCRWorker=worker;
  workoutMessage('端末内で項目名・日時を読み取り中…');const result=await workoutExtract(worker,source,(n,t)=>{if(job===workoutOCRJob)workoutMessage(`端末内で数値を照合中… ${n}/${t}`);});if(job!==workoutOCRJob)return;
  workoutFillOCR(result,hash);workoutMessage('画像から読み取った候補を入力しました。まだ保存されていません。空欄・日時・種別を確認し「運動記録を保存」を押すとグラフへ反映します。画像は送信していません。');
 }catch(e){if(job===workoutOCRJob)workoutMessage(e.message||'読み取りに失敗しました。手入力できます。');}
 finally{clearTimeout(timer);if(job===workoutOCRJob){if(workoutOCRWorker){await workoutOCRWorker.terminate().catch(()=>{});workoutOCRWorker=null;}workoutOCRBusy=false;document.getElementById('workout-image').disabled=false;}}
}
