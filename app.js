'use strict';
const $=id=>document.getElementById(id),app=$('app'),money=v=>(v/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'}),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),today=()=>new Date(Date.now()-new Date().getTimezoneOffset()*60000).toISOString().slice(0,10),fmt=d=>d?d.split('-').reverse().join('/'):'',uid=()=>crypto.randomUUID(),months=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const fresh=()=>({version:1,entries:[],goals:[],moves:[],cats:['Moradia','Supermercado','Alimentação','Transporte','Saúde','Lazer','Compras','Contas fixas','Educação','Trabalho','Salário','Comissões','Outros'],methods:['Pix','Cartão de crédito','Cartão de débito','Dinheiro','Boleto','Transferência'],filter:{mode:'month',start:today().slice(0,7)+'-01',end:today()},opened:[false,false,false,false],lastBackup:null});let s,db,tab='dashboard',edit=null,ge=null,tf=null,manage='',msg='',search='',kind='Todos',trend='Supermercado',calendar=null,form=null,goalSummary=false,filterOpen=false,fd=null,busy=false;
const blank=()=>({type:'Saída',date:today(),value:'',place:'',category:s.cats[0]||'',method:s.methods[0]||'',note:''});const validDate=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&!isNaN(Date.parse(d))&&new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;const cents=v=>{let x=String(v).trim();if(!/^\d+(?:[,.]\d{1,2})?$/.test(x)&&!/^\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?$/.test(x))return NaN;return Math.round(Number(x.includes(',')?x.replace(/\./g,'').replace(',','.'): /^\d{1,3}(?:\.\d{3})+$/.test(x)?x.replace(/\./g,''):x)*100)};const amt=v=>Number.isSafeInteger(v)&&v>0;const sum=(a,t)=>a.filter(e=>e.type===t).reduce((n,e)=>n+e.value,0),saved=id=>s.moves.filter(m=>m.goal===id).reduce((n,m)=>n+(m.kind==='Guardar'?1:-1)*m.value,0),reserve=()=>s.goals.reduce((n,g)=>n+saved(g.id),0),net=()=>sum(s.entries,'Entrada')-sum(s.entries,'Saída'),available=()=>net()-reserve(),within=e=>s.filter.mode==='all'||e.date>=s.filter.start&&e.date<=s.filter.end,selected=()=>s.entries.filter(within),period=()=>s.filter.mode==='all'?'Todos os lançamentos':fmt(s.filter.start)+' a '+fmt(s.filter.end);

function openDB(){return new Promise((ok,no)=>{let q=indexedDB.open('minha-vida-financeira',1);q.onupgradeneeded=()=>q.result.createObjectStore('state');q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)})}
function read(){return new Promise((ok,no)=>{let q=db.transaction('state').objectStore('state').get('main');q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)})}
function write(data){return new Promise((ok,no)=>{let t=db.transaction('state','readwrite');t.objectStore('state').put(data,'main');t.oncomplete=ok;t.onerror=()=>no(t.error);t.onabort=()=>no(t.error)})}
async function commit(fn){if(busy)return false;busy=true;let next=structuredClone(s);try{fn(next);await write(next);s=next;msg='Dados salvos no aparelho.';return true}catch(e){msg='Não foi possível salvar: '+e.message;return false}finally{busy=false;render()}}

const options=(a,v)=>[...new Set(['',...a,...(v?[v]:[])])].map(x=>`<option ${x===v?'selected':''} value="${esc(x)}">${esc(x||'Selecionar')}</option>`).join('');
const btn=(a,t,cls='')=>`<button class="${cls}" data-a="${a}">${t}</button>`,bar=p=>`<div class="track"><i style="width:${Math.max(0,Math.min(100,p))}%"></i></div>`,input=(id,v,ph='')=>`<input id="${id}" value="${esc(v)}" placeholder="${ph}">`,date=(key,v)=>`<button class="full" data-a="cal:${key}">${fmt(v)||'Selecionar data'} ▦</button>${!['entry','start','end'].includes(key)&&calendar?.key===key?calView():''}`;
function calView(){let [y,m]=calendar.month.split('-').map(Number),p=n=>String(n).padStart(2,'0');return `<section class="calendar"><div class="calendar-controls">${btn('prev','‹')}<select id="cm" aria-label="Mês">${months.map((n,i)=>`<option value="${i+1}" ${i+1===m?'selected':''}>${n}</option>`).join('')}</select><select id="cy" aria-label="Ano">${Array.from({length:101},(_,i)=>1970+i).map(n=>`<option ${n===y?'selected':''}>${n}</option>`).join('')}</select>${btn('next','›')}</div><div class="days">${['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'].map(n=>`<small>${n}</small>`).join('')}${'<span></span>'.repeat(new Date(y,m-1,1).getDay())}${Array.from({length:new Date(y,m,0).getDate()},(_,i)=>btn('day:'+y+'-'+p(m)+'-'+p(i+1),i+1)).join('')}</div>${btn('closecal','Fechar','full')}</section>`}

function groups(a,k){let g=new Map();a.filter(e=>e.type==='Saída').forEach(e=>g.set(e[k],(g.get(e[k])||0)+e.value));return [...g].sort((a,b)=>b[1]-a[1])}
function groupView(g){let t=g.reduce((n,x)=>n+x[1],0);return g.map(([k,v])=>`<div class="line"><span>${esc(k)}</span><b>${money(v)} · ${(v/t*100).toFixed(1)}%</b></div>${bar(v/t*100)}`).join('')||'Nenhuma despesa.'}
function chart(a,c){let keys=[...new Set(a.map(e=>e.date.slice(0,7)))].sort(),vs=keys.map(k=>{let x=a.filter(e=>e.date.startsWith(k)&&(!c||e.category===c));return [sum(x,'Entrada'),sum(x,'Saída')]});let max=Math.max(1,...vs.flat());return `<div class="chart">${keys.map((k,i)=>`<div class="col"><div class="bars">${c?'':`<i style="background:#8CB6A5;height:${vs[i][0]/max*100}%"></i>`}<i style="background:#D8A19C;height:${vs[i][1]/max*100}%"></i></div>${k.slice(5)}/${k.slice(0,4)}<br>${money(vs[i][1])}</div>`).join('')}</div>`||''}
function dashboard(){let a=selected(),g=groups(a,'category'),total=sum(a,'Saída'),p=0,colors=['#8CB6A5','#A7BBCD','#DCC5A2','#BDB1D0','#D8A19C'],stops=g.map(([k,v],i)=>{let x=p;p+=v/total*100;return `${colors[i%5]} ${x}% ${p}%`});return `<section><b>Minhas caixinhas · ${money(reserve())}</b>${btn('summary',goalSummary?'Ocultar detalhes':'Exibir detalhes','full')}${goalSummary?s.goals.map(g=>`<div class="line">${esc(g.name)} <b>${money(saved(g.id))}</b></div>${bar(saved(g.id)/g.target*100)}`).join(''):''}${btn('tab:goals','Gerenciar metas','full')}</section><h3>Análise financeira</h3><div class="grid">${btn('expand','Expandir todos')}${btn('collapse','Minimizar todos')}</div>${['Despesas mensais globais','Despesas por categoria','Evolução por categoria','Despesas por método de pagamento'].map((n,i)=>`<section><b>${n}</b>${btn('graph:'+i,s.opened[i]?'Ocultar gráfico':'Exibir gráfico','full')}${s.opened[i]?[()=>'<small>Verde: entradas · Rosé: despesas</small>'+chart(a),()=>`<div style="margin:15px auto;width:140px;height:140px;border-radius:50%;background:${total?'conic-gradient('+stops.join(',')+')':'#E3EBE8'};display:grid;place-items:center"><div style="background:white;border-radius:50%;width:95px;height:95px;display:grid;place-items:center">${money(total)}</div></div>`+groupView(g),()=>`<select id="trend">${options([...s.cats,...s.entries.map(e=>e.category)],trend)}</select>`+chart(a,trend),()=>groupView(groups(a,'method'))][i]():''}</section>`).join('')}`}

const categoryOrder = new Intl.Collator('pt-BR', { sensitivity: 'base' });
function manager(k){let source=k==='category'?s.cats:s.methods;
const list=k==='category'?[...source].sort(categoryOrder.compare):source;
const choices=k==='category'&&form[k]&&!list.includes(form[k])
  ? [...list,form[k]].sort(categoryOrder.compare)
  : list;return `<div class="line"><b>${k==='category'?'Categoria':'Método de pagamento'}</b>${btn('manage:'+k,'Gerenciar')}</div><select id="${k}">${options(choices,form[k])}</select>${manage===k?`<section><div class="line">${input('newoption','','Novo nome')}${btn('addoption','Incluir')}</div>${list.map(n=>`<div class="line">${esc(n)} ${btn('remove:'+source.indexOf(n),'Excluir','danger')}</div>`).join('')}</section>`:''}`}
function entry(){return `<section><h3>${edit?'Editar lançamento':'Novo lançamento'}</h3><div class="grid">${btn('type:Entrada','Entrada',form.type==='Entrada'?'active':'')}${btn('type:Saída','Saída',form.type==='Saída'?'active':'')}</div><div class="grid"><div><label>Valor (R$)</label>${input('value',form.value,'0,00')}</div><div><label>Data</label>${date('entry',form.date)}</div></div>${calendar?.key==='entry'?calView():''}<label>Local ou origem</label>${input('place',form.place)}${manager('category')}${manager('method')}<label>Observações</label><textarea id="note">${esc(form.note)}</textarea>${btn('saveentry','Salvar lançamento','primary full')}${edit?btn('cancelentry','Cancelar','full'):''}</section>`}
function historyRows(){return [...s.entries,...s.moves.map(m=>({...m,type:'Transferência interna',place:m.kind+' · '+(s.goals.find(g=>g.id===m.goal)?.name||''),category:'Caixinhas',method:'Transferência interna',note:m.kind}))].filter(within).filter(e=>(kind==='Todos'||kind===e.type)&&[e.place,e.category,e.method,e.note].join(' ').toLowerCase().includes(search.toLowerCase())).sort((a,b)=>b.date.localeCompare(a.date))}
function history(){return `<section><h3>Extrato financeiro</h3><small>${period()}</small><div class="grid">${input('search',search,'Buscar')}<select id="kind">${options(['Todos','Entrada','Saída','Transferência interna'],kind)}</select></div>${btn('search','Buscar','full')}${historyRows().map(e=>`<div class="item"><div class="line"><div><b>${esc(e.place)}</b><br><small>${fmt(e.date)} · ${esc(e.category)} · ${esc(e.method)}</small></div><b class="${e.type==='Entrada'?'green':'red'}">${e.type==='Entrada'||e.kind==='Resgatar'?'+':'−'} ${money(e.value)}</b></div>${e.type!=='Transferência interna'?btn('edit:'+e.id,'Editar')+' '+btn('delete:'+e.id,'Excluir','danger'):''}</div>`).join('')||'<p>Nenhuma movimentação.</p>'}${btn('csv','Exportar extrato CSV','full')}</section>`}

const minimizedGoals = new Set();
function goals(){
const depositsByGoal = new Map();
for (const move of s.moves) {
  if (move.kind === 'Guardar' && within(move)) {
    depositsByGoal.set(move.goal, (depositsByGoal.get(move.goal) || 0) + move.value);
  }
}
return `<div class="line"><h3>Minhas caixinhas (${s.goals.length})</h3>${btn('newgoal','+ Nova meta','primary')}</div>${ge?`<section><label>Nome</label>${input('gname',ge.name)}<label>Valor desejado</label>${input('gtarget',ge.target)}<label>Prazo opcional</label>${date('goal',ge.deadline)}${btn('savegoal','Salvar meta','primary full')}${btn('cancelgoal','Cancelar','full')}</section>`:''}${s.goals.map(g=>`<section><details data-goal-id="${esc(g.id)}" ${minimizedGoals.has(g.id)?'':'open'}><summary>${esc(g.name)} · ${money(saved(g.id))}<br><small>Guardado no período: ${money(depositsByGoal.get(g.id) || 0)}</small></summary><div class="line">${btn('goaledit:'+g.id,'Editar')}</div><small>${fmt(g.deadline)||'Sem prazo definido'}</small><div class="big green">${money(saved(g.id))}</div>Objetivo: ${money(g.target)} · ${(saved(g.id)/g.target*100).toFixed(1)}%${bar(saved(g.id)/g.target*100)}<small>Falta guardar ${money(Math.max(0,g.target-saved(g.id)))}</small><div class="grid">${btn('Guardar:'+g.id,'Guardar','primary')}${btn('Resgatar:'+g.id,'Resgatar')}</div>${tf?.goal===g.id?`<label>Valor</label>${input('tvalue',tf.value)}${date('transfer',tf.date)}${btn('savetransfer','Confirmar '+tf.kind,'primary full')}${btn('canceltransfer','Cancelar','full')}`:''}</section>`).join('')}<section><h3>Histórico das caixinhas</h3>${s.moves.filter(within).map(m=>`<div class="line"><span>${fmt(m.date)} · ${esc(s.goals.find(g=>g.id===m.goal)?.name)} · ${m.kind}</span><b>${money(m.value)}</b></div>`).join('')||'Nenhuma transferência no período.'}</section>`}
function settings(){return `<section><h3>Armazenamento local</h3><p>Salvamento automático no IndexedDB. Último backup: ${esc(s.lastBackup||'nenhum')}</p>${btn('persist','Solicitar armazenamento persistente','full')}<h3>Backup e restauração</h3>${btn('backup','Exportar backup completo','primary full')}<label>Importar arquivo de backup (.json)</label><input type="file" id="restore" accept=".json,application/json"><small>A importação substitui os dados atuais após validação e confirmação. Backups são arquivos sem criptografia nesta versão.</small><h3>Segurança</h3><p>Face ID e PIN ainda não implementados. Proteja o aparelho e não utilize dados sensíveis até concluir a segurança.</p></section>`}
function filters(){return `<section><div class="line"><div><b>Período de consulta</b><br><small>${period()}</small></div>${btn('filter','Alterar período')}</div>${filterOpen?`<select id="mode">${['custom','month','year','all'].map((k,i)=>`<option value="${k}" ${fd.mode===k?'selected':''}>${['Personalizado','Mês completo','Ano completo','Todos'][i]}</option>`).join('')}</select>${fd.mode==='all'?'':`<div class="grid"><div><label>${fd.mode==='custom'?'Data inicial':'Escolha uma data do período'}</label>${date('start',fd.start)}</div>${fd.mode==='custom'?`<div><label>Data final</label>${date('end',fd.end)}</div>`:''}</div>${['start','end'].includes(calendar?.key)?calView():''}`}${btn('apply','Aplicar filtro','primary full')}`:''}</section>`}

function render(){
for (const details of app.querySelectorAll('details[data-goal-id]')) {
  if (details.open) minimizedGoals.delete(details.dataset.goalId);
  else minimizedGoals.add(details.dataset.goalId);
}
let a=selected(),inc=sum(a,'Entrada'),out=sum(a,'Saída'),mv=s.moves.filter(within).reduce((n,m)=>n+(m.kind==='Guardar'?1:-1)*m.value,0);app.innerHTML=`<div class="line"><div><h2>Minha Vida Financeira</h2><small>Organize, planeje e conquiste.</small></div>${btn(tab==='settings'?'tab:dashboard':'tab:settings','⚙')}</div><div class="hero"><small>Saldo disponível para gastos</small><div class="big">${money(available())}</div></div><nav>${[['dashboard','Visão geral'],['entry','+ Lançamento'],['history','Extrato'],['goals','Metas']].map(([k,n])=>btn('tab:'+k,n,tab===k?'active':'')).join('')}</nav>${filters()}<section><small>Resumo do período selecionado</small><div class="grid"><div>Entradas<br><b class="green">${money(inc)}</b></div><div>Despesas<br><b class="red">${money(out)}</b></div><div>Transferido às caixinhas<br><b>${money(mv)}</b></div><div>Variação do saldo disponível<br><b>${money(inc-out-mv)}</b></div></div></section>${msg?`<section role="status">${esc(msg)}</section>`:''}${({dashboard,entry,history,goals,settings})[tab]()}<small>Versão 9 · armazenamento local</small>`}
function capture(){if(tab==='entry')for(let k of ['value','place','category','method','note'])if($(k))form[k]=$(k).value;if(ge){if($('gname'))ge.name=$('gname').value;if($('gtarget'))ge.target=$('gtarget').value}if(tf&&$('tvalue'))tf.value=$('tvalue').value;if($('search'))search=$('search').value;if($('kind'))kind=$('kind').value}
function download(name,data,type){let u=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');a.href=u;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),30000)}
function validate(x){let str=v=>typeof v==='string',arr=a=>Array.isArray(a),unique=a=>new Set(a).size===a.length,ids=a=>unique(a.map(e=>e.id))&&a.every(e=>str(e.id)&&e.id.length>0);if(!x||x.version!==1||!['entries','goals','moves','cats','methods','opened'].every(k=>arr(x[k]))||!x.cats.every(str)||!x.methods.every(str)||!unique(x.cats)||!unique(x.methods)||!ids(x.entries)||!ids(x.goals)||!ids(x.moves)||!x.entries.every(e=>validDate(e.date)&&amt(e.value)&&['Entrada','Saída'].includes(e.type)&&['place','category','method','note'].every(k=>str(e[k])))||!x.goals.every(g=>str(g.name)&&amt(g.target)&&(g.deadline===''||validDate(g.deadline)))||!x.moves.every(m=>validDate(m.date)&&amt(m.value)&&['Guardar','Resgatar'].includes(m.kind)&&x.goals.some(g=>g.id===m.goal))||!x.filter||!['all','custom','month','year'].includes(x.filter.mode)||!validDate(x.filter.start)||!validDate(x.filter.end)||x.filter.start>x.filter.end||x.opened.length!==4||!x.opened.every(v=>typeof v==='boolean'))throw Error('Arquivo inválido ou incompatível.');return x}

app.addEventListener('change',async e=>{
  let id=e.target.id,v=e.target.value;
  if(id==='restore'){
    try{
      let file=e.target.files[0];
      if(!file)return;
      if(file.size>20000000)throw Error('Arquivo muito grande.');
      let x=validate(JSON.parse(await file.text()));
      if(confirm(`Backup: ${x.entries.length} lançamentos, ${x.goals.length} metas e ${x.moves.length} transferências. Substituir TODOS os dados atuais? Exporte os dados atuais antes se desejar preservá-los.`)){
        if(await commit(n=>{Object.keys(n).forEach(k=>delete n[k]);Object.assign(n,x)})){
          form=blank();edit=null;ge=null;tf=null;fd=null;filterOpen=false;msg='Backup restaurado.';render()
        }
      }
    }catch(err){msg=err.message;render()}
    return
  }
  capture();
  if(id==='mode'){fd.mode=v;render()}
  if(id==='cm'||id==='cy'){let [y,m]=calendar.month.split('-');calendar.month=id==='cm'?y+'-'+v.padStart(2,'0'):v+'-'+m;render()}
  if(id==='trend'){trend=v;render()}
  if(id==='kind')render()
});

app.addEventListener('click',async e=>{
  let b=e.target.closest('[data-a]');
  if(!b||busy)return;
  capture();
  let [a,v]=b.dataset.a.split(':');
  msg='';
  if(a==='tab'){tab=v;calendar=null;manage=''}
  else if(a==='summary')goalSummary=!goalSummary;
  else if(a==='filter'){filterOpen=!filterOpen;fd={...s.filter};calendar=null}
  else if(a==='cal'){
    let d={entry:form.date,goal:ge?.deadline,transfer:tf?.date,start:fd?.start,end:fd?.end}[v];
    calendar={key:v,month:(d||today()).slice(0,7)}
  }else if(a==='prev'||a==='next'){
    let [y,m]=calendar.month.split('-').map(Number),d=new Date(y,m-1+(a==='next'?1:-1),1);
    calendar.month=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')
  }else if(a==='closecal')calendar=null;
  else if(a==='day'){
    let k=calendar.key;
    if(k==='entry')form.date=v;
    else if(k==='goal')ge.deadline=v;
    else if(k==='transfer')tf.date=v;
    else fd[k]=v;
    calendar=null
  }else if(a==='apply'){
    let f={...fd};
    if(f.mode==='month'){let [y,m]=f.start.split('-').map(Number);f.start=f.start.slice(0,7)+'-01';f.end=f.start.slice(0,7)+'-'+new Date(y,m,0).getDate()}
    if(f.mode==='year'){f.end=f.start.slice(0,4)+'-12-31';f.start=f.start.slice(0,4)+'-01-01'}
    if(f.start>f.end)msg='Período inválido.';
    else if(await commit(n=>n.filter=f)){filterOpen=false;calendar=null}
  }else if(a==='graph'||a==='expand'||a==='collapse')await commit(n=>{if(a==='graph')n.opened[+v]=!n.opened[+v];else n.opened=n.opened.map(()=>a==='expand')});
  else if(a==='type')form.type=v;
  else if(a==='manage')manage=manage===v?'':v;
  else if(a==='addoption'){
    let name=$('newoption').value.trim(),k=manage==='category'?'cats':'methods';
    if(!name||s[k].some(x=>x.toLowerCase()===name.toLowerCase()))msg='Nome vazio ou já cadastrado.';
    else if(await commit(n=>n[k].push(name)))form[manage]=name
  }else if(a==='remove'){
    let k=manage==='category'?'cats':'methods',name=s[k][+v];
    if(confirm('Excluir '+name+'? O histórico será preservado.'))if(await commit(n=>n[k].splice(+v,1)))if(form[manage]===name)form[manage]=''
  }else if(a==='saveentry'){
    let value=cents(form.value),old=s.entries.find(x=>x.id===edit);
    if(!amt(value)||!form.place.trim()||!validDate(form.date)||!form.category||!form.method||(!s.cats.includes(form.category)&&old?.category!==form.category)||(!s.methods.includes(form.method)&&old?.method!==form.method))msg='Preencha todos os campos com valores válidos.';
    else if(await commit(n=>{let x={...form,value,id:edit||uid()};n.entries=edit?n.entries.map(e=>e.id===edit?x:e):[...n.entries,x]})){edit=null;form=blank();manage=''}
  }else if(a==='edit'){
    let x=s.entries.find(e=>e.id===v);
    edit=v;form={...x,value:(x.value/100).toFixed(2).replace('.',',')};tab='entry'
  }else if(a==='delete'){if(confirm('Excluir lançamento?'))await commit(n=>n.entries=n.entries.filter(e=>e.id!==v))}
  else if(a==='cancelentry'){edit=null;form=blank();tab='history'}
  else if(a==='newgoal')ge={name:'',target:'',deadline:''};
  else if(a==='goaledit'){let g=s.goals.find(g=>g.id===v);ge={...g,target:(g.target/100).toFixed(2).replace('.',',')}}
  else if(a==='cancelgoal')ge=null;
  else if(a==='savegoal'){
    let target=cents(ge.target);
    if(!amt(target)||!ge.name.trim())msg='Informe nome e valor válido.';
    else if(await commit(n=>{let g={...ge,target,id:ge.id||uid()};n.goals=ge.id?n.goals.map(x=>x.id===ge.id?g:x):[...n.goals,g]}))ge=null
  }else if(a==='Guardar'||a==='Resgatar')tf={goal:v,kind:a,date:today(),value:''};
  else if(a==='canceltransfer')tf=null;
  else if(a==='savetransfer'){
    let value=cents(tf.value);
    if(!amt(value)||value>(tf.kind==='Guardar'?available():saved(tf.goal)))msg='Valor inválido ou saldo insuficiente.';
    else if(await commit(n=>n.moves.push({...tf,value,id:uid()})))tf=null
  }else if(a==='persist'){
    try{let granted=await navigator.storage.persist();msg=granted?'Armazenamento persistente concedido pelo navegador.':'O navegador não concedeu persistência adicional. Faça backups regularmente.'}
    catch{msg='Solicitação não disponível neste navegador.'}
  }else if(a==='backup'){
    let stamp=new Date().toISOString();
    download('Minha_Vida_Financeira_'+today()+'.json',JSON.stringify({...s,lastBackup:stamp},null,2),'application/json');
    await commit(n=>n.lastBackup=stamp);
    msg='Arquivo gerado. Confira se foi salvo em Arquivos.'
  }else if(a==='csv'){
    let q=v=>'"'+String(v??'').replace(/^[=+@-]/,"'$&").replace(/"/g,'""')+'"';
    download('extrato.csv','\uFEFF'+[['Data','Tipo','Valor','Local','Categoria','Pagamento','Observações'],...historyRows().map(e=>[fmt(e.date),e.type,(e.value/100).toFixed(2).replace('.',','),e.place,e.category,e.method,e.note])].map(r=>r.map(q).join(';')).join('\n'),'text/csv;charset=utf-8')
  }
  render()
});

(async()=>{try{db=await openDB();s=await read();if(!s){s=fresh();let d=s.filter.start.split('-').map(Number);s.filter.end=s.filter.start.slice(0,7)+'-'+new Date(d[0],d[1],0).getDate();await write(s)}validate(s);form=blank();render();if('serviceWorker'in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{})}catch(e){app.textContent='Não foi possível abrir o armazenamento: '+e.message}})();
