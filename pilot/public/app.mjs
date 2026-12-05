import {properties,categories,priority,status,seed,addRequest,transition,counts,nextStates} from './model.mjs';
const key='maras-demo-v1';
const view=document.querySelector('#view'),heading=document.querySelector('#heading');
const show=(s)=>{document.querySelector('#announce').textContent=s};
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number=n=>new Intl.NumberFormat('ar-SA',{useGrouping:false}).format(n);
const date=s=>Number.isFinite(Date.parse(s))?new Intl.DateTimeFormat('ar-SA',{calendar:'gregory',timeZone:'Asia/Riyadh',dateStyle:'medium',timeStyle:'short'}).format(new Date(s)):'—';
let storageUsable=true;
function warning(){storageUsable=false;const el=document.querySelector('#storage');el.hidden=false;el.textContent='المتصفح لا يسمح بحفظ التغييرات. تقدر تجربها الآن، لكنها قد تختفي بعد تحديث الصفحة.'}
function load(){
 try{
  const s=localStorage.getItem(key);if(!s)return seed();
  const a=JSON.parse(s);
  if(!Array.isArray(a)||!a.every(r=>r&&Number.isSafeInteger(r.id)&&Array.isArray(r.history)&&r.history.every(i=>i&&typeof i==='object')&&Object.hasOwn(status,r.status)))return seed();
  return a;
 } catch{warning();return seed()}
}
let rows=load();
const latest=()=>storageUsable?load():rows;
function save(next){rows=next;if(!storageUsable)return;try{localStorage.setItem(key,JSON.stringify(rows))}catch{warning()}}
const opt=(v,n)=>'<option value="'+escape(v)+'">'+escape(n)+'</option>';
const options=o=>Object.entries(o).map(([v,n])=>opt(v,n)).join('');
const badge=s=>'<span class="badge" data-status="'+escape(s)+'">'+escape(status[s]??'غير معروف')+'</span>';
const propName=id=>properties.find(p=>p.id===id)?.name??'—';
const rowlist=(a)=>a.length?'<ul class="rows">'+a.map(r=>'<li class="row"><div><a href="#request/'+encodeURIComponent(r.id)+'">'+escape(r.title)+'</a><p class="muted"><bdi>MR-'+escape(r.id)+'</bdi> · '+escape(propName(r.property))+' · '+escape(categories[r.category])+'</p></div>'+badge(r.status)+'</li>').join('')+'</ul>':'<p class="empty">ما فيه بلاغات تطابق الاختيار.</p>';
const metrics=c=>'<div class="stats">'+[['البلاغات المفتوحة',c.open],['تحتاج فرزًا',c.new],['قيد التنفيذ',c.active],['الطلبات النهائية',c.closed]].map(([s,n])=>'<article class="card"><span class="muted">'+s+'</span><strong class="stat">'+number(n)+'</strong></article>').join('')+'</div>';
function home(){view.innerHTML='<section class="hero"><h2>الصيانة، من البلاغ إلى الاستلام</h2><p>تابع حالة العقارات والبلاغات من مكان واحد، وجرّب كيف يمر البلاغ بالفرز والتنفيذ والاستلام.</p></section>'+metrics(counts(rows))+'<section class="panel"><div class="section-head"><h2>آخر البلاغات</h2><a href="#requests">عرض الكل</a></div>'+rowlist(rows.slice(0,5))+'</section>'}
function requests(){
 view.innerHTML='<section class="panel"><h2>جميع البلاغات</h2><div class="filters"><label>البحث<input id="q" type="search" placeholder="عنوان البلاغ أو رقمه"></label><label>الحالة<select id="filter">'+opt('','كل الحالات')+options(status)+'</select></label></div><div id="list"></div></section>';
 const q=document.querySelector('#q'),filter=document.querySelector('#filter');
 const update=()=>{const t=q.value.trim().toLowerCase();document.querySelector('#list').innerHTML=rowlist(rows.filter(r=>(!filter.value||r.status===filter.value)&&(!t||[r.title,r.id,'MR-'+r.id].some(i=>String(i).toLowerCase().includes(t)))))};
 q.oninput=update;filter.onchange=update;update();
}
function propPage(){
 view.innerHTML='<section class="cards">'+properties.map(p=>'<article class="card"><span class="muted">'+escape(p.region)+' · '+escape(p.type)+'</span><h2>'+escape(p.name)+'</h2><p>'+number(p.units.length)+' وحدات تجريبية</p><p class="muted">'+p.units.map(u=>'<bdi>'+escape(u)+'</bdi>').join(' · ')+'</p><p>عدد البلاغات: '+number(rows.filter(r=>r.property===p.id).length)+'</p></article>').join('')+'</section>';
}
function reports(){
 const c=counts(rows);
 view.innerHTML=metrics(c)+'<section class="panel"><h2>التوزيع حسب الفئة</h2><ul class="rows">'+Object.entries(categories).map(([id,n])=>'<li class="row"><span>'+escape(n)+'</span><strong>'+number(rows.filter(r=>r.category===id).length)+'</strong></li>').join('')+'</ul></section><section class="panel"><h2>بيانات التجربة</h2><p class="muted">المؤشرات محسوبة من بلاغات هذا المتصفح، وليست تقارير أعمال أو أداء حقيقية.</p><button class="soft" id="reset">إعادة بيانات العرض</button></section>';
 document.querySelector('#reset').onclick=()=>{if(confirm('استبدال بلاغات هذا المتصفح بالبيانات التجريبية الأصلية؟')){save(seed());reports();show('أعيدت بيانات العرض.')}};
}
function form(){
 view.innerHTML='<section class="panel"><h2>إضافة بلاغ تجريبي</h2><form id="create"><div class="fields"><label>العقار<select name="property" required>'+properties.map(p=>opt(p.id,p.name)).join('')+'</select></label><label>الوحدة<select name="unit" required></select></label><label>الفئة<select name="category" required>'+options(categories)+'</select></label><label>الأولوية<select name="priority" required>'+options(priority)+'</select></label><label class="wide">عنوان البلاغ<input name="title" minlength="4" maxlength="75" required placeholder="مثال: ضعف التبريد في الاستقبال"></label><label class="wide">وصف تجريبي<textarea name="description" minlength="8" maxlength="400" required placeholder="اكتب مثالًا، بدون أسماء أو أرقام أو عناوين حقيقية"></textarea></label><label class="wide">هل يوجد خطر مباشر؟<select name="danger">'+opt('no','لا، مثال صيانة عادي')+opt('yes','نعم، خطر مباشر')+'</select></label></div><p id="form-error" class="error" role="alert"></p><div class="actions"><button type="submit">حفظ البلاغ التجريبي</button><a href="#requests">رجوع</a></div></form></section>';
 const f=document.querySelector('#create');
 const update=()=>{f.elements.unit.innerHTML=(properties.find(p=>p.id===f.elements.property.value)?.units??[]).map(x=>opt(x,x)).join('')};
 const token=globalThis.crypto?.randomUUID?.()??String(Date.now());
 update();f.elements.property.onchange=update;
 f.onsubmit=e=>{e.preventDefault();const d=Object.fromEntries(new FormData(f));try{save(addRequest(latest(),{...d,key:token,danger:d.danger==='yes'}));const record=rows.find(r=>r.key===token);location.hash='request/'+record.id;show('تم حفظ البلاغ التجريبي.')}catch(err){document.querySelector('#form-error').textContent=err.message}};
}
function details(id){
 const r=rows.find(x=>x.id===Number(id));
 if(!r){heading.textContent='البلاغ غير موجود';view.innerHTML='<section class="panel"><p>ما لقينا هذا البلاغ في بيانات التجربة.</p><a href="#requests">الرجوع للبلاغات</a></section>';return}
 const choices=nextStates(r.status);
 view.innerHTML='<section class="panel"><div class="section-head"><h2>'+escape(r.title)+'</h2>'+badge(r.status)+'</div><p class="muted"><bdi>MR-'+escape(r.id)+'</bdi> · '+escape(date(r.createdAt))+'</p><dl class="details">'+[['العقار',propName(r.property)],['الوحدة',r.unit],['الفئة',categories[r.category]],['الأولوية',priority[r.priority]]].map(([a,b])=>'<div><dt>'+escape(a)+'</dt><dd>'+escape(b)+'</dd></div>').join('')+'</dl><p>'+escape(r.description)+'</p>'+(r.report?'<p><strong>تقرير الإنجاز:</strong> '+escape(r.report)+'</p>':'')+'</section><section class="panel"><h2>سجل البلاغ</h2><ol class="timeline">'+r.history.map(i=>'<li><strong>'+escape(status[i.to]??i.to)+'</strong> · '+escape(i.label)+' <span class="muted">('+escape(date(i.at))+')</span>'+(i.report?'<p class="muted">'+escape(i.report)+'</p>':'')+'</li>').join('')+'</ol></section>'+(choices.length?'<section class="panel"><h2>محاكاة تغيير الحالة</h2><form id="change"><div class="fields"><label>الحالة التالية<select name="next">'+choices.map(s=>opt(s,status[s])).join('')+'</select></label><label id="extra"></label></div><p id="change-error" class="error" role="alert"></p><button type="submit">تحديث الحالة</button></form></section>':'');
 const f=document.querySelector('#change');if(!f)return;
 const extra=()=>{
  const x=f.elements.next.value;
  document.querySelector('#extra').innerHTML=x==='SCHEDULED'?'الموافقة التجريبية<select name="approved">'+opt('no','غير معتمدة')+opt('yes','تمت الموافقة تجريبيًا')+'</select>':x==='COMPLETED'?'الاستلام التجريبي<select name="accepted">'+opt('no','لم يُستلم')+opt('yes','تم الاستلام تجريبيًا')+'</select>':x==='AWAITING_ACCEPTANCE'?'وصف تقرير الإنجاز<input name="report" minlength="8" maxlength="400" required>':['CANCELLED','REJECTED'].includes(x)?'السبب<input name="reason" minlength="4" maxlength="150" required>':'';
 };
 extra();f.elements.next.onchange=extra;
 f.onsubmit=e=>{e.preventDefault();const d=Object.fromEntries(new FormData(f));try{save(transition(latest(),r.id,d.next,{...d,approved:d.approved==='yes',accepted:d.accepted==='yes'}));details(id);show('تغيّرت حالة البلاغ.')}catch(err){document.querySelector('#change-error').textContent=err.message}};
}
function route(){
 const hash=location.hash.slice(1)||'home';
 const pages={home:['نظرة عامة',home],requests:['بلاغات الصيانة',requests],properties:['العقارات والوحدات',propPage],reports:['التقارير الأساسية',reports],new:['بلاغ تجريبي جديد',form]};
 const detail=/^request\/(\d+)$/.exec(hash);
 const entry=Object.hasOwn(pages,hash)?pages[hash]:detail?['تفاصيل البلاغ',()=>details(detail[1])]:['الصفحة غير موجودة',()=>{view.innerHTML='<p>ما لقينا الصفحة. <a href="#home">رجوع للرئيسية</a></p>'}];
 heading.textContent=entry[0];document.title=entry[0]+' | مِراس';
 for(const a of document.querySelectorAll('nav a')){if(a.hash==='#'+(detail||hash==='new'?'requests':hash))a.setAttribute('aria-current','page');else a.removeAttribute('aria-current')}
 entry[1]();
}
addEventListener('storage',e=>{if(e.key!==key||!storageUsable)return;rows=load();const routeKey=location.hash.slice(1);if(['','home','requests','properties','reports'].includes(routeKey))route()});
addEventListener('hashchange',()=>{route();document.querySelector('#main').focus()});route();
