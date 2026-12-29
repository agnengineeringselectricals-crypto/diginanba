import { NextResponse } from 'next/server';
import { auth } from '@/lib/auth';
import { db } from '@/lib/db';

export const runtime = 'nodejs';

const allowedTypes = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

export async function POST(request: Request) {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return NextResponse.json({ error: 'Please sign in to upload your resume.' }, { status: 401 });

  const form = await request.formData().catch(() => null);
  const fullName = String(form?.get('fullName') || '').trim().slice(0, 160);
  const headline = String(form?.get('headline') || '').trim().slice(0, 180);
  const city = String(form?.get('city') || '').trim().slice(0, 120);
  const category = String(form?.get('category') || '').trim().slice(0, 120);
  const file = form?.get('resume');

  if (!fullName) return NextResponse.json({ error: 'Enter your full name.' }, { status: 400 });
  if (!(file instanceof File)) return NextResponse.json({ error: 'Choose a PDF or DOCX resume.' }, { status: 400 });
  if (!allowedTypes.has(file.type)) return NextResponse.json({ error: 'Only PDF and DOCX resumes are supported.' }, { status: 415 });
  if (file.size < 1 || file.size > 5 * 1024 * 1024) return NextResponse.json({ error: 'Resume must be 5 MB or smaller.' }, { status: 413 });

  const bytes = Buffer.from(await file.arrayBuffer());
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const profile = await client.query(`
      INSERT INTO candidate_profiles(user_id,full_name,headline,preferred_roles,city,country_code,profile_status,profile_visibility)
      VALUES($1,$2,$3,CASE WHEN $4='' THEN '{}'::text[] ELSE ARRAY[$4] END,$5,'IN','active','private')
      ON CONFLICT(user_id) DO UPDATE SET full_name=EXCLUDED.full_name,
        headline=COALESCE(NULLIF(EXCLUDED.headline,''),candidate_profiles.headline),
        preferred_roles=CASE WHEN $4='' THEN candidate_profiles.preferred_roles ELSE ARRAY[$4] END,
        city=COALESCE(NULLIF(EXCLUDED.city,''),candidate_profiles.city),
        profile_status='active',updated_at=now()
      RETURNING id
    `, [userId, fullName, headline, category, city]);
    const profileId = profile.rows[0].id;
    const documentId = crypto.randomUUID();
    const objectKey = 'candidate-resumes/' + userId + '/' + documentId;
    await client.query(`
      INSERT INTO candidate_resume_documents(candidate_profile_id,original_file_name,content_type,size_bytes,content_bytes)
      VALUES($1,$2,$3,$4,$5)
      ON CONFLICT(candidate_profile_id) DO UPDATE SET original_file_name=EXCLUDED.original_file_name,
        content_type=EXCLUDED.content_type,size_bytes=EXCLUDED.size_bytes,content_bytes=EXCLUDED.content_bytes,uploaded_at=now()
    `, [profileId, file.name.slice(0,255), file.type, file.size, bytes]);
    await client.query('UPDATE candidate_profiles SET resume_object_key=$2,updated_at=now() WHERE id=$1',[profileId,objectKey]);
    await client.query('COMMIT');
    return NextResponse.json({ message: 'Your resume has been saved to your private DigiNanba candidate profile.', profileId }, { status: 201 });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Candidate resume upload failed', error);
    return NextResponse.json({ error: 'Resume upload failed. Please try again.' }, { status: 503 });
  } finally {
    client.release();
  }
}
