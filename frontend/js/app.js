import { state, saveProject } from './state.js';
import { renderDashboard, disposeDashboard } from './dashboard.js';
import { renderTerrain } from './terrain.js';
import { renderHabitat, disposeHabitat } from './habitat.js';
import { renderStress, disposeStress } from './stress-test.js';
import { renderOptimization, disposeOptimization } from './optimization.js';
import { renderAcademy, syncMissionPill } from './academy.js';
import { checkBackendHealth } from './api.js';
import { initCustomSelects, enhanceSelects, refreshCustomSelects } from './ui-select.js';
import { initAiTutor, refreshAiTutorLocale, setTutorBackendStatus } from './ai-tutor.js';
import { applyTranslations, getLanguage, setLanguage, translateText } from './i18n.js';
setLanguage(getLanguage());
initCustomSelects();
initAiTutor();
document.title='Qyzyl AI';
const pages={dashboard:['Mission overview',renderDashboard],academy:['Academy',renderAcademy],atlas:['Terrain analysis',renderTerrain],ares:['Habitat designer',renderHabitat],argus:['Stress testing',renderStress],optimization:['AI optimization',renderOptimization]};
let active='';const view=document.querySelector('#view');
function navigate(){const rawRoute=location.hash.slice(1)||'dashboard';const route=rawRoute==='stress'?'argus':rawRoute;const id=pages[route]?route:'dashboard';if(!pages[route]&&location.hash&&location.hash!=='#dashboard'){history.replaceState(null,'','#dashboard');}if(active==='dashboard')disposeDashboard();if(active==='ares')disposeHabitat();if(active==='argus')disposeStress();if(active==='optimization')disposeOptimization();active=id;document.querySelectorAll('#main-nav a').forEach(a=>a.classList.toggle('active',a.dataset.route===id));const eb=document.querySelector('#topbar-eyebrow');if(eb)eb.style.display=id==='ares'?'block':'none';const cr=document.querySelector('#crumb');if(cr)cr.textContent=id.toUpperCase();document.querySelector('#page-title').textContent=pages[id][0];const ti=document.querySelector('#page-title-icon');const ai=document.querySelector(`#main-nav a[data-route="${id}"] .nav-icon`);if(ti&&ai)ti.innerHTML=ai.innerHTML;pages[id][1](view);enhanceSelects(view);syncMissionPill();applyTranslations(document.body,getLanguage());refreshCustomSelects();}
window.addEventListener('hashchange',navigate);navigate();
const LANG_LABELS = { ru: 'RU', kk: 'ҚАЗ', en: 'EN' };
const langDropdown = document.querySelector('#lang-dropdown');
const langToggle = document.querySelector('#lang-toggle');
const langCurrent = document.querySelector('#lang-current');
const syncLangUI = (loc) => {
  if (langCurrent) langCurrent.textContent = LANG_LABELS[loc] || 'RU';
  document.querySelectorAll('.lang-option').forEach(btn => {
    btn.classList.toggle('is-active', btn.dataset.lang === loc);
  });
};
syncLangUI(getLanguage());
if (langDropdown && langToggle) {
  langToggle.onclick = (e) => {
    e.stopPropagation();
    const open = langDropdown.classList.toggle('is-open');
    langToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
  };
  document.querySelectorAll('.lang-option').forEach(btn => {
    btn.onclick = (e) => {
      e.stopPropagation();
      const loc = btn.dataset.lang;
      setLanguage(loc);
      syncLangUI(loc);
      langDropdown.classList.remove('is-open');
      langToggle.setAttribute('aria-expanded', 'false');
      document.title = 'Qyzyl AI';
      navigate();
      refreshAiTutorLocale();
    };
  });
  document.addEventListener('click', () => {
    langDropdown.classList.remove('is-open');
    langToggle.setAttribute('aria-expanded', 'false');
  });
}
document.addEventListener('click',()=>queueMicrotask(()=>{applyTranslations(document.body,getLanguage());refreshCustomSelects();}));
const saveProjectBtn = document.querySelector('#save-project');
if (saveProjectBtn) saveProjectBtn.onclick=()=>{saveProject();toast('Project saved in this browser.');};
const projectNameBtn = document.querySelector('#project-name-button');
if (projectNameBtn) projectNameBtn.onclick=()=>{const name=prompt(translateText('Project name'),state.project.name);if(name?.trim()){state.project.name=name.trim();state.project.id=name.trim().toUpperCase().replace(/\s+/g,'-').slice(0,18);saveProject();toast('Project name updated.');}};

function renderGlobalApiDot(isOnline) {
  const dot = document.querySelector('#api-status-dot');
  window.__qyzylBackendOnline = Boolean(isOnline);
  if (!dot) return;
  dot.classList.toggle('is-online', window.__qyzylBackendOnline);
  dot.classList.toggle('is-offline', !window.__qyzylBackendOnline);
  const label = window.__qyzylBackendOnline ? 'API: Online' : 'Offline mode';
  dot.title = label;
  dot.setAttribute('aria-label', label);
}
window.__syncGlobalApiDot = renderGlobalApiDot;

async function syncBackendStatus() {
  const health = await checkBackendHealth();
  const isOnline = Boolean(health && health.status === 'ok');
  renderGlobalApiDot(isOnline);
  setTutorBackendStatus(health);
}
syncBackendStatus();
window.addEventListener('focus', () => { syncBackendStatus(); });
let timer;function toast(message){const el=document.querySelector('#toast');el.textContent=translateText(message);el.classList.add('show');clearTimeout(timer);timer=setTimeout(()=>el.classList.remove('show'),2300);}
