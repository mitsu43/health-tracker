// Shared form mirrors, pending-write reconciliation and exhaustive saved-value trends.
let quickBaseline={};
let recordBaseline={date:null,values:{}},dayRevision=0,dayChanges={},dayFlushPromise=null,daySyncBusy=false;
function cacheDays(){try{localStorage.setItem('hrtrack_db_cache',JSON.stringify(DB));localStorage.setItem('hrtrack_goals_cache',JSON.stringify(GOALS));}catch{}}
function mergeRemoteDays(remote,started,pendingAtStart=[]){const merged={...remote};for(const p of pendingAtStart)merged[p.date]=DB[p.date]||{c:p.checks||{},v:p.vitals||{}};for(const[date,revision]of Object.entries(dayChanges))if(revision>started&&DB[date])merged[date]=DB[date];for(const p of getPending())merged[p.date]={c:p.checks||{},v:p.vitals||{}};DB=merged;}
function recordCaptureBaseline(){const values={};for(const k of [...VITAL_FIELDS,...VITAL_TEXT_FIELDS]){const primary=document.getElementById('r-'+k);if(!primary)continue;values[k]=primary.value.trim();document.querySelectorAll('[data-vital="'+k+'"]').forEach(el=>el.value=primary.value);}recordBaseline={date:recDateStr,values,meals:JSON.stringify(readMealLog())};}
function initRecordMirrors(){document.querySelectorAll('[data-vital]').forEach(el=>{el.addEventListener('input',()=>{document.querySelectorAll('[data-vital="'+el.dataset.vital+'"]').forEach(other=>{if(other!==el)other.value=el.value;});updateVitalInputStatus();});});}
function refreshVisibleTrends(){if(document.getElementById('page-trends')?.classList.contains('active')){renderTrends();workoutRenderTrends();}}
function resetTrendCharts(){document.querySelectorAll('#page-trends canvas').forEach(el=>{if(el.id!=='workout-chart'&&el.id!=='chart-detail')killChart(el.id);});document.querySelectorAll('#page-trends .chart-badge, #page-trends .pill').forEach(el=>{el.textContent='未記録';el.className=el.classList.contains('pill')?'pill':'chart-badge';});document.querySelectorAll('#page-trends .chart-latest').forEach(el=>el.textContent='');}
const EXTRA_METRICS={...SLEEP_METRICS,bed_time:['床上時間','h'],slpscore:['睡眠スコア',''],water_ml:['飲水量','ml'],sbp:['最高血圧（代表）','mmHg'],dbp:['最低血圧（代表）','mmHg'],pulse:['心拍数（代表）','bpm'],sbp_am:['起床時 最高血圧','mmHg'],dbp_am:['起床時 最低血圧','mmHg'],sbp_pm:['就寝時 最高血圧','mmHg'],dbp_pm:['就寝時 最低血圧','mmHg'],pulse_pm:['就寝時 心拍数','bpm'],height:['身長','cm'],std_wt:['標準体重','kg'],rbc:['赤血球数',''],tc:['総コレステロール','mg/dL'],ast:['AST','U/L'],alt:['ALT','U/L'],gtp:['γ-GTP','U/L'],creatinine:['クレアチニン','mg/dL'],bodycomp_measured_at:['体組成 測定日時','']};
const WORKOUT_METRICS={duration_seconds:['運動 実施時間','秒'],active_calories:['運動 活動カロリー','kcal'],total_calories:['運動 総消費カロリー','kcal'],avg_hr:['運動 平均心拍数','bpm'],max_hr:['運動 最大心拍数','bpm'],stroke_count:['運動 ストローク数','回'],avg_stroke_rate:['運動 平均ストローク率','spm'],max_stroke_rate:['運動 最大ストローク率','spm'],anaerobic_minutes:['運動 無酸素ゾーン','分'],aerobic_minutes:['運動 有酸素ゾーン','分'],fat_burn_minutes:['運動 脂肪燃焼ゾーン','分'],warmup_minutes:['運動 ウォームアップ','分'],rpe:['運動 RPE',''],extreme_zone:['運動 最大ゾーン',''],memo:['運動 メモ',''],strength_details:['筋トレ 種目・セット・回数・重量','']};
function trendDefinitions(){const defs={};for(const k of [...new Set([...VITAL_FIELDS,...VITAL_TEXT_FIELDS,...Object.keys(SCALE_FIELDS),...Object.keys(EXTRA_METRICS),...Object.values(DB).flatMap(d=>Object.entries(d.v||{}).filter(([,v])=>typeof v==='number'||typeof v==='string').map(([k])=>k))])]){const scale=SCALE_FIELDS[k],extra=EXTRA_METRICS[k],el=document.getElementById('r-'+k),label=extra?.[0]||(scale?(scale.group.startsWith('部位別')?scale.group+' / ':'')+scale.label:el?.closest('.form-group')?.querySelector('label')?.textContent||k);defs[k]={key:k,label,unit:extra?.[1]??scale?.unit??'',source:'daily'};}for(const[k,[label,unit]]of Object.entries(WORKOUT_METRICS))defs['workout:'+k]={key:k,label,unit,source:'workout'};return defs;}
function trendRows(def,range){const start=range==='all'?'0000-01-01':addDaysStr(todayStr,1-Number(range));if(def.source==='workout')return workoutAllRecords().filter(w=>w.recorded_at.slice(0,10)>=start&&w.recorded_at.slice(0,10)<=todayStr&&w[def.key]!=null).map(w=>({date:w.recorded_at,value:Array.isArray(w[def.key])?w[def.key].map(x=>x.name+' '+x.sets+'セット×'+x.reps+'回 '+x.weight+'kg').join(' / '):w[def.key]})).filter(r=>r.value!=='').sort((a,b)=>a.date.localeCompare(b.date));return Object.keys(DB).filter(d=>d>=start&&d<=todayStr).sort().map(date=>({date,value:vitalValue(DB[date]?.v,def.key)})).filter(r=>r.value!==null&&r.value!==undefined&&r.value!=='');}
function renderMetricExplorer(){renderPendingInputNotice();const select=document.getElementById('trend-metric');if(!select)return;const chosen=select.value||'wt',defs=trendDefinitions();select.replaceChildren();for(const[id,def]of Object.entries(defs)){const option=document.createElement('option');option.value=id;option.textContent=def.label;select.append(option);}select.value=defs[chosen]?chosen:'wt';const def=defs[select.value],rows=trendRows(def,document.getElementById('trend-range').value),numeric=rows.length&&rows.every(r=>typeof r.value==='number'&&Number.isFinite(r.value));const status=document.getElementById('trend-source-status');status.textContent=getPending().length?'端末内の未同期記録 '+getPending().length+'日分を含みます。':'読み込み済みの保存データを表示しています。';const last=rows.at(-1);document.getElementById('trend-value-summary').textContent=last?rows.length+'件 / 最新 '+last.date.replace('T',' ')+'：'+last.value+(def.unit?' '+def.unit:''):'選択期間に保存された値はありません。';const body=document.getElementById('trend-value-rows');body.replaceChildren();for(const r of [...rows].reverse()){const tr=document.createElement('tr');for(const text of [r.date.replace('T',' '),String(r.value)+(def.unit?' '+def.unit:'')]){const td=document.createElement('td');td.textContent=text;tr.append(td);}body.append(tr);}killChart('chart-detail');document.getElementById('trend-detail-wrap').hidden=!numeric;if(numeric&&typeof Chart!=='undefined')mkChart('chart-detail','line',rows.map(r=>r.date.replace('T',' ')),[{label:def.label,data:rows.map(r=>r.value),unit:def.unit,borderColor:'#287c87',pointRadius:4,tension:0,spanGaps:false}],{plugins:{legend:{display:true}},scales:{y:{title:{display:true,text:def.unit||def.label}}}});}

function refreshLoadedForms(){if(document.getElementById('page-record')?.classList.contains('active')&&recordBaseline.date===recDateStr){const dirty=[...VITAL_FIELDS,...VITAL_TEXT_FIELDS].some(k=>{const el=document.getElementById('r-'+k);return el&&el.value.trim()!==recordBaseline.values[k]});if(!dirty&&JSON.stringify(readMealLog())===recordBaseline.meals)renderRec();}}

function recordFormDirty(){return recordBaseline.date===recDateStr&&([...VITAL_FIELDS,...VITAL_TEXT_FIELDS].some(k=>{const el=document.getElementById('r-'+k);return el&&el.value.trim()!==recordBaseline.values[k]})||JSON.stringify(readMealLog())!==recordBaseline.meals);}
function quickFormDirty(){return QUICK_FIELDS.some(k=>{const el=document.getElementById('q-'+k);return el&&quickBaseline[k]!=null&&el.value!==quickBaseline[k]});}
let navigationSaving=false;
async function persistBeforeNavigation(){
 if(navigationSaving)return false;
 navigationSaving=true;
 try{
  if(document.getElementById('page-record')?.classList.contains('active')&&recordFormDirty())await persistRecordForm();
  if(document.getElementById('page-today')?.classList.contains('active')&&quickFormDirty())await saveQuickVitals();
  return true;
 }catch(e){setStatus('warn','入力を保存できませんでした：'+e.message);return false;}
 finally{navigationSaving=false;}
}
function refreshCalendarDate(){
 const current=fmtD(new Date());if(current===todayStr||quickFormDirty())return;
 const previous=todayStr;todayStr=current;
 // Keep a dirty form tied to the day on which editing began.
 if(recDateStr===previous&&!recordFormDirty()){recDateStr=current;if(document.getElementById('page-record')?.classList.contains('active'))renderRec();}
 document.getElementById('today-label').textContent=fmtJP(todayStr);
 if(typeof workoutLoad==='function')workoutLoad();
}

function pendingInputDrafts(){
 const items=[];
 if(document.getElementById('sleep-review')?.hidden===false)items.push({target:'sleep-import',text:'睡眠 '+(document.getElementById('sleep-date').value||'日付未確認')+' が未保存です。'});
 const review=document.getElementById('scale-review'),date=document.getElementById('scale-date')?.value,time=document.getElementById('scale-time')?.value;
 if(review&&!review.hidden){const v=DB[date]?.v||{},keys=Object.keys(SCALE_FIELDS).filter(k=>document.getElementById('scale-'+k)?.value.trim());
  if(keys.length&&(v.bodycomp_measured_at!==date+'T'+time||keys.some(k=>String(v[k]??'')!==String(scaleValue(document.getElementById('scale-'+k).value,k)))))items.push({target:'scale-review',text:'体組成 '+date+' '+time+'：'+keys.length+'項目が未保存です。体重 '+(document.getElementById('scale-wt')?.value||'未入力')+' kg'});
 }
 if(document.getElementById('workout-duration')?.value.trim())items.push({target:'workout-form',text:'運動 '+document.getElementById('workout-date').value.replace('T',' ')+'：'+document.getElementById('workout-duration').value+' が未保存です。'});
 return items;
}
function renderPendingInputNotice(){
 const box=document.getElementById('trend-drafts');if(!box)return;const drafts=pendingInputDrafts();box.replaceChildren();box.hidden=!drafts.length;
 if(!drafts.length)return;
 const title=document.createElement('strong');title.textContent='未保存の入力があります。このグラフにはまだ含まれていません。';box.append(title);
 for(const d of drafts){const row=document.createElement('p');row.textContent=d.text+' ';const button=document.createElement('button');button.type='button';button.className='btn btn-primary';button.textContent='候補を確認して保存';button.onclick=async()=>{await sw('record');document.getElementById(d.target)?.scrollIntoView({behavior:'smooth',block:'start'});};row.append(button);box.append(row);}
}
