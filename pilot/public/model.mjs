export const properties=[
  {id:'n01',name:'مجمع تجريبي شمال الرياض',type:'سكني',region:'شمال الرياض',units:['A-01','A-02','A-03']},
  {id:'e01',name:'مبنى تجريبي شرق الرياض',type:'مكاتب',region:'شرق الرياض',units:['B-01','B-02']},
  {id:'w01',name:'مجمع تجريبي غرب الرياض',type:'سكني',region:'غرب الرياض',units:['C-01','C-02','C-03']},
];
export const categories={'hvac':'تكييف','plumbing':'سباكة','electrical':'كهرباء','general':'صيانة عامة'};
export const priority={NORMAL:'عادية',HIGH:'مرتفعة'};
export const status={NEW:'جديد',TRIAGE:'قيد الفرز',INSPECTION_REQUIRED:'يتطلب معاينة',QUOTE_PENDING:'بانتظار عرض',APPROVAL_PENDING:'بانتظار موافقة',SCHEDULED:'مجدول',IN_PROGRESS:'قيد التنفيذ',AWAITING_ACCEPTANCE:'بانتظار الاستلام',COMPLETED:'مغلق',REJECTED:'مرفوض',CANCELLED:'ملغي'};
const flow={NEW:['TRIAGE'],TRIAGE:['INSPECTION_REQUIRED','QUOTE_PENDING','REJECTED'],INSPECTION_REQUIRED:['QUOTE_PENDING'],QUOTE_PENDING:['APPROVAL_PENDING','CANCELLED'],APPROVAL_PENDING:['SCHEDULED','CANCELLED'],SCHEDULED:['IN_PROGRESS','CANCELLED'],IN_PROGRESS:['AWAITING_ACCEPTANCE'],AWAITING_ACCEPTANCE:['COMPLETED','IN_PROGRESS']};
export const nextStates=s=>flow[s]??[];
const base='2026-12-01T08:00:00.000Z';
const demo=(id,title,property,unit,category,state,p='NORMAL')=>({id,title,property,unit,category,status:state,priority:p,description:'بيانات توضيحية لعينة من أعمال الصيانة. لا تمثل طلبًا حقيقيًا.',createdAt:base,approved:['SCHEDULED','IN_PROGRESS','AWAITING_ACCEPTANCE','COMPLETED'].includes(state),report:['AWAITING_ACCEPTANCE','COMPLETED'].includes(state)?'تقرير إنجاز تجريبي':'',history:[{at:base,label:'سجل توضيحي جاهز للتجربة',to:state}]});
export const seed=()=>[
 demo(105,'ضعف التبريد في منطقة الاستقبال','e01','B-01','hvac','NEW','HIGH'),
 demo(104,'تسرب بسيط عند المغسلة','n01','A-02','plumbing','TRIAGE'),
 demo(103,'استبدال إنارة ممر','w01','C-01','electrical','IN_PROGRESS'),
 demo(102,'معالجة باب خدمة','e01','B-02','general','AWAITING_ACCEPTANCE'),
 demo(101,'فحص ضجيج التكييف','n01','A-01','hvac','COMPLETED'),
];
const input=v=>typeof v==='string'?v.trim():'';
export function addRequest(records,d,now=new Date().toISOString()){
 const prop=properties.find(p=>p.id===d.property);
 if(!prop||!prop.units.includes(d.unit)) throw Error('اختر عقارًا ووحدة من القائمة.');
 if(!Object.hasOwn(categories,d.category)||!Object.hasOwn(priority,d.priority))throw Error('اختر الفئة والأولوية.');
 const title=input(d.title),description=input(d.description);
 if(title.length<4||title.length>75||description.length<8||description.length>400)throw Error('العنوان من ٤ إلى ٧٥ حرفًا، والوصف من ٨ إلى ٤٠٠ حرف.');
 if(d.danger===true)throw Error('هذه النسخة لا تستقبل حالات الخطر أو الطوارئ. ابتعد عن الخطر واتصل بالجهة المختصة.');
 const key=input(d.key);
 if(key&&records.some(r=>r.key===key))return records;
 const id=Math.max(100,...records.map(r=>r.id))+1;
 return [{id,title,description,property:prop.id,unit:d.unit,category:d.category,priority:d.priority,status:'NEW',createdAt:now,history:[{at:now,label:'تم إنشاء البلاغ التجريبي',to:'NEW'}],approved:false,report:'',key},...records];
}
export function transition(records,id,to,options={},now=new Date().toISOString()){
 const row=records.find(r=>r.id===id);
 if(!row||!nextStates(row.status).includes(to))throw Error('الانتقال غير مسموح.');
 if(to==='SCHEDULED'&&options.approved!==true)throw Error('الجدولة تتطلب تسجيل موافقة تجريبية.');
 if(to==='IN_PROGRESS'&&!row.approved)throw Error('لا يبدأ العمل دون الموافقة.');
 const report=input(options.report);
 if(to==='AWAITING_ACCEPTANCE'&&(report.length<8||report.length>400))throw Error('اكتب تقرير إنجاز من ٨ إلى ٤٠٠ حرف.');
 if(to==='COMPLETED'&&(!row.report||options.accepted!==true))throw Error('الإغلاق يتطلب تقرير إنجاز وتأكيد الاستلام.');
 const reason=input(options.reason);
 if(['REJECTED','CANCELLED'].includes(to)&&(reason.length<4||reason.length>150))throw Error('اكتب سببًا من ٤ إلى ١٥٠ حرفًا.');
 const rework=row.status==='AWAITING_ACCEPTANCE'&&to==='IN_PROGRESS';
 const label=reason||({SCHEDULED:'سُجلت موافقة تجريبية وتمت الجدولة',AWAITING_ACCEPTANCE:'رُفع تقرير الإنجاز التجريبي',COMPLETED:'تم تأكيد الاستلام التجريبي'})[to]||(rework?'أعيد البلاغ للتنفيذ':'تحديث تجريبي');
 const item={at:now,label,from:row.status,to,...(to==='AWAITING_ACCEPTANCE'?{report}:rework&&row.report?{report:row.report}:{})};
 return records.map(r=>r.id!==id?r:{...r,status:to,approved:r.approved||to==='SCHEDULED',report:to==='AWAITING_ACCEPTANCE'?report:rework?'':r.report,history:[...r.history,item]});
}
export function counts(records){
 const closed=records.filter(r=>['COMPLETED','REJECTED','CANCELLED'].includes(r.status)).length;
 return {all:records.length,open:records.length-closed,closed,new:records.filter(r=>r.status==='NEW').length,active:records.filter(r=>r.status==='IN_PROGRESS').length};
}
