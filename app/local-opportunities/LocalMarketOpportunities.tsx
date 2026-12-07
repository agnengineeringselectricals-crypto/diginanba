'use client';

import Link from 'next/link';
import { useState, type CSSProperties, type FormEvent } from 'react';

type LocationSuggestion = {
  location_id: string;
  name: string;
  location_type: string;
  city?: string | null;
  town?: string | null;
  village?: string | null;
  district?: string | null;
  state?: string | null;
  country?: string | null;
};
type Summary = {
  location: LocationSuggestion;
  householdBaseline: null | {
    source: string;
    sourceReference: string;
    year: number;
    households: number | null;
    population: number | null;
    qualityStatus: string;
    sourcePublishedAt: string | null;
  };
  businessCategories: {categoryCode:string;categoryLabel:string;registeredCount:number;demandSignals30d:number}[];
  serviceAgents: {registered:number;target:number|null;remaining:number|null;householdsPerAgent:number|null;provisional:boolean};
  deliveryAgents: {registered:number;target:number|null;remaining:number|null};
  demandSignals30d: number;
  demandEvents: {category_code:string;event_type:string;event_count:number}[];
};

const panel: CSSProperties = {background:'#fff',border:'1px solid #e4e7ec',borderRadius:16,padding:18};
const muted: React.CSSProperties = {color:'#667085'};
const number = (value:number|null|undefined) => value == null ? '—' : new Intl.NumberFormat('en-IN').format(value);
const titleCase = (value:string) => value.replace(/_/g,' ').replace(/\b\w/g, c => c.toUpperCase());

export default function LocalMarketOpportunities() {
  const [query,setQuery] = useState('');
  const [suggestions,setSuggestions] = useState<LocationSuggestion[]>([]);
  const [selected,setSelected] = useState<LocationSuggestion|null>(null);
  const [summary,setSummary] = useState<Summary|null>(null);
  const [busy,setBusy] = useState(false);
  const [message,setMessage] = useState('');
  const [showSuggestions,setShowSuggestions] = useState(false);

  async function searchLocations(event?:FormEvent) {
    event?.preventDefault();
    const term=query.trim();
    if(term.length<2){setMessage('Enter at least two letters of a ward, locality, town or village.');return;}
    setBusy(true);setMessage('Searching the active DigiNanba location directory…');setSummary(null);setSelected(null);
    try {
      const response=await fetch('/api/marketplace/opportunities?q='+encodeURIComponent(term));
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||'Location search failed.');
      setSuggestions(data.suggestions||[]);
      setShowSuggestions(true);
      setMessage(data.suggestions?.length ? 'Choose the exact ward or locality to view its opportunity profile.' : 'No matching location was found in the active location directory.');
    } catch(error) {setMessage(error instanceof Error?error.message:'Location search failed.');}
    finally {setBusy(false);}
  }

  async function loadLocation(location:LocationSuggestion) {
    setSelected(location);setQuery(location.name);setShowSuggestions(false);setBusy(true);setMessage('Loading household, shop and agent data…');setSummary(null);
    try {
      const response=await fetch('/api/marketplace/opportunities?locationId='+encodeURIComponent(location.location_id));
      const data=await response.json();
      if(!response.ok)throw new Error(data.error||'Could not load this location.');
      setSummary(data);setMessage('');
    } catch(error) {setMessage(error instanceof Error?error.message:'Could not load this location.');}
    finally {setBusy(false);}
  }

  const path = selected ? [selected.name,selected.city,selected.town,selected.village,selected.district,selected.state]
    .filter((value,index,array)=>value && array.indexOf(value)===index).join(' · ') : '';

  return <main style={{maxWidth:1080,margin:'0 auto',padding:'32px 18px 72px',color:'#172033'}}>
    <header style={{marginBottom:22}}>
      <Link href="/" style={{color:'#176b4d',textDecoration:'none',fontWeight:700}}>← DigiNanba home</Link>
      <div style={{display:'flex',gap:12,alignItems:'center',marginTop:18,flexWrap:'wrap'}}>
        <div style={{fontSize:34}}>📍</div>
        <div>
          <h1 style={{fontSize:30,letterSpacing:'-.7px',margin:'0 0 5px'}}>My Local Market &amp; Opportunities</h1>
          <p style={{...muted,margin:0}}>Explore local household demand, registered businesses, service-agent coverage and unmet customer needs.</p>
        </div>
      </div>
    </header>

    <section style={{...panel,background:'#f8fafc'}}>
      <form onSubmit={searchLocations} style={{display:'flex',gap:10,flexWrap:'wrap'}}>
        <input value={query} onChange={event=>{setQuery(event.target.value);setShowSuggestions(false);}} placeholder="Search a ward, locality, town or village — e.g. T. Nagar, Chennai" aria-label="Search a location" style={{flex:'1 1 320px',minWidth:0,padding:'13px 14px',border:'1px solid #d0d5dd',borderRadius:10,fontSize:15}}/>
        <button disabled={busy} type="submit" style={{border:0,borderRadius:10,padding:'12px 20px',background:'#176b4d',color:'#fff',fontWeight:750,cursor:'pointer'}}>{busy?'Please wait…':'Find opportunities'}</button>
      </form>
      {showSuggestions && suggestions.length>0 ? <div style={{display:'grid',gap:7,marginTop:12}}>
        {suggestions.map(item=><button key={item.location_id} type="button" onClick={()=>loadLocation(item)} style={{textAlign:'left',border:'1px solid #e4e7ec',borderRadius:10,padding:12,background:'#fff',cursor:'pointer'}}>
          <strong>{item.name}</strong><span style={{...muted,fontSize:12,display:'block',marginTop:3}}>{[titleCase(item.location_type),item.city,item.town,item.village,item.district,item.state].filter(Boolean).join(' · ')}</span>
        </button>)}
      </div>:null}
      {message?<p role="status" style={{fontSize:13,margin:'10px 0 0',color:busy?'#667085':'#475467'}}>{message}</p>:null}
    </section>

    {summary ? <section style={{marginTop:18,display:'grid',gap:16}}>
      <div style={panel}>
        <div style={{display:'flex',justifyContent:'space-between',gap:12,alignItems:'start',flexWrap:'wrap'}}>
          <div><span style={{fontSize:12,fontWeight:800,color:'#176b4d',textTransform:'uppercase'}}>{titleCase(summary.location.location_type)}</span><h2 style={{fontSize:24,margin:'5px 0'}}>{summary.location.name}</h2><p style={{...muted,margin:0,fontSize:13}}>{path}</p></div>
          <span style={{fontSize:12,padding:'6px 9px',borderRadius:99,background:'#f2f4f7',color:'#475467'}}>Local opportunity profile</span>
        </div>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:10,marginTop:18}}>
          <Metric label="Households" value={number(summary.householdBaseline?.households)} />
          <Metric label="Population" value={number(summary.householdBaseline?.population)} />
          <Metric label="Registered shops" value={number(summary.businessCategories.reduce((sum,item)=>sum+item.registeredCount,0))} />
          <Metric label="Demand-gap signals · 30 days" value={number(summary.demandSignals30d)} />
        </div>
        {summary.householdBaseline ? <p style={{...muted,fontSize:12,margin:'12px 0 0'}}>Baseline: {summary.householdBaseline.source} · {summary.householdBaseline.year} · {titleCase(summary.householdBaseline.qualityStatus)}. Counts are tied to this source and year.</p> :
          <p style={{margin:'12px 0 0',fontSize:13,color:'#9a6700'}}>No household baseline is linked to this location yet. Agent vacancy calculations are withheld until a household count is available.</p>}
      </div>

      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(270px,1fr))',gap:14}}>
        <div style={panel}>
          <h3 style={{margin:'0 0 12px',fontSize:18}}>🧰 Service-agent opportunities</h3>
          <div style={{display:'grid',gridTemplateColumns:'repeat(3,1fr)',gap:8}}>
            <Metric label="Verified agents" value={number(summary.serviceAgents.registered)} compact/>
            <Metric label="Planning target" value={number(summary.serviceAgents.target)} compact/>
            <Metric label="Indicative openings" value={number(summary.serviceAgents.remaining)} compact accent/>
          </div>
          <p style={{...muted,fontSize:12,margin:'12px 0 0'}}>{summary.serviceAgents.householdsPerAgent ? `Planning assumption: 1 service agent per ${number(summary.serviceAgents.householdsPerAgent)} households.` : 'No service-agent benchmark is configured.'} {summary.serviceAgents.provisional?'This is a provisional, configurable planning assumption—not a guarantee of jobs or earnings.':''}</p>
          <Link href="/services" style={{display:'inline-block',marginTop:12,color:'#176b4d',fontWeight:750}}>Explore local services →</Link>
        </div>
        <div style={panel}>
          <h3 style={{margin:'0 0 12px',fontSize:18}}>🛵 Delivery-agent coverage</h3>
          <div style={{display:'grid',gridTemplateColumns:'repeat(2,1fr)',gap:8}}>
            <Metric label="Verified active agents" value={number(summary.deliveryAgents.registered)} compact/>
            <Metric label="Target / openings" value="Not set" compact/>
          </div>
          <p style={{...muted,fontSize:12,margin:'12px 0 0'}}>Delivery targets should be based on actual delivery volume, merchant coverage and travel time—not household count alone.</p>
          <Link href="/account/delivery" style={{display:'inline-block',marginTop:12,color:'#176b4d',fontWeight:750}}>Delivery partner registration →</Link>
        </div>
      </div>

      <div style={panel}>
        <h3 style={{margin:'0 0 4px',fontSize:18}}>🏪 Local business competition</h3>
        <p style={{...muted,fontSize:13,margin:'0 0 14px'}}>Published shops explicitly linked to this ward/locality. Only recorded links are counted; unlinked legacy shops are not guessed into a ward.</p>
        {summary.businessCategories.length ? <div style={{overflowX:'auto'}}>
          <table style={{width:'100%',borderCollapse:'collapse',fontSize:14}}>
            <thead><tr style={{textAlign:'left',color:'#667085',borderBottom:'1px solid #e4e7ec'}}><th style={{padding:'10px 6px'}}>Business category</th><th style={{padding:'10px 6px'}}>Registered shops</th><th style={{padding:'10px 6px'}}>Demand-gap signals · 30d</th></tr></thead>
            <tbody>{summary.businessCategories.map(item=><tr key={item.categoryCode} style={{borderBottom:'1px solid #f0f2f5'}}><td style={{padding:'11px 6px',fontWeight:650}}>{item.categoryLabel}</td><td style={{padding:'11px 6px'}}>{number(item.registeredCount)}</td><td style={{padding:'11px 6px'}}>{number(item.demandSignals30d)}</td></tr>)}</tbody>
          </table>
        </div>:<p style={{...muted,fontSize:13}}>No published shops have been linked to this exact location yet. This does not prove that the area has no shops.</p>}
        <p style={{...muted,fontSize:12,margin:'12px 0 0'}}>Business-category targets will be introduced only after local shop counts and customer demand signals are reliable. DigiNanba will not invent shop vacancies.</p>
        <Link href="/join/shop" style={{display:'inline-block',marginTop:12,color:'#176b4d',fontWeight:750}}>Register a shop →</Link>
      </div>

      <div style={{...panel,background:'#f8fafc'}}>
        <h3 style={{margin:'0 0 7px',fontSize:17}}>How to read this opportunity profile</h3>
        <ul style={{...muted,fontSize:13,lineHeight:1.7,paddingLeft:20,margin:'8px 0'}}>
          <li>Household and population figures always show their source and reference year.</li>
          <li>Service-agent openings are calculated from the enabled planning ratio and verified registered providers.</li>
          <li>Shop competition is based on businesses linked to the selected ward/locality and published on DigiNanba.</li>
          <li>Demand-gap signals are aggregated searches or requests, not guaranteed sales.</li>
        </ul>
      </div>
    </section>:null}

    <footer style={{...muted,fontSize:12,marginTop:20}}>DigiNanba · Local opportunities are estimates for planning. They do not promise work, customers, income or business success.</footer>
  </main>;
}

function Metric({label,value,compact=false,accent=false}:{label:string;value:string;compact?:boolean;accent?:boolean}) {
  return <div style={{padding:compact?'10px 8px':'14px',borderRadius:11,background:accent?'#ecfdf3':'#f8fafc',border:'1px solid '+(accent?'#abefc6':'#eaecf0'),minWidth:0}}>
    <div style={{fontSize:compact?19:25,fontWeight:800,color:accent?'#067647':'#172033',overflowWrap:'anywhere'}}>{value}</div>
    <div style={{fontSize:compact?11:12,color:'#667085',marginTop:4}}>{label}</div>
  </div>;
}
