const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync('stadium.db');
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS matches(id INTEGER PRIMARY KEY,title TEXT,teams TEXT,match_date TEXT,start_time TEXT,venue TEXT);
CREATE TABLE IF NOT EXISTS seats(id INTEGER PRIMARY KEY,match_id INTEGER REFERENCES matches,stand INTEGER,row TEXT,seat_number INTEGER,price_lkr INTEGER,status TEXT DEFAULT 'available',held_until INTEGER,hold_id TEXT,UNIQUE(match_id,stand,row,seat_number));
CREATE TABLE IF NOT EXISTS bookings(id INTEGER PRIMARY KEY,booking_ref TEXT UNIQUE,match_id INTEGER,customer_name TEXT,customer_email TEXT,phone TEXT,seats_json TEXT,total_amount REAL,payment_method TEXT,payment_status TEXT,created_at TEXT,hold_id TEXT,checked_in_at TEXT);
CREATE INDEX IF NOT EXISTS i_created ON bookings(created_at);
CREATE INDEX IF NOT EXISTS i_hold ON seats(hold_id);`);

// must match DEF in public/index.html: [start,end,distance,rows,price]
const STANDS=[[250,290,6,10,10000],[250,290,20,9,15000],[295,335,6,12,7500],[340,380,6,10,3000],[340,380,20,8,4000],[25,65,6,14,2500],[70,110,6,14,1500],[115,155,6,14,2500],[160,200,6,10,3000],[160,200,20,8,4000],[205,245,6,10,5000],[205,245,20,8,6000]];

if (!db.prepare('SELECT 1 FROM matches').get()) {
  const m=db.prepare('INSERT INTO matches VALUES(?,?,?,?,?,?)');
  const s=db.prepare('INSERT INTO seats(match_id,stand,row,seat_number,price_lkr) VALUES(?,?,?,?,?)');
  db.exec('BEGIN');
  // sample fixtures: replace with real ones
  [['1st ODI','Sri Lanka vs India','2027-01-15'],['2nd ODI','Sri Lanka vs India','2027-01-18'],['1st T20I','Sri Lanka vs India','2027-01-23']].forEach(([t,v,d],i)=>{
    m.run(i+1,t,v,d,'14:30','R. Premadasa Stadium');
    STANDS.forEach(([a0,a1,d0,rows,price],st)=>{
      for(let r=0;r<rows;r++){
        const n=Math.floor((a1-a0-4)*(Math.PI/180)*(68+62+2*(d0+r*1.1))/2/0.95);
        for(let k=1;k<=n;k++)s.run(i+1,st,String.fromCharCode(65+r),k,price);
      }
    });
  });
  db.exec('COMMIT');
}
module.exports=db;
