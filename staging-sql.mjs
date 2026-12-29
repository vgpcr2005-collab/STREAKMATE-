import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'

const migrations=[
  'profiles.sql','friends.sql','chat.sql','habits.sql','activity.sql','progress.sql',
  'challenges.sql','analytics.sql','planner.sql','planner-reminders.sql','push.sql','studio.sql','world.sql'
]
mkdirSync(new URL('./.local/',import.meta.url),{recursive:true})
const sql=migrations.map(name=>'-- '+name+'\n'+readFileSync(new URL(name,import.meta.url),'utf8')).join('\n\n')
writeFileSync(new URL('./.local/staging.sql',import.meta.url),sql)
console.log('Saved .local/staging.sql')
