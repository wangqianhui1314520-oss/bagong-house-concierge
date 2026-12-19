'use strict';
/* Appearance preference. Loaded before the stylesheets so the first paint
   already uses the right palette. Stored locally; follows the OS until the
   guest picks a side. CSP is default-src 'self', so this lives in its own file. */
(function(){
 const KEY='bagong-theme',root=document.documentElement;
 const media=matchMedia('(prefers-color-scheme:dark)');
 function stored(){
  try{const v=localStorage.getItem(KEY);return v==='light'||v==='dark'?v:null}catch{return null}
 }
 function apply(mode){root.dataset.theme=mode}
 apply(stored()||(media.matches?'dark':'light'));
 media.addEventListener('change',e=>{if(!stored())apply(e.matches?'dark':'light')});
 window.themeNow=()=>root.dataset.theme==='dark'?'dark':'light';
 window.setTheme=function(mode){
  if(mode!=='light'&&mode!=='dark'||mode===window.themeNow())return;
  try{localStorage.setItem(KEY,mode)}catch{}
  apply(mode);
  document.dispatchEvent(new CustomEvent('themechange',{detail:mode}))
 };
 window.toggleTheme=()=>window.setTheme(window.themeNow()==='dark'?'light':'dark');
})();
