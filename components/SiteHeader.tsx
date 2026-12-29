'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { signOut, useSession } from 'next-auth/react';
import type { Market } from '@/lib/market';

const flags: Record<string,string> = {US:'🇺🇸',GB:'🇬🇧',IN:'🇮🇳'};
const names: Record<string,string> = {en:'English',hi:'हिन्दी',ta:'தமிழ்',te:'తెలుగు',bn:'বাংলা',mr:'मराठी',gu:'ગુજરાતી',kn:'ಕನ್ನಡ',ml:'മലയാളം',pa:'ਪੰਜਾਬੀ',ur:'اردو',fr:'Français',de:'Deutsch',es:'Español',zh:'中文',ja:'日本語',pt:'Português',ar:'العربية'};
const countries: {market:Market;code:string;flag:string;label:string}[] = [{market:'US',code:'US',flag:'🇺🇸',label:'United States'},{market:'UK',code:'GB',flag:'🇬🇧',label:'United Kingdom'},{market:'IN',code:'IN',flag:'🇮🇳',label:'India'}];

export default function SiteHeader(){
 const {data:session}=useSession();
 const [accountOpen,setAccountOpen]=useState(false),[languageOpen,setLanguageOpen]=useState(false);
 const [market,setMarket]=useState<Market>('US'),[country,setCountry]=useState('US'),[flag,setFlag]=useState('🇺🇸');
 const [language,setLanguage]=useState('EN'),[languageName,setLanguageName]=useState('English'),[cartCount,setCartCount]=useState(0);
 useEffect(()=>{
  const saved=localStorage.getItem('diginanba-market'); const m:Market=saved==='IN'||saved==='UK'?saved:'US'; const c=m==='UK'?'GB':m;
  setMarket(m);setCountry(c);setFlag(flags[c]||'🇺🇸');
  const lang=(navigator.language||'en-US').toLowerCase().split('-')[0]||'en';setLanguage(lang.toUpperCase().slice(0,2));setLanguageName(names[lang]||'English');
  const refresh=()=>{try{const cart=JSON.parse(localStorage.getItem('diginanba-cart')||'[]');setCartCount(Array.isArray(cart)?cart.reduce((n,x)=>n+Math.min(10,Math.max(1,Number(x.quantity)||1)),0):0)}catch{setCartCount(0)}};
  refresh();window.addEventListener('diginanba-cart-updated',refresh);return()=>window.removeEventListener('diginanba-cart-updated',refresh);
 },[]);
 const languages=country==='IN'?[['EN','English'],['HI','हिन्दी'],['TA','தமிழ்'],['TE','తెలుగు'],['BN','বাংলা'],['MR','मराठी'],['GU','ગુજરાતી'],['KN','ಕನ್ನಡ'],['ML','മലയാളം'],['PA','ਪੰਜਾਬੀ'],['UR','اردو']]:country==='SG'?[['EN','English'],['ZH','中文'],['MS','Bahasa Melayu'],['TA','தமிழ்']]:country==='AE'?[['AR','العربية'],['EN','English']]:country==='CA'?[['EN','English'],['FR','Français']]:[[language,languageName]];
 function choose(c:typeof countries[number]){setMarket(c.market);setCountry(c.code);setFlag(c.flag);localStorage.setItem('diginanba-market',c.market);document.cookie=`diginanba-market=${c.market}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`;window.dispatchEvent(new CustomEvent('diginanba-market-changed',{detail:c.market}));setLanguageOpen(false)}
 return <header className="ref-header"><div className="ref-container ref-nav">
  <Link href="/" className="ref-logo" aria-label="DigiNanba home"><img src="/diginanba-logo.svg" alt="DigiNanba — Global Digital Marketplace" className="ref-logo-image" width="168" height="36"/></Link>
  <div className="ref-actions"><div className="ref-account-wrap" style={{position:'relative'}}>
   <button type="button" className="ref-account-button" onClick={()=>setAccountOpen(v=>!v)} aria-expanded={accountOpen} aria-haspopup="menu" aria-label="My Account — log in or create an account" style={{display:'inline-flex',alignItems:'center',gap:8,border:'1px solid #d8deea',borderRadius:999,background:'#fff',color:'#172033',padding:'6px 12px 6px 7px',font:'inherit',fontWeight:600,cursor:'pointer',whiteSpace:'nowrap'}}>
    <span aria-hidden="true" style={{width:30,height:30,borderRadius:'50%',display:'inline-flex',alignItems:'center',justifyContent:'center',background:'#eaf0ff',color:'#344c9a',flex:'0 0 30px'}}><svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="3.2"/><path d="M5.5 20c.4-3.5 2.8-5.5 6.5-5.5s6.1 2 6.5 5.5"/></svg></span>
    <span>{session?(session.user?.name||session.user?.email||'My Account'):'My Account'}</span><span aria-hidden="true" style={{fontSize:11}}>▾</span>
   </button>
   {accountOpen&&<div role="menu" aria-label="My Account options" style={{position:'absolute',top:'calc(100% + 8px)',right:0,zIndex:1100,width:210,padding:8,background:'#fff',border:'1px solid #e0e5ee',borderRadius:12,boxShadow:'0 14px 32px rgba(20,30,60,.18)'}}>
    {session?<><div style={{padding:'9px 12px 10px',color:'#667085',fontSize:12,borderBottom:'1px solid #edf0f4',marginBottom:5}}>Signed in as <strong style={{display:'block',marginTop:3,color:'#172033',fontSize:14,overflowWrap:'anywhere'}}>{session.user?.name||session.user?.email||'DigiNanba user'}</strong></div><Link role="menuitem" href="/account" onClick={()=>setAccountOpen(false)} style={{display:'block',padding:'11px 12px',borderRadius:8,color:'#172033',fontWeight:600}}>My account</Link><button role="menuitem" type="button" onClick={()=>signOut({callbackUrl:'/'})} style={{display:'block',width:'100%',textAlign:'left',padding:'11px 12px',border:0,borderRadius:8,background:'#fff',color:'#b42318',font:'inherit',fontWeight:700,cursor:'pointer'}}>Sign out</button></>:<><Link role="menuitem" href="/login" onClick={()=>setAccountOpen(false)} style={{display:'block',padding:'11px 12px',borderRadius:8,color:'#172033',fontWeight:600}}>Log in</Link><Link role="menuitem" href="/signup" onClick={()=>setAccountOpen(false)} style={{display:'block',padding:'11px 12px',borderRadius:8,color:'#172033',fontWeight:600}}>Create an account</Link></>}
   </div>}
  </div>
  <Link className="ref-cart" href="/cart" aria-label={`Cart, ${cartCount} items`}><svg className="ref-cart-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2l2.2 11.2a2 2 0 0 0 2 1.6h7.9a2 2 0 0 0 1.9-1.4L21 8H7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/><circle cx="10" cy="20" r="1.3"/><circle cx="18" cy="20" r="1.3"/></svg><span className="ref-count">{cartCount}</span></Link>
  <div className="ref-language-wrap"><button className="ref-language" onClick={()=>setLanguageOpen(v=>!v)} aria-expanded={languageOpen} aria-label={`Country and language: ${country}, ${languageName}`} title={`Country: ${country} · Language: ${languageName}`}><span className="ref-language-flag">{flag}</span><span>{language}</span><span className="ref-language-chevron">▾</span></button>
   {languageOpen&&<div className="ref-language-menu" role="menu" aria-label="Country and language settings"><strong className="ref-language-menu-heading">Store country</strong>{countries.map(c=><button key={c.market} role="menuitem" className={market===c.market?'active':''} onClick={()=>choose(c)}>{c.flag} {c.label}</button>)}<strong className="ref-language-menu-heading">Language preference</strong>{languages.map(([code,label])=><button key={code} role="menuitem" className={code===language?'active':''} onClick={()=>{setLanguage(code);setLanguageName(label);localStorage.setItem('diginanba-language',code);setLanguageOpen(false)}}>{code} · {label}</button>)}</div>}
  </div></div></div></header>;
}
