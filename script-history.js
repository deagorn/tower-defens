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
// Compare complete script versions, keeping matching lines aligned.
// Unchanged lines are not highlighted, even if lines were inserted above them.
const splitLines = code => String(code ?? '').replace(/\r\n?/g,'\n').split('\n');
const normalized = line => line.trim().replace(/\s+/g,' ');
const trivial = line => /^(?:|end[);]*|else|then|[{}()]+)$/.test(line);
function similarity(a,b){
  if(a===b)return 1;
  if(!a||!b)return 0;
  // Bigrams reward lines with the same structure but edited variable names/arguments.
  const pairs = str => {const counts=new Map();for(let i=0;i<str.length-1;i++){const key=str.slice(i,i+2);counts.set(key,(counts.get(key)||0)+1)}return counts};
  if(a.length<2||b.length<2)return 0;
  const x=pairs(a),y=pairs(b);let shared=0;
  for(const [p,n] of x)shared+=Math.min(n,y.get(p)||0);
  return 2*shared/(a.length+b.length-2);
}
function matchScore(oldLine,newLine){
  const a=normalized(oldLine),b=normalized(newLine);
  if(a===b)return trivial(a)?4:70+Math.min(35,a.length/4);
  if(trivial(a)||trivial(b))return -1;
  const sim=similarity(a,b);
  return sim>=0.78?25+sim*20:-1;
}
// Weighted alignment: meaningful shared lines take precedence over repeated `end`
// and blank lines, preserving their actual horizontal alignment in both columns.
function alignedRows(before,after){
  const a=splitLines(before),b=splitLines(after),n=a.length,m=b.length;
  if(n*m>70000)return [{left:'Скрипт завеликий для порівняння.',right:'Скрипт завеликий для порівняння.',lk:'same',rk:'same'}];
  const score=Array.from({length:n+1},()=>new Float64Array(m+1));
  const direction=Array.from({length:n},()=>new Uint8Array(m));
  for(let i=n-1;i>=0;i--)for(let j=m-1;j>=0;j--){
    const match=matchScore(a[i],b[j]);
    const paired=match>=0?match+score[i+1][j+1]:-Infinity;
    const skipOld=score[i+1][j],skipNew=score[i][j+1];
    if(paired>=skipOld&&paired>=skipNew){score[i][j]=paired;direction[i][j]=1;}
    else if(skipOld>=skipNew){score[i][j]=skipOld;direction[i][j]=2;}
    else{score[i][j]=skipNew;direction[i][j]=3;}
  }
  const rows=[];let i=0,j=0,removed=[],added=[];
  const flush=()=>{
    const count=Math.max(removed.length,added.length);
    for(let k=0;k<count;k++)rows.push({
      left:removed[k]??null,right:added[k]??null,
      lk:removed[k]===undefined?'empty':'del',
      rk:added[k]===undefined?'empty':'add'
    });
    removed=[];added=[];
  };
  while(i<n||j<m){
    if(i<n&&j<m&&direction[i][j]===1){
      flush();
      const same=normalized(a[i])===normalized(b[j]);
      rows.push({left:a[i],right:b[j],lk:same?'same':'del',rk:same?'same':'add'});
      i++;j++;
    }else if(i<n&&(j===m||direction[i][j]===2)){removed.push(a[i++]);}
    else if(j<m){added.push(b[j++]);}
  }
  flush();return rows;
}
// Legacy API retained for any other code importing lineDiff.
export function lineDiff(before,after){
  const result=[];
  for(const row of alignedRows(before,after)){
    if(row.lk==='same'&&row.rk==='same')result.push({kind:'same',text:row.left});
    else{
      if(row.lk==='del')result.push({kind:'del',text:row.left});
      if(row.rk==='add')result.push({kind:'add',text:row.right});
    }
  }
  return result;
}
export function diffMarkup(before,after){
  const rows=alignedRows(before,after);
  const cell=(value,kind)=>`<div class="tda-diff-cell tda-diff-${kind}">${value===null?'&nbsp;':(escapeCode(value)||'&nbsp;')}</div>`;
  return `<div class="tda-diff-table" role="table" aria-label="Порівняння старого і нового коду"><div class="tda-diff-head" role="row"><div role="columnheader">Старий код</div><div role="columnheader">Новий код</div></div>${rows.map(row=>`<div class="tda-diff-row" role="row">${cell(row.left,row.lk)}${cell(row.right,row.rk)}</div>`).join('')}</div>`;
}
