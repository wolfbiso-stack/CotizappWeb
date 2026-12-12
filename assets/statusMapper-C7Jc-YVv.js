import{c as a}from"./index-ESsbk2qe.js";/**
 * @license lucide-react v0.563.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const l=[["rect",{width:"18",height:"18",x:"3",y:"3",rx:"2",ry:"2",key:"1m3agn"}],["circle",{cx:"9",cy:"9",r:"2",key:"af1f0g"}],["path",{d:"m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21",key:"1xmnt7"}]],p=a("image",l);/**
 * @license lucide-react v0.563.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const s=[["path",{d:"M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z",key:"1a0edw"}],["path",{d:"M12 22V12",key:"d0xqtd"}],["polyline",{points:"3.29 7 12 12 20.71 7",key:"ousv84"}],["path",{d:"m7.5 4.27 9 5.15",key:"1c824w"}]],g=a("package",s),c=[{value:"recibido",label:"Recibido",color:"black",progress:20},{value:"diagnosticado",label:"Diagnosticado",color:"yellow",progress:40},{value:"listo_para_entregar",label:"Listo para Entregar",color:"blue",progress:80},{value:"entregado",label:"Entregado",color:"green",progress:100},{value:"no_reparable",label:"No fue posible reparar",color:"red",progress:100}],t=[{value:"aprobado",label:"Aprobado",color:"green",progress:100},{value:"aprobado con observaciones",label:"Aprobado con observaciones",color:"yellow",progress:100},{value:"requiere otra visita",label:"Requiere otra visita",color:"orange",progress:50},{value:"pendiente de refacción",label:"Pendiente de refacción",color:"blue",progress:60},{value:"no operativo",label:"No operativo",color:"red",progress:0}],n=[...c,...t],d=e=>{if(!e)return 0;const o=n.find(r=>r.value===e.toLowerCase());return o?o.progress:0};export{n as A,t as E,p as I,g as P,c as S,d as g};
