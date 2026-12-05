/**
 * The tracking snippet, served at /t.js. Under 2 KB, no cookies, no storage.
 *
 * Reports page views (including single-page-app navigations), clicks on links
 * that leave the site, uncaught errors (up to five a page), and anything the
 * page sends with window.ownerhq("name", {props}). Links with
 * data-ohq-event="name" report a named event when clicked.
 *
 * It sends nothing when the visitor's browser asks not to be tracked (Global
 * Privacy Control or Do Not Track) — a site can opt out of that with
 * data-ignore-dnt — or when the page is on localhost unless data-allow-localhost.
 *
 * Events sent before the script loads are kept if the page defines the queue
 * first: window.ownerhq = window.ownerhq || function () {
 *   (window.ownerhq.q = window.ownerhq.q || []).push(arguments) };
 */
export const SNIPPET = `(function(){
"use strict";
var s=document.currentScript;if(!s)return;
var site=s.getAttribute("data-site");if(!site)return;
var api;try{api=new URL("/api/collect",s.src).href}catch(e){return}
if(!s.hasAttribute("data-ignore-dnt")&&(navigator.globalPrivacyControl||navigator.doNotTrack==="1"||window.doNotTrack==="1"))return;
if(/^(localhost|127\\.0\\.0\\.1|\\[::1\\])$/.test(location.hostname)&&!s.hasAttribute("data-allow-localhost"))return;
function send(k,x){var d={s:site,k:k,u:location.href,r:document.referrer||""};if(x)for(var i in x)d[i]=x[i];var b=JSON.stringify(d);
try{if(navigator.sendBeacon&&navigator.sendBeacon(api,new Blob([b],{type:"text/plain"})))return}catch(e){}
try{fetch(api,{method:"POST",body:b,keepalive:true,credentials:"omit",headers:{"Content-Type":"text/plain"}})}catch(e){}}
var last="";function pv(){var p=location.pathname;if(p===last)return;last=p;send("pageview")}
var h=history,ps=h.pushState,rs=h.replaceState;
h.pushState=function(){var r=ps.apply(this,arguments);pv();return r};
h.replaceState=function(){var r=rs.apply(this,arguments);pv();return r};
addEventListener("popstate",pv);
if(document.visibilityState==="prerender")document.addEventListener("visibilitychange",function f(){if(document.visibilityState!=="prerender"){document.removeEventListener("visibilitychange",f);pv()}});else pv();
document.addEventListener("click",function(e){var a=e.target&&e.target.closest?e.target.closest("a[href]"):null;if(!a)return;
var n=a.getAttribute("data-ohq-event");if(n)send("event",{n:n});
try{var u=new URL(a.href,location.href);if(/^https?:$/.test(u.protocol)&&u.host!==location.host)send("outbound",{t:u.href})}catch(e){}},true);
var errs=0;addEventListener("error",function(e){if(errs++>=5)return;send("error",{n:String(e&&e.message||"error").slice(0,80)})});
var early=window.ownerhq&&window.ownerhq.q||[];
window.ownerhq=function(name,props){if(name)send("event",{n:String(name).slice(0,80),p:props&&typeof props==="object"?props:undefined})};
for(var j=0;j<early.length;j++)window.ownerhq.apply(null,early[j]);
})();`;
