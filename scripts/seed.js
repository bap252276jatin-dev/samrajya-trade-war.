'use strict';
// Create a fresh demo state only when no state exists; never overwrite an event.
const fs=require('fs');
const path=require('path');
const crypto=require('crypto');
const {Pool}=require('pg');
const state={teams:Array.from({length:12},(_,i)=>({id:i+1,name:`Team ${i+1}`,code:String(1000+crypto.randomInt(9000)),country:'',alliance:'',bid:0,share:0})),events:[],orders:[],audit:[],open:false,round:'Waiting to begin',timerEnd:0,seq:0,profitCredited:false,tradingStarted:false};
async function main(){
 if(process.env.DATABASE_URL){const pool=new Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.PGSSLMODE==='disable'?false:{rejectUnauthorized:false}});try{await pool.query(fs.readFileSync(path.join(__dirname,'../migrations/001_game_state.sql'),'utf8'));const legacy=await pool.query("SELECT to_regclass('public.kv') AS name");if(legacy.rows[0].name&&(await pool.query("SELECT 1 FROM kv WHERE k='s'")).rowCount)throw Error('Legacy state exists; start the server to migrate it.');const result=await pool.query('INSERT INTO game_state (id,state) VALUES (1,$1) ON CONFLICT (id) DO NOTHING',[JSON.stringify(state)]);console.log(result.rowCount?'Created demo teams. View codes in Admin.':'State already exists; no changes made.');}finally{await pool.end();}}
 else {const dir=process.env.DATA_DIR||path.join(__dirname,'../data');fs.mkdirSync(dir,{recursive:true});try{fs.writeFileSync(path.join(dir,'state.json'),JSON.stringify(state),{flag:'wx',mode:0o600});console.log('Created demo teams. View codes in Admin.');}catch(e){if(e.code==='EEXIST')console.log('State already exists; no changes made.');else throw e;}}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
