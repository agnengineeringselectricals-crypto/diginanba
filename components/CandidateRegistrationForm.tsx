'use client';

import { useState } from 'react';

const input: React.CSSProperties = { width:'100%',minWidth:0,padding:'11px 12px',border:'1px solid #d0d5dd',borderRadius:10,background:'#fff',color:'#172033',font:'inherit' };
const section: React.CSSProperties = { border:'1px solid #e4e7ec',borderRadius:14,padding:16,display:'grid',gap:10 };
type Education = { level:string; course:string; institution:string; place:string; fromYear:string; toYear:string; score:string; scoreType:'percentage'|'cgpa' };
type Work = { employer:string; designation:string; place:string; from:string; to:string; responsibilities:string };
type Upload = { file:File; type:'resume'|'salary_slip'|'education_certificate'|'experience_certificate' };
export default function CandidateRegistrationForm({categories,city,onMessage,onClose}:{categories:string[];city:string;onMessage:(s:string)=>void;onClose:()=>void}) {
 const [busy,setBusy]=useState(false);
 const [name,setName]=useState(''); const [headline,setHeadline]=useState(''); const [dob,setDob]=useState(''); const [gender,setGender]=useState('');
 const [nativePlace,setNativePlace]=useState(''); const [broughtUp,setBroughtUp]=useState(''); const [address,setAddress]=useState('');
 const [status,setStatus]=useState<'fresher'|'experienced'>('fresher'); const [years,setYears]=useState('');
 const [employer,setEmployer]=useState(''); const [designation,setDesignation]=useState(''); const [salary,setSalary]=useState('');
 const [role,setRole]=useState(''); const [expected,setExpected]=useState(''); const [locations,setLocations]=useState(city);
 const [education,setEducation]=useState<Education[]>([{level:'School',course:'',institution:'',place:'',fromYear:'',toYear:'',score:'',scoreType:'percentage'}]);
 const [work,setWork]=useState<Work[]>([]);
 const [uploads,setUploads]=useState<Upload[]>([]);
 const [skills,setSkills]=useState('');
 const addEducation=()=>setEducation(v=>[...v,{level:'College / University',course:'',institution:'',place:'',fromYear:'',toYear:'',score:'',scoreType:'percentage'}]);
 const addWork=()=>setWork(v=>[...v,{employer:'',designation:'',place:'',from:'',to:'',responsibilities:''}]);
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(!name.trim()||!dob||!nativePlace.trim()||!broughtUp.trim()||!role){onMessage('Complete the required personal details and preferred job role.');return;}
  if(!education.length||education.some(x=>!x.level||!x.institution.trim()||!x.place.trim()||!x.toYear||!x.score.trim())){onMessage('Complete each education entry, including institution, place, year and marks/CGPA.');return;}
  if(status==='experienced'&&(!years||!work.length)){onMessage('Add your total experience and at least one employment record, or select Fresher.');return;}
  if(!uploads.some(x=>x.type==='resume')){onMessage('Please upload your resume.');return;}
  if(status==='experienced'&&uploads.filter(x=>x.type==='salary_slip').length!==3){onMessage('Experienced candidates should upload the last three months’ salary slips.');return;}
  setBusy(true);onMessage('');
  try{
   const fd=new FormData();
   const data={fullName:name,headline,dateOfBirth:dob,gender,nativePlace,broughtUpPlace:broughtUp,addressLine:address,city:locations,fresherStatus:status,experienceYears:status==='fresher'?0:Number(years||0),currentEmployer:employer,currentDesignation:designation,currentSalary:salary?Number(salary):null,preferredRole:role,expectedSalary:expected?Number(expected):null,preferredLocations:locations.split(',').map(x=>x.trim()).filter(Boolean),educationDetails:education,workHistory:status==='fresher'?[]:work,skills:skills.split(',').map(x=>x.trim()).filter(Boolean)};
   fd.set('profile',JSON.stringify(data));
   uploads.forEach(x=>fd.append(x.type,x.file));
   const r=await fetch('/api/career/resume',{method:'POST',body:fd}); const j=await r.json();
   if(!r.ok)throw new Error(j.error||'Candidate registration failed.');
   onMessage(j.message||'Candidate profile submitted.');onClose();
  }catch(err){onMessage(err instanceof Error?err.message:'Could not submit your profile.');}
  finally{setBusy(false);}
 }
 return <form onSubmit={submit} style={{display:'grid',gap:14,marginTop:14}}>
  <div style={{...section,background:'#f8fafc'}}><strong>Candidate registration</strong><span style={{fontSize:13,color:'#667085'}}>Complete your details once. Your contact information and uploaded documents remain private to DigiNanba.</span></div>
  <section style={section}><h3 style={{margin:0}}>1. Basic and personal details</h3>
   <input required style={input} placeholder="Full name as per records" value={name} onChange={e=>setName(e.target.value)}/>
   <input style={input} placeholder="Professional headline (optional)" value={headline} onChange={e=>setHeadline(e.target.value)}/>
   <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:8}}><label>Date of birth<input required type="date" style={input} value={dob} onChange={e=>setDob(e.target.value)}/></label><label>Gender (optional)<select style={input} value={gender} onChange={e=>setGender(e.target.value)}><option value="">Prefer not to say</option><option>Female</option><option>Male</option><option>Other</option></select></label></div>
   <input required style={input} placeholder="Native place (town / village / district)" value={nativePlace} onChange={e=>setNativePlace(e.target.value)}/>
   <input required style={input} placeholder="Place where you were brought up" value={broughtUp} onChange={e=>setBroughtUp(e.target.value)}/>
   <input style={input} placeholder="Current address (optional)" value={address} onChange={e=>setAddress(e.target.value)}/>
   <input style={input} placeholder="Current / preferred work location(s), comma separated" value={locations} onChange={e=>setLocations(e.target.value)}/>
  </section>
  <section style={section}><h3 style={{margin:0}}>2. Career status</h3>
   <label style={{display:'flex',gap:8,alignItems:'center'}}><input type="radio" checked={status==='fresher'} onChange={()=>setStatus('fresher')}/> Fresher / no previous employment</label>
   <label style={{display:'flex',gap:8,alignItems:'center'}}><input type="radio" checked={status==='experienced'} onChange={()=>setStatus('experienced')}/> Experienced candidate</label>
   {status==='experienced'&&<><input required type="number" min="0.1" step="0.1" style={input} placeholder="Total experience in years" value={years} onChange={e=>setYears(e.target.value)}/><input style={input} placeholder="Current / last employer" value={employer} onChange={e=>setEmployer(e.target.value)}/><input style={input} placeholder="Current / last designation" value={designation} onChange={e=>setDesignation(e.target.value)}/><input type="number" min="0" style={input} placeholder="Current / last monthly salary (INR)" value={salary} onChange={e=>setSalary(e.target.value)}/></>}
  </section>
  <section style={section}><h3 style={{margin:0}}>3. Complete education history</h3><p style={{margin:0,fontSize:13,color:'#667085'}}>Add school, higher secondary, diploma, college, university and other qualifications. Enter percentage or CGPA as awarded.</p>
   {education.map((x,i)=><div key={i} style={{border:'1px solid #eaecf0',borderRadius:10,padding:10,display:'grid',gap:8}}>
    <strong>Education {i+1}</strong><select style={input} value={x.level} onChange={e=>setEducation(v=>v.map((a,k)=>k===i?{...a,level:e.target.value}:a))}><option>School</option><option>Higher Secondary</option><option>ITI</option><option>Diploma</option><option>Undergraduate</option><option>Postgraduate</option><option>Doctorate</option><option>Professional certification</option><option>Other</option></select>
    <input style={input} placeholder="Course / group / specialisation" value={x.course} onChange={e=>setEducation(v=>v.map((a,k)=>k===i?{...a,course:e.target.value}:a))}/>
    <input required style={input} placeholder="School / college / university name" value={x.institution} onChange={e=>setEducation(v=>v.map((a,k)=>k===i?{...a,institution:e.target.value}:a))}/>
    <input required style={input} placeholder="Place / city / district" value={x.place} onChange={e=>setEducation(v=>v.map((a,k)=>k===i?{...a,place:e.target.value}:a))}/>
    <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(110px,1fr))',gap:8}}><input style={input} placeholder="From year" value={x.fromYear} onChange={e=>setEducation(v=>v.map((a,k)=>k===i?{...a,fromYear:e.target.value}:a))}/><input required style={input} placeholder="Completion year" value={x.toYear} onChange={e=>setEducation(v=>v.map((a,k)=>k===i?{...a,toYear:e.target.value}:a))}/><select style={input} value={x.scoreType} onChange={e=>setEducation(v=>v.map((a,k)=>k===i?{...a,scoreType:e.target.value as Education['scoreType']}:a))}><option value="percentage">Percentage</option><option value="cgpa">CGPA</option></select><input required style={input} placeholder="Marks / CGPA" value={x.score} onChange={e=>setEducation(v=>v.map((a,k)=>k===i?{...a,score:e.target.value}:a))}/></div>
    {education.length>1&&<button type="button" onClick={()=>setEducation(v=>v.filter((_,k)=>k!==i))} style={{justifySelf:'start'}}>Remove education</button>}
   </div>)}
   <button type="button" onClick={addEducation}>+ Add another education</button>
  </section>
  {status==='experienced'&&<section style={section}><h3 style={{margin:0}}>4. Employment history</h3>
   {work.map((x,i)=><div key={i} style={{border:'1px solid #eaecf0',borderRadius:10,padding:10,display:'grid',gap:8}}><strong>Employment {i+1}</strong><input required style={input} placeholder="Company / employer name" value={x.employer} onChange={e=>setWork(v=>v.map((a,k)=>k===i?{...a,employer:e.target.value}:a))}/><input required style={input} placeholder="Designation / job title" value={x.designation} onChange={e=>setWork(v=>v.map((a,k)=>k===i?{...a,designation:e.target.value}:a))}/><input style={input} placeholder="Work location" value={x.place} onChange={e=>setWork(v=>v.map((a,k)=>k===i?{...a,place:e.target.value}:a))}/><div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8}}><input required style={input} type="month" value={x.from} onChange={e=>setWork(v=>v.map((a,k)=>k===i?{...a,from:e.target.value}:a))}/><input style={input} type="month" value={x.to} onChange={e=>setWork(v=>v.map((a,k)=>k===i?{...a,to:e.target.value}:a))} placeholder="To (blank if current)"/></div><textarea style={input} placeholder="Responsibilities / achievements (optional)" value={x.responsibilities} onChange={e=>setWork(v=>v.map((a,k)=>k===i?{...a,responsibilities:e.target.value}:a))}/>{work.length>1&&<button type="button" onClick={()=>setWork(v=>v.filter((_,k)=>k!==i))}>Remove employment</button>}</div>)}
   <button type="button" onClick={addWork}>+ Add employment record</button>
  </section>}
  <section style={section}><h3 style={{margin:0}}>5. Job preferences and skills</h3><select required style={input} value={role} onChange={e=>setRole(e.target.value)}><option value="">Select preferred job category</option>{categories.map(c=><option key={c}>{c}</option>)}</select><input type="number" min="0" style={input} placeholder="Expected monthly salary (INR, optional)" value={expected} onChange={e=>setExpected(e.target.value)}/><input style={input} placeholder="Skills / tools / languages (optional, comma separated)" value={skills} onChange={e=>setSkills(e.target.value)}/></section>
  <section style={section}><h3 style={{margin:0}}>6. Private document uploads</h3><p style={{margin:0,fontSize:13,color:'#667085'}}>PDF, DOC, DOCX, JPG or PNG; each file up to 5 MB. Salary slips are requested only for experienced candidates.</p>
   <label>Resume (required)<input required type="file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" style={input} onChange={e=>{const f=e.target.files?.[0];if(f)setUploads(v=>[...v.filter(x=>x.type!=='resume'),{file:f,type:'resume'}]);}}/></label>
   {status==='experienced'&&[0,1,2].map(i=><label>Salary slip / certificate – month {i+1} (required)<input required type="file" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" style={input} onChange={e=>{const f=e.target.files?.[0];if(f)setUploads(v=>[...v.filter(x=>x.type!=='salary_slip'||v.filter(y=>y.type==='salary_slip').indexOf(x)!==i),{file:f,type:'salary_slip'}]);}}/></label>)}
   <label>Education certificates (optional, multiple)<input type="file" multiple accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" style={input} onChange={e=>setUploads(v=>[...v.filter(x=>x.type!=='education_certificate'),...Array.from(e.target.files||[]).map(file=>({file,type:'education_certificate' as const}))])}/></label>
   <label>Experience certificates (optional, multiple)<input type="file" multiple accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" style={input} onChange={e=>setUploads(v=>[...v.filter(x=>x.type!=='experience_certificate'),...Array.from(e.target.files||[]).map(file=>({file,type:'experience_certificate' as const}))])}/></label>
  </section>
  <p style={{fontSize:12,color:'#667085',margin:0}}>Your profile is private by default. DigiNanba will only show an anonymised professional profile to employers after you opt in. Your phone number, email and uploaded documents are not part of public candidate search.</p>
  <div style={{display:'flex',gap:10,flexWrap:'wrap'}}><button disabled={busy} type="submit" style={{border:0,borderRadius:999,padding:'12px 20px',background:'#263c91',color:'#fff',fontWeight:750,cursor:busy?'wait':'pointer'}}>{busy?'Submitting…':'Submit Candidate Profile'}</button><button type="button" onClick={onClose} style={{border:'1px solid #d0d5dd',borderRadius:999,padding:'12px 18px',background:'#fff'}}>Cancel</button></div>
 </form>;
}
