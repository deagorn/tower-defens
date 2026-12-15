// Pure helpers for ZIP import and copying/moving lesson steps. No network or DOM.
export const clone = value => JSON.parse(JSON.stringify(value));
export const validNumber = n => Number.isInteger(n) && n >= 1 && n <= 16;
export const imageType = name => {const ext=name.split('.').pop().toLowerCase();return ['png','jpg','jpeg','webp','gif'].includes(ext)?'image/'+(ext==='jpg'?'jpeg':ext):null};

export function validateManifest(manifest, files, userId) {
  if (manifest?.format !== 'tda-lessons' || manifest.version !== 1 || !Array.isArray(manifest.lessons)) throw Error('Невідомий формат архіву');
  if (!manifest.lessons.length || manifest.lessons.length > 16) throw Error('Архів має містити від 1 до 16 уроків');
  const seen = new Set();
  for (const l of manifest.lessons) {
    if (!validNumber(l?.lesson_number) || seen.has(l.lesson_number) || !Array.isArray(l.steps)) throw Error('Невірні або повторювані номери уроків у ZIP');
    seen.add(l.lesson_number);
    for (const s of l.steps) {
      if (!s || typeof s.title !== 'string' || !Array.isArray(s.blocks)) throw Error('Невірна структура кроків уроку '+l.lesson_number);
      for (const b of s.blocks) {
        if (!b || typeof b.type !== 'string') throw Error('Невірна структура блоку уроку '+l.lesson_number);
        if (b.type !== 'image') continue;
        if (b.backupMedia) {
          if (typeof b.backupMedia !== 'string' || !files.has(b.backupMedia)) throw Error('В архіві немає '+b.backupMedia);
          if (!imageType(b.backupMedia)) throw Error('Непідтримуваний тип зображення');
          if (files.get(b.backupMedia).byteLength > 10*1024*1024) throw Error('Зображення перевищує 10 МБ: '+b.backupMedia);
        } else if (b.path && (typeof b.path !== 'string' || !b.path.startsWith(userId+'/'))) {
          throw Error('У ZIP немає даних зображення з іншого акаунта: '+b.path);
        }
      }
    }
  }
  return manifest.lessons;
}

// Preserve original IDs for restoring the same lesson (student progress uses step IDs).
// Appending or copying into another lesson creates independent IDs.
export function cloneSteps(steps, newIds, uuid = () => crypto.randomUUID()) {
  const result = clone(steps), stepIds = new Set(), blockIds = new Set();
  for (const step of result) {
    if (newIds || typeof step.id !== 'string' || !step.id || stepIds.has(step.id)) step.id = uuid();
    stepIds.add(step.id);
    for (const block of step.blocks) {
      if (newIds || typeof block.id !== 'string' || !block.id || blockIds.has(block.id)) block.id = uuid();
      blockIds.add(block.id);
    }
  }
  return result;
}

export function planImport(lessons, rows, {target, mode, restoreAll=false}) {
  const existing = new Map(rows.map(r => [r.lesson_number,r]));
  if (lessons.length === 1 && !restoreAll) {
    if (!validNumber(target) || !['append','replace'].includes(mode)) throw Error('Вибери урок і спосіб імпорту');
    const original = lessons[0];
    return {jobs:[{original,target,mode,prior:existing.get(target)}],skipped:0};
  }
  if (!['skip','replace'].includes(mode)) throw Error('Вибери спосіб відновлення');
  const jobs = lessons.filter(l => mode !== 'skip' || !existing.has(l.lesson_number)).map(original => ({original,target:original.lesson_number,mode:'replace',prior:existing.get(original.lesson_number)}));
  return {jobs,skipped:lessons.length-jobs.length};
}

export function importPayload(job, steps, userId) {
  const {original,target,mode,prior} = job;
  const append = mode === 'append' && prior;
  return {
    teacher_id:userId,lesson_number:target,
    title:String((append && prior.title) || original.title || 'Відновлений урок').slice(0,120),
    summary:String(append ? prior.summary || '' : original.summary || ''),
    status:'draft',steps:append ? [...clone(prior.steps),...steps] : steps
  };
}
