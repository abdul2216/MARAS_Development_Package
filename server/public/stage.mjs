const view=document.querySelector('#view'), feedback=document.querySelector('#feedback'), logout=document.querySelector('#logout');
const labels={NEW:'جديد',TRIAGE:'قيد الفرز',IN_PROGRESS:'قيد التنفيذ',AWAITING_ACCEPTANCE:'بانتظار الاستلام',COMPLETED:'مغلق'};
const cats={general:'صيانة عامة',plumbing:'سباكة',electrical:'كهرباء',hvac:'تكييف'};
let me=null, props=[], generation=0;
function el(tag,content='',klass){
 const a=document.createElement(tag);if(content)a.textContent=content;if(klass)a.className=klass;return a;
}
const button=(s,action)=>{const b=el('button',s);b.type='button';b.addEventListener('click',action);return b};
const options=map=>Object.entries(map).map(([key,val])=>new Option(val,key));
function field(label,n,type='text',opts=[]){
 const l=el('label',label), input=el(type==='select'?'select':type==='textarea'?'textarea':'input');
 if(['text','email','password'].includes(type))input.type=type;
 if(type==='select')input.append(...opts);
 input.name=n;input.required=true;l.append(input);return l;
}
async function api(path,{data,key}={}){
 const response=await fetch('/api'+path,{method:data?'POST':'GET',headers:data?{'Content-Type':'application/json',...(key?{'Idempotency-Key':key}:{})}:{},...(data?{body:JSON.stringify(data)}:{})});
 const body=await response.json();
 if(!response.ok)throw Object.assign(new Error(body.error||'تعذّر إتمام الطلب.'),{status:response.status});
 return body;
}
function panel(title){const p=el('section','','panel');p.append(el('h2',title));return p}
function useForm(parent,fields,caption,fn){
 const f=el('form'), g=el('div','','fields'), b=el('button',caption);
 b.type='submit';g.append(...fields);f.append(g,b);parent.append(f);
 f.addEventListener('submit',async e=>{
  e.preventDefault();b.disabled=true;feedback.textContent='';
  try{await fn(Object.fromEntries(new FormData(f)))}
  catch(err){if(err.status===401&&me){login();feedback.textContent='انتهت الجلسة. سجّل الدخول من جديد.'}else feedback.textContent=err.message}
  finally{b.disabled=false}
 });
 return f;
}
function login(){
 generation++;me=null;props=[];logout.hidden=true;view.replaceChildren();
 const p=panel('تسجيل الدخول');view.append(p);
 const email=field('البريد الإلكتروني','email','email'), pass=field('كلمة المرور','password','password');
 email.lastChild.autocomplete='username';pass.lastChild.autocomplete='current-password';
 useForm(p,[email,pass],'دخول',async d=>{await api('/login',{data:d});await refresh()});
}
logout.onclick=async()=>{try{await api('/logout',{data:{}});feedback.textContent='';login()}catch(e){if(e.status===401)login();else feedback.textContent=e.message}};
async function refresh(){
 const run=++generation;
 try{
  const [u,p,l]=await Promise.all([api('/me'),api('/properties'),api('/requests')]);
  if(run!==generation)return;
  me=u;props=p.properties;logout.hidden=false;view.replaceChildren();
  const host=panel(u.org), list=el('ul','','rows');
  if(!l.requests.length)host.append(el('p','لا توجد بلاغات ظاهرة لك.','muted'));
  for(const r of l.requests){const row=el('li','','row'),link=el('a',r.subject);link.href='#request';link.onclick=e=>{e.preventDefault();openRequest(r.id).catch(showError)};row.append(link,el('span',labels[r.state],'badge'));list.append(row)}
  host.append(list);view.append(host);
  if(!props.length){host.append(el('p','لا توجد عقارات مخوّلة لحسابك.','muted'));return}
  const create=panel('بلاغ جديد'), key=crypto.randomUUID();
  const f=useForm(create,[field('العقار','propertyId','select',props.map(p=>new Option(p.name,p.id))),field('الفئة','category','select',options(cats)),field('الأولوية','priority','select',options({NORMAL:'عادية',HIGH:'مرتفعة'})),field('هل يوجد خطر مباشر؟','danger','select',options({no:'لا',yes:'نعم'})),field('عنوان البلاغ','subject'),field('الوصف','description','textarea')],'إضافة بلاغ',async d=>{const r=await api('/requests',{data:{...d,danger:d.danger==='yes'},key});await openRequest(r.id)});
  f.elements.subject.maxLength=75;f.elements.description.maxLength=400;view.append(create);
 }catch(e){if(run!==generation)return;if(e.status===401){login();return}view.replaceChildren(button('إعادة المحاولة',refresh));showError(e)}
}
function showError(e){feedback.textContent=e.message;if(e.status===401)login()}
const sar=minor=>new Intl.NumberFormat('ar-SA',{style:'currency',currency:'SAR'}).format(minor/100);
function renderQuotes(r){
 const p=panel('عروض الأسعار'),latest=r.quotes[0],owner=r.author_id===me.userId;
 if(!latest)p.append(el('p','ما فيه عرض لهذا البلاغ حتى الآن.','muted'));
 if(latest){
  p.append(el('h3','الإصدار '+latest.version),el('p',latest.scope),
   el('p','أجرة: '+sar(latest.labor_minor)+' · مواد: '+sar(latest.materials_minor)),
   el('p','الإجمالي: '+sar(latest.total_minor)),
   el('p',latest.expired?'انتهت صلاحية العرض':latest.approved_at?'معتمد من صاحب البلاغ':'بانتظار الموافقة','badge'),
   el('p','العرض تقديري ولا يمثّل فاتورة أو عملية دفع.','muted'));
  if(r.quotes.length>1){
   const d=el('details');d.append(el('summary','الإصدارات السابقة'));
   const list=el('ul');for(const q of r.quotes.slice(1))list.append(el('li','إصدار '+q.version+' · '+sar(q.total_minor)+(q.approved_at?' · اعتُمد سابقًا':'')+' · استُبدل'));
   d.append(list);p.append(d);
  }
 }
 if(r.state==='TRIAGE'&&latest&&!latest.approved_at&&!latest.expired&&owner&&!latest.issued_by_me){
  useForm(p,[field('تأكيد الموافقة على مبلغ '+sar(latest.total_minor),'accepted','select',options({no:'لم أوافق',yes:'أوافق على هذا العرض'}))],'اعتماد العرض',async d=>{
   await api('/requests/'+r.id+'/quotes/'+latest.id+'/approve',{data:{accepted:d.accepted==='yes',totalMinor:latest.total_minor}});
   await openRequest(r.id);
  });
 }
 if(r.state==='TRIAGE'&&me.role!=='REQUESTER'){
  const q=el('details');q.append(el('summary',latest?'إصدار عرض بديل':'إعداد عرض سعر'));
  if(latest)q.append(el('p','العرض البديل يحتاج موافقة جديدة؛ الموافقة السابقة لا تسمح ببدء العمل.','muted'));
  const f=useForm(q,[field('نطاق العمل','scope','textarea'),field('أجرة العمل بالريال','labor'),field('المواد بالريال','materials')],'حفظ العرض',async d=>{
   await api('/requests/'+r.id+'/quotes',{data:{...d,previousVersion:latest?.version??0}});await openRequest(r.id);
  });f.elements.scope.maxLength=400;f.elements.labor.inputMode='decimal';f.elements.materials.inputMode='decimal';p.append(q);
 }
 return p;
}
const next={NEW:['TRIAGE'],TRIAGE:['IN_PROGRESS'],IN_PROGRESS:['AWAITING_ACCEPTANCE'],AWAITING_ACCEPTANCE:['IN_PROGRESS','COMPLETED']};
async function openRequest(id){
 const run=++generation;
 const r=await api('/requests/'+id);if(run!==generation)return;
 feedback.textContent='';const p=panel(r.subject),h=panel('سجل الحالة');
 p.append(el('p',labels[r.state],'badge'),el('p',r.description),button('رجوع إلى البلاغات',refresh));
 const list=el('ol','','timeline');
 for(const a of r.events){const l=el('li',labels[a.new_state]);if(a.report)l.append(el('p',a.report,'muted'));list.append(l)}
 h.append(list);view.replaceChildren(p,renderQuotes(r),h);
 const allowed=(next[r.state]??[]).filter(x=>x==='COMPLETED'?r.author_id===me.userId:me.role!=='REQUESTER'&&(r.state!=='TRIAGE'||Boolean(r.quotes[0]?.approved_at&&!r.quotes[0]?.expired)));
 if(!allowed.length)return;
 const panelMove=panel('تحديث الحالة'), selected=field('الحالة التالية','state','select',allowed.map(k=>new Option(labels[k],k)));
 const f=useForm(panelMove,[selected],'حفظ الحالة',async d=>{
  await api('/requests/'+id+'/state',{data:{...d,from:r.state,accepted:d.accepted==='yes'}});
  await openRequest(id);
 });
 const group=f.querySelector('.fields');
 function renderFields(){
  if(group.children.length>1)group.lastChild.remove();
  const to=f.elements.state.value;
  if(to==='AWAITING_ACCEPTANCE'){const x=field('تقرير الإنجاز','report','textarea');x.lastChild.maxLength=400;group.append(x)}
  if(to==='COMPLETED')group.append(field('تأكيد الاستلام','accepted','select',options({no:'لم يتم الاستلام',yes:'استلمت العمل'})));
 }
 f.elements.state.onchange=renderFields;renderFields();view.append(panelMove);
}
refresh();
