export const NO_EXAM='시험없음';
export const isNoExam=subject=>typeof subject==='string'&&subject.normalize('NFKC').replace(/\s+/g,'')===NO_EXAM;
export const examSubject=value=>isNoExam(value)?NO_EXAM:String(value??'').trim();
export function classroomTone(room){
 const name=String(room??'').normalize('NFKC').trim();
 const m=/^\d{1,2}\s*(?:[-‐‑–—]\s*|학년\s*)0?([1-6])\s*(?:반)?$/.exec(name)??/^0?([1-6])\s*반$/.exec(name);
 return m?Number(m[1])<=4?'sky':'pink':'';
}
