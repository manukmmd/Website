'use strict';
const $=x=>document.getElementById(x);
let projects=[];
const TITLES={next:'Do next',waiting:'Waiting on',all:'Projects',done:'Done',everything:'All statuses'};
let records=[],view='next',activeId='',inflight=new Set();
const notice=s=>{$('notice').textContent=s;};
const localDate=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'Australia/Sydney',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
function niceDate(s){return s?new Intl.DateTimeFormat('en-AU',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(s+'T12:00:00Z')):''}
function projectOptions(el,filter=false,preferDefault=false){
 const before=el.options.length?el.value:null;
 el.replaceChildren(new Option(filter?'All projects':'No project',''));
 for(const project of projects)el.add(new Option(project,project));
 el.value=before&&projects.includes(before)?before:preferDefault&&before===null&&projects.includes('MMD')?'MMD':'';
}
function setProjectControls(){
 projectOptions($('quick-project'),false,admin());
 projectOptions($('project'));
 projectOptions($('project-filter'),true);
 const hidden=!projects.length;
 for(const id of ['quick-project-wrap','edit-project-wrap','project-filter-wrap'])$(id).hidden=hidden;
 $('views').querySelector('[data-view="all"]').hidden=hidden;
 if(hidden&&view==='all')selectView('next');
}
function setScope(){
 const old=$('scope').value;
 for(const option of $('scope').querySelectorAll('[data-member]'))option.remove();
 for(const m of roster){
   const option=new Option(m.display_name,'member:'+m.id);
   option.dataset.member='yes';$('scope').add(option);
 }
 $('scope').value=Array.from($('scope').options).some(o=>o.value===old)?old:'all';
}
$('today').textContent=new Intl.DateTimeFormat('en-AU',{weekday:'long',day:'numeric',month:'long',timeZone:'Australia/Sydney'}).format(new Date());
const API='https://mmd-task-board.steadyolive4096.chatgpt.site/mmd-web/v1';
let token='', actor=null, roster=[], generation=0, authBusy=false;
const authForms=['unlock-form','member-pin-login','member-pin-setup','member-login'];
function lockAuthForms(locked){authBusy=locked;for(const id of authForms)$(id).querySelector('button').disabled=locked;}
const admin=()=>actor?.role==='admin';
async function request(path,method='GET',data){
 const options=path==='/api/unlock' ? {action:'unlock',args:data} : path==='/api/tasks'&&method==='GET' ? {action:'list_tasks'} : path==='/api/tasks'&&method==='POST' ? {action:'add_task',args:data} : {action:'update_task',args:{id:path.split('/').at(-1),changes:data}};
 return call(options.action,options.args);
}
async function call(action,args){
 const start=generation;
 const res=await fetch(API,{method:'POST',credentials:'omit',cache:'no-store',headers:{'content-type':'application/json'},body:JSON.stringify({action,args,token})});
 const d=await res.json().catch(()=>({}));
 if(start!==generation)throw Error('The board was locked.');
 if(res.status===423){showGate();throw Error(d.error||'Board locked.');}
 if(!res.ok)throw Error(d.error||'Couldn’t save the change. Try again.');
 if(['unlock','member_signin','member_setup_pin'].includes(action))token=d.token||'';
 return d;
}
function showGate(){
 generation++;token='';actor=null;roster=[];records=[];projects=[];inflight.clear();activeId='';
 for(const id of ['add-form','edit-form','new-member',...authForms])$(id).reset();
 for(const id of ['account-status','unlock-error','edit-error','share-hint','team-feedback','notice'])$(id).textContent='';
 for(const id of ['workspace','lock','refresh','team-button'])$(id).hidden=true;
 for(const id of ['pin','member-key','issued-key'])$(id).value='';
 $('gate').hidden=false;$('tasks').replaceChildren();$('roster').replaceChildren();$('member-result').hidden=true;
 for(const id of ['quick-project','project','project-filter','quick-assignee','assignee'])$(id).replaceChildren();
 setScope();$('scope').value='all';
 for(const id of ['editor','team'])if($(id).open)$(id).close();
}
async function load(){
 const d=await request('/api/tasks');records=d.tasks;actor=d.actor;roster=d.roster??[];projects=d.projects??[];
 $('gate').hidden=true;$('workspace').hidden=false;$('lock').hidden=false;$('refresh').hidden=false;
 $('team-button').hidden=!admin();$('scope-wrap').hidden=!admin();
 $('account-status').textContent=admin()?'Maz · Administrator':actor.label+' · Team member';
 assignees($('quick-assignee'));setProjectControls();setScope();render();notice('');
}
function person(id){
 return id==='owner'?'Maz':id===actor?.id?actor.label:roster.find(m=>m.id===id)?.display_name||'Team member';
}
function assignees(el,current=''){
 el.replaceChildren(new Option('No assignee',''));
 for(const m of admin()?roster.filter(m=>m.active):[{display_name:'Maz (admin)',id:'owner'}])
   el.add(new Option(m.display_name,m.id));
 if(current&&!Array.from(el.options).some(o=>o.value===current))el.add(new Option(person(current)+' (current)',current));
 el.value=current;
}
function confirmShare(id){return !id||id==='owner'||confirm('Share this task, including its notes and source link, with '+person(id)+'?');}

function element(tag,text,classes){const el=document.createElement(tag);if(classes)el.className=classes;el.textContent=text;return el;}
function render(){
 const selected=$('project-filter').value;
 const scope=admin()?$('scope').value:'all';
 const personId=scope.startsWith('member:')?scope.slice(7):'';
 const inScope=t=>personId?t.owner_id===personId||t.assignee_id===personId:scope==='all'||(scope==='mine'?t.owner_id==='owner'||t.assignee_id==='owner':t.owner_id!=='owner'||!!t.assignee_id);
 const filtered=records.filter(t=>(!selected||t.project===selected)&&inScope(t));
 ['next','waiting','done'].forEach(v=>$(v+'-count').textContent=filtered.filter(t=>t.status===v).length);
 $('view-title').textContent=personId?person(personId)+' · '+TITLES[view]:TITLES[view];
 const shown=filtered.filter(t=>view==='everything'||(view==='all'?t.status!=='done':t.status===view)).sort((a,b)=>(a.due||'9999').localeCompare(b.due||'9999')||b.updated_at-a.updated_at);
 const host=$('tasks');host.replaceChildren();
 if(!shown.length){host.append(element('p',personId?'No tasks for this person in this view.':view==='waiting'?'Nothing is waiting on someone right now.':view==='done'?'No completed tasks here yet.':'No tasks here yet. Add one above.','empty'));return;}
 if(view==='all'&&!selected){
  for(const p of [...projects,'']){const tasks=shown.filter(t=>t.project===p);if(!tasks.length)continue;host.append(element('h3',p||'No project','group-title'));for(const t of tasks)host.append(row(t));}
 }else for(const t of shown)host.append(row(t));
}
function row(t){
 const node=$('task-row').content.cloneNode(true), q=cls=>node.querySelector('.'+cls);
 q('project').textContent=t.project;q('project').hidden=!t.project;node.querySelector('h3').textContent=t.title;
 const day=localDate(), date=q('date');date.hidden=!t.due;
 if(t.due){const late=t.status!=='done'&&t.due<day, now=t.status!=='done'&&t.due===day;date.classList.toggle('late',late);date.classList.toggle('today',now);date.textContent=(late?'Overdue · ':now?'Today · ':t.status==='waiting'?'Follow up · ':'Due · ')+niceDate(t.due);}
 const state=q('state');state.hidden=view!=='all'&&view!=='everything';state.textContent=TITLES[t.status];
 const wait=q('wait');wait.hidden=!t.waiting_on||t.status!=='waiting';wait.textContent='Waiting on '+t.waiting_on;
 const notes=q('notes');notes.hidden=!t.notes;notes.textContent=t.notes;
 const source=q('source');source.hidden=!t.source_url;if(t.source_url)source.href=t.source_url;
 const badge=q('team-badge');
 badge.hidden=t.owner_id==='owner'&&!t.assignee_id;
 badge.textContent=t.assignee_id?'Assigned to '+person(t.assignee_id):'Created by '+person(t.owner_id);
 const edit=q('edit-button');edit.hidden=!admin()&&t.owner_id!==actor?.id;
 const b=q('status-button'), done=q('done-button');
 edit.addEventListener('click',()=>editTask(t));b.hidden=t.status==='done';b.textContent=t.status==='waiting'?'Do next':'Waiting on';b.addEventListener('click',()=>change(t,{status:t.status==='waiting'?'next':'waiting'}));
 done.textContent=t.status==='done'?'Reopen':'Done';done.addEventListener('click',()=>change(t,{status:t.status==='done'?'next':'done'}));
 for(const button of [edit,b,done]){button.disabled=inflight.has(t.id);button.setAttribute('aria-label',button.textContent+': '+t.title);}
 return node;
}
function replace(t){records=records.filter(x=>x.id!==t.id);records.push(t);}
async function change(t,changes){
 if(inflight.has(t.id))return;
 inflight.add(t.id);render();try{const d=await request('/api/tasks/'+t.id,'PATCH',changes);replace(d.task);notice('Saved: '+d.task.title);}catch(e){notice(e.message);}finally{inflight.delete(t.id);render();}
}
function editTask(t){
 activeId=t.id;$('edit-error').textContent='';
 for(const k of ['title','project','status','due','waiting_on','notes','source_url'])$(k).value=t[k]||'';
 assignees($('assignee'),t.assignee_id);
 $('share-hint').textContent=t.assignee_id&&t.assignee_id!=='owner'?'The assignee can read this task, including its notes and source link.':admin()&&t.owner_id!=='owner'?'The task creator can read updates to this task.':'';
 $('editor').showModal();$('title').focus();
}
function selectView(value){
 view=value;
 for(const tab of $('views').querySelectorAll('button'))tab.setAttribute('aria-pressed',String(tab.dataset.view===value));
}
$('views').addEventListener('click',e=>{const b=e.target.closest('button[data-view]');if(!b)return;selectView(b.dataset.view);render();});
$('project-filter').addEventListener('change',render);
$('scope').addEventListener('change',()=>{if($('scope').value.startsWith('member:')){$('project-filter').value='';selectView('everything');}render();});
$('unlock-form').addEventListener('submit',async e=>{
 e.preventDefault();if(authBusy)return;lockAuthForms(true);
 $('unlock-error').textContent='';
 try{$('scope').value='all';selectView('next');await request('/api/unlock','POST',{pin:$('pin').value});$('pin').value='';await load();$('quick-title').focus();}
 catch(err){$('unlock-error').textContent=err.message;}finally{lockAuthForms(false);}
});
$('refresh').addEventListener('click',async()=>{const b=$('refresh');b.disabled=true;try{await load();notice('Board is up to date.');}catch(e){notice(e.message);}finally{b.disabled=false;}});
$('lock').addEventListener('click',()=>{showGate();notice('');$('pin').focus();});
$('add-form').addEventListener('submit',async e=>{
 e.preventDefault();const f=e.currentTarget,b=f.querySelector('button');b.disabled=true;
 try{const data=Object.fromEntries(new FormData(f));if(!confirmShare(data.assignee_id))return;
 const d=await request('/api/tasks','POST',data);replace(d.task);$('quick-title').value='';if($('project-filter').value&&$('project-filter').value!==d.task.project)$('project-filter').value=d.task.project;if(view==='done'||view==='waiting')$('views').querySelector('[data-view="next"]').click();else render();notice('Added: '+d.task.title);$('quick-title').focus();}
 catch(err){notice(err.message);}finally{b.disabled=false;}
});
$('cancel-edit').addEventListener('click',()=>$('editor').close());
$('edit-form').addEventListener('submit',async e=>{
 e.preventDefault();const f=e.currentTarget,b=f.querySelector('[type="submit"]');b.disabled=true;$('edit-error').textContent='';
 try{const data=Object.fromEntries(new FormData(f)),before=records.find(r=>r.id===activeId);
 if(!admin()&&data.project===before?.project)delete data.project;
 if(data.assignee_id===before?.assignee_id)delete data.assignee_id;
 else if(!confirmShare(data.assignee_id))return;
 const d=await request('/api/tasks/'+activeId,'PATCH',data);replace(d.task);$('editor').close();render();notice('Saved: '+d.task.title);}catch(err){$('edit-error').textContent=err.message;}finally{b.disabled=false;}
});
for(const id of authForms.slice(1))$(id).addEventListener('submit',async e=>{
 e.preventDefault();if(authBusy)return;
 const f=e.currentTarget,data=Object.fromEntries(new FormData(f));
 const setup=id==='member-pin-setup';
 $('unlock-error').textContent='';
 if(setup&&data.pin!==data.confirm_pin){$('unlock-error').textContent='The two PINs don’t match.';$('confirm-pin').focus();return;}
 delete data.confirm_pin;
 lockAuthForms(true);
 try{
   await call(setup?'member_setup_pin':'member_signin',data);
   for(const formId of authForms)$(formId).reset();
   await load();
   if(setup)notice('Your six-digit PIN is set.');
   $('quick-title').focus();
 }catch(err){$('unlock-error').textContent=err.message;}finally{lockAuthForms(false);}
});
const teamMessage=text=>{$('team-feedback').textContent=text;};
function clearKey(){$('issued-key').value='';$('member-result').hidden=true;}
function issued(d){$('issued-key').value=d.key;$('member-result').hidden=false;teamMessage('Access ready for '+d.member.username+'. Nothing was sent.');}
function renderRoster(){
 const root=$('roster');root.replaceChildren();
 if(!roster.length)root.append(element('p','No team accounts yet.','empty'));
 for(const m of roster){
   const card=element('article','','task'),info=element('div','','task-body'),actions=element('div','','actions');
   info.append(element('h3',m.display_name),element('p',m.username+(m.active?' · Active':' · Disabled')));
   const v=element('button','View tasks','action');v.type='button';
   v.addEventListener('click',()=>{
     $('scope').value='member:'+m.id;$('project-filter').value='';selectView('everything');
     $('team').close();render();$('view-title').scrollIntoView({block:'nearest'});
   });actions.append(v);
   const details=document.createElement('details');details.className='project-access';
   const summary=element('summary','Project access · '+(m.projects?.length||0)+' allowed');details.append(summary);
   const form=document.createElement('form'), choices=element('div','','project-choices');
   for(const p of projects){
     const label=document.createElement('label'), box=document.createElement('input');
     box.type='checkbox';box.name='projects';box.value=p;box.checked=(m.projects||[]).includes(p);
     label.append(box,document.createTextNode(p));choices.append(label);
   }
   const save=element('button','Save project access','action');save.type='submit';
   form.append(choices,save);details.append(form);info.append(details);
   form.addEventListener('submit',async e=>{
     e.preventDefault();save.disabled=true;teamMessage('');
     try{
       await call('member_projects',{id:m.id,projects:new FormData(form).getAll('projects')});
       await load();renderRoster();teamMessage('Project access saved for '+m.display_name+'.');
     }catch(err){teamMessage(err.message);}finally{save.disabled=false;}
   });
   for(const [action,label] of m.active?[['member_rotate','Reset key'],['member_disable','Disable access']]:[['member_rotate','Enable with new key']]){
     const b=element('button',label,'action');b.type='button';
     b.addEventListener('click',async()=>{
       const extra=action==='member_rotate'?' The previous key and PIN will stop working.':'';
       if(!confirm(label+' for '+m.display_name+'? Any current session for this account will end.'+extra))return;
       b.disabled=true;clearKey();teamMessage('');
       try{const d=await call(action,{id:m.id});await load();renderRoster();if(d.key)issued(d);else teamMessage('Access disabled.');}
       catch(err){teamMessage(err.message);}finally{b.disabled=false;}
     });actions.append(b);
   }
   card.append(info,actions);root.append(card);
 }
}
$('team-button').addEventListener('click',()=>{clearKey();teamMessage('');renderRoster();$('team').showModal();});
$('close-team').addEventListener('click',()=>$('team').close());
$('team').addEventListener('close',clearKey);
$('new-member').addEventListener('submit',async e=>{
 e.preventDefault();const f=e.currentTarget,b=f.querySelector('button');b.disabled=true;clearKey();teamMessage('');
 try{const d=await call('member_add',Object.fromEntries(new FormData(f)));f.reset();await load();renderRoster();issued(d);}
 catch(err){teamMessage(err.message);}finally{b.disabled=false;}
});
$('copy-key').addEventListener('click',async()=>{
 try{await navigator.clipboard.writeText($('issued-key').value);teamMessage('Access key copied.');}
 catch{$('issued-key').select();teamMessage('Select and copy the access key.');}
});

showGate();
window.addEventListener('pageshow',e=>{if(e.persisted&&token)load().catch(err=>{if($('gate').hidden)notice(err.message);});});
