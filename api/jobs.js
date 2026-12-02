const fallback = require('../data/jobs.json');

const SEARCHES = [
  { q: 'Indonesian translator', location: 'Taiwan', gl: 'tw', country: 'Taiwan' },
  { q: '印尼語 翻譯', location: 'Taiwan', gl: 'tw', country: 'Taiwan' },
  { q: 'Indonesian speaker', location: 'China', gl: 'cn', country: 'China' },
];

function detectCountry(location, fallbackCountry) {
  const l = (location || '').toLowerCase();
  if (/(taiwan|taipei|taichung|kaohsiung|tainan|hsinchu|taoyuan|台灣|臺灣)/.test(l)) return 'Taiwan';
  if (/(china|beijing|shanghai|guangzhou|shenzhen|xiamen|hangzhou|中国)/.test(l)) return 'China';
  return fallbackCountry;
}

async function searchGoogleJobs(key, s) {
  const params = new URLSearchParams({ engine: 'google_jobs', q: s.q, location: s.location, gl: s.gl, hl: 'en', api_key: key });
  const res = await fetch(`https://serpapi.com/search.json?${params}`, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`SerpAPI ${res.status}`);
  const data = await res.json();

  return (data.jobs_results || []).map((j) => {
    const ext = j.detected_extensions || {};
    const apply = (j.apply_options || [])[0];
    return {
      title: j.title,
      company: j.company_name,
      location: j.location,
      country: detectCountry(j.location, s.country),
      salary: ext.salary || '',
      type: ext.schedule_type || '',
      postedAgo: ext.posted_at || '',
      source: apply ? apply.title : (j.via || 'Google').replace(/^via\s+/i, ''),
      link: apply ? apply.link : j.share_link,
    };
  });
}

async function fromGoogleJobs(key) {
  const settled = await Promise.allSettled(SEARCHES.map((s) => searchGoogleJobs(key, s)));
  const seen = new Set();
  const jobs = [];
  for (const r of settled) {
    if (r.status !== 'fulfilled') continue;
    for (const job of r.value) {
      const id = `${job.title}|${job.company}`.toLowerCase();
      if (seen.has(id)) continue;
      seen.add(id);
      jobs.push(job);
    }
  }
  if (!jobs.length) throw new Error('Google Jobs: no results');
  return jobs;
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
