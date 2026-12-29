'use client';

import { useEffect, useState } from 'react';
import HomeLink from '@/components/HomeLink';

type Listing = { id: string; title: string; description?: string; category: string; priceAmount?: number | null; currency?: string | null; priceUnit?: string | null };
type ShopOrProvider = { id: string; business_name?: string; display_name?: string; title?: string; company_name?: string; description?: string; specialty?: string; provider_type?: string; city?: string; district?: string; region?: string; locality?: string; salary_min?: number; salary_max?: number; salary_currency?: string; employment_type?: string; listings?: Listing[] };
type Props = { kind: 'shops' | 'services' | 'professionals' | 'healthcare' | 'career'; title: string; intro: string; categories: string[]; initialQuery?: string; initialCity?: string };

const inputStyle: React.CSSProperties = { width: '100%', minWidth: 0, padding: '13px 14px', border: '1px solid #d0d5dd', borderRadius: 12, background: '#fff', color: '#172033', font: 'inherit' };
const chipStyle: React.CSSProperties = { border: '1px solid #d0d5dd', borderRadius: 999, padding: '9px 13px', background: '#fff', color: '#344054', cursor: 'pointer', font: 'inherit', fontSize: 13 };

export default function CustomerDiscoveryPage({ kind, title, intro, categories }: Props) {
  const [query, setQuery] = useState('');
  const [city, setCity] = useState('');
  const [category, setCategory] = useState('');
  const [items, setItems] = useState<ShopOrProvider[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState('');
  const [actionMessage, setActionMessage] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [addName, setAddName] = useState('');
  const [addType, setAddType] = useState('');
  const [addPhone, setAddPhone] = useState('');
  const [resumeName, setResumeName] = useState('');
  const [resumeHeadline, setResumeHeadline] = useState('');
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [resumeUploading, setResumeUploading] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    if (category) params.set('category', category);
    if (city.trim()) params.set('city', city.trim());
    let cancelled = false;
    setLoading(true);
    setError('');
    fetch('/api/marketplace/' + kind + '?' + params.toString())
      .then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Could not load listings.');
        if (!cancelled) setItems(kind === 'healthcare' ? (data.providers || []) : kind === 'career' ? (data.jobs || []) : (data.items || []));
      })
      .catch(err => { if (!cancelled) { setItems([]); setError(err instanceof Error ? err.message : 'Could not load listings.'); } })
      .finally(() => { if (!cancelled) { setLoading(false); setSearched(true); } });
    return () => { cancelled = true; };
  }, [kind, query, category, city]);

  function sendMissingListingInvite(channel: 'whatsapp' | 'sms') {
    const name = addName.trim();
    const phone = addPhone.replace(/[^0-9+]/g, '');
    if (!name || !addType || !phone || phone.replace(/\D/g, '').length < 7) {
      setActionMessage('Enter the name, select a category and provide a valid phone number.');
      return;
    }
    const digits = phone.replace(/\D/g, '');
    const message = `Hello! I am looking for ${name} (${addType}) on DigiNanba, but could not find it listed. Please join DigiNanba so customers can discover and contact you: https://www.diginanba.com/signup`;
    const encoded = encodeURIComponent(message);
    if (channel === 'whatsapp') window.open('https://wa.me/' + digits + '?text=' + encoded, '_blank', 'noopener,noreferrer');
    else window.location.href = 'sms:' + digits + '?body=' + encoded;
    setActionMessage(channel === 'whatsapp' ? 'WhatsApp opened with your invitation ready to send.' : 'Your messaging app is opening with the invitation ready to send.');
  }

  async function submitResume(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!resumeName.trim() || !resumeFile) {
      setActionMessage('Enter your name and choose your resume file.');
      return;
    }
    setResumeUploading(true);
    setActionMessage('');
    try {
      const form = new FormData();
      form.set('fullName', resumeName.trim());
      form.set('headline', resumeHeadline.trim());
      form.set('city', city.trim());
      form.set('category', category);
      form.set('resume', resumeFile);
      const response = await fetch('/api/career/resume', { method: 'POST', body: form });
      const data = await response.json();
      setActionMessage(response.ok ? data.message : (data.error || 'Resume upload failed.'));
      if (response.ok) {
        setShowAddForm(false);
        setResumeFile(null);
      }
    } catch {
      setActionMessage('Could not upload your resume. Please try again.');
    } finally {
      setResumeUploading(false);
    }
  }

  async function applyForJob(jobPostId: string) {
    setActionMessage('');
    try {
      const response = await fetch('/api/marketplace/actions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'job_application', jobPostId }) });
      const data = await response.json();
      setActionMessage(response.ok ? (data.message || 'Application submitted.') : (data.error || 'Please sign in to apply.'));
    } catch { setActionMessage('Could not submit the application. Please try again.'); }
  }

  return (
    <main style={{ maxWidth: 1440, width: '100%', margin: '0 auto', padding: '38px clamp(20px, 3vw, 40px) 76px', color: '#172033' }}>
      <HomeLink />
      <h1 style={{ margin: '0 0 12px', fontSize: 'clamp(32px,5vw,48px)', lineHeight: 1.08, letterSpacing: '-.04em' }}>{title}</h1>

      <section aria-label="Find nearby shops and services" style={{ marginTop: 26, padding: 'clamp(18px,3vw,28px)', border: '1px solid #e4e7ec', borderRadius: 20, background: 'linear-gradient(135deg,#f7f9ff,#fff 70%)', boxShadow: '0 8px 24px rgba(16,24,40,.05)' }}>
        <h2 style={{ margin: '0 0 16px', fontSize: 21 }}>What are you looking for?</h2>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,220px),1fr))', gap: 10 }}>
          <input aria-label="Search shops, products or services" style={inputStyle} value={query} onChange={e => setQuery(e.target.value)} placeholder={kind === 'shops' ? 'Search grocery, vegetables, medical shop…' : kind === 'services' ? 'Search electrician, plumber, repair…' : kind === 'professionals' ? 'Search engineer, accountant, architect…' : kind === 'healthcare' ? 'Search doctor, dentist, clinic…' : 'Search job title, skill or company…'} />
          <input aria-label="City or area" style={inputStyle} value={city} onChange={e => setCity(e.target.value)} placeholder="City or area (e.g. Trichy)" />
        </div>
        <div style={{ marginTop: 18 }}>
          <p style={{ margin: '0 0 10px', fontSize: 13, fontWeight: 800, color: '#475467' }}>Browse by need</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <button type="button" onClick={() => setCategory('')} style={{ ...chipStyle, background: category === '' ? '#263c91' : '#fff', borderColor: category === '' ? '#263c91' : '#d0d5dd', color: category === '' ? '#fff' : '#344054' }}>All</button>
            {categories.map(item => <button key={item} type="button" onClick={() => setCategory(category === item ? '' : item)} style={{ ...chipStyle, background: category === item ? '#263c91' : '#fff', borderColor: category === item ? '#263c91' : '#d0d5dd', color: category === item ? '#fff' : '#344054' }}>{item}</button>)}
          </div>
        </div>
      </section>

      {actionMessage ? <p role="status" style={{ marginTop: 14, color: '#344054' }}>{actionMessage}</p> : null}
      <section style={{ marginTop: 28 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <h2 style={{ margin: 0, fontSize: 22 }}>{category || (kind === 'shops' ? 'Shops around you' : kind === 'services' ? 'Services you may need' : kind === 'professionals' ? 'Professionals you can find' : kind === 'healthcare' ? 'Healthcare providers' : 'Job opportunities')}</h2>
          <span style={{ color: '#667085', fontSize: 13 }}>{loading ? 'Searching…' : items.length + ' results'}</span>
        </div>
        {error ? <p role="alert" style={{ color: '#b42318' }}>{error}</p> : null}
        {!loading && searched && items.length === 0 && (
          <div style={{ marginTop: 14, padding: 22, border: '1px dashed #cbd5e1', borderRadius: 16, background: '#f8fafc' }}>
            {kind === 'career' ? <>
              <strong>No matching jobs found? Add your resume so employers can discover your profile.</strong>
              <div style={{ marginTop: 12 }}>
                <button type="button" onClick={() => setShowAddForm(v => !v)} style={{ border: 0, borderRadius: 999, padding: '10px 17px', background: '#263c91', color: '#fff', fontWeight: 750, cursor: 'pointer' }}>{showAddForm ? 'Close' : 'Add Your Resume'}</button>
              </div>
              {showAddForm && <form onSubmit={submitResume} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,220px),1fr))', gap: 10, marginTop: 14 }}>
                <input aria-label="Your full name" required style={inputStyle} value={resumeName} onChange={e => setResumeName(e.target.value)} placeholder="Your full name" />
                <input aria-label="Professional headline" style={inputStyle} value={resumeHeadline} onChange={e => setResumeHeadline(e.target.value)} placeholder="Professional headline (optional)" />
                <select aria-label="Preferred job category" style={inputStyle} value={category} onChange={e => setCategory(e.target.value)}>
                  <option value="">Select preferred job category</option>
                  {categories.map(item => <option key={item} value={item}>{item}</option>)}
                </select>
                <input aria-label="Resume file PDF or DOCX" required type="file" accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document" style={{ ...inputStyle, padding: '9px 12px' }} onChange={e => setResumeFile(e.target.files?.[0] || null)} />
                <p style={{ gridColumn: '1 / -1', margin: 0, color: '#667085', fontSize: 12 }}>PDF or DOCX · Maximum 5 MB. Your resume is stored privately; employers cannot view it unless you later grant access.</p>
                <div><button type="submit" disabled={resumeUploading} style={{ border: 0, borderRadius: 999, padding: '11px 17px', background: '#263c91', color: '#fff', fontWeight: 750, cursor: resumeUploading ? 'wait' : 'pointer', opacity: resumeUploading ? .7 : 1 }}>{resumeUploading ? 'Uploading…' : 'Upload Resume'}</button></div>
              </form>}
            </> : <>
              <strong>{kind === 'services' ? 'Service not found? Help add the service provider.' : kind === 'professionals' ? 'Professional not found? Help add the professional.' : 'Healthcare provider not found? Help add the provider.'}</strong>
              <div style={{ marginTop: 12 }}>
                <button type="button" onClick={() => setShowAddForm(v => !v)} style={{ border: 0, borderRadius: 999, padding: '10px 17px', background: '#263c91', color: '#fff', fontWeight: 750, cursor: 'pointer' }}>{showAddForm ? 'Close' : kind === 'services' ? 'Add Service Personnel' : kind === 'professionals' ? 'Add Missing Professional' : 'Add Missing Healthcare Provider'}</button>
              </div>
              {showAddForm && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,210px),1fr))', gap: 10, marginTop: 14 }}>
                <input aria-label={kind === 'services' ? 'Service provider name' : kind === 'professionals' ? 'Professional name' : 'Healthcare provider or clinic name'} style={inputStyle} value={addName} onChange={e => setAddName(e.target.value)} placeholder={kind === 'services' ? 'Service provider name' : kind === 'professionals' ? 'Professional name' : 'Healthcare provider or clinic name'} />
                <select aria-label="Select listing category" style={inputStyle} value={addType} onChange={e => setAddType(e.target.value)}>
                  <option value="">{kind === 'services' ? 'Select service type' : kind === 'professionals' ? 'Select professional type' : 'Select healthcare provider type'}</option>
                  {categories.map(item => <option key={item} value={item}>{item}</option>)}
                </select>
                <input aria-label="WhatsApp or phone number" style={inputStyle} value={addPhone} onChange={e => setAddPhone(e.target.value)} placeholder="WhatsApp / phone number" inputMode="tel" />
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" onClick={() => sendMissingListingInvite('whatsapp')} style={{ border: 0, borderRadius: 999, padding: '11px 15px', background: '#16834a', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>Send WhatsApp</button>
                  <button type="button" onClick={() => sendMissingListingInvite('sms')} style={{ border: '1px solid #cbd5e1', borderRadius: 999, padding: '11px 15px', background: '#fff', color: '#172033', fontWeight: 700, cursor: 'pointer' }}>Send SMS</button>
                </div>
              </div>}
            </>}
          </div>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,280px),1fr))', gap: 14, marginTop: 14 }}>
          {items.map(item => (
            <article key={item.id} style={{ border: '1px solid #e4e7ec', borderRadius: 16, padding: 18, background: '#fff', display: 'grid', gap: 9 }}>
              <h3 style={{ margin: 0, fontSize: 18 }}>{item.business_name || item.display_name || item.title || 'Listing'}</h3>
              <p style={{ margin: 0, color: '#667085', fontSize: 13 }}>{[item.specialty || item.provider_type, item.company_name, item.locality, item.city, item.district, item.region].filter(Boolean).join(' · ')}</p>
              {item.description ? <p style={{ margin: 0, color: '#475467', fontSize: 14, lineHeight: 1.5 }}>{item.description}</p> : null}
              {item.listings?.length ? <div style={{ display: 'grid', gap: 7, borderTop: '1px solid #eaecf0', paddingTop: 10 }}>
                {item.listings.map(listing => <div key={listing.id}>
                  <strong style={{ fontSize: 14 }}>{listing.title}</strong>
                  <p style={{ margin: '3px 0 0', color: '#667085', fontSize: 12 }}>{listing.category}{listing.priceAmount != null ? ' · ' + (listing.currency || '') + ' ' + listing.priceAmount + (listing.priceUnit ? ' / ' + listing.priceUnit : '') : ''}</p>
                </div>)}
              </div> : null}
              {kind === 'career' ? <button type="button" onClick={() => void applyForJob(item.id)} style={{ justifySelf: 'start', border: 0, borderRadius: 999, padding: '9px 14px', background: '#263c91', color: '#fff', fontWeight: 700, cursor: 'pointer' }}>Apply for this job</button> : <span style={{ justifySelf: 'start', borderRadius: 999, background: '#ecfdf3', color: '#027a48', padding: '5px 9px', fontSize: 11, fontWeight: 800 }}>Verified listing</span>}
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
