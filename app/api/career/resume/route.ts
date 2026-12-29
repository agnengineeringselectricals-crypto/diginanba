import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';
export const runtime='nodejs';
const allowedTypes=new Set(['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','image/jpeg','image/png']);
const maxFileSize=5*1024*1024;
function parseJson(value:FormDataEntryValue|null){if(typeof value!=='string')return null;try{return JSON.parse(value)}catch{return null}}
export async function POST(request:Request){
 const session=await auth();const userId=session?.user?.id;
 if(!userId)return NextResponse.json({error:'Please sign in to register your candidate profile.'},{status:401});
 const form=await request.formData().catch(()=>null);if(!form)return NextResponse.json({error:'Invalid registration form.'},{status:400});
 const p=parseJson(form.get('profile'));
 if(!p||typeof p!=='object')return NextResponse.json({error:'Candidate details are missing.'},{status:400});
 const fullName=String(p.fullName||'').trim().slice(0,160),dateOfBirth=String(p.dateOfBirth||''),nativePlace=String(p.nativePlace||'').trim().slice(0,160),broughtUpPlace=String(p.broughtUpPlace||'').trim().slice(0,160),preferredRole=String(p.preferredRole||'').trim().slice(0,120);
 const status=p.fresherStatus==='experienced'?'experienced':'fresher';
 const education=Array.isArray(p.educationDetails)?p.educationDetails.slice(0,20):[],work=Array.isArray(p.workHistory)?p.workHistory.slice(0,30):[];
 const uploads:{file:File;type:string}[]=[];
 for(const type of ['resume','salary_slip','education_certificate','experience_certificate'])for(const entry of form.getAll(type))if(entry instanceof File&&entry.size>0)uploads.push({file:entry,type});
 if(!fullName||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(dateOfBirth)||!nativePlace||!broughtUpPlace||!preferredRole)return NextResponse.json({error:'Complete the required personal details and preferred job role.'},{status:400});
 if(!education.length||education.some((x:any)=>!x||!String(x.institution||'').trim()||!String(x.place||'').trim()||!String(x.toYear||'').trim()||!String(x.score||'').trim()))return NextResponse.json({error:'Complete each education entry with institution, place, completion year and marks/CGPA.'},{status:400});
 if(status==='experienced'&&(!Number(p.experienceYears)||!work.length))return NextResponse.json({error:'Enter experience duration and at least one employment record, or select Fresher.'},{status:400});
 if(!uploads.some(x=>x.type==='resume'))return NextResponse.json({error:'Upload your resume.'},{status:400});
 if(status==='experienced'&&uploads.filter(x=>x.type==='salary_slip').length!==3)return NextResponse.json({error:'Upload the last three months’ salary slips or certificates.'},{status:400});
 if(uploads.length>20||uploads.some(x=>!allowedTypes.has(x.file.type)||x.file.size<1||x.file.size>maxFileSize))return NextResponse.json({error:'Each document must be PDF, DOC, DOCX, JPG or PNG up to 5 MB; maximum 20 files.'},{status:413});
 const client=await db.connect();
 try{
  await client.query('BEGIN');
  const result=await client.query(`INSERT INTO candidate_profiles(user_id,full_name,headline,experience_years,preferred_roles,city,profile_status,profile_visibility,date_of_birth,gender,native_place,brought_up_place,address_line,fresher_status,current_employer,current_designation,current_salary,education_details,work_history,skills,expected_salary_min,preferred_locations,job_preferences,profile_completion_status)
   VALUES($1,$2,$3,$4,ARRAY[$5],$6,'active','private',$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb,$17::jsonb,$18,$19,$20::jsonb,$21::jsonb,'submitted')
   ON CONFLICT(user_id) DO UPDATE SET full_name=EXCLUDED.full_name,headline=EXCLUDED.headline,experience_years=EXCLUDED.experience_years,preferred_roles=EXCLUDED.preferred_roles,city=EXCLUDED.city,date_of_birth=EXCLUDED.date_of_birth,gender=EXCLUDED.gender,native_place=EXCLUDED.native_place,brought_up_place=EXCLUDED.brought_up_place,address_line=EXCLUDED.address_line,fresher_status=EXCLUDED.fresher_status,current_employer=EXCLUDED.current_employer,current_designation=EXCLUDED.current_designation,current_salary=EXCLUDED.current_salary,education_details=EXCLUDED.education_details,work_history=EXCLUDED.work_history,skills=EXCLUDED.skills,expected_salary_min=EXCLUDED.expected_salary_min,preferred_locations=EXCLUDED.preferred_locations,job_preferences=EXCLUDED.job_preferences,profile_completion_status='submitted',profile_status='active',profile_visibility='private',updated_at=now() RETURNING id`,
   [userId,fullName,String(p.headline||'').slice(0,180),status==='fresher'?0:Number(p.experienceYears),preferredRole,String(p.city||'').slice(0,120)||null,dateOfBirth,p.gender||null,nativePlace,broughtUpPlace,String(p.addressLine||'').slice(0,300)||null,status,String(p.currentEmployer||'').slice(0,180)||null,String(p.currentDesignation||'').slice(0,180)||null,p.currentSalary||null,JSON.stringify(education),JSON.stringify(status==='fresher'?[]:work),(Array.isArray(p.skills)?p.skills:[]).map((x:unknown)=>String(x).slice(0,80)).slice(0,50),p.expectedSalary||null,JSON.stringify(Array.isArray(p.preferredLocations)?p.preferredLocations:[]),JSON.stringify({preferredRole})]);
  const id=result.rows[0].id;
  for(const item of uploads)await client.query('INSERT INTO candidate_profile_documents(candidate_profile_id,document_type,original_file_name,content_type,size_bytes,content_bytes) VALUES($1,$2,$3,$4,$5,$6)',[id,item.type,item.file.name.slice(0,255),item.file.type,item.file.size,Buffer.from(await item.file.arrayBuffer())]);
  await client.query('UPDATE candidate_profiles SET resume_object_key=$2 WHERE id=$1',[id,'candidate-profile-documents/'+id+'/'+crypto.randomUUID()]);
  await client.query("INSERT INTO candidate_profile_consent_events(candidate_profile_id,consent_type,enabled,policy_version) VALUES($1,'searchable_profile',false,'2026-12-29')",[id]);
  await client.query('COMMIT');
  return NextResponse.json({message:'Your candidate profile and documents have been submitted privately to DigiNanba. Your profile is not visible to employers until you choose to make it searchable.',profileId:id},{status:201});
 }catch(error){await client.query('ROLLBACK').catch(()=>{});console.error('Candidate registration failed',error);return NextResponse.json({error:'Candidate registration could not be saved. Please try again.'},{status:503});}
 finally{client.release();}
}
