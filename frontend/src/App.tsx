import { useEffect, useMemo, useState, type ReactNode } from 'react';
import Exchange, { type ActivityView } from './Exchange';
import { Donate, Explore, Home, LocalExchange, Splash, type HubTab } from './Hub';
import { PlaceOptions } from './Nigeria';
import Scores from './Scores';
import Wallet from './Wallet';
import Method from './Method';
import Admin from './Admin';
import Account from './Account';
import { AuthProvider, OpenAccount, useAuth } from './auth';
import { supabase } from './supabase';
import { GraduationCap, Globe2, Search, ShieldAlert, Sparkles, Users, Info, RefreshCw, House, HeartHandshake, Repeat, Compass, Wallet as WalletIcon, Lock, UserRound } from 'lucide-react';

const API = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000';
type Country = {entity:string; priority_index:number|null; priority_band:string; learning_adjusted_years:number|null; lays_year:number|null; no_formal_education_pct:number|null; basic_year:number|null; gender_gap_pp:number|null; gender_year:number|null; out_of_school_total:number|null; out_year:number|null; available_dimensions:number; data_confidence?:string};
const fmt=(n:number|null|undefined,d=1)=>n==null?'—':n.toLocaleString(undefined,{maximumFractionDigits:d});

export default function App(){return <AuthProvider><Shell/></AuthProvider>}
function Shell(){
 const {me,recovering}=useAuth();
 const [countries,setCountries]=useState<Country[]>([]); const [query,setQuery]=useState(''); const [selected,setSelected]=useState<Country|null>(null); const [loading,setLoading]=useState(true); const [error,setError]=useState(''); const [tab,setTab]=useState<'countries'|'exchange'|'ai'|'wallet'|'method'|'admin'|'account'|HubTab>('home');
 useEffect(()=>{if(recovering)setTab('account')},[recovering]);
 const [activityView,setActivityView]=useState<ActivityView>('requests'); const openActivity=(v:ActivityView)=>{setActivityView(v);setTab('exchange')};
 const nav=(key:typeof tab,icon:ReactNode,label:string)=><button className={tab===key?'nav active':'nav'} aria-label={label} title={label} onClick={()=>{if(key==='exchange')setActivityView('requests');setSelected(null);setTab(key)}}>{icon} {label}</button>;
 const load=async()=>{setLoading(true);setError('');try{const c=await fetch(`${API}/api/countries?limit=250`);if(!c.ok)throw new Error('API request failed. Is the FastAPI server running?');setCountries(await c.json());}catch(e){setError(e instanceof Error?e.message:'Could not connect to API');}finally{setLoading(false)}};
 useEffect(()=>{load()},[]);
 const filtered=useMemo(()=>countries.filter(c=>c.entity.toLowerCase().includes(query.toLowerCase())),[countries,query]);
 const choose=(c:Country)=>{setSelected(c);setTab('countries')};
  useEffect(()=>{if(!me&&!recovering)setTab('home')},[me,recovering]);
 // Log in first: nothing else is shown until there is an account with a display name.
 if(supabase&&(!me?.name||recovering))return <div style={{width:'100%',maxWidth:440,margin:'0 auto',padding:'48px 16px'}}><header style={{textAlign:'center',marginBottom:24}}><h1>Edu-Ex</h1><p>Donate or swap learning materials, and send help where it is needed most.</p></header><Account/></div>;
 return <OpenAccount.Provider value={()=>setTab('account')}><div className="app-shell"><Splash/><PlaceOptions/><datalist id="all-countries">{countries.map(c=><option key={c.entity} value={c.entity}/>)}</datalist><aside className="sidebar"><div className="brand"><div className="brand-mark"><GraduationCap size={23}/></div><div><b>Edu-Ex</b><span>BOOKS WHERE NEEDED</span></div></div><div className="workspace"><span className="eyebrow">ACTIONS</span>{nav('home',<House size={17}/>,'Home')}{nav('donate',<HeartHandshake size={17}/>,'Donate')}{nav('local',<Repeat size={17}/>,'Local exchange')}{nav('wallet',<WalletIcon size={17}/>,'Credits & books')}{nav('ai',<Sparkles size={17}/>,'Need scores')}{nav('explore',<Compass size={17}/>,'Explore')}{nav('exchange',<Users size={17}/>,'My activity')}<span className="eyebrow data-group">DATA</span>{nav('countries',<Globe2 size={17}/>,'Country explorer')}{nav('method',<Info size={17}/>,"How it's calculated")}{me?.is_admin&&nav('admin',<Lock size={17}/>,'Admin')}{nav('account',<UserRound size={17}/>,me?'Account':'Log in')}</div><div className="side-bottom"><div className="status-dot"/> <span>Dataset engine online</span><small>4 datasets · CSV source</small></div></aside>
 <main className="main"><header className="topbar"><div><span className="eyebrow">EDU-EX</span><h1>{{home:'Home',ai:'Need scores',wallet:'Credits & books',donate:'Donate',local:'Local exchange',explore:'Explore',exchange:'My activity',countries:'Country explorer',method:"How it's calculated",admin:'Admin',account:'Account'}[tab]}</h1></div><button className="refresh" onClick={load}><RefreshCw size={15}/> Refresh data</button></header>
 {error&&<div className="error"><ShieldAlert size={18}/><div><b>Backend connection issue</b><p>{error} Start the API using the instructions in the project README.</p></div></div>}
 {loading&&!countries.length?<div className="loading">Loading education intelligence…</div>:<>
 {tab==='countries'&&<section className="panel countries-panel"><div className="panel-head"><div><span className="eyebrow">COUNTRY-LEVEL INDICATORS</span><h3>Explore education profiles</h3></div><div className="searchbox"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search a country…"/></div></div><div className="table-wrap"><table><thead><tr><th>COUNTRY</th><th>PRIORITY INDEX</th><th>BAND</th><th>LEARNING (LAYS)</th><th>GENDER GAP</th><th>OUT OF SCHOOL</th></tr></thead><tbody>{filtered.map(c=><tr key={c.entity} onClick={()=>choose(c)} className={selected?.entity===c.entity?'selected':''}><td><b>{c.entity}</b></td><td>{fmt(c.priority_index)}</td><td><span className={`band ${c.priority_band.toLowerCase().replace(' ','-')}`}>{c.priority_band}</span></td><td>{fmt(c.learning_adjusted_years,2)} <small>{c.lays_year??''}</small></td><td>{fmt(c.gender_gap_pp)} pp <small>{c.gender_year??''}</small></td><td>{c.out_of_school_total==null?'—':fmt(c.out_of_school_total,0)} <small>{c.out_year??''}</small></td></tr>)}</tbody></table></div>{selected&&<div className="selected-detail"><div><span className="eyebrow">SELECTED COUNTRY</span><h3>{selected.entity}</h3><p>Priority index: <b>{fmt(selected.priority_index)}/100</b> · {selected.available_dimensions} of 3 dimensions available</p></div><button className="close" onClick={()=>setSelected(null)}>Clear selection</button><div className="detail-grid"><Detail label="No formal education" value={fmt(selected.no_formal_education_pct)+'%'} year={selected.basic_year}/><Detail label="Learning-adjusted years" value={fmt(selected.learning_adjusted_years,2)} year={selected.lays_year}/><Detail label="Gender enrollment gap" value={fmt(selected.gender_gap_pp)+' pp'} year={selected.gender_year}/><Detail label="Out-of-school count" value={fmt(selected.out_of_school_total,0)} year={selected.out_year}/></div></div>}</section>}
 {tab==='home'&&<Home go={setTab}/>}
 {tab==='ai'&&<Scores countries={countries}/>}
 {tab==='wallet'&&<Wallet/>}
 {tab==='account'&&<Account/>}
 {tab==='method'&&<Method countries={countries}/>}
 {tab==='admin'&&<Admin/>}
 {tab==='donate'&&<Donate countries={countries} openActivity={openActivity}/>}
 {tab==='local'&&<LocalExchange countries={countries} openActivity={openActivity}/>}
 {tab==='explore'&&<Explore countries={countries} go={setTab}/>}
 {tab==='exchange'&&<Exchange key={activityView} countries={countries} initialView={activityView}/>}
 <footer>EDU-EX <span>Prototype · Built from the supplied education datasets</span></footer>
 </>}
 </main></div></OpenAccount.Provider>
}
function Detail({label,value,year}:{label:string;value:string;year:number|null|undefined}){return <div><span>{label}</span><b>{value}</b><small>Observation year: {year??'Unavailable'}</small></div>}
