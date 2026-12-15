import {connect,configured,getProfile,myId,queryError} from './cloud.js';
import {makeZip,readZip,zipText,saveBlob} from './zip-utils.js';
import {sanitizeRich,plainRich,blockRich} from './rich-content.js';
import {codeLines} from './lua-colors.js';
import {validateManifest,validNumber,imageType,cloneSteps,planImport,importPayload} from './editor-operations.js?v=5.7';
import {precedingVersion,collectVersions,diffMarkup,escapeCode} from './script-history.js';
const $=s=>document.querySelector(s),esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const BUCKET='tda-lesson-assets',TYPES={text:'📝 Пояснення',code:'⌨ Lua-код',image:'🖼 Скриншот',youtube:'▶ YouTube',wordwall:'🎮 Wordwall',extra:'⭐ Додаткове завдання',tip:'💡 Підказка',divider:'— Роздільник'};
let ctx,userId,rows=[],number=Number(new URLSearchParams(location.search).get('lesson'))||1,lesson=null,dirty=false,busy=false,revision=0;
const localKey=n=>`tda-editor-v55:${userId}:${n}`;
const uuid=()=>crypto.randomUUID();
const fresh=n=>({teacher_id:userId,lesson_number:n,title:'',summary:'',status:'draft',steps:[]});
const copy=x=>JSON.parse(JSON.stringify(x));
function toast(t){$('#toast').textContent=t;$('#toast').classList.add('show');setTimeout(()=>$('#toast').classList.remove('show'),4200)}
function state(t){$('#saveStatus').textContent=t}
function setDirty(){dirty=true;revision++;state('● Незбережені зміни')}
function cacheDraft(){if(!lesson||!userId)return;try{localStorage.setItem(localKey(number),JSON.stringify({savedAt:new Date().toISOString(),lesson}));}catch(e){console.warn('Локальна копія недоступна',e)}}
function clearCache(n){try{localStorage.removeItem(localKey(n))}catch{}}
function restoreCache(n){try{const raw=localStorage.getItem(localKey(n));if(!raw)return;const cached=JSON.parse(raw);if(!cached.lesson||cached.lesson.lesson_number!==n)return;const online=rows.find(x=>x.lesson_number===n);if(online&&Date.parse(online.updated_at||0)>=Date.parse(cached.savedAt||0))return;if(confirm('Знайдено незбережену локальну копію уроку '+n+' від '+new Date(cached.savedAt).toLocaleString('uk-UA')+'. Відновити її?')){lesson=cached.lesson;dirty=true;revision++;}}catch(e){console.warn('Копія недоступна',e)}}
async function autoSave(){if(!dirty||busy||!lesson)return;cacheDraft();if(lesson.status==='published'){state('◷ Копія на цьому ПК · опублікований урок');return}if(!lesson.title.trim()||lesson.steps.some(s=>!s.title.trim())){state('◷ Копія на цьому ПК · заповни назви');return}try{await save({automatic:true})}catch(e){console.error('Автозбереження',e);state('⚠ Не вдалося зберегти онлайн · копія на ПК')}}
function fail(e){console.error(e);toast('Помилка: '+(e.message||e))}
function typeSelect(){return Object.entries(TYPES).map(([k,t])=>`<option value="${k}">${esc(t)}</option>`).join('')}
function emptyBlock(type){return {id:uuid(),type,content:'',title:'',copyAllowed:true,url:'',path:'',caption:'',richHtml:'',emphasisLines:'',manualColors:'',codeTheme:'classic',noteStyle:'normal',scriptKey:'',scriptPath:'',insertionHint:'',baseCode:'',baseLesson:null}}
async function loadRows(){let {data,error}=await ctx.db.from('lesson_content').select('*').eq('teacher_id',userId).order('lesson_number');queryError(error);rows=data||[]}
async function choose(n){if(busy){$('#lessonNumber').value=number;throw Error('Дочекайся завершення поточної операції')}if(dirty){cacheDraft();if(!confirm('Є незбережені зміни. Перейти? Локальна копія залишиться на цьому ПК.'))return}number=n;lesson=copy(rows.find(x=>x.lesson_number===n)||fresh(n));dirty=false;restoreCache(n);render()}
function renderSlots(){const root=$('#lessonSlots');root.innerHTML=Array.from({length:16},(_,i)=>{const n=i+1,r=rows.find(x=>x.lesson_number===n);return `<button data-slot="${n}" class="${n===number?'active':''} ${r?.status==='published'?'published':''}" title="${esc(r?.title||'Урок '+n)}">${n}</button>`}).join('')}
function render(){renderSlots();$('#lessonNumber').innerHTML=Array.from({length:16},(_,i)=>`<option value="${i+1}" ${number===i+1?'selected':''}>Урок ${i+1}</option>`).join('');$('#lessonTitle').value=lesson.title;$('#lessonSummary').value=lesson.summary;$('#publish').textContent=lesson.status==='published'?'Зняти з публікації':'Опублікувати';state(dirty?'● Незбережені зміни':lesson.status==='published'?'● Опубліковано':'○ Чернетка');renderSteps()}
function actions(i){return `<div class="block-actions"><button data-block-copy="${i}" title="Дублювати блок">⧉ Копія</button><button data-block-up="${i}" title="Вище">↑</button><button data-block-down="${i}" title="Нижче">↓</button><button data-block-del="${i}" class="danger" title="Видалити блок">×</button></div>`}
function renderBlock(b,si,bi){const key=`${si}:${bi}`,head=`<div class="block-head"><strong>${esc(TYPES[b.type]||'Невідомий тип: '+b.type)}</strong>${actions(key)}</div>`,textarea=(field,label,value,clazz='')=>`<label>${label}<textarea class="${clazz}" data-field="${field}" data-step="${si}" data-block="${bi}">${esc(value)}</textarea></label>`,input=(field,label,value,placeholder='')=>`<label>${label}<input data-field="${field}" data-step="${si}" data-block="${bi}" value="${esc(value)}" placeholder="${esc(placeholder)}"></label>`;
let body='';
if(['text','tip','extra'].includes(b.type)){
 const rich=blockRich(b),toolbar=`<div class="rich-toolbar" data-rich-toolbar="${key}"><button type="button" data-rich-command="bold" title="Жирний"><b>Ж</b></button><button type="button" data-rich-command="italic" title="Курсив"><i>К</i></button><button type="button" data-rich-command="underline" title="Підкреслення"><u>П</u></button><button type="button" data-rich-command="formatBlock" data-value="h2">H2</button><button type="button" data-rich-command="formatBlock" data-value="h3">H3</button><button type="button" data-rich-command="formatBlock" data-value="p">Текст</button><button type="button" data-rich-command="insertUnorderedList" title="Маркований список">☷</button><button type="button" data-rich-command="insertOrderedList" title="Нумерований список">1.</button><label class="rich-color">Текст <input type="color" value="#aa79ff" data-rich-color="foreColor" title="Колір тексту"></label><label class="rich-color">Фон <input type="color" value="#344d80" data-rich-color="hiliteColor" title="Колір підсвічування"></label><label class="rich-size">Розмір<select data-rich-size><option value="3">Звичайний</option><option value="2">Малий</option><option value="4">Середній</option><option value="5">Великий</option><option value="6">Дуже великий</option></select></label><button type="button" data-rich-emoji title="Вставити смайлик">😀 Смайлики</button><button type="button" data-rich-command="removeFormat" title="Очистити форматування">✕ Стиль</button></div>`;
 body=`<label>Оформлення блоку<select data-field="noteStyle" data-step="${si}" data-block="${bi}"><option value="normal" ${!b.noteStyle||b.noteStyle==='normal'?'selected':''}>Звичайний</option><option value="info" ${b.noteStyle==='info'?'selected':''}>💙 Інформація</option><option value="warning" ${b.noteStyle==='warning'?'selected':''}>⚠️ Увага</option><option value="success" ${b.noteStyle==='success'?'selected':''}>✅ Перевір себе</option><option value="purple" ${b.noteStyle==='purple'?'selected':''}>💜 Важливе</option></select></label>${b.type==='extra'?input('title','Назва додаткового завдання',b.title):''}<label class="rich-label">${b.type==='tip'?'Текст підказки':b.type==='extra'?'Умова додаткового завдання':'Текст і оформлення інструкції'}</label>${toolbar}<div class="rich-editor" contenteditable="true" role="textbox" aria-multiline="true" spellcheck="true" data-rich-editor="${key}">${rich}</div><div class="emoji-panel" data-emoji-panel="${key}" hidden>${['😀','🎮','⭐','💜','❤️','🔥','⚠️','✅','❌','💡','🛠️','📌','👉','⬇️','🧩','🚀','🎯','🏆','👾','📝'].map(x=>`<button type="button" data-emoji="${x}" data-emoji-for="${key}">${x}</button>`).join('')}</div><p class="note">Виділи текст та вибери стиль, колір, розмір або додай смайлик. Форматування відобразиться в учнівському уроці.</p>${b.type==='extra'?'<p class="note">Додаткове завдання не впливає на основний прогрес.</p>':''}`;
 }
else if(b.type==='code'){
 const available=[...rows.filter(r=>r.lesson_number!==number),lesson];
 const history=precedingVersion(available,b.scriptKey,number,si,bi);
 const versions=b.scriptKey?collectVersions(available,b.scriptKey).filter(v=>v.lessonNumber<number||(v.lessonNumber===number&&(v.stepIndex<si||(v.stepIndex===si&&v.blockIndex<bi)))):[];
 const source=b.baseCode?{code:b.baseCode,lessonNumber:b.baseLesson||'раніше',stepTitle:'Збережена основа'}:history;
 const options=versions.map(v=>`<option value="${esc(v.id)}">Урок ${v.lessonNumber} · ${esc(v.stepTitle)}</option>`).join('');
 const historyPane=b.showComparison===true&&b.scriptKey?`<section class="history-editor"><b>🕒 Історія скрипту ${esc(b.scriptKey)}</b>${source?`<p class="note">Поточне порівняння з: урок ${esc(source.lessonNumber)} · ${esc(source.stepTitle||'')}</p><div class="script-diff tda-diff-host">${diffMarkup(source.code,b.content)}</div>`:'<p class="note">Поки що попередніх версій немає.</p>'}${versions.length?`<label>Вибрати стару версію<select data-history-pick="${key}">${options}</select></label><div class="button-row"><button type="button" class="secondary" data-load-previous="${key}">Взяти вибрану версію як основу</button><button type="button" class="secondary" data-compare-previous="${key}">Порівняти з вибраною</button></div><div class="script-diff tda-diff-host" data-history-preview="${key}" hidden></div>`:''}<p class="note">Зеленим — додані рядки, червоним — видалені. Вибрана основа зберігається в уроці і потрапляє до ZIP-експорту.</p></section>`:'';
 body=`${input('scriptKey','Ідентифікатор скрипту (однаково в усіх уроках)',b.scriptKey||'','MoveEnemy')}${input('scriptPath','Де знайти скрипт у Explorer',b.scriptPath||'','ServerScriptService → EnemySpawner → MoveEnemy')}${textarea('insertionHint','Що і де змінити / куди вставити рядки',b.insertionHint||'')}${input('title','Заголовок блоку',b.title,'Оновлюємо MoveEnemy')}<label class="tda-optin-control"><input type="checkbox" data-field="showComparison" data-step="${si}" data-block="${bi}" ${b.showComparison===true?'checked':''} style="width:auto"> 📊 Показувати порівняння коду учням</label>${historyPane}
${textarea('content','Lua-код (розриви рядків зберігаються)',b.content,'code-editor')}${textarea('manualColors','Власні кольори: фрагмент | #RRGGBB (кожне правило з нового рядка)',b.manualColors||'','color-rules')}<p class="note">Наприклад: <code>ClickDetector | #55AAFF</code> або <code>DamageBase | #FFAA44</code>. Колір застосовується до всіх точних збігів у коді, лише для оформлення. Код для копіювання лишається незмінним.</p><div class="input-grid"><div>${input('emphasisLines','Виділити рядки (наприклад: 3, 5, 8)',b.emphasisLines||'','3, 5, 8')}</div><div><label>Кольорова тема<select data-field="codeTheme" data-step="${si}" data-block="${bi}"><option value="classic" ${b.codeTheme!=='pastel'&&b.codeTheme!=='mono'?'selected':''}>Класична</option><option value="pastel" ${b.codeTheme==='pastel'?'selected':''}>Пастельна</option><option value="mono" ${b.codeTheme==='mono'?'selected':''}>Без кольорів</option></select></label></div></div><div class="code-live-preview theme-${esc(b.codeTheme||'classic')}" data-code-preview="${key}"><div class="code-preview-head">Попередній вигляд коду</div><pre>${codeLines(b)}</pre></div><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" data-field="copyAllowed" data-step="${si}" data-block="${bi}" ${b.copyAllowed?'checked':''} style="width:auto"> Дозволити виділення та копіювання</label><p class="note">У режимі без копіювання блокуємо звичайне виділення, але не можемо заборонити доступ до коду через інструменти браузера.</p>`;
}
else if(b.type==='image')body=`${input('caption','Підпис до скриншота',b.caption)}<label>Завантажити PNG / JPG / WEBP / GIF до 10 МБ <input type="file" data-image-upload="${key}" accept="image/png,image/jpeg,image/webp,image/gif"></label><div class="preview-area" id="image-${si}-${bi}">${b.path?'Збережене зображення: '+esc(b.path):'Зображення ще не додано'}</div>`;
else if(b.type==='youtube')body=`${input('title','Заголовок відео',b.title)}${input('url','YouTube URL',b.url,'https://www.youtube.com/watch?v=...')}`;
else if(b.type==='wordwall')body=`${input('title','Заголовок інтерактиву',b.title)}${input('url','Wordwall URL або iframe embed-код',b.url,'https://wordwall.net/...')}<p class="note">Результати Wordwall не надсилаються в Supabase.</p>`;

else if(b.type==='divider')body='<span class="note">Візуальний роздільник між частинами кроку.</span>';
else body=`<div class="unknown">Тип «${esc(b.type)}» поки не підтримується цим редактором. Його дані збережені без змін — не видаляй блок. Новий модуль можна додати в наступній версії.</div>`;
return `<div class="block-card" data-block-wrapper="${key}">${head}${body}</div>`}
function renderSteps(){$('#transferSteps').disabled=!lesson.steps.length;const html=lesson.steps.map((s,i)=>`<section class="step-card"><div class="step-head"><strong>Крок ${i+1}</strong><input aria-label="Назва кроку" data-step-title="${i}" value="${esc(s.title)}" placeholder="Назва кроку"><button data-step-copy="${i}" title="Дублювати крок">⧉ Копія кроку</button><button data-step-up="${i}" ${i?'':'disabled'}>↑</button><button data-step-down="${i}" ${i===lesson.steps.length-1?'disabled':''}>↓</button><button data-step-del="${i}" class="danger">Видалити</button></div><div class="step-body">${s.blocks.map((b,j)=>renderBlock(b,i,j)).join('')}</div><div class="add-block"><select data-new-type="${i}">${typeSelect()}</select><button class="secondary" data-add-block="${i}">+ Додати блок</button></div></section>`).join('');$('#stepsEditor').innerHTML=html||'<div class="empty">Урок ще без кроків. Натисни «Додати крок».</div>'}
function syncField(el){const si=Number(el.dataset.step),bi=Number(el.dataset.block),field=el.dataset.field;if(!Number.isInteger(si)||!Number.isInteger(bi)||!lesson.steps[si]?.blocks[bi])return;lesson.steps[si].blocks[bi][field]=(field==='copyAllowed'||field==='showComparison')?el.checked:el.value;setDirty();if(field==='content'||field==='emphasisLines'||field==='codeTheme'||field==='manualColors'){const p=document.querySelector(`[data-code-preview="${si}:${bi}"]`);if(p){p.className=`code-live-preview theme-${lesson.steps[si].blocks[bi].codeTheme||'classic'}`;p.querySelector('pre').innerHTML=codeLines(lesson.steps[si].blocks[bi])}}}
function move(a,i,delta){const to=i+delta;if(to<0||to>=a.length)return;[a[i],a[to]]=[a[to],a[i]];setDirty();renderSteps()}
async function uploadImage(file,si,bi){if(!file)return;if(!['image/jpeg','image/png','image/webp','image/gif'].includes(file.type)||file.size>10*1024*1024)throw Error('Потрібне зображення PNG/JPG/WEBP/GIF до 10 МБ');const ext={ 'image/png':'png','image/jpeg':'jpg','image/webp':'webp','image/gif':'gif'}[file.type];const path=`${userId}/lesson-${String(number).padStart(2,'0')}/${uuid()}.${ext}`;const {error}=await ctx.db.storage.from(BUCKET).upload(path,file,{upsert:false,contentType:file.type});queryError(error);lesson.steps[si].blocks[bi].path=path;setDirty();renderSteps();toast('Зображення завантажено. Не забудь зберегти урок.')}
function captureScriptBases(){
 const view=[...rows.filter(r=>r.lesson_number!==number),lesson];
 lesson.steps.forEach((step,si)=>step.blocks.forEach((b,bi)=>{
  if(b.type!=='code'||!b.scriptKey||b.baseCode)return;
  const prev=precedingVersion(view,b.scriptKey,number,si,bi);
  if(prev){b.baseCode=prev.code;b.baseLesson=prev.lessonNumber;}
 }));
}
async function save({automatic=false}={}){
 if(busy)return;busy=true;
 const atRevision=revision,atLesson=number,snapshot=copy(lesson);
 try{
  if(automatic&&snapshot.status==='published')return;
  if(!snapshot.title.trim())throw Error('Введи назву уроку');
  if(snapshot.steps.some(s=>!s.title.trim()))throw Error('Заповни назви всіх кроків');
  const view=[...rows.filter(r=>r.lesson_number!==atLesson),snapshot];
  snapshot.steps.forEach((step,si)=>(step.blocks||[]).forEach((b,bi)=>{if(b.type==='code'&&b.scriptKey&&!b.baseCode){const prev=precedingVersion(view,b.scriptKey,atLesson,si,bi);if(prev){b.baseCode=prev.code;b.baseLesson=prev.lessonNumber}}}));
  const payload={teacher_id:userId,lesson_number:atLesson,title:snapshot.title.trim(),summary:snapshot.summary,status:snapshot.status,steps:snapshot.steps};
  const request=snapshot.id?ctx.db.from('lesson_content').update({title:payload.title,summary:payload.summary,status:payload.status,steps:payload.steps}).eq('id',snapshot.id):ctx.db.from('lesson_content').upsert(payload,{onConflict:'teacher_id,lesson_number'});
  const {data,error}=await request.select().single();queryError(error);
  rows=rows.filter(r=>r.lesson_number!==atLesson).concat(data).sort((a,b)=>a.lesson_number-b.lesson_number);
  if(number===atLesson){lesson.id=data.id; if(revision===atRevision){lesson=copy(data);dirty=false;clearCache(atLesson);if(!automatic)render();else{renderSlots();state('✓ Автозбережено онлайн · '+new Date().toLocaleTimeString('uk-UA'))}}else{state('● Є нові зміни · збережемо наступного разу')}}
  if(!automatic)toast('Урок збережено онлайн');
 }finally{busy=false}
}
async function publish(){if(busy)throw Error('Дочекайся завершення поточної операції');if(dirty)await save();if(dirty)throw Error('Є нові незбережені зміни. Збережи їх перед публікацією.');return withEditorLock(async()=>{if(!lesson.id)throw Error('Спочатку збережи урок');if(lesson.status==='draft'&&!lesson.steps.length)throw Error('Додай хоча б один крок');const next=lesson.status==='published'?'draft':'published';const {error}=await ctx.db.from('lesson_content').update({status:next}).eq('id',lesson.id);queryError(error);await loadRows();lesson=copy(rows.find(r=>r.lesson_number===number));dirty=false;render();toast(next==='published'?'Урок опубліковано':'Урок переведено в чернетку')})}
async function removeLesson(){return withEditorLock(async()=>{if(!lesson.id)return toast('Урок ще не створено');if(!confirm('Видалити урок '+number+'? Попередньо експортуй резервну копію. Навчальний прогрес учнів залишиться окремо.'))return;if(prompt('Для видалення введи ВИДАЛИТИ')!=='ВИДАЛИТИ')return;const {error}=await ctx.db.from('lesson_content').delete().eq('id',lesson.id);queryError(error);await loadRows();clearCache(number);openSavedLesson(number);toast('Урок видалено (зображення у Storage поки залишаються)')})}
async function exportLessons(all){if(dirty&&!confirm('Незбережені правки не потраплять до експорту. Продовжити?'))return;const list=all?rows:rows.filter(r=>r.lesson_number===number);if(!list.length)throw Error('Немає збережених уроків для експорту');const images=new Map(),clean=list.map(r=>{const {id,created_at,updated_at,teacher_id,...rest}=r;return copy(rest)});for(const lesson of clean)for(const step of lesson.steps)for(const block of step.blocks||[]){if(block.type==='image'&&block.path&&!images.has(block.path)){const {data,error}=await ctx.db.storage.from(BUCKET).download(block.path);queryError(error);if(!data)throw Error('Зображення не знайдено: '+block.path);images.set(block.path,new Uint8Array(await data.arrayBuffer()))}}
const files=[['manifest.json',JSON.stringify({format:'tda-lessons',version:1,scope:all?'all':'single',exportedAt:new Date().toISOString(),lessons:clean,assetPaths:[...images.keys()]},null,2)]];let i=0;for(const [path,bytes] of images){const mapped=`media/${String(i++).padStart(4,'0')}-${path.split('/').pop()}`;files.push([mapped,bytes]);for(const l of clean)for(const s of l.steps)for(const b of s.blocks||[])if(b.type==='image'&&b.path===path)b.backupMedia=mapped}files[0][1]=JSON.stringify({format:'tda-lessons',version:1,scope:all?'all':'single',exportedAt:new Date().toISOString(),lessons:clean},null,2);saveBlob(makeZip(files),`tda-lessons-${all?'all':'lesson-'+number}-${new Date().toISOString().slice(0,10)}.zip`);toast('Резервну копію ZIP завантажено')}
// v5.7: select the destination explicitly; never infer a single-lesson target from the ZIP.
function lessonOptions(selected,excluded=null){return Array.from({length:16},(_,i)=>i+1).filter(n=>n!==excluded).map(n=>{const r=rows.find(x=>x.lesson_number===n);return `<option value="${n}" ${n===selected?'selected':''}>Урок ${n}${r?.title?' — '+esc(r.title):' — порожній'}</option>`}).join('')}
function dialogChoice(title,body,submitText,setup,read){
 const dialog=$('#lessonOperationDialog');
 dialog.innerHTML=`<form method="dialog"><h2 id="operationTitle">${esc(title)}</h2>${body}<div class="button-row"><button type="submit" class="secondary" value="cancel" formnovalidate>Скасувати</button><button type="submit" class="primary" id="operationSubmit" value="apply">${esc(submitText)}</button></div></form>`;
 dialog.returnValue='';
 setup(dialog);
 return new Promise(resolve=>{dialog.addEventListener('close',()=>{const result=dialog.returnValue==='apply'?read(dialog):null;dialog.replaceChildren();resolve(result)},{once:true});dialog.showModal()});
}
function showImportDialog(lessons,restoreAll){
 if(lessons.length===1&&!restoreAll){
  const l=lessons[0];
  return dialogChoice('Імпорт уроку з ZIP',`<p>В архіві: <b>Урок ${l.lesson_number} · ${esc(l.title||'Без назви')}</b><br>Кроків: ${l.steps.length}</p><label for="importTarget">Імпортувати в урок:</label><select id="importTarget">${lessonOptions(number)}</select><fieldset><legend>Спосіб імпорту</legend><label class="operation-choice"><input type="radio" name="importMode" value="append" checked>Додати до наявних кроків</label><label class="operation-choice"><input type="radio" name="importMode" value="replace">Замінити весь урок</label></fieldset><p id="operationInfo" class="operation-info" aria-live="polite"></p>`,'Імпортувати',d=>{
   const update=()=>{const n=+d.querySelector('#importTarget').value,r=rows.find(x=>x.lesson_number===n),mode=d.querySelector('[name=importMode]:checked').value,info=d.querySelector('#operationInfo');info.textContent=`Урок ${n}: ${r?.steps.length||0} наявних кроків. ${mode==='append'?'Після додавання: '+((r?.steps.length||0)+l.steps.length)+' кроків.':'Назву та кроки буде замінено.'}\nІмпортований урок буде чернеткою.`+(r?.status==='published'?'\nУвага: урок зараз опублікований і стане недоступним учням до повторної публікації.':'');info.classList.toggle('is-warning',!!r&&(mode==='replace'||r.status==='published'));d.querySelector('#operationSubmit').textContent=`Імпортувати в урок ${n}`};d.addEventListener('change',update);update();
  },d=>({target:+d.querySelector('#importTarget').value,mode:d.querySelector('[name=importMode]:checked').value}));
 }
 const occupied=lessons.filter(l=>rows.some(r=>r.lesson_number===l.lesson_number));
 return dialogChoice('Відновлення резервної копії',`<p>У ZIP ${lessons.length} уроків. Відновлення за номерами з архіву: ${lessons.map(l=>l.lesson_number).join(', ')}.</p><fieldset><legend>Якщо урок уже існує</legend><label class="operation-choice"><input type="radio" name="importMode" value="skip" checked>Пропустити наявні уроки (безпечно)</label><label class="operation-choice"><input type="radio" name="importMode" value="replace">Замінити наявні уроки</label></fieldset><p class="operation-info ${occupied.length?'is-warning':''}">Наявні номери: ${occupied.map(l=>l.lesson_number).join(', ')||'немає'}. Відновлені уроки будуть чернетками.</p>`,'Відновити',()=>{},d=>({mode:d.querySelector('[name=importMode]:checked').value,restoreAll:true}));
}
function showTransferDialog(source){
 const defaultTarget=number===16?15:number+1;
 return dialogChoice('Копіювання та перенесення кроків',`<p>З уроку ${number} · ${esc(source.title)}</p><label for="transferTarget">До уроку:</label><select id="transferTarget">${lessonOptions(defaultTarget,number)}</select><fieldset><legend>Вибери кроки</legend><div class="operation-select-all"><button type="button" class="secondary" id="selectAllSteps">Усі</button><button type="button" class="secondary" id="selectNoSteps">Зняти вибір</button></div><div class="operation-list">${source.steps.map((s,i)=>`<label class="operation-choice"><input type="checkbox" name="stepIndex" value="${i}">${i+1}. ${esc(s.title)}</label>`).join('')}</div></fieldset><fieldset><legend>Дія</legend><label class="operation-choice"><input type="radio" name="transferMode" value="copy" checked>Копіювати — залишити оригінали</label><label class="operation-choice"><input type="radio" name="transferMode" value="move">Перенести — видалити оригінали після збереження</label></fieldset><p id="operationInfo" class="operation-info" aria-live="polite"></p>`,'Копіювати',d=>{
  const boxes=()=>[...d.querySelectorAll('[name=stepIndex]')];
  const update=()=>{const n=+d.querySelector('#transferTarget').value,r=rows.find(x=>x.lesson_number===n),count=boxes().filter(b=>b.checked).length,move=d.querySelector('[name=transferMode]:checked').value==='move',info=d.querySelector('#operationInfo');info.textContent=`Вибрано: ${count}. Урок ${n} матиме ${(r?.steps.length||0)+count} кроків. Нові кроки додаються в кінець.`+(!r?.title?`\nНазва нового уроку: «Урок ${n}».`:'')+(r?.status==='published'?'\nУвага: зміни в уроці призначення одразу побачать учні.':'')+(move&&source.status==='published'?'\nУвага: зміниться опублікований урок-джерело. Якщо він залишиться без кроків, стане чернеткою.':'')+(move?'\nПрогрес учнів не переноситься між уроками.':'');info.classList.toggle('is-warning',r?.status==='published'||(move&&source.status==='published'));const button=d.querySelector('#operationSubmit');button.disabled=!count;button.textContent=`${move?'Перенести':'Копіювати'} в урок ${n}`};
  d.querySelector('#selectAllSteps').onclick=()=>{boxes().forEach(b=>b.checked=true);update()};d.querySelector('#selectNoSteps').onclick=()=>{boxes().forEach(b=>b.checked=false);update()};d.addEventListener('change',update);update();
 },d=>({target:+d.querySelector('#transferTarget').value,mode:d.querySelector('[name=transferMode]:checked').value,indices:[...d.querySelectorAll('[name=stepIndex]:checked')].map(b=>+b.value)}));
}
// Refuse to overwrite a newer unsaved local draft, including a draft in another lesson.
function assertNoLocalDraft(n,prior){
 const raw=localStorage.getItem(localKey(n));if(!raw)return;
 let cached;try{cached=JSON.parse(raw)}catch{return}
 if(cached?.lesson?.lesson_number===n&&(!prior||!(Date.parse(prior.updated_at)>=Date.parse(cached.savedAt))))throw Error(`Урок ${n} має незбережену локальну копію. Відкрий його, віднови та збережи зміни перед операцією.`);
}
async function withEditorLock(action){
 if(busy)throw Error('Дочекайся завершення поточної операції');
 busy=true;const app=$('#app'),rail=$('.rail');app.inert=true;rail.inert=true;
 try{return await action()}finally{app.inert=false;rail.inert=false;busy=false}
}
async function withLessonOperation(action){
 if(!lesson)throw Error('Редактор ще завантажується');
 if(dirty){cacheDraft();throw Error('Спочатку збережи поточний урок, щоб не втратити правки')}
 return withEditorLock(async()=>{
  await loadRows();const online=rows.find(r=>r.lesson_number===number);
  if((online?.id||null)!==(lesson.id||null)||(online?.updated_at||null)!==(lesson.updated_at||null))throw Error('Поточний урок змінився в іншій вкладці. Онови сторінку перед операцією.');
  return action();
 });
}
// Check the returned row, and reject stale writes instead of silently overwriting a newer edit.
async function writeLesson(payload,prior){
 const {teacher_id,lesson_number,...fields}=payload;
 let request=prior?ctx.db.from('lesson_content').update(fields).eq('id',prior.id).eq('teacher_id',userId):ctx.db.from('lesson_content').insert(payload);
 if(prior?.updated_at)request=request.eq('updated_at',prior.updated_at);
 const {data,error}=await request.select().single();queryError(error);
 if(!data||data.lesson_number!==lesson_number)throw Error('Сервер не підтвердив збереження уроку '+lesson_number);
 rows=rows.filter(r=>r.lesson_number!==lesson_number).concat(data).sort((a,b)=>a.lesson_number-b.lesson_number);
 clearCache(lesson_number);return data;
}
function openSavedLesson(n){number=n;lesson=copy(rows.find(r=>r.lesson_number===n)||fresh(n));dirty=false;revision++;render()}
async function uploadImportedImages(steps,files,target){
 const uploaded=new Map();
 for(const step of steps)for(const block of step.blocks){
  if(block.type!=='image'||!block.backupMedia)continue;
  const media=block.backupMedia;
  if(!uploaded.has(media)){
   const ext=media.split('.').pop().toLowerCase(),type=imageType(media);
   const path=`${userId}/lesson-${String(target).padStart(2,'0')}/${uuid()}.${ext}`;
   const {error}=await ctx.db.storage.from(BUCKET).upload(path,new Blob([files.get(media)],{type}),{contentType:type,upsert:false});queryError(error);uploaded.set(media,path);
  }
  block.path=uploaded.get(media);delete block.backupMedia;
 }
}
async function importLessons(file){
 if(!file)return;
 return withLessonOperation(async()=>{
  if(file.size>300*1024*1024)throw Error('Архів завеликий (максимум 300 МБ)');
  const files=await readZip(file),raw=files.get('manifest.json');if(!raw)throw Error('Немає manifest.json');
  const manifest=JSON.parse(zipText(raw)),lessons=validateManifest(manifest,files,userId),choice=await showImportDialog(lessons,manifest.scope==='all');if(!choice)return;
  const {jobs,skipped}=planImport(lessons,rows,choice);
  if(!jobs.length){toast(`Нічого не змінено. Пропущено ${skipped} наявних уроків.`);return}
  for(const job of jobs)assertNoLocalDraft(job.target,job.prior);
  const replaced=jobs.filter(j=>j.prior&&j.mode==='replace');
  if(replaced.length&&!confirm(`Замінити уроки ${replaced.map(j=>j.target).join(', ')}? Поточні кроки та назви буде перезаписано. Рекомендуємо спочатку експортувати резервну копію. Прогрес учнів не переноситься.`))return;
  const published=jobs.filter(j=>j.prior?.status==='published');
  if(published.length&&!confirm(`Уроки ${published.map(j=>j.target).join(', ')} стануть чернетками та будуть недоступні учням до повторної публікації. Продовжити?`))return;
  const completed=[];
  try{
   for(const job of jobs){
    const steps=cloneSteps(job.original.steps,job.mode==='append'||job.target!==job.original.lesson_number);
    await uploadImportedImages(steps,files,job.target);
    await writeLesson(importPayload(job,steps,userId),job.prior);completed.push(job.target);
   }
  }catch(e){if(completed.includes(number))openSavedLesson(number);else renderSlots();throw Error(`Імпорт зупинено. Підтверджено збереження: ${completed.join(', ')||'жодного уроку'}. ${e.message||e}`)}
  openSavedLesson(lessons.length===1&&!choice.restoreAll?jobs[0].target:(completed.includes(number)?number:completed[0]));
  toast(`Імпортовано в ${completed.map(n=>'урок '+n).join(', ')}. Пропущено: ${skipped}. Статус: чернетка.`);
 });
}
async function transferSteps(){
 return withLessonOperation(async()=>{
  const source=rows.find(r=>r.lesson_number===number);
  if(!source?.steps.length)throw Error('Немає збережених кроків для перенесення');
  const choice=await showTransferDialog(source);if(!choice)return;
  const {target,mode,indices}=choice;
  if(!validNumber(target)||target===number||!['copy','move'].includes(mode)||!indices.length||indices.some(i=>!Number.isInteger(i)||!source.steps[i]))throw Error('Вибери кроки та інший урок');
  const prior=rows.find(r=>r.lesson_number===target);assertNoLocalDraft(target,prior);
  if(mode==='move')assertNoLocalDraft(number,source);
  const selected=new Set(indices),steps=cloneSteps(source.steps.filter((s,i)=>selected.has(i)),true);
  const remaining=source.steps.filter((s,i)=>!selected.has(i));
  if(mode==='move'&&!confirm(`Перенести ${steps.length} кроків з уроку ${number} в урок ${target}? Оригінали буде видалено лише після збереження копій. Прогрес учнів не переноситься.`))return;
  if((prior?.status==='published'||(mode==='move'&&source.status==='published'))&&!confirm('Операція змінює опублікований урок. Зміни одразу вплинуть на учнів; порожній урок-джерело стане чернеткою. Продовжити?'))return;
  // Existing media paths are owned by the same teacher; sharing the reference is safe.
  await writeLesson({teacher_id:userId,lesson_number:target,title:prior?.title||`Урок ${target}`,summary:prior?.summary||'',status:prior?.status||'draft',steps:[...(prior?.steps||[]),...steps]},prior);
  if(mode==='move'){
   try{await writeLesson({teacher_id:userId,lesson_number:number,title:source.title,summary:source.summary,status:remaining.length?source.status:'draft',steps:remaining},source)}
   catch(e){renderSlots();throw Error(`Копії збережено в уроці ${target}, але видалення оригіналів не підтверджено. Перевір обидва уроки після оновлення сторінки. ${e.message||e}`)}
  }
  openSavedLesson(target);toast(`${mode==='move'?'Перенесено':'Скопійовано'} ${steps.length} кроків в урок ${target}`);
 });
}
let savedSelection=null;
function rememberSelection(){const selection=window.getSelection();if(!selection?.rangeCount)return;const editor=selection.anchorNode?.parentElement?.closest('.rich-editor');if(editor){savedSelection={key:editor.dataset.richEditor,range:selection.getRangeAt(0).cloneRange()}}}
function richApply(key,command,value){const editor=[...document.querySelectorAll('[data-rich-editor]')].find(el=>el.dataset.richEditor===key);if(!editor)return;editor.focus();if(savedSelection?.key===key){const s=window.getSelection();s.removeAllRanges();s.addRange(savedSelection.range)}document.execCommand(command,false,value||null);richSync(editor);rememberSelection()}
function richSync(editor){const [si,bi]=editor.dataset.richEditor.split(':').map(Number);const b=lesson.steps[si]?.blocks[bi];if(!b)return;b.richHtml=sanitizeRich(editor.innerHTML);b.content=editor.innerText;setDirty()}
$('#stepsEditor').addEventListener('keyup',rememberSelection);
$('#stepsEditor').addEventListener('mouseup',rememberSelection);
$('#stepsEditor').addEventListener('input',e=>{const editor=e.target.closest('.rich-editor');if(editor)richSync(editor)});
$('#stepsEditor').addEventListener('mousedown',e=>{if(e.target.closest('[data-rich-command],[data-rich-emoji],[data-emoji]'))e.preventDefault()});
$('#stepsEditor').addEventListener('click',e=>{const cmd=e.target.closest('[data-rich-command]');if(cmd){const key=cmd.closest('[data-rich-toolbar]').dataset.richToolbar;richApply(key,cmd.dataset.richCommand,cmd.dataset.value);return}const emojiButton=e.target.closest('[data-rich-emoji]');if(emojiButton){const key=emojiButton.closest('[data-rich-toolbar]').dataset.richToolbar;const panel=[...document.querySelectorAll('[data-emoji-panel]')].find(el=>el.dataset.emojiPanel===key);if(panel)panel.hidden=!panel.hidden;return}const emoji=e.target.closest('[data-emoji]');if(emoji){richApply(emoji.dataset.emojiFor,'insertText',emoji.dataset.emoji);return}});
$('#stepsEditor').addEventListener('input',e=>{if(e.target.matches('[data-rich-color]')){const key=e.target.closest('[data-rich-toolbar]').dataset.richToolbar;richApply(key,e.target.dataset.richColor,e.target.value)}});
$('#stepsEditor').addEventListener('change',e=>{if(e.target.matches('[data-rich-size]')){richApply(e.target.closest('[data-rich-toolbar]').dataset.richToolbar,'fontSize',e.target.value)}});
$('#lessonSlots').addEventListener('click',e=>{const b=e.target.closest('[data-slot]');if(b)choose(+b.dataset.slot).catch(fail)});
$('#lessonNumber').addEventListener('change',e=>{const target=+e.target.value;choose(target).then(()=>{e.target.value=number}).catch(fail)});
$('#lessonTitle').addEventListener('input',e=>{lesson.title=e.target.value;setDirty()});$('#lessonSummary').addEventListener('input',e=>{lesson.summary=e.target.value;setDirty()});
$('#stepsEditor').addEventListener('input',e=>{if(e.target.hasAttribute('data-step-title')){lesson.steps[+e.target.dataset.stepTitle].title=e.target.value;setDirty()}else if(e.target.dataset.field)syncField(e.target)});
$('#stepsEditor').addEventListener('change',e=>{if(e.target.dataset.field==='copyAllowed')syncField(e.target);if(e.target.dataset.field==='scriptKey'||e.target.dataset.field==='showComparison'){syncField(e.target);renderSteps()} const b=e.target.closest('[data-image-upload]');if(b){const [i,j]=b.dataset.imageUpload.split(':').map(Number);withEditorLock(()=>uploadImage(b.files[0],i,j)).catch(fail)}});
$('#stepsEditor').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;let i,j;if(b.hasAttribute('data-load-previous')){
  [i,j]=b.dataset.loadPrevious.split(':').map(Number);
  const block=lesson.steps[i]?.blocks[j];
  const chosen=document.querySelector(`[data-history-pick="${i}:${j}"]`)?.value;
  const prev=collectVersions([...rows.filter(r=>r.lesson_number!==number),lesson],block?.scriptKey).find(v=>v.id===chosen);
  if(prev&&confirm(`Вставити код із уроку ${prev.lessonNumber} як основу? Поточний текст коду буде замінено.`)){
   block.baseCode=prev.code;block.baseLesson=prev.lessonNumber;block.content=prev.code;setDirty();renderSteps();
  }
 }else if(b.hasAttribute('data-compare-previous')){
   [i,j]=b.dataset.comparePrevious.split(':').map(Number);
   const block=lesson.steps[i]?.blocks[j];
   const chosen=document.querySelector(`[data-history-pick="${i}:${j}"]`)?.value;
   const prev=collectVersions([...rows.filter(r=>r.lesson_number!==number),lesson],block?.scriptKey).find(v=>v.id===chosen);
   const target=document.querySelector(`[data-history-preview="${i}:${j}"]`);
   if(prev&&target){target.innerHTML=diffMarkup(prev.code,block.content);target.hidden=false}
 }else if(b.hasAttribute('data-block-copy')){[i,j]=b.dataset.blockCopy.split(':').map(Number);const clone=copy(lesson.steps[i].blocks[j]);clone.id=uuid();lesson.steps[i].blocks.splice(j+1,0,clone);setDirty();renderSteps()}else if(b.hasAttribute('data-step-copy')){i=+b.dataset.stepCopy;const cloned=copy(lesson.steps[i]);cloned.id=uuid();cloned.title+=' (копія)';for(const block of cloned.blocks||[])block.id=uuid();lesson.steps.splice(i+1,0,cloned);setDirty();renderSteps()}else if(b.hasAttribute('data-add-block')){i=+b.dataset.addBlock;const type=document.querySelector(`[data-new-type="${i}"]`).value;lesson.steps[i].blocks.push(emptyBlock(type));setDirty();renderSteps()}else if(b.hasAttribute('data-step-del')){i=+b.dataset.stepDel;if(confirm('Видалити крок разом з усіма блоками?')){lesson.steps.splice(i,1);setDirty();renderSteps()}}else if(b.hasAttribute('data-step-up'))move(lesson.steps,+b.dataset.stepUp,-1);else if(b.hasAttribute('data-step-down'))move(lesson.steps,+b.dataset.stepDown,1);else {let delta=null,key=null,del=false;if(b.hasAttribute('data-block-up')){key=b.dataset.blockUp;delta=-1}else if(b.hasAttribute('data-block-down')){key=b.dataset.blockDown;delta=1}else if(b.hasAttribute('data-block-del')){key=b.dataset.blockDel;del=true}if(key){[i,j]=key.split(':').map(Number);if(del){if(confirm('Видалити блок?')){lesson.steps[i].blocks.splice(j,1);setDirty();renderSteps()}}else move(lesson.steps[i].blocks,j,delta)}}});
$('#addStep').addEventListener('click',()=>{lesson.steps.push({id:uuid(),title:`Крок ${lesson.steps.length+1}`,blocks:[]});setDirty();renderSteps()});
$('#saveDraft').addEventListener('click',()=>save().catch(fail));$('#publish').addEventListener('click',()=>publish().catch(fail));$('#deleteLesson').addEventListener('click',()=>removeLesson().catch(fail));
$('#preview').addEventListener('click',()=>{const key='tda-preview-v55:'+userId+':'+number;try{sessionStorage.setItem(key,JSON.stringify({lesson:copy(lesson),at:Date.now()}))}catch(e){return fail(e)}window.open(`course.html?lesson=${number}&preview=1&draft=1&source=${number}`,'_blank')});
$('#transferSteps').addEventListener('click',()=>transferSteps().catch(fail));
$('#exportAll').addEventListener('click',()=>withEditorLock(()=>exportLessons(true)).catch(fail));$('#exportOne').addEventListener('click',()=>withEditorLock(()=>exportLessons(false)).catch(fail));$('#importFile').addEventListener('change',e=>{importLessons(e.target.files[0]).catch(fail).finally(()=>e.target.value='')});
window.addEventListener('beforeunload',e=>{if(dirty||busy){if(dirty)cacheDraft();e.preventDefault();e.returnValue=''}});
setInterval(()=>autoSave(),10000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden'&&dirty)cacheDraft()});
async function boot(){if(!configured()){ $('#loginMessage').innerHTML='<div class="status-error">Спочатку налаштуй config.js</div>';return}try{ctx=await connect();if(!ctx.clerk.user){location.replace('index.html');return}userId=myId(ctx.clerk);const profile=await getProfile(ctx.db,userId);if(profile?.role!=='teacher'){ $('#loginMessage').innerHTML='<div class="status-error">Редактор доступний тільки викладачу.</div>';return}await loadRows();$('#app').hidden=false;$('#connectionState').textContent='● ОНЛАЙН';lesson=copy(rows.find(x=>x.lesson_number===number)||fresh(number));restoreCache(number);render()}catch(e){fail(e);$('#loginMessage').textContent='Не вдалося підключити редактор. Перевір upgrade-v5.sql.'}}
boot();
