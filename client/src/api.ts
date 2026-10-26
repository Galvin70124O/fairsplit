const API=import.meta.env.VITE_API_URL||(import.meta.env.DEV?"http://localhost:4000/api":"/api");
const KEY="fairsplit_token";            // normal sign-in, shared by all tabs (localStorage)
const DEMO_KEY="fairsplit_demo_token";  // a demo workspace, this tab only (sessionStorage)
const safe=<T,>(f:()=>T,fallback:T)=>{try{return f();}catch{return fallback;}};
/** True when this tab is signed in to a demo workspace. */
export const isDemoSession=()=>safe(()=>!!sessionStorage.getItem(DEMO_KEY),false);
/** A demo tab uses its own token; every other tab uses the normal sign-in. */
export const getToken=()=>safe(()=>sessionStorage.getItem(DEMO_KEY)||localStorage.getItem(KEY),null);
export const setDemoToken=(t:string)=>safe(()=>sessionStorage.setItem(DEMO_KEY,t),undefined);
/** Signs out of whichever session this tab uses; leaving a demo never signs the admin out of other tabs. */
export const clearSession=()=>safe(()=>{if(isDemoSession())sessionStorage.removeItem(DEMO_KEY);else localStorage.removeItem(KEY);},undefined);
async function request(path:string,options:RequestInit={}){const t=getToken();const r=await fetch(API+path,{...options,headers:{"Content-Type":"application/json",...(t?{Authorization:`Bearer ${t}`}:{}),...options.headers}});if(!r.ok)throw new Error((await r.json().catch(()=>({}))).error||"Request failed");return r.status===204?null:r.json();}
// GETs are shared for one page view: the page and anything on top of it (e.g. the Add expense sheet on phones)
// asking for the same path get one request. The cache is keyed by the session token, and cleared on navigation
// (newPageView) and after every write, so data is never older than the page you're looking at.
const cache=new Map<string,Promise<any>>();
export const newPageView=()=>cache.clear();
export function api(path:string,options:RequestInit={}){
  const method=(options.method??"GET").toUpperCase();
  if(method!=="GET")return request(path,options).finally(()=>cache.clear());
  const key=`${getToken()??""} ${path}`;
  let p=cache.get(key);
  if(!p){p=request(path,options);cache.set(key,p);p.catch(()=>cache.delete(key));}
  return p;
}
