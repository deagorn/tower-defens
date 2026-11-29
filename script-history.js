// Tower Defense Academy — aligned two-column script history.
// Escapes all user-authored source code; does not execute it.
export const escapeCode = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const key = s => String(s||'').trim().toLocaleLowerCase();
export function collectVersions(lessons,scriptKey){
  if(!key(scriptKey))return [];
  const result=[];
  for(const l of lessons||[]){
    (l.steps||[]).forEach((step,si)=>(step.blocks||[]).forEach((block,bi)=>{
      if(block.type==='code'&&key(block.scriptKey)===key(scriptKey)&&String(block.content||'').trim()){
        result.push({id:block.id,lessonNumber:l.lesson_number,lessonTitle:l.title||`Урок ${l.lesson_number}`,stepTitle:step.title||`Крок ${si+1}`,stepIndex:si,blockIndex:bi,code:block.content,scriptPath:block.scriptPath||''});
      }
    }));
  }
  return result.sort((a,b)=>a.lessonNumber-b.lessonNumber||a.stepIndex-b.stepIndex||a.blockIndex-b.blockIndex);
}
export function precedingVersion(lessons,scriptKey,lessonNumber,stepIndex,blockIndex){
  return collectVersions(lessons,scriptKey).filter(v=>v.lessonNumber<lessonNumber||(v.lessonNumber===lessonNumber&&(v.stepIndex<stepIndex||(v.stepIndex===stepIndex&&v.blockIndex<blockIndex)))).at(-1)||null;
}
export function lineDiff(before,after){
  const a=String(before||'').replace(/\r\n?/g,'\n').split('\n');
  const b=String(after||'').replace(/\r\n?/g,'\n').split('\n');
  if(a.length*b.length>70000){return [{kind:'info',text:'Скрипт завеликий для порівняння окремих рядків.'}];}
  const dp=Array.from({length:a.length+1},()=>new Uint16Array(b.length+1));
  for(let i=a.length-1;i>=0;i--)for(let j=b.length-1;j>=0;j--)dp[i][j]=a[i]===b[j]?dp[i+1][j+1]+1:Math.max(dp[i+1][j],dp[i][j+1]);
  const result=[];let i=0,j=0;
  while(i<a.length||j<b.length){
    if(i<a.length&&j<b.length&&a[i]===b[j]){result.push({kind:'same',text:a[i]});i++;j++;}
    else if(j<b.length&&(i===a.length||dp[i][j+1]>=dp[i+1][j]))result.push({kind:'add',text:b[j++]});
    else result.push({kind:'del',text:a[i++]});
  }
  return result;
}
// Align each change-run, putting corresponding removed/added lines at the same height.
// Unchanged lines form alignment anchors. Missing lines are truly empty cells.
function alignedRows(before,after){
  const differences=lineDiff(before,after);
  if(differences.some(x=>x.kind==='info')){
    const a=String(before||'').split(/\r?\n/),b=String(after||'').split(/\r?\n/);
    return Array.from({length:Math.max(a.length,b.length)},(_,i)=>({left:a[i]??null,right:b[i]??null,lk:'same',rk:'same'}));
  }
  const rows=[];let removed=[],added=[];
  const flush=()=>{
    const count=Math.max(removed.length,added.length);
    for(let i=0;i<count;i++)rows.push({left:removed[i]??null,right:added[i]??null,lk:removed[i]===undefined?'empty':'del',rk:added[i]===undefined?'empty':'add'});
    removed=[];added=[];
  };
  for(const x of differences){
    if(x.kind==='same'){flush();rows.push({left:x.text,right:x.text,lk:'same',rk:'same'});}
    else if(x.kind==='del')removed.push(x.text);
    else if(x.kind==='add')added.push(x.text);
  }
  flush();return rows;
}
export function diffMarkup(before,after){
  const rows=alignedRows(before,after);
  const cell=(value,kind)=>`<span class="tda-diff-cell tda-diff-${kind}">${value===null?'&nbsp;':(escapeCode(value)||'&nbsp;')}</span>`;
  return `<span class="tda-diff-table" role="table" aria-label="Порівняння старого і нового коду"><span class="tda-diff-head" role="row"><span role="columnheader">Старий код</span><span role="columnheader">Новий код</span></span>${rows.map(row=>`<span class="tda-diff-row" role="row">${cell(row.left,row.lk)}${cell(row.right,row.rk)}</span>`).join('')}</span>`;
}
