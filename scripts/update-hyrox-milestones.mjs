import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { deriveMilestones } from '../src/scripts/hyrox-milestones.js';
const file = new URL('../src/data/hyrox.json', import.meta.url);
const data = JSON.parse(readFileSync(file,'utf8'));
const next = deriveMilestones(data);
const count = next.filter(m=>m.completed).length;
if (process.argv.includes('--write') && JSON.stringify(next)!==JSON.stringify(data.milestones)) {
  data.milestones=next;
  const temp=new URL('../src/data/hyrox.json.tmp',import.meta.url);
  writeFileSync(temp,JSON.stringify(data,null,2)+'\n'); renameSync(temp,file);
}
console.log(`${count}/${next.length} milestones completed`);
for(const m of next) console.log(`${m.completed?'✓':'○'} ${m.title}${m.achievedDate?' — '+m.achievedDate:m.achievedWeek?' — Week '+m.achievedWeek:''}`);
