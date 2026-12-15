import {connect,configured,getProfile,myId,queryError} from './cloud.js';
import {blockRich} from './rich-content.js';
import {codeLines} from './lua-colors.js';
import {precedingVersion,collectVersions,diffMarkup,escapeCode} from './script-history.js';
const $=s=>document.querySelector(s),esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const bucket='tda-lesson-assets',params=new URLSearchParams(location.search),number=Number(params.get('lesson')),preview=params.get('preview')==='1';
let ctx,profile,lesson,state={step:0,completed:[]},saving=Promise.resolve();
function toast(t){$('#toast').textContent=t;$('#toast').classList.add('show');setTimeout(()=>$('#toast').classList.remove('show'),3800)}
function message(t){$('#message').innerHTML=`<div class="panel"><h2>${esc(t)}</h2><p><a href="index.html">← Повернутися до кабінету</a></p></div>`}
function luaHighlight(code){const raw=String(code||''),pattern=/(--[^\n]*|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b(?:local|function|end|if|then|else|elseif|return|for|in|do|while|and|or|not|true|false|nil)\b|\b\d+(?:\.\d+)?\b)/g;let out='',last=0,m;while((m=pattern.exec(raw))){out+=esc(raw.slice(last,m.index));const t=m[0],kind=t.startsWith('--')?'comment':t[0]==='"'||t[0]==="'"?'string':/^\d/.test(t)?'number':'keyword';out+=`<span class="lua-${kind}">${esc(t)}</span>`;last=pattern.lastIndex}return out+esc(raw.slice(last))}
function youtube(url){try{const u=new URL(url);let id='';if(['youtube.com','www.youtube.com','m.youtube.com'].includes(u.hostname)){id=u.searchParams.get('v')||u.pathname.match(/^\/(shorts|embed)\/([\w-]{11})/)?.[2]}else if(u.hostname==='youtu.be')id=u.pathname.slice(1);return /^[\w-]{11}$/.test(id||'')?`https://www.youtube-nocookie.com/embed/${id}`:null}catch{return null}}
function wordwall(value){try{let raw=value.trim();if(raw.includes('<iframe'))raw=raw.match(/\bsrc\s*=\s*["']([^"']+)["']/i)?.[1]||'';const u=new URL(raw);if(u.protocol!=='https:'||!['wordwall.net','www.wordwall.net'].includes(u.hostname))return null;return u.href}catch{return null}}
async function signed(path){const r=await ctx.db.storage.from(bucket).createSignedUrl(path,3600);queryError(r.error);return r.data?.signedUrl||''}
let visibleLessons=[],scriptPosition=new Map();
let previewRows=[],previewSource=null;
const catalog=preview&&!params.has('lesson');
const validLesson=n=>Number.isInteger(n)&&n>=1&&n<=16;
const previewURL=n=>{
 const q=new URLSearchParams({preview:'1'});
 if(validLesson(n))q.set('lesson',String(n));
 if(previewSource!==null){q.set('draft','1');q.set('source',String(previewSource))}
 return 'course.html?'+q.toString();
};
const hasSteps=l=>Array.isArray(l?.steps)&&l.steps.length>0;
function previewNeighbor(direction){
 const available=previewRows.filter(hasSteps).map(l=>l.lesson_number).sort((a,b)=>a-b);
 return direction<0?available.filter(n=>n<number).pop():available.find(n=>n>number);
}
function previewLabel(l){return l?.title?.trim()||'Без назви'}
function previewStatus(l){return !l?'Не створено':l.status==='published'?'Опубліковано':'Чернетка'}
function previewLink(n,label,cls='secondary'){
 return validLesson(n)?`<a class="${cls}" href="${esc(previewURL(n))}">${esc(label)}</a>`:`<button class="${cls}" type="button" disabled>${esc(label)}</button>`;
}
function readPreviewSnapshot(){
 if(params.get('draft')!=='1')return null;
 const source=Number(params.get('source')??params.get('lesson'));
 if(!validLesson(source))return null;
 try{
  const item=JSON.parse(sessionStorage.getItem('tda-preview-v55:'+profile.clerk_id+':'+source)||'null');
  const age=Date.now()-item?.at;
  if(item?.lesson?.lesson_number===source&&item.lesson.teacher_id===profile.clerk_id&&Array.isArray(item.lesson.steps)&&age>=0&&age<86400000){previewSource=source;return item.lesson}
 }catch(e){console.warn('Копія перегляду недоступна',e)}
 return null;
}
function setupTeacherPreview(){
 $('#courseBack').hidden=true;$('#teacherRail').hidden=false;$('#previewCatalogLink').href=previewURL();
 $('#courseCrumb').textContent='ACADEMY / ПЕРЕГЛЯД УРОКІВ';
 $('#courseNotice').innerHTML='<div class="notice"><b>Режим викладача</b><p>Перегляд не змінює прогрес учнів і не відкриває уроки групам.</p></div>';
 $('#connectionState').textContent='● ОНЛАЙН';
 if(params.get('draft')==='1'&&previewSource===null)toast('Копія з редактора недоступна. Показано збережені уроки.');
 if(catalog){
  $('#lessonLabel').textContent='НАВЧАЛЬНИЙ КУРС';
  $('#previewCatalogLink').classList.add('active');
  const cards=Array.from({length:16},(_,i)=>{
   const n=i+1,l=previewRows.find(x=>x.lesson_number===n),ready=hasSteps(l);
   return `<article class="lesson-card ${ready?'ready':''}"><small>УРОК ${String(n).padStart(2,'0')}</small><h3>${esc(l?previewLabel(l):'Урок ще не створено')}</h3><p><span class="tag ${l?.status==='published'?'ok':l?'warn':''}">${previewStatus(l)}</span> · ${l?.steps?.length||0} кроків${previewSource===n?' · копія з редактора':''}</p><div class="button-row bottom">${ready?previewLink(n,'Переглянути →','primary'):''}<a class="secondary" href="editor.html?lesson=${n}">${l?'Редагувати':'Створити'}</a></div></article>`;
  }).join('');
  $('#teacherCatalog').innerHTML=`<div class="hero"><div><span class="eyebrow">КАБІНЕТ ВИКЛАДАЧА</span><h1>Перегляд <em>уроків</em></h1><p>Усі 16 уроків, включно з чернетками. Обери урок, щоб побачити його очима учня.</p></div></div><div class="lesson-grid teacher-catalog-grid">${cards}</div>`;
  $('#teacherCatalog').hidden=false;return;
 }
 const current=previewRows.find(x=>x.lesson_number===number);
 const options=Array.from({length:16},(_,i)=>{const n=i+1,l=previewRows.find(x=>x.lesson_number===n);return `<option value="${n}" ${n===number?'selected':''}>${n}. ${esc(l?previewLabel(l):'Не створено')}${l?.status==='draft'?' · чернетка':''}</option>`}).join('');
 $('#teacherNav').innerHTML=`<section class="panel teacher-preview-nav" aria-label="Навігація між уроками"><div class="teacher-preview-top"><span class="eyebrow">ПЕРЕГЛЯД ЯК УЧЕНЬ</span><span class="tag ${current?.status==='published'?'ok':'warn'}">${previewStatus(current)}${previewSource===number?' · копія з редактора':''}</span></div><div class="teacher-preview-controls"><div class="field"><label for="previewLessonSelect">Обери урок</label><select id="previewLessonSelect">${options}</select></div><div class="button-row"><a class="secondary" href="${esc(previewURL())}">📚 Усі уроки</a><a class="secondary" href="editor.html?lesson=${number}">✎ Редагувати</a></div></div><div class="teacher-preview-pager">${previewLink(previewNeighbor(-1),'← Попередній урок')}${previewLink(previewNeighbor(1),'Наступний урок →')}</div></section>`;
 $('#teacherNav').hidden=false;$('#lessonLabel').textContent=`УРОК ${number}`;
 $('#previewLessonSelect').addEventListener('change',e=>location.href=previewURL(Number(e.target.value)));
}

async function blockHTML(b){const text=esc(b.content||'');const noteStyle=['info','warning','success','purple'].includes(b.noteStyle)?' callout-'+b.noteStyle:'';switch(b.type){case'text':return `<div class="course-block rich-render${noteStyle}">${blockRich(b)}</div>`;case'tip':return `<div class="course-block tip-card rich-render${noteStyle}">💡 ${blockRich(b)}</div>`;case'extra':return `<div class="course-block extra-card rich-render${noteStyle}"><h3>⭐ ${esc(b.title||'Додаткове завдання')} · необов’язково</h3>${blockRich(b)}</div>`;case'code':{
 const position=scriptPosition.get(b.id);
 const found=position&&precedingVersion(visibleLessons,b.scriptKey,number,position.si,position.bi);
 const baseVisible=preview||!b.baseLesson||visibleLessons.some(l=>l.lesson_number===b.baseLesson);
 const predecessor=b.baseCode&&baseVisible?{code:b.baseCode,lessonNumber:b.baseLesson||'попередній'}:found;
 const diff=b.showComparison===true&&predecessor?`<details class="script-history"><summary>🕒 Що змінилося від уроку ${esc(predecessor.lessonNumber)}?</summary><p class="lua-muted">Зеленим — додано, червоним — видалено. Рядки без змін показано для контексту.</p><div class="script-diff tda-diff-host">${diffMarkup(predecessor.code,b.content)}</div></details>`:'';
 return `<div class="course-block ${b.copyAllowed===false?'no-copy-script':''}">${b.scriptPath?`<div class="script-location">📂 ${esc(b.scriptPath)}</div>`:''}${b.insertionHint?`<div class="script-insertion">📌 ${esc(b.insertionHint)}</div>`:''}${diff}<div class="lua-box theme-${['classic','pastel','mono'].includes(b.codeTheme)?b.codeTheme:'classic'} ${b.copyAllowed===false?'no-copy':''}"><div class="lua-top"><span class="code-title">⌨ ${esc(b.title||'Lua-код')}</span>${b.copyAllowed===false?'<span class="lua-muted">✎ Набери самостійно</span>':`<button class="code-copy" data-content="${esc(b.content||'')}">📋 Копіювати</button>`}</div><pre>${codeLines(b)}</pre></div></div>`}
case'image':{if(!b.path)return'<div class="unknown-block">Зображення ще не додано</div>';try{const url=await signed(b.path);const img=document.createElement('img');img.src=url;return `<div class="course-block"><img class="course-image" src="${esc(url)}" alt="${esc(b.caption||'Скриншот Roblox Studio')}" loading="lazy"><p class="course-caption">${esc(b.caption||'')}</p></div>`}catch(e){return `<div class="unknown-block">Не вдалося показати зображення: ${esc(e.message)}</div>`}}
case'youtube':{const url=youtube(b.url||'');return `<div class="course-block"><h3>${esc(b.title||'Відеопояснення')}</h3>${url?`<div class="embed-container"><iframe title="YouTube" src="${esc(url)}" allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen loading="lazy"></iframe></div>`:'<p>Некоректне посилання YouTube</p>'}</div>`}
case'wordwall':{const url=wordwall(b.url||'');return `<div class="course-block"><h3>${esc(b.title||'Перевір себе · Wordwall')}</h3>${url?`<div class="embed-container"><iframe title="Wordwall" src="${esc(url)}" allow="fullscreen" allowfullscreen loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe></div><p class="lua-muted">Якщо вправа не відкрилася: <a href="${esc(url)}" target="_blank" rel="noopener noreferrer">Відкрити Wordwall в окремій вкладці ↗</a></p>`:'<p>Некоректне посилання Wordwall</p>'}</div>`}
case'divider':return '<div class="course-block"><hr></div>';default:return `<div class="course-block unknown-block">Блок «${esc(b.type)}» тимчасово не підтримується. Його дані збережені; повідом викладача.</div>`}}
async function render(){const steps=lesson.steps||[],i=state.step,s=steps[i];if(!s)return message('В цьому уроці поки немає кроків');$('#stepTitle').textContent=s.title;$('#stepCount').textContent=`УРОК ${number} · КРОК ${i+1} ІЗ ${steps.length}`;$('#stepStatus').textContent=preview?'Попередній перегляд':`${state.completed.length} із ${steps.length} кроків`;$('#courseProgress').style.width=`${Math.round(state.completed.length/steps.length*100)}%`;$('#stepNav').innerHTML=`<div class="step-menu">${steps.map((x,j)=>`<button class="${i===j?'active':''} ${state.completed.includes(x.id)?'done':''}" data-go="${j}">${j+1}. ${esc(x.title)}</button>`).join('')}</div>`;$('#prevStep').disabled=i===0;$('#nextStep').textContent=i===steps.length-1?(preview?(previewNeighbor(1)?'Наступний урок →':'До списку уроків →'):'Завершити урок ✓'):'Далі →';$('#blocks').innerHTML='<p class="lua-muted">Завантаження матеріалів...</p>';scriptPosition=new Map((s.blocks||[]).map((block,bi)=>[block.id,{si:i,bi}]));const blocks=await Promise.all((s.blocks||[]).map(blockHTML));if(state.step===i)$('#blocks').innerHTML=blocks.join('');}
async function go(n){state.step=Math.max(0,Math.min(lesson.steps.length-1,n));await render();window.scrollTo({top:0,behavior:'smooth'})}
async function next(){if(preview&&state.step===lesson.steps.length-1){location.href=previewURL(previewNeighbor(1));return}const current=lesson.steps[state.step];if(!state.completed.includes(current.id))state.completed.push(current.id);const last=state.step===lesson.steps.length-1;if(!last)state.step++;await render();if(preview)return;const snapshot={student_id:profile.clerk_id,lesson_id:`lesson-${String(number).padStart(2,'0')}`,current_step:state.step,completed_steps:[...state.completed]};saving=saving.catch(()=>{}).then(async()=>{const {error}=await ctx.db.from('lesson_progress').upsert(snapshot,{onConflict:'student_id,lesson_id'});queryError(error)}).catch(e=>toast('Не збережено онлайн: '+e.message));await saving;if(last)toast('Урок пройдено!')}
$('#prevStep').addEventListener('click',()=>go(state.step-1));$('#nextStep').addEventListener('click',()=>next().catch(e=>toast(e.message)));
$('#stepNav').addEventListener('click',e=>{const b=e.target.closest('[data-go]');if(b)go(+b.dataset.go)});
$('#blocks').addEventListener('click',e=>{const b=e.target.closest('.code-copy');if(b){navigator.clipboard.writeText(b.dataset.content).then(()=>toast('Код скопійовано')).catch(()=>toast('Браузер заборонив копіювання'))}});
async function boot(){if(!catalog&&!validLesson(number)){message('Невірний номер уроку');return}if(!configured()){message('Не налаштовано config.js');return}try{ctx=await connect();if(!ctx.clerk.user){location.replace('index.html');return}profile=await getProfile(ctx.db,myId(ctx.clerk));if(!profile){message('Немає профілю');return}if(preview&&profile.role!=='teacher'){message('Попередній перегляд доступний лише викладачу');return}if(!preview&&profile.role!=='student'){message('Увійди в кабінет учня, щоб проходити урок');return}
if(preview){
 const localPreview=readPreviewSnapshot();
 const {data:all,error:ae}=await ctx.db.from('lesson_content').select('teacher_id,lesson_number,title,summary,status,steps').eq('teacher_id',profile.clerk_id).order('lesson_number');
 queryError(ae);previewRows=all||[];
 if(localPreview)previewRows=[...previewRows.filter(l=>l.lesson_number!==localPreview.lesson_number),localPreview];
 setupTeacherPreview();if(catalog)return;
 lesson=previewRows.find(l=>l.lesson_number===number);
 visibleLessons=previewRows.filter(l=>l.lesson_number<=number).sort((a,b)=>a.lesson_number-b.lesson_number);
 if(!lesson){message('Урок ще не створено');return}
}else{
 const {data:g,error:ge}=await ctx.db.from('groups').select('teacher_id,open_through').eq('id',profile.group_id).maybeSingle();queryError(ge);if(!g||g.open_through<number){message('Цей урок поки закритий для твоєї групи');return}
 const {data,error}=await ctx.db.from('lesson_content').select('teacher_id,lesson_number,title,summary,status,steps').eq('lesson_number',number).eq('teacher_id',g.teacher_id).eq('status','published').maybeSingle();queryError(error);if(!data){message('Урок ще не опубліковано або він недоступний');return}lesson=data;
 const {data:available,error:ae}=await ctx.db.from('lesson_content').select('lesson_number,title,steps,status').eq('teacher_id',data.teacher_id).lte('lesson_number',number).order('lesson_number');queryError(ae);visibleLessons=available||[];
}
if(!lesson.steps?.length){message('Урок поки порожній');return}
if(preview){const requested=Number(params.get('step'));if(Number.isInteger(requested)&&requested>=1&&requested<=lesson.steps.length)state.step=requested-1;}
if(!preview){const id=`lesson-${String(number).padStart(2,'0')}`;const {data:p,error:pe}=await ctx.db.from('lesson_progress').select('current_step,completed_steps').eq('student_id',profile.clerk_id).eq('lesson_id',id).maybeSingle();queryError(pe);state={step:Math.max(0,Math.min(lesson.steps.length-1,p?.current_step??0)),completed:(p?.completed_steps||[]).filter(x=>lesson.steps.some(s=>s.id===x))}}
$('#courseTitle').textContent=lesson.title;$('#courseSummary').textContent=lesson.summary;$('#lessonLabel').textContent=`УРОК ${number}`;$('#connectionState').textContent='● ОНЛАЙН';$('#course').hidden=false;await render();}catch(e){console.error(e);message('Помилка відкриття уроку: '+e.message)}}boot();
