// Marketplace layer over the 3D viewer: uses its stands, picked, seat, paint, ui and setMode
(async()=>{
const api=async(u,body)=>{const r=await fetch(u,body&&{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),j=await r.json();if(!r.ok)throw Error(j.error);return j};
const cfg=await api('/api/config'),matches=await api('/api/matches');
let match=matches[0].id,hold=null,until=0,usd=false,timer;
const money=n=>usd?'USD '+(n/cfg.usdRate).toFixed(2):lkr(n);
const key=q=>`${q.s.id}:${q.row}:${q.no}`;
document.head.insertAdjacentHTML('beforeend',`<style>
#feed{position:fixed;right:12px;top:78px;bottom:110px;width:290px;overflow:auto}
#feed select{width:100%;margin-bottom:6px}#feed button.l{display:block;width:100%;text-align:left;margin-top:8px;border-left:4px solid var(--c)}
em{font-style:normal;font-size:12px;color:#ffc933;margin-right:8px}#tog{display:none}
input{width:100%;font:inherit;padding:9px;margin:4px 0;border-radius:8px;border:1px solid #ffffff33;background:#fff;color:#111}
@media(max-width:760px){#feed{display:none;left:12px;width:auto;top:130px;bottom:170px;z-index:2}#feed.on{display:block}#tog{display:block;position:fixed;right:12px;top:78px}}</style>`);
document.body.insertAdjacentHTML('beforeend',`<button id="tog" class="g">Tickets</button><aside id="feed" class="g">
<select id="fp" aria-label="Price range"><option value="99999">Any price</option><option value="3000">Up to LKR 3,000</option><option value="7500">Up to LKR 7,500</option></select>
<select id="fs" aria-label="Stand"><option value="">All stands</option>${stands.map(s=>`<option value="${s.id}">${s.name}</option>`).join('')}</select>
<select id="fn" aria-label="Number of seats">${[1,2,3,4,5,6].map(n=>`<option value="${n}">${n} seat${n>1?'s':''} together</option>`).join('')}</select><div id="list"></div></aside>`);
$('match').innerHTML=`<select aria-label="Match day">${matches.map(m=>`<option value="${m.id}">${m.match_date} ${m.teams}, ${m.title}</option>`).join('')}</select>`;
$('tog').onclick=()=>$('feed').classList.toggle('on');

function listings(){
  const max=+$('fp').value,only=$('fs').value,n=+$('fn').value,out=[];
  for(const s of stands){
    if(s.price>max||(only&&s.id!=only))continue;
    let run=[],found=0;
    for(const q of s.seats){
      if(q.sold||(run.length&&run[0].row!=q.row))run=[];
      if(q.sold)continue;
      run.push(q);
      if(run.length==n){out.push(run);run=[];if(++found==2)break}
    }
  }
  out.sort((a,b)=>a[0].s.price-b[0].s.price);
  const color=p=>p>=10000?'#ffc933':p>=4000?'#35e7ff':'#1fd1a5';
  $('list').innerHTML=out.map((g,i)=>{const s=g[0].s,low=s.seats.filter(q=>!q.sold).length<s.seats.length*.4;
    return `<button class="l" data-i="${i}" style="--c:${color(s.price)}"><b>${s.name}</b><br>Row ${g[0].row}, seat${n>1?'s':''} ${g.map(q=>q.no).join(', ')}<br>${lkr(s.price)} each<br>${i?'':'<em>Best Value</em>'}${low?'<em>Selling Fast</em>':''}<em>Instant E-Ticket</em></button>`}).join('')||'<p>No seats match. Widen a filter.</p>';
  $('list').onclick=e=>{const b=e.target.closest('.l');if(!b)return;const g=out[b.dataset.i];picked=[...g];seat=g[0];setMode(1,g[0].s);$('feed').classList.remove('on')};
}
async function sync(){
  const rows=await api(`/api/matches/${match}/seats`),map=new Map(rows.map(r=>[`${r.stand}:${r.row}:${r.n}`,r.status]));
  for(const s of stands){for(const q of s.seats){const st=map.get(key(q));q.sold=st!=='available'&&!(st==='held'&&hold&&Date.now()<until&&picked.includes(q))}}
  if(!hold)picked=picked.filter(q=>!q.sold);
  stands.forEach(paint);ui();listings();
}
['fp','fs','fn'].forEach(i=>$(i).onchange=listings);
$('match').onchange=e=>{match=+e.target.value;picked=[];hold=null;setMode(0);sync()};

const sheet=$('sheet');
const show=h=>{sheet.innerHTML=h+'<p id="err" role="alert"></p><button id="x">Close</button>';sheet.classList.add('on');$('x').onclick=()=>{clearInterval(timer);sheet.classList.remove('on')}};
const guard=f=>async()=>{try{await f()}catch(e){$('err').textContent=e.message}};
const clock=()=>{clearInterval(timer);timer=setInterval(()=>{const t=Math.max(0,until-Date.now()),el=$('clock');if(el)el.textContent=t?`Seats held for ${Math.floor(t/60000)}:${String(Math.floor(t/1000)%60).padStart(2,'0')}`:'Hold expired. Close and select again.'},500)};

function review(){
  show(`<h2>Your seats</h2><p id="clock"></p><ul>${picked.map(q=>`<li><span>${label(q)}</span><b>${money(q.s.price)}</b></li>`).join('')}</ul><button id="cur">Show in ${usd?'LKR':'USD (approx.)'}</button> <button id="next" class="cta">Continue</button>`);
  $('cur').onclick=()=>{usd=!usd;review()};$('next').onclick=details;
}
function details(){
  show(`<h2>Your details</h2><p id="clock"></p><input id="nm" placeholder="Full name" aria-label="Full name"><input id="em" type="email" placeholder="Email" aria-label="Email"><input id="ph" type="tel" placeholder="Phone" aria-label="Phone"><input id="pc" placeholder="Promo code" aria-label="Promo code"><div id="fees"></div><select id="pm" aria-label="Payment method">${cfg.mock?'<option value="mock">Mock card (no real money)</option>':''}${cfg.payhere?'<option value="payhere">PayHere sandbox</option>':''}</select> <button id="pay" class="cta">Pay now</button>`);
  const quote=guard(async()=>{const t=await api('/api/bookings/quote',{hold_id:hold,promo:$('pc').value});$('fees').innerHTML=`<ul>${[['Tickets',t.sub],['Discount',-t.discount],['Service fee (5%)',t.fee],['Total',t.total]].map(([a,v])=>`<li><span>${a}</span><b>${lkr(v)}</b></li>`).join('')}</ul>`});
  $('pc').onchange=quote;quote();
  $('pay').onclick=guard(async()=>{
    const r=await api('/api/bookings/confirm',{hold_id:hold,name:$('nm').value,email:$('em').value,phone:$('ph').value,promo:$('pc').value,method:$('pm').value});
    if(r.action){const f=Object.assign(document.createElement('form'),{method:'post',action:r.action});for(const[k,v]of Object.entries(r.fields))f.append(Object.assign(document.createElement('input'),{type:'hidden',name:k,value:v}));document.body.append(f);return f.submit()}
    hold=null;picked=[];await sync();ticket(r.ref);
  });
}
async function ticket(ref){
  clearInterval(timer);const b=await api('/api/bookings/'+encodeURIComponent(ref));
  if(!b.qr){show(`<h2>Payment ${b.status}</h2><p>Waiting for PayHere to confirm ${b.ref}.</p>`);if(b.status=='pending')setTimeout(()=>sheet.classList.contains('on')&&ticket(ref),3000);return}
  show(`<h2>Your e-ticket</h2><p>${b.teams}, ${b.title}<br>${b.match_date} at ${b.start_time}</p><ul>${JSON.parse(b.seats_json).map(s=>`<li>${stands[s.stand].name}, row ${s.row}, seat ${s.n}</li>`).join('')}</ul><img src="${b.qr}" alt="Ticket QR code"><p>${b.ref}, paid ${lkr(b.total)}</p>`);
}
$('go').onclick=async()=>{
  try{const r=await api('/api/bookings/hold',{match_id:match,previous:hold,seats:picked.map(q=>({stand:q.s.id,row:q.row,n:q.no}))});hold=r.hold_id;until=r.held_until;await sync();review();clock()}
  catch(e){show('<h2>Could not hold seats</h2>');$('err').textContent=e.message;sync()}
};
await sync();setInterval(sync,15000);
const back=new URLSearchParams(location.search).get('booking');if(back)ticket(back);
})();
