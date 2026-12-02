const fallback = require('../data/jobs.json');

const QUERY = process.env.JOBS_QUERY || 'lowongan kerja bahasa mandarin';
const LOCATION = process.env.JOBS_LOCATION || 'Indonesia';

function categorize(title) {
  const t = title.toLowerCase();
  if (/(guru|teacher|tutor|pengajar|trainer|instruktur|mentor)/.test(t)) return 'guru';
  if (/(translator|penerjemah|interpreter|juru bahasa|speaker)/.test(t)) return 'penerjemah';
  return 'bisnis';
}

async function fromGoogleJobs(key) {
  const params = new URLSearchParams({ engine: 'google_jobs', q: QUERY, location: LOCATION, hl: 'id', gl: 'id', api_key: key });
  const res = await fetch(`https://serpapi.com/search.json?${params}`, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`SerpAPI ${res.status}`);
  const data = await res.json();
  const results = data.jobs_results || [];
  if (!results.length) throw new Error('Google Jobs: no results');

  return results.map((j) => {
    const ext = j.detected_extensions || {};
    const apply = (j.apply_options || [])[0];
    return {
      title: j.title,
      company: j.company_name,
      location: j.location,
      salary: ext.salary || '',
      type: ext.schedule_type || '',
      postedAgo: ext.posted_at || '',
      source: apply ? apply.title : (j.via || 'Google').replace(/^via\s+/i, ''),
      category: categorize(j.title || ''),
      link: apply ? apply.link : j.share_link,
    };
  });
}

module.exports = async function handler(req, res) {
  const key = process.env.SERPAPI_KEY;
  let payload = { source: 'curated', updated: fallback.updated, jobs: fallback.jobs };

  if (key) {
    try {
      payload = { source: 'google', updated: new Date().toISOString(), jobs: await fromGoogleJobs(key) };
    } catch (err) {
      console.error('jobs: falling back to curated list', err.message);
    }
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=21600, stale-while-revalidate=86400');
  res.status(200).send(JSON.stringify(payload));
};
