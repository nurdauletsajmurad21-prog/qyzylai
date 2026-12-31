import { state, saveProject } from './state.js';
import { renderDashboard } from './dashboard.js';
import { renderTerrain } from './terrain.js';
import { renderHabitat, disposeHabitat } from './habitat.js';
import { renderStress, disposeStress } from './stress-test.js';
import { renderOptimization } from './optimization.js';
import { renderResources } from './resources.js';
import { renderReports } from './reports.js';
import { applyTranslations, getLanguage, setLanguage, translateText } from './i18n.js';
setLanguage(getLanguage());
document.title='Qyzyl AI';
const pages={dashboard:['Mission overview',renderDashboard],atlas:['Terrain analysis',renderTerrain],ares:['Habitat designer',renderHabitat],argus:['Stress testing',renderStress],optimization:['AI optimization',renderOptimization],resources:['Resource management',renderResources],reports:['Engineering reports',renderReports]};
let active='';const view=document.querySelector('#view');
function navigate(){const route=location.hash.slice(1)||'dashboard';const id=pages[route]?route:'dashboard';if(active==='ares')disposeHabitat();if(active==='argus')disposeStress();active=id;document.querySelectorAll('#main-nav a').forEach(a=>a.classList.toggle('active',a.dataset.route===id));const eb=document.querySelector('#topbar-eyebrow');if(eb)eb.style.display=id==='ares'?'block':'none';const cr=document.querySelector('#crumb');if(cr)cr.textContent=id.toUpperCase();document.querySelector('#page-title').textContent=pages[id][0];pages[id][1](view);applyTranslations(document.body,getLanguage());}
window.addEventListener('hashchange',navigate);navigate();
const languageSelector=document.querySelector('#language-selector');languageSelector.value=getLanguage();languageSelector.onchange=()=>{setLanguage(languageSelector.value);document.title='Qyzyl AI';navigate();};
document.addEventListener('click',()=>queueMicrotask(()=>applyTranslations(document.body,getLanguage())));
document.querySelector('#save-project').onclick=()=>{saveProject();toast('Project saved in this browser.');};
document.querySelector('#project-name-button').onclick=()=>{const name=prompt(translateText('Project name'),state.project.name);if(name?.trim()){state.project.name=name.trim();state.project.id=name.trim().toUpperCase().replace(/\s+/g,'-').slice(0,18);saveProject();toast('Project name updated.');}};
let timer;function toast(message){const el=document.querySelector('#toast');el.textContent=translateText(message);el.classList.add('show');clearTimeout(timer);timer=setTimeout(()=>el.classList.remove('show'),2300);}
