'use strict';
const $=x=>document.getElementById(x);
let projects=[];
const TITLES={next:'Do next',waiting:'Waiting on',all:'Projects',done:'Done',everything:'All statuses',calendar:'Calendar'};
let records=[],view='next',activeId='',projectFocus=null,detailId='',inflight=new Set();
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
 if(projectFocus!==null&&projectFocus!==''&&!projects.includes(projectFocus))projectFocus=null;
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
const FILE_API=new URL('/mmd-files/v1',API).href;
let filesView=null,taskPhotos=null;
let token='', actor=null, roster=[], generation=0, authBusy=false;
const authForms=['unlock-form','member-pin-login','member-pin-setup','member-login'];
function lockAuthForms(locked){authBusy=locked;for(const id of authForms)$(id).querySelector('button').disabled=locked;}
const admin=()=>actor?.role==='admin';
const identityQuery=new URLSearchParams(window.location.search);
const isWeddingLink=identityQuery.get('entry')==='wedding';
const explicitMember=(isWeddingLink?'nayomi':identityQuery.get('member')||'').trim().toLowerCase();
const validMember=/^[a-z0-9][a-z0-9_-]{2,31}$/;
const linkedMember=validMember.test(explicitMember)?explicitMember:'';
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
 if(['unlock','member_signin','member_signin_pin','member_setup_pin'].includes(action))token=d.token||'';
 return d;
}
function showGate(){
 if($('quick-feedback'))$('quick-feedback').textContent='';
 generation++;token='';actor=null;roster=[];records=[];projects=[];inflight.clear();activeId='';projectFocus=null;
 clearTaskDetail();
 for(const id of ['add-form','edit-form','new-member',...authForms])$(id).reset();
 for(const id of ['account-status','unlock-error','edit-error','share-hint','team-feedback','notice'])$(id).textContent='';
 for(const id of ['workspace','lock','refresh','team-button'])$(id).hidden=true;
 for(const id of ['pin','member-key','issued-key'])$(id).value='';
 $('gate').hidden=false;$('tasks').replaceChildren();$('roster').replaceChildren();$('member-result').hidden=true;
 for(const id of ['quick-project','project','project-filter','quick-assignee','assignee'])$(id).replaceChildren();
 setScope();$('scope').value='all';
 resetFiles();
 for(const id of ['editor','team','files-dialog','task-detail','project-share-dialog'])if($(id)?.open)$(id).close();
}
async function load(){
 const entering=!$('gate').hidden;
 const d=await request('/api/tasks');records=d.tasks;actor=d.actor;roster=d.roster??[];projects=d.projects??[];
 $('gate').hidden=true;$('workspace').hidden=false;$('lock').hidden=false;$('refresh').hidden=false;
 $('team-button').hidden=!admin();$('scope-wrap').hidden=!admin();
 $('account-status').textContent=admin()?'Maz · Administrator':actor.label+' · Team member';
 assignees($('quick-assignee'));setProjectControls();setScope();
 if(entering){calendarMonth='';calendarDay='';selectView('calendar');}render();
 notice('');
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
function confirmShare(id){return !id||id==='owner'||confirm('Share this task, including its notes, source link and attachments, with '+person(id)+'?');}

function element(tag,text,classes){const el=document.createElement(tag);if(classes)el.className=classes;el.textContent=text;return el;}
const STATUS_ORDER=['next','waiting','done'];
function tasksInScope(tasks,scope){
 const personId=scope.startsWith('member:')?scope.slice(7):'';
 return tasks.filter(t=>personId?t.owner_id===personId||t.assignee_id===personId:scope==='all'||(scope==='mine'?t.owner_id==='owner'||t.assignee_id==='owner':t.owner_id!=='owner'||!!t.assignee_id));
}
function sortTasks(a,b){
 return (a.due||'9999').localeCompare(b.due||'9999')||b.updated_at-a.updated_at;
}
function taskSummary(tasks){
 const count=s=>tasks.filter(t=>t.status===s).length;
 return count('next')+' to do · '+count('waiting')+' waiting · '+count('done')+' done';
}
function openProject(project,focus=true){
 if(project&&!projects.includes(project))return;
 selectView('all');projectFocus=project;$('project-filter').value=project;
 $('quick-project').value=project;
 render();if(focus){$('view-title').focus({preventScroll:true});$('view-title').scrollIntoView({block:'nearest'});}
}
function renderProjects(host,tasks){
 const grid=element('div','','project-grid'), day=localDate();
 const keys=projects.concat(tasks.some(t=>!t.project)?['']:[]);
 for(const project of keys){
  const items=tasks.filter(t=>t.project===project);
  const late=items.filter(t=>t.status!=='done'&&t.due&&t.due<day).length;
  const btn=element('button','','project-tile');btn.type='button';
  btn.append(element('span',project||'No project','project-title'),element('span',taskSummary(items),'project-summary'));
  if(late)btn.append(element('span',late+' overdue','badge late'));
  btn.addEventListener('click',()=>openProject(project));grid.append(btn);
 }
 host.append(grid);
}
function renderProjectTaskGroups(host,tasks){
 for(const state of STATUS_ORDER){
  const list=tasks.filter(t=>t.status===state).sort(sortTasks);
  const group=element('section','','project-task-group');
  group.append(element('h3',TITLES[state]+' · '+list.length,'group-title'));
  if(!list.length)group.append(element('p','No tasks here.','group-empty'));
  for(const t of list)group.append(row(t));
  host.append(group);
 }
}

let calendarMonth='',calendarDay='';
const calMonthLabel=new Intl.DateTimeFormat('en-AU',{month:'long',year:'numeric',timeZone:'UTC'});
function monthDate(ym,offset=0){
 const [year,month]=ym.split('-').map(Number);
 return new Date(Date.UTC(year,month-1+offset,1,12));
}
function calendarModel(month,tasks){
 const start=monthDate(month),end=monthDate(month,1);
 const prefix=month+'-',byDay=new Map();
 for(const t of tasks){
  if(typeof t.due!=='string'||!t.due.startsWith(prefix))continue;
  if(!byDay.has(t.due))byDay.set(t.due,[]);
  byDay.get(t.due).push(t);
 }
 for(const dates of byDay.values())dates.sort(sortTasks);
 return {start,leading:(start.getUTCDay()+6)%7,days:Math.round((end-start)/86400000),byDay};
}
function renderCalendar(host,tasks){
 const today=localDate();
 if(!calendarMonth)calendarMonth=today.slice(0,7);
 const {start,leading,days,byDay}=calendarModel(calendarMonth,tasks);
 const panel=element('section','','calendar-panel'), top=element('div','','calendar-top');
 function nav(label,aria,act){const b=element('button',label,'action calendar-nav');b.type='button';b.setAttribute('aria-label',aria);b.addEventListener('click',act);return b;}
 function changeMonth(offset,focusOn){
   calendarMonth=monthDate(calendarMonth,offset).toISOString().slice(0,7);calendarDay='';render();$(focusOn)?.focus();
 }
 const previous=nav('‹','Previous month',()=>changeMonth(-1,'cal-prev'));previous.id='cal-prev';
 const next=nav('›','Next month',()=>changeMonth(1,'cal-next'));next.id='cal-next';
 const todayBtn=nav('Today','Go to this month',()=>{calendarMonth=today.slice(0,7);calendarDay='';render();$('cal-today')?.focus();});todayBtn.id='cal-today';
 const monthLabel=element('h3',calMonthLabel.format(start),'calendar-month');monthLabel.setAttribute('aria-live','polite');
 top.append(previous,monthLabel,next,todayBtn);
 const grid=element('div','','calendar-grid');grid.setAttribute('role','group');grid.setAttribute('aria-label','Choose a date');
 for(const name of ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'])grid.append(element('span',name,'cal-weekday'));
 for(let i=0;i<leading;i++){const space=element('span','','cal-spacer');space.setAttribute('aria-hidden','true');grid.append(space);}
 for(let d=1;d<=days;d++){
   const key=calendarMonth+'-'+String(d).padStart(2,'0'), list=byDay.get(key)||[];
   const done=list.filter(t=>t.status==='done').length, open=list.length-done;
   const day=element('button','','cal-day');day.type='button';day.id='cal-day-'+key;
   if(key===today)day.setAttribute('aria-current','date');
   day.setAttribute('aria-pressed',String(calendarDay===key));
   day.setAttribute('aria-label',niceDate(key)+': '+open+' open, '+done+' done');
   day.append(element('span',String(d),'cal-number'));
   const counts=element('span','','cal-counts');counts.setAttribute('aria-hidden','true');
   if(open)counts.append(element('span',String(open),'cal-open'));
   if(done)counts.append(element('span','✓'+done,'cal-done'));
   day.append(counts);
   day.addEventListener('click',()=>{calendarDay=calendarDay===key?'':key;render();$('cal-day-'+key)?.focus();});
   grid.append(day);
 }
 const shown=calendarDay?[[calendarDay,byDay.get(calendarDay)||[]]]:[...byDay.entries()].sort(([a],[b])=>a.localeCompare(b));
 const visible=shown.flatMap(([,list])=>list), done=visible.filter(t=>t.status==='done').length;
 const agenda=element('section','','calendar-agenda');
 const title=element('h3',calendarDay?niceDate(calendarDay):'This month’s checkpoints','group-title');
 const info=element('p',(visible.length-done)+' open · '+done+' done','calendar-info');info.setAttribute('aria-live','polite');
 agenda.append(title,info);
 if(calendarDay){const reset=nav('Show whole month','Show all dates in this month',()=>{calendarDay='';render();$('cal-today')?.focus();});agenda.append(reset);}
 if(!visible.length)agenda.append(element('p',calendarDay?'No dated tasks for this day.':'No dated tasks this month.','empty'));
 for(const [key,list] of shown){
   if(!list.length)continue;
   const section=element('section','','calendar-date-group');
   if(!calendarDay)section.append(element('h4',niceDate(key),'group-title'));
   for(const t of list)section.append(row(t));
   agenda.append(section);
 }
 const undated=tasks.filter(t=>!t.due&&t.status!=='done').length;
 if(undated)agenda.append(element('p',undated+' open '+(undated===1?'task has':'tasks have')+' no date. Find them in All statuses.','calendar-info'));
 panel.append(top,grid,agenda);host.append(panel);
}

function render(){
 const selected=$('project-filter').value;
 const scope=admin()?$('scope').value:'all';
 const personId=scope.startsWith('member:')?scope.slice(7):'';
 const eligible=tasksInScope(records,scope);
 const filtered=eligible.filter(t=>view==='all'?(projectFocus===null||t.project===projectFocus):(!selected||t.project===selected));
 for(const v of STATUS_ORDER)$(v+'-count').textContent=filtered.filter(t=>t.status===v).length;
 const showingProject=view==='all'&&projectFocus!==null;
 $('back-projects').hidden=!showingProject;
 $('share-project-button').hidden=!(admin()&&showingProject&&projectFocus);
 $('view-title').textContent=showingProject?(projectFocus||'No project'):personId?person(personId)+' · '+TITLES[view]:TITLES[view];
 const summary=$('view-summary');
 summary.hidden=view!=='all';
 summary.textContent=showingProject?taskSummary(filtered):'Choose a project to see all of its tasks.';
 const host=$('tasks');host.replaceChildren();
 if(view==='calendar')renderCalendar(host,filtered);
 else if(view==='all'){
  if(showingProject){
   if(!admin()&&!filtered.length)host.append(element('p','No tasks have been shared with you in this project yet. Tasks assigned to you or added by you appear here.','empty'));
   else renderProjectTaskGroups(host,filtered);
  }else renderProjects(host,eligible);
 }else{
  const shown=filtered.filter(t=>view==='everything'||t.status===view).sort(sortTasks);
  if(!shown.length)host.append(element('p',personId?'No tasks for this person in this view.':view==='waiting'?'Nothing is waiting on someone right now.':view==='done'?'No completed tasks here yet.':'No tasks here yet. Add one above.','empty'));
  else for(const t of shown)host.append(row(t));
 }
 if($('task-detail').open){
  const open=records.find(t=>t.id===detailId);
  if(open)renderTaskDetail(open);
  else $('task-detail').close();
 }
}
function taskDate(t){
 if(!t.due)return {label:'',className:''};
 const today=localDate(), late=t.status!=='done'&&t.due<today, now=t.status!=='done'&&t.due===today;
 return {label:(late?'Overdue · ':now?'Today · ':t.status==='waiting'?'Follow up · ':'Due · ')+niceDate(t.due),className:late?'late':now?'today':''};
}
function taskPerson(t){
 return t.assignee_id?'Assigned to '+person(t.assignee_id):t.owner_id!=='owner'?'Created by '+person(t.owner_id):'';
}
const canEdit=t=>admin()||t.owner_id===actor?.id||t.can_edit_details===true;
const doneLabel=t=>t.status==='done'?'Reopen':'Done';
function toggleDone(t){return change(t,{status:t.status==='done'?'next':'done'});}
function canUpdateStatus(t){return canEdit(t)||actor?.id===t.assignee_id;}
function row(t){
 const node=$('task-row').content.cloneNode(true), q=cls=>node.querySelector('.'+cls);
 const opener=q('task-open');opener.addEventListener('click',()=>openTaskDetail(t.id));
 opener.setAttribute('aria-label','Open task: '+t.title);
 q('tile-title').textContent=t.title;
 const p=q('project');p.textContent=t.project;p.hidden=!t.project||view==='all';
 const date=q('date'),d=taskDate(t);date.textContent=d.label;date.hidden=!d.label;if(d.className)date.classList.add(d.className);
 const state=q('state');state.textContent=TITLES[t.status];state.hidden=view!=='everything'&&view!=='calendar';state.dataset.status=t.status;
 const badge=q('team-badge'),who=taskPerson(t);badge.hidden=!who;badge.textContent=who;
 const done=q('done-button'), files=q('files-button');
 files.addEventListener('click',()=>openFiles(t));
 done.textContent=doneLabel(t);done.hidden=!canUpdateStatus(t);done.addEventListener('click',()=>toggleDone(t));
 for(const button of [done,files]){button.disabled=inflight.has(t.id);button.setAttribute('aria-label',button.textContent+': '+t.title);}
 return node;
}
function clearTaskDetail(){
 clearTaskPhotos();detailId='';
 for(const k of ['task-detail-meta','task-detail-fields','task-detail-actions'])$(k).replaceChildren();
 $('task-detail-title').textContent='';
}
function openTaskDetail(id){
 const t=records.find(row=>row.id===id);
 if(!t)return;
 detailId=id;renderTaskDetail(t);
 if(!$('task-detail').open)$('task-detail').showModal();
 if(!taskPhotos||taskPhotos.taskId!==id)void openTaskPhotos(id);
}
async function deleteTask(t){
 if(!admin()||inflight.has(t.id))return;
 if(!confirm('Permanently delete “'+t.title+'” from the board? Its attachment links will be removed. Originals in Google Drive will stay there.'))return;
 const start=generation;inflight.add(t.id);render();
 try{
  const result=await call('delete_task',{id:t.id});
  if(result.deleted!==t.id)throw Error('Delete wasn’t confirmed. Refresh the board before trying again.');
  records=records.filter(x=>x.id!==t.id);
  if($('task-detail').open&&detailId===t.id)$('task-detail').close();
  render();notice(result.warning||'Task deleted: '+t.title);$('view-title').focus();
 }catch(e){
  if(start===generation){notice(e.message);if(detailId===t.id){inflight.delete(t.id);renderTaskDetail(t);$('task-detail-actions').prepend(element('p',e.message,'inline-feedback'));}}
 }finally{inflight.delete(t.id);}
}
function renderTaskDetail(t){
 const root=$('task-detail'), meta=$('task-detail-meta'), body=$('task-detail-fields'), actions=$('task-detail-actions');
 $('task-detail-title').textContent=t.title;
 meta.replaceChildren(element('span',TITLES[t.status],'badge'));
 const d=taskDate(t);
 if(d.label)meta.append(element('span',d.label,'badge '+d.className));
 body.replaceChildren();actions.replaceChildren();
 function field(label,value){if(value)body.append(element('dt',label),element('dd',value));}
 field('Project',t.project);field('People',taskPerson(t));field('Waiting on',t.waiting_on);
 field('Notes',t.notes||'No notes yet.');
 if(t.source_url){
  let link;
  try{const url=new URL(t.source_url);if(url.protocol==='https:'){link=element('a','Open source');link.href=url.href;link.target='_blank';link.rel='noopener noreferrer';}}catch{}
  if(link){const dd=element('dd','');dd.append(link);body.append(element('dt','Reference'),dd);}
 }
 const action=(text,run,extra='')=>{
  const btn=element('button',text,'action '+extra);btn.type='button';btn.disabled=inflight.has(t.id);
  btn.addEventListener('click',run);actions.append(btn);
 };
 if(canEdit(t))action('Edit task',()=>{root.close();editTask(t);},'primary');
 if(admin())action('Delete task',()=>deleteTask(t));
 action('Files',()=>{root.close();openFiles(t);});
 if(canUpdateStatus(t)){
  action(doneLabel(t),()=>toggleDone(t),'done-button');
  if(t.status!=='done')action(t.status==='waiting'?'Move to do next':'Mark as waiting',()=>change(t,{status:t.status==='waiting'?'next':'waiting'}));
 }else meta.append(element('span','Shared · View only','badge'));
 if(t.project&&projects.includes(t.project))action('Open project',()=>{root.close();openProject(t.project);});
}
function setPhotoZoom(enlarged){
 $('task-detail').classList.toggle('photo-enlarged',enlarged);
 const target=$('task-photo-zoom');
 target.setAttribute('aria-pressed',String(enlarged));
 target.setAttribute('aria-label',enlarged?'Reduce photo size':'Enlarge photo');
}
function clearTaskPhotoImage(v){
 if(v?.url){URL.revokeObjectURL(v.url);v.url='';}
 const im=$('task-photo-image');
 im.removeAttribute('src');im.alt='';
 $('task-photo-caption').textContent='';
 $('task-photo-figure').hidden=true;
}
function clearTaskPhotos(){
 const prior=taskPhotos;taskPhotos=null;
 if(prior)prior.controller.abort();
 clearTaskPhotoImage(prior);
 setPhotoZoom(false);
 $('task-photo-navigation').hidden=true;$('task-photos').hidden=true;
 $('task-photo-message').textContent='';
}
function currentTaskPhotos(v){
 return v===taskPhotos&&v.generation===generation&&$('task-detail').open&&!v.controller.signal.aborted;
}
function checkTaskPhotos(v){
 if(!currentTaskPhotos(v))throw Error('The task was closed.');
}
async function selectTaskPhoto(v,index){
 if(!currentTaskPhotos(v)||index<0||index>=v.photos.length)return;
 const revision=++v.revision,file=v.photos[index];
 v.index=index;clearTaskPhotoImage(v);setPhotoZoom(false);
 $('task-photo-prev').disabled=index===0;
 $('task-photo-next').disabled=index===v.photos.length-1;
 $('task-photo-message').textContent='Loading photo…';
 try{
  const b=await filesRequest(v,'download',{id:file.id},checkTaskPhotos);
  if(revision!==v.revision)return;
  if(!/^image\/(?:jpeg|png|webp)$/i.test(b.type))throw Error('This file does not have a photo preview.');
  v.url=URL.createObjectURL(b);
  const im=$('task-photo-image');im.alt=file.name;im.src=v.url;
  if(typeof im.decode==='function')await im.decode();
  if(!currentTaskPhotos(v)||revision!==v.revision)return;
  $('task-photo-caption').textContent=file.name+(v.photos.length>1?' · '+(index+1)+' of '+v.photos.length:'');
  $('task-photo-figure').hidden=false;$('task-photo-message').textContent='';
 }catch(e){
  if(currentTaskPhotos(v)&&revision===v.revision){clearTaskPhotoImage(v);$('task-photo-message').textContent='Photo preview unavailable. Try opening it from Files.';}
 }
}
async function openTaskPhotos(taskId){
 clearTaskPhotos();
 const v={taskId,generation,controller:new AbortController(),photos:[],index:0,revision:0,url:''};
 taskPhotos=v;
 try{
  const data=await filesRequest(v,'list',undefined,checkTaskPhotos);
  v.photos=(data.files??[]).filter(f=>f.preview);
  if(!v.photos.length)return;
  $('task-photos').hidden=false;
  $('task-photo-navigation').hidden=v.photos.length<2;
  await selectTaskPhoto(v,0);
 }catch(e){
  if(currentTaskPhotos(v)){
   $('task-photos').hidden=false;
   $('task-photo-message').textContent='Couldn’t check for photos. Try opening Files.';
  }
 }
}
$('task-photo-prev').addEventListener('click',()=>{const v=taskPhotos;if(v)void selectTaskPhoto(v,v.index-1);});
$('task-photo-next').addEventListener('click',()=>{const v=taskPhotos;if(v)void selectTaskPhoto(v,v.index+1);});
$('task-photo-zoom').addEventListener('click',()=>{
 if(!taskPhotos?.url)return;
 setPhotoZoom($('task-photo-zoom').getAttribute('aria-pressed')!=='true');
});
$('task-detail-close').addEventListener('click',()=>$('task-detail').close());
$('task-detail').addEventListener('close',()=>{if(!$('task-detail').open)clearTaskDetail();});
$('back-projects').addEventListener('click',()=>{
 projectFocus=null;$('project-filter').value='';render();$('view-title').focus({preventScroll:true});
});
function replace(t){records=records.filter(x=>x.id!==t.id);records.push(t);}
async function change(t,changes){
 if(inflight.has(t.id))return;
 inflight.add(t.id);render();try{const d=await request('/api/tasks/'+t.id,'PATCH',changes);replace(d.task);notice('Saved: '+d.task.title);}catch(e){notice(e.message);}finally{inflight.delete(t.id);render();}
}
function editTask(t){
 activeId=t.id;$('edit-error').textContent='';
 for(const k of ['title','project','status','due','waiting_on','notes','source_url'])$(k).value=t[k]||'';
 const delegated=!admin()&&t.owner_id!==actor?.id;
 $('project').disabled=delegated;
 assignees($('assignee'),t.assignee_id);
 $('assignee').disabled=delegated;
 $('share-hint').textContent=t.assignee_id&&t.assignee_id!=='owner'?'The assignee can read this task, including its notes, source link and attachments.':admin()&&t.owner_id!=='owner'?'The task creator can read updates to this task.':'';
 $('editor').showModal();$('title').focus();
}
function selectView(value){
 view=value;projectFocus=null;
 for(const tab of $('views').querySelectorAll('button'))tab.setAttribute('aria-pressed',String(tab.dataset.view===value));
}
$('views').addEventListener('click',e=>{const b=e.target.closest('button[data-view]');if(!b)return;selectView(b.dataset.view);if(b.dataset.view==='all')$('project-filter').value='';render();});
$('project-filter').addEventListener('change',()=>{if(view==='all')projectFocus=$('project-filter').value||null;render();});
$('scope').addEventListener('change',()=>{if($('scope').value.startsWith('member:')){$('project-filter').value='';selectView('everything');}render();});
$('unlock-form').addEventListener('submit',async e=>{
 e.preventDefault();if(authBusy)return;lockAuthForms(true);
 $('unlock-error').textContent='';
 try{
   const pin=$('pin').value;
   $('scope').value='all';selectView('next');
   if(pin.length===6){
     if(linkedMember)await call('member_signin',{username:linkedMember,pin});
     else await call('member_signin_pin',{pin});
   }else{
     await request('/api/unlock','POST',{pin});
   }
   $('pin').value='';await load();$('view-title').focus();
 }
 catch(err){$('unlock-error').textContent=err.message;}finally{lockAuthForms(false);}
});
$('refresh').addEventListener('click',async()=>{const b=$('refresh');b.disabled=true;try{await load();notice('Board is up to date.');}catch(e){notice(e.message);}finally{b.disabled=false;}});
$('lock').addEventListener('click',()=>{showGate();notice('');$('pin').focus();});
const quickForm=$('add-form'),quickFeedback=$('quick-feedback')||$('notice'),quickTitle=$('quick-title');
quickTitle.addEventListener('invalid',()=>{quickFeedback.textContent='Enter a task name before tapping Add task.';});
quickForm.addEventListener('submit',async e=>{
 e.preventDefault();const f=e.currentTarget,b=f.querySelector('button');if(b.disabled)return;
 const data=Object.fromEntries(new FormData(f));data.title=data.title?.trim()||'';
 if(!data.title){quickFeedback.textContent='Enter a task name before tapping Add task.';quickTitle.focus();return;}
 if(!confirmShare(data.assignee_id))return;
 b.disabled=true;b.textContent='Adding…';quickFeedback.textContent='Saving your task…';
 const start=generation;
 try{
  const d=await request('/api/tasks','POST',data);
  if(!d.task?.id)throw Error('The board did not confirm the save. Refresh to check before trying again.');
  replace(d.task);quickTitle.value='';quickFeedback.textContent='Saved: '+d.task.title;
  if(admin()&&$('scope').value!=='all')$('scope').value='all';
  if(view==='calendar')render();
  else if(d.task.project)openProject(d.task.project,false);
  else{selectView('next');$('project-filter').value='';render();}
 }catch(err){if(start===generation)quickFeedback.textContent=err.message||'Couldn’t confirm the save. Refresh to check before trying again.';}
 finally{b.disabled=false;b.textContent='Add task';}
});
$('cancel-edit').addEventListener('click',()=>$('editor').close());
$('edit-form').addEventListener('submit',async e=>{
 e.preventDefault();const f=e.currentTarget,b=f.querySelector('[type="submit"]');b.disabled=true;$('edit-error').textContent='';
 try{const data=Object.fromEntries(new FormData(f)),before=records.find(r=>r.id===activeId);
 if(!admin()&&data.project===before?.project)delete data.project;
 if(!Object.hasOwn(data,'assignee_id')||data.assignee_id===before?.assignee_id)delete data.assignee_id;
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
   const state=element('p',m.active?(m.pin_ready===0?'PIN not set':'Active'):'Disabled');info.append(element('h3',m.display_name),state);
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
   if(m.active){
     const pinDetails=document.createElement('details');
     pinDetails.className='project-access';
     pinDetails.append(element('summary','Set PIN directly'));
     const pinForm=document.createElement('form'), pinBox=document.createElement('input');
     pinBox.type='password';pinBox.inputMode='numeric';pinBox.pattern='[0-9]{6}';
     pinBox.minLength=6;pinBox.maxLength=6;pinBox.required=true;pinBox.autocomplete='new-password';
     const pinLabel=element('label','New six-digit PIN for '+m.display_name);pinLabel.append(pinBox);
     const pinSubmit=element('button','Save PIN','action');pinSubmit.type='submit';
     pinForm.append(element('p','This replaces their PIN, ends existing sessions and cancels their old access key.'),pinLabel,pinSubmit);
     pinDetails.append(pinForm);info.append(pinDetails);
     pinForm.addEventListener('submit',async e=>{
       e.preventDefault();pinSubmit.disabled=true;teamMessage('');
       try{
         await call('member_set_pin',{id:m.id,pin:pinBox.value});
         pinForm.reset();pinDetails.open=false;clearKey();state.textContent='Active';
         teamMessage('PIN set for '+m.display_name+'. Their old access key no longer works.');
       }catch(err){teamMessage(err.message);}finally{pinSubmit.disabled=false;}
     });
     const allowed=Boolean(m.can_upload), upload=element('button',allowed?'Disable uploads':'Enable uploads','action');upload.type='button';
     upload.addEventListener('click',async()=>{
       upload.disabled=true;teamMessage('');
       const start=generation;
       try{
         await call('member_uploads',{id:m.id,allowed:!allowed});
         await load();
         if(start!==generation||!$('team').open)return;
         renderRoster();teamMessage('File uploads '+(allowed?'disabled':'enabled')+' for '+m.display_name+'.');
       }catch(err){if(start===generation&&$('team').open)teamMessage(err.message);}
       finally{upload.disabled=false;}
     });actions.append(upload);
   }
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

function currentFiles(v){return v===filesView&&v.session===generation&&$('files-dialog').open;}
function checkFiles(v){if(!currentFiles(v))throw new DOMException('Attachments closed.','AbortError');}
function clearPhoto(v){
 if(v?.photoUrl){URL.revokeObjectURL(v.photoUrl);v.photoUrl='';}
 $('files-photo').removeAttribute('src');$('files-photo').alt='';
 $('files-caption').textContent='';$('files-preview').hidden=true;
}
function resetFiles(){
 const v=filesView;filesView=null;v?.controller.abort();
 clearPhoto(v);
 $('files-upload').reset();$('files-upload').hidden=true;
 $('files-upload').querySelector('button').disabled=false;
 $('files-list').replaceChildren();$('files-task').textContent='';$('files-state').textContent='';
 $('files-limit').textContent='';
}
async function filesRequest(v,action,arg,check=checkFiles){
 check(v);
 const upload=action==='upload';
 const body=upload?new FormData():JSON.stringify({action,token,args:{task_id:v.taskId,...arg}});
 if(upload){body.append('task_id',v.taskId);body.append('token',token);body.append('file',arg);}
 const headers=upload?{}:{'Content-Type':'application/json'};
 const res=await fetch(FILE_API,{method:'POST',credentials:'omit',cache:'no-store',headers,body,signal:v.controller.signal});
 check(v);
 if(res.status===423){showGate();throw Error('Sign in to continue.');}
 if(res.ok&&action==='download'){const blob=await res.blob();check(v);return blob;}
 const data=await res.json().catch(()=>({}));
 check(v);
 if(!res.ok)throw Error(data.error||'Couldn’t complete this file request. Try again.');
 return data;
}
function formatBytes(bytes){
 if(bytes<1024)return bytes+' B';
 if(bytes<1024*1024)return (bytes/1024).toFixed(1)+' KB';
 return (bytes/(1024*1024)).toFixed(1).replace(/\.0$/,'')+' MB';
}
function fileButton(label,handler){
 const b=element('button',label,'action');b.type='button';
 b.addEventListener('click',async()=>{
   b.disabled=true;try{await handler();}finally{b.disabled=false;}
 });
 return b;
}
function renderFiles(v){
 checkFiles(v);
 const list=$('files-list');list.replaceChildren();
 if(!v.files.length){list.append(element('li','No files attached yet.','empty'));return;}
 for(const file of v.files){
   const item=element('li','','file-row'),desc=element('div','','file-desc'),actions=element('div','','actions');
   if(file.preview){
     const open=fileButton(file.name,()=>getFile(v,file,true));
     open.className='attachment-photo-link';
     open.setAttribute('aria-label','View photo: '+file.name);desc.append(open);
   }else desc.append(element('strong',file.name));
   desc.append(element('span',formatBytes(file.size),'sub'));
   if(file.preview)actions.append(fileButton('View photo',()=>getFile(v,file,true)));
   actions.append(fileButton('Download',()=>getFile(v,file)));
   if(file.can_remove)actions.append(fileButton('Remove',async()=>{
     if(!currentFiles(v)||!confirm('Remove “'+file.name+'” from this task?'))return;
     const feedback=$('files-state');feedback.textContent='Removing file…';
     try{
       await filesRequest(v,'remove',{id:file.id});
       if(v.photoId===file.id)clearPhoto(v);
       v.files=v.files.filter(f=>f.id!==file.id);renderFiles(v);feedback.textContent='File removed.';
     }catch(err){if(currentFiles(v))feedback.textContent=err.message;}
   }));
   item.append(desc,actions);list.append(item);
 }
}
async function getFile(v,file,preview=false){
 if(!currentFiles(v))return;
 const feedback=$('files-state');feedback.textContent=preview?'Opening photo…':'Downloading…';
 try{
   const blob=await filesRequest(v,'download',{id:file.id});
   if(preview&&!/^image\/(?:jpeg|png|webp)$/i.test(blob.type))throw Error('This photo can’t be previewed here. Use Download instead.');
   const url=URL.createObjectURL(blob);
   if(preview){
     clearPhoto(v);v.photoUrl=url;v.photoId=file.id;
     $('files-photo').alt=file.name;$('files-photo').src=url;
     $('files-caption').textContent=file.name;$('files-preview').hidden=false;
     $('files-preview').scrollIntoView({block:'nearest'});
   }else{
     const link=document.createElement('a');link.href=url;link.download=file.name;link.hidden=true;
     $('files-dialog').append(link);link.click();link.remove();
     setTimeout(()=>URL.revokeObjectURL(url),30000);
   }
   feedback.textContent='';
 }catch(err){if(currentFiles(v))feedback.textContent=err.message;}
}
async function openFiles(task){
 if(!token)return;
 if($('files-dialog').open)$('files-dialog').close();
 resetFiles();
 const v={taskId:task.id,session:generation,controller:new AbortController(),files:[],maxBytes:0,photoUrl:'',photoId:''};
 filesView=v;$('files-task').textContent=task.title;$('files-dialog').showModal();
 const feedback=$('files-state');feedback.textContent='Loading attachments…';
 try{
   const data=await filesRequest(v,'list');
   v.files=data.files??[];v.maxBytes=Number(data.max_bytes)||10*1024*1024;
   $('files-upload').hidden=!data.can_upload;
   $('files-limit').textContent='Up to '+formatBytes(v.maxBytes)+' per file. Photos, documents, CAD or ZIP.';
   renderFiles(v);feedback.textContent='';
 }catch(err){if(currentFiles(v))feedback.textContent=err.message;}
}
$('files-close').addEventListener('click',()=>$('files-dialog').close());
$('files-dialog').addEventListener('close',()=>{if(!$('files-dialog').open)resetFiles();});
$('files-upload').addEventListener('submit',async e=>{
 e.preventDefault();
 const v=filesView,form=e.currentTarget,submit=form.querySelector('button');
 if(!v||!currentFiles(v)||submit.disabled)return;
 const files=[...$('files-input').files,...$('files-camera').files],feedback=$('files-state');
 if(!files.length){feedback.textContent='Choose a file or take a photo first.';return;}
 const oversize=files.find(f=>f.size>v.maxBytes);
 if(oversize){feedback.textContent=oversize.name+' is larger than '+formatBytes(v.maxBytes)+'.';return;}
 submit.disabled=true;let uploaded=0;
 try{
   for(let i=0;i<files.length;i++){
     feedback.textContent='Uploading '+(i+1)+' of '+files.length+'…';
     const result=await filesRequest(v,'upload',files[i]);
     if(!result.file)throw Error('Couldn’t verify this upload. Reopen Files to check.');
     v.files=[result.file,...v.files];uploaded++;renderFiles(v);
   }
   feedback.textContent=uploaded===1?'File attached.':uploaded+' files attached.';
 }catch(err){
   if(currentFiles(v))feedback.textContent=(uploaded?uploaded+' attached. ':'')+err.message;
 }finally{
   if(currentFiles(v)){form.reset();submit.disabled=false;}
 }
});

// One visible PIN box; linked or remembered usernames identify the account, not authenticate it.
function configurePinEntry(){
 const entry=$('member-entry'), gate=$('gate'), pin=$('pin');
 gate.querySelector('h1').textContent=isWeddingLink?'Wedding task board':'Unlock your board';
 gate.querySelector('p:not(.eyebrow)').textContent=linkedMember?'Enter your six-digit PIN.':'Enter your board PIN.';
 $('unlock-form').querySelector('label').textContent='PIN';
 pin.pattern=linkedMember?'[0-9]{6}':'[0-9]{4}|[0-9]{6}';
 pin.maxLength=6;pin.minLength=linkedMember?6:4;pin.placeholder='';
 entry.hidden=true;
 if(linkedMember==='nayomi')return;
 if(linkedMember){
   $('member-pin-login').hidden=true;
   const setup=$('member-pin-setup').closest('details');setup.open=true;
   setup.querySelector('summary').hidden=true;
   for(const id of ['member-user','setup-user','key-user']){
     const field=$(id);
     for(const label of field.labels)label.hidden=true;
     field.type='hidden';field.defaultValue=linkedMember;
   }
 }
}
function initProjectSharing(){
 const button=element('button','Share project','secondary');
 button.id='share-project-button';button.type='button';button.hidden=true;
 $('back-projects').after(button);
 const dialog=document.createElement('dialog');
 dialog.id='project-share-dialog';dialog.setAttribute('aria-labelledby','project-share-title');
 document.body.append(dialog);
 button.addEventListener('click',()=>{
  const project=projectFocus;
  if(!admin()||!project||!projects.includes(project))return;
  const head=element('div','','modal-head'),title=element('h2','Share '+project);
  title.id='project-share-title';
  const cancel=element('button','Cancel','secondary');cancel.type='button';
  cancel.addEventListener('click',()=>dialog.close());head.append(title,cancel);
  const form=document.createElement('form');
  const desc=element('p','Selected people can view your current and future tasks in this project, including notes, links and attachments. This does not assign tasks or share tasks created by other team members.','sub');
  const choices=element('div','','project-choices');
  const members=roster.filter(m=>m.active);
  for(const m of members){
    const label=document.createElement('label'),input=document.createElement('input');
    input.type='checkbox';input.name='members';input.value=m.id;input.checked=(m.shared_projects??[]).includes(project);
    label.append(input,document.createTextNode(m.display_name));choices.append(label);
  }
  const feedback=element('p','','feedback');feedback.setAttribute('role','status');
  const save=element('button','Save sharing','primary');save.type='submit';save.disabled=!members.length;
  form.append(desc,choices,feedback,save);
  if(!members.length)feedback.textContent='Add an active team member first.';
  form.addEventListener('submit',async e=>{
   e.preventDefault();save.disabled=true;feedback.textContent='';
   try{
     const result=await call('project_share',{project,members:new FormData(form).getAll('members')});
     dialog.close();await load();notice('Sharing saved for '+result.project+'.');
   }catch(err){feedback.textContent=err.message;}finally{save.disabled=false;}
  });
  dialog.replaceChildren(head,form);dialog.showModal();
 });
}
configurePinEntry();
initProjectSharing();
showGate();
window.addEventListener('pageshow',e=>{if(e.persisted&&token)load().catch(err=>{if($('gate').hidden)notice(err.message);});});
