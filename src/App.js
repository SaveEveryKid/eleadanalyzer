import React, { createContext, useContext, useState, useEffect } from 'react';

// --- Elead API helper (read-only) ---
function EleadAPI(token, baseUrl) {
  this.token = token;
  this.baseUrl = baseUrl;
}
EleadAPI.prototype.fetchLeads = async function({ startDate, endDate }) {
  if (!this.baseUrl) {
    throw new Error('Base URL not set');
  }
  const url = `\${this.baseUrl}/leads?startDate=\${startDate}&endDate=\${endDate}`;
  const res = await fetch(url, {
    headers: { Authorization: \`Bearer \${this.token}\`, 'Content-Type': 'application/json' },
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(\`fetchLeads failed: \${res.status} \${text}\`);
  }
  return res.json();
};

// --- Auth Context ---
const EleadAuthContext = createContext(null);
export function useEleadAuth() {
  const ctx = useContext(EleadAuthContext);
  if (!ctx) throw new Error('useEleadAuth must be inside provider');
  return ctx;
}

export function EleadAuthProvider({ children }) {
  const [token, setToken] = useState(null);
  const [baseUrl, setBaseUrl] = useState('');
  const [authError, setAuthError] = useState(null);

  async function login(username, password, url) {
    setAuthError(null);
    setBaseUrl(url);
    const authUrl = \`\${url}/auth/token\`;
    let res;
    try {
      res = await fetch(authUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password, scope: 'read_only' }),
      });
    } catch (e) {
      setAuthError('Network error');
      throw e;
    }
    if (!res.ok) {
      const text = await res.text();
      const msg = \`Login failed: \${res.status} \${text}\`;
      setAuthError(msg);
      throw new Error(msg);
    }
    const data = await res.json();
    setToken(data.access_token);
  }

  return (
    <EleadAuthContext.Provider value={{ token, baseUrl, login, authError }}>
      {children}
    </EleadAuthContext.Provider>
  );
}

// --- Lead Analyzer Component ---
export function EleadLeadAnalyzer() {
  const { token, baseUrl, login, authError } = useEleadAuth();
  const [cred, setCred] = useState({ username: '', password: '', url: '' });
  const [analysis, setAnalysis] = useState({ mishandled: [], byRep: {} });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const endDate = new Date();
  const startDate = new Date();
  startDate.setDate(endDate.getDate() - 90);
  const fmt = (d) => d.toISOString().split('T')[0];

  function analyzeLeads(leads) {
    const now = new Date();
    const mishandled = leads.filter((l) => {
      if (!l.lastContactDate) return true;
      const days = (now - new Date(l.lastContactDate)) / (1000*60*60*24);
      return days > 7;
    });
    const scored = leads
      .map((l) => ({
        ...l,
        score: (l.source==='internet'?30:20) + Math.max(0,60 - (now - new Date(l.createdAt))/(1000*60*60*24))
      }))
      .sort((a,b)=>b.score - a.score);
    const byRep = {};
    scored.forEach((l)=>{
      const rep = l.salesperson||'Unassigned';
      if (!byRep[rep]) byRep[rep]=[];
      byRep[rep].push(l);
    });
    setAnalysis({ mishandled, byRep });
  }

  useEffect(()=>{
    if (!token) return;
    setLoading(true);
    setError(null);
    const api = new EleadAPI(token, baseUrl);
    api.fetchLeads({ startDate: fmt(startDate), endDate: fmt(endDate) })
      .then(analyzeLeads)
      .catch((e)=>setError(e.message))
      .finally(()=>setLoading(false));
  },[token]);

  if (!token) {
    return (
      <div style={{padding:'20px',maxWidth:'400px',margin:'auto'}}>
        <h2>Elead Login</h2>
        {authError && <div style={{color:'red'}}>{authError}</div>}
        <input placeholder="Base URL (https://... )" value={cred.url}
          onChange={(e)=>setCred({...cred,url:e.target.value})}
          style={{width:'100%',margin:'4px 0',padding:'8px'}} />
        <input placeholder="Username" value={cred.username}
          onChange={(e)=>setCred({...cred,username:e.target.value})}
          style={{width:'100%',margin:'4px 0',padding:'8px'}} />
        <input type="password" placeholder="Password" value={cred.password}
          onChange={(e)=>setCred({...cred,password:e.target.value})}
          style={{width:'100%',margin:'4px 0',padding:'8px'}} />
        <button onClick={()=>login(cred.username,cred.password,cred.url)}
          style={{width:'100%',padding:'8px',marginTop:'8px'}}>Connect</button>
      </div>
    );
  }

  return (
    <div style={{padding:'20px'}}>
      <h1>90-Day Lead Analysis</h1>
      {loading&&<p>Loading leads...</p>}
      {error&&<p style={{color:'red'}}>Error: {error}</p>}
      {!loading&&!error&&(
        <>
          <section>
            <h2>🕒 Mishandled Leads (>7 days)</h2>
            <ul>
              {analysis.mishandled.map((l)=>
                <li key={l.id}>{l.name} — {l.salesperson||'Unassigned'} — Last {l.lastContactDate||'Never'}</li>
              )}
            </ul>
          </section>
          <section>
            <h2>👥 Top Leads by Rep</h2>
            {Object.entries(analysis.byRep).map(([rep,leads])=>
              <div key={rep}><h3>📋 {rep}</h3>
                <ul>
                  {leads.slice(0,5).map((l)=><li key={l.id}>{l.name} — Score {l.score.toFixed(0)}</li>)}
                </ul>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default function App(){
  return <EleadAuthProvider><EleadLeadAnalyzer/></EleadAuthProvider>;
}