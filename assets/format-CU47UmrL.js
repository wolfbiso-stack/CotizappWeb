import{c as u}from"./index-ESsbk2qe.js";/**
 * @license lucide-react v0.563.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const d=[["circle",{cx:"12",cy:"12",r:"10",key:"1mglay"}],["line",{x1:"12",x2:"12",y1:"8",y2:"12",key:"1pkeuh"}],["line",{x1:"12",x2:"12.01",y1:"16",y2:"16",key:"4dfq90"}]],p=u("circle-alert",d);/**
 * @license lucide-react v0.563.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const y=[["line",{x1:"12",x2:"12",y1:"2",y2:"22",key:"7eqyqh"}],["path",{d:"M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6",key:"1b0p4s"}]],$=u("dollar-sign",y),b=e=>Number(e).toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2}),c=e=>{if(!e)return null;if(/^\d{4}-\d{2}-\d{2}$/.test(e.trim()))return e.trim();if(/^\d{2}\/\d{2}\/\d{4}$/.test(e.trim())){const[o,n,s]=e.trim().split("/");return`${s}-${n}-${o}`}const t=e.toLowerCase().match(/(\d{1,2})\s*de\s*([a-záéíóú]+)\s*(?:de\s*)?(\d{4})/i);if(t){const o=["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"],n=t[1].padStart(2,"0"),s=t[2].normalize("NFD").replace(/[\u0300-\u036f]/g,""),a=o.indexOf(s);if(a!==-1){const i=String(a+1).padStart(2,"0");return`${t[3]}-${i}-${n}`}}const r=new Date(e);return isNaN(r.getTime())?null:r.toLocaleDateString("en-CA")},D=e=>{if(!e)return"-";const t=c(e);if(t){const[r,o,n]=t.split("-");return`${n}/${o}/${r}`}return e},h=e=>{const t=c(e);return t||new Date().toLocaleDateString("en-CA")},g=e=>{if(!e)return"";const t=c(e);if(t&&/^\d{4}-\d{2}-\d{2}$/.test(t)){const r=t.split("-"),o=new Date(r[0],parseInt(r[1])-1,r[2],12,0,0),n=["Domingo","Lunes","Martes","Miercoles","Jueves","Viernes","Sabado"],s=["enero","febrero","marzo","abril","mayo","junio","julio","agosto","septiembre","octubre","noviembre","diciembre"],a=n[o.getDay()],i=String(o.getDate()).padStart(2,"0"),m=s[o.getMonth()],l=o.getFullYear();return`${a}, ${i} de ${m} ${l}`}return e};export{p as C,$ as D,h as a,D as b,g as d,b as f};
