const express=require('express'),crypto=require('crypto'),QR=require('qrcode'),db=require('./db');
const env=process.env,MOCK=env.MOCK_PAYMENTS==='true',BASE=env.PUBLIC_URL||'http://localhost:3000';
const PAYHERE=!!(env.PAYHERE_MERCHANT_ID&&env.PAYHERE_MERCHANT_SECRET);
const app=express();
app.use(express.json(),express.urlencoded({extended:false}),express.static('public'));
const q=(sql,...a)=>db.prepare(sql).all(...a),one=(sql,...a)=>db.prepare(sql).get(...a),run=(sql,...a)=>db.prepare(sql).run(...a);
const now=()=>new Date(Date.now()+19800000).toISOString().slice(0,19); // Sri Lanka time
const md5=s=>crypto.createHash('md5').update(s).digest('hex').toUpperCase();
const fail=(m,c=400)=>{throw Object.assign(new Error(m),{status:c})};
const tx=f=>{db.exec('BEGIN IMMEDIATE');try{const r=f();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}};
const release=()=>run("UPDATE seats SET status='available',held_until=NULL,hold_id=NULL WHERE status='held' AND held_until<?",Date.now());
const price=(seats,promo)=>{const sub=seats.reduce((a,s)=>a+s.price_lkr,0),discount=String(promo||'').toUpperCase()==='LION10'?Math.round(sub*.1):0,fee=Math.round((sub-discount)*.05);return{sub,discount,fee,total:sub-discount+fee}};
const held=id=>{release();const s=q("SELECT * FROM seats WHERE hold_id=? AND status='held'",String(id));if(!s.length)fail('Your seat hold expired. Select seats again.',409);return s};

app.get('/api/config',(r,res)=>res.json({mock:MOCK,payhere:PAYHERE,usdRate:+env.USD_RATE||300}));
app.get('/api/matches',(r,res)=>res.json(q('SELECT * FROM matches ORDER BY match_date,start_time')));
app.get('/api/matches/:id/seats',(r,res)=>{release();res.json(q('SELECT stand,row,seat_number AS n,status FROM seats WHERE match_id=?',+r.params.id))});

app.post('/api/bookings/hold',(r,res)=>{
  const {match_id,seats,previous}=r.body;
  if(!Array.isArray(seats)||!seats.length||seats.length>6)fail('Choose 1 to 6 seats.');
  const id=crypto.randomUUID(),until=Date.now()+600000;
  tx(()=>{release();
    if(previous&&!one('SELECT 1 FROM bookings WHERE hold_id=?',String(previous)))run("UPDATE seats SET status='available',held_until=NULL,hold_id=NULL WHERE hold_id=? AND status='held'",String(previous));
    for(const s of seats)if(!run("UPDATE seats SET status='held',held_until=?,hold_id=? WHERE match_id=? AND stand=? AND row=? AND seat_number=? AND status='available'",until,id,+match_id,+s.stand,String(s.row),+s.n).changes)fail('A seat was just taken. Pick another.',409);
  });
  res.json({hold_id:id,held_until:until});
});
app.post('/api/bookings/quote',(r,res)=>res.json(price(held(r.body.hold_id),r.body.promo)));

app.post('/api/bookings/confirm',(r,res)=>{
  const {hold_id,name,email,phone,promo,method}=r.body;
  if(![name,email,phone].every(v=>typeof v==='string'&&v.trim()&&v.length<100)||!/^\S+@\S+\.\S+$/.test(email))fail('Enter your name, a valid email and phone number.');
  if(method==='mock'?!MOCK:!(method==='payhere'&&PAYHERE))fail('Payment method unavailable.');
  const ref='RPS-'+crypto.randomBytes(8).toString('hex').toUpperCase();
  const total=tx(()=>{
    const s=held(hold_id),t=price(s,promo).total;
    if(one("SELECT 1 FROM bookings WHERE hold_id=? AND payment_status='paid'",hold_id))fail('Already booked.',409);
    run('INSERT INTO bookings(booking_ref,match_id,customer_name,customer_email,phone,seats_json,total_amount,payment_method,payment_status,created_at,hold_id) VALUES(?,?,?,?,?,?,?,?,?,?,?)',ref,s[0].match_id,name.trim(),email,phone,JSON.stringify(s.map(x=>({stand:x.stand,row:x.row,n:x.seat_number,price:x.price_lkr}))),t,method,'pending',now(),hold_id);
    if(method==='mock')markPaid(ref);
    else run('UPDATE seats SET held_until=? WHERE hold_id=?',Date.now()+1200000,hold_id);
    return t;
  });
  if(method==='mock')return res.json({ref});
  const amount=total.toFixed(2),id=env.PAYHERE_MERCHANT_ID,[first,...rest]=name.trim().split(' ');
  res.json({ref,action:'https://sandbox.payhere.lk/pay/checkout',fields:{merchant_id:id,return_url:`${BASE}/?booking=${ref}`,cancel_url:BASE,notify_url:`${BASE}/api/payhere/notify`,order_id:ref,items:'Match tickets',currency:'LKR',amount,first_name:first,last_name:rest.join(' ')||first,email,phone,address:'Colombo',city:'Colombo',country:'Sri Lanka',hash:md5(id+ref+amount+'LKR'+md5(env.PAYHERE_MERCHANT_SECRET))}});
});
function markPaid(ref){
  const b=one('SELECT * FROM bookings WHERE booking_ref=?',ref);
  if(!b||b.payment_status!=='pending')return;
  const n=run("UPDATE seats SET status='booked',held_until=NULL WHERE hold_id=? AND status='held'",b.hold_id).changes;
  // paid after the seats were released: flag for a refund or reseat
  run('UPDATE bookings SET payment_status=? WHERE id=?',n===JSON.parse(b.seats_json).length?'paid':'review',b.id);
}
app.post('/api/payhere/notify',(r,res)=>{
  const p=r.body,sig=md5(`${p.merchant_id}${p.order_id}${p.payhere_amount}${p.payhere_currency}${p.status_code}${md5(env.PAYHERE_MERCHANT_SECRET||'')}`);
  const b=one('SELECT total_amount FROM bookings WHERE booking_ref=?',String(p.order_id));
  if(!PAYHERE||sig!==p.md5sig||p.merchant_id!==env.PAYHERE_MERCHANT_ID||!b||+p.payhere_amount!==b.total_amount||p.payhere_currency!=='LKR')return res.sendStatus(400);
  if(p.status_code==='2')tx(()=>markPaid(p.order_id));
  res.sendStatus(200);
});

const admin=(r,res,next)=>env.ADMIN_KEY&&r.get('x-admin-key')===env.ADMIN_KEY?next():res.status(401).json({error:'Wrong admin key.'});
const onDay=d=>q('SELECT * FROM bookings WHERE created_at>=? AND created_at<? ORDER BY created_at',d,d+'U');
app.get('/api/bookings/daily',admin,(r,res)=>{
  const date=String(r.query.date||now().slice(0,10)),bookings=onDay(date),paid=bookings.filter(b=>b.payment_status==='paid');
  if(r.query.format==='csv'){
    const cell=v=>`"${String(v??'').replace(/^[=+\-@]/,"'$&").replace(/"/g,'""')}"`,cols=['booking_ref','created_at','match_id','customer_name','customer_email','phone','seats_json','total_amount','payment_method','payment_status'];
    return res.attachment(`bookings.csv`).send([cols,...bookings.map(b=>cols.map(c=>b[c]))].map(x=>x.map(cell).join(',')).join('\n'));
  }
  res.json({date,bookings,tickets:paid.reduce((a,b)=>a+JSON.parse(b.seats_json).length,0),revenue:paid.reduce((a,b)=>a+b.total_amount,0),
    days:q("SELECT substr(created_at,1,10) day,COUNT(*) bookings,SUM(total_amount) revenue FROM bookings WHERE payment_status='paid' GROUP BY day ORDER BY day DESC"),
    occupancy:q("SELECT match_id,stand,ROUND(100.0*SUM(status='booked')/COUNT(*),1) pct FROM seats GROUP BY match_id,stand")});
});
app.post('/api/checkin',admin,(r,res)=>{
  const ref=String(r.body.ref||'').trim().toUpperCase(),b=one('SELECT * FROM bookings WHERE booking_ref=?',ref);
  if(!b||b.payment_status!=='paid')fail('Not a valid paid ticket.',404);
  if(b.checked_in_at)fail('Already checked in at '+b.checked_in_at,409);
  run('UPDATE bookings SET checked_in_at=? WHERE id=?',now(),b.id);
  res.json({message:`Admit ${JSON.parse(b.seats_json).length}: ${b.customer_name} (match ${b.match_id})`});
});
app.get('/api/bookings/:ref',async(r,res)=>{
  const b=one('SELECT b.booking_ref AS ref,b.payment_status AS status,b.seats_json,b.total_amount AS total,m.teams,m.title,m.match_date,m.start_time FROM bookings b JOIN matches m ON m.id=b.match_id WHERE booking_ref=?',r.params.ref);
  if(!b)return res.status(404).json({error:'Booking not found.'});
  res.json({...b,qr:b.status==='paid'?await QR.toDataURL(b.ref):null});
});
app.get('/admin',(r,res)=>res.sendFile(__dirname+'/public/admin.html'));
app.use((e,r,res,next)=>res.status(e.status||500).json({error:e.status?e.message:'Server error. Try again.'}));
app.listen(env.PORT||3000,()=>console.log('Running on '+BASE));
