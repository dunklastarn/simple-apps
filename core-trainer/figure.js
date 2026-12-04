/*
 * figure.js — the Core Trainer stick figure, shared by the app (index.html) and the
 * figure editor (editor.html) so both draw exactly the same thing.
 *
 * EX entry: [name, poseA, poseB, seconds per cycle, limb mode, midPose?, anchor?]
 *   pose = [torso, upperArm, forearm, thigh, shin] angles in degrees (0 = right, 90 = down)
 *   limb mode: 0 both sides together, 1 sides alternate, 2 far leg stays put,
 *              3 arms and legs move opposite
 *   midPose: optional pose the motion passes through halfway (A -> mid -> B)
 *   anchor: joint kept fixed on screen while moving ('el', 'ha', 'ft' ...)
 * Edits made in editor.html are saved on this device and applied on top (see bottom).
 */
const EX=[["Hollow body rocks", [195, 195, 195, -20, -20], [212, 212, 212, -5, -5], 1.2], ["Hollow body hold", [195, 195, 195, -18, -18], [196, 196, 196, -17, -17], 3], ["V-ups", [182, 182, 182, -2, -2], [235, -60, -60, -55, -55], 1.6], ["Tuck-ups", [182, 182, 182, -2, -2], [235, -30, -30, -110, 0], 1.4], ["Dead bugs", [180, -90, -90, -90, 0], [180, 185, 185, -5, -5], 2, 3], ["Leg raises", [180, 180, 180, -90, -90], [180, 180, 180, -8, -8], 2.5], ["Reverse crunches", [180, 5, 5, -90, 0], [195, 5, 5, -140, -30], 1.6], ["Flutter kicks", [185, 10, 10, -22, -22], [185, 10, 10, -6, -6], 0.5, 1], ["Scissor kicks", [185, 10, 10, -35, -35], [185, 10, 10, -2, -2], 0.8, 1], ["Russian twists", [238, 20, -20, -35, 20], [230, 40, 90, -38, 18], 1.4], ["Forearm plank", [193, 90, 180, 13, 13], [193.5, 90, 180, 13.5, 13.5], 3], ["Body saw", [193, 65, 180, 13, 13], [193, 118, 180, 13, 13], 2, 0, null, "el"], ["Plank to pike", [206, 90, 90, 26, 26], [155, 115, 115, 85, 85], 1.8, 0, [180, 100, 100, 55, 55]], ["Mountain climbers", [206, 90, 90, 26, 26], [206, 90, 90, 185, 60], 0.6, 1, [206, 90, 90, 105, -20]], ["Cross-body mountain climbers", [206, 90, 90, 26, 26], [206, 90, 90, 175, 50], 0.7, 1, [206, 90, 90, 100, -15]], ["Side plank hip dips", [193, 270, 270, 13, 13], [201, 270, 270, 20, 20], 1.4], ["Side plank hold", [193, 270, 270, 13, 13], [193, 270, 270, 13, 13], 3], ["Side plank leg raises", [193, 270, 270, 13, 13], [193, 270, 270, -22, -22], 1.4, 2], ["Hollow body flutters", [195, 195, 195, -25, -25], [195, 195, 195, -8, -8], 0.5, 1], ["Boat hold", [235, -30, -30, -50, -50], [234, -29, -29, -51, -51], 3], ["Seated in-and-outs", [230, 60, 60, -25, -25], [255, 60, 60, -80, 40], 1.2], ["Toe touches", [182, -80, -80, -90, -90], [212, -50, -50, -90, -90], 1.3], ["Plank leg lifts", [206, 90, 90, 26, 26], [206, 90, 90, 5, 5], 1.4, 2], ["Bear hold", [180, 90, 90, 95, 40], [180, 90, 90, 100, 38], 3], ["Full sit-ups", [180, 200, 200, -45, 45], [275, 10, 10, -45, 45], 1.6], ["Bicycle crunches", [198, -120, 117, -70, 15], [193, -120, 117, -15, -15], 1.2, 1], ["Reverse plank leg raises", [206, 90, 90, 26, 26], [206, 90, 90, -5, -5], 1.4, 2], ["Reverse plank hold", [193, 90, 90, 13, 13], [193.5, 90, 90, 13.5, 13.5], 3],["Superman holds", [188, 188, 188, -6, -6], [192, 192, 192, -12, -12], 2.2], ["Boat-to-hollow rocks", [235, -30, -30, -50, -50], [195, 195, 195, -18, -18], 1.8], ["Penguins (ankle touches)", [188, 15, 15, -62, 118], [188, 45, 55, -62, 118], 0.9, 1], ["Leg raises with hip lift", [180, 5, 5, -8, -8], [150, 8, 8, -102, -102], 2.8, 0, [180, 5, 5, -90, -90]], ["Plank shoulder taps", [206, 90, 90, 26, 26], [206, 118, 262, 26, 26], 1.6, 1, [206, 90, 90, 26, 26]], ["Plank hip dips", [193, 90, 180, 13, 13], [199, 90, 180, 5, 5], 1.4]];
// Exercises done face-down (prone). Eyes are drawn toward the floor for these and
// toward the sky for everything else, so prone/supine look-alikes read apart.
const PRONE=new Set(['Forearm plank','Body saw','Plank to pike','Mountain climbers','Cross-body mountain climbers','Plank leg lifts','Bear hold','Superman holds']);
// Front-on views (body turned toward the viewer) get two eyes + a mouth; every other
// exercise is drawn side-on and gets a profile face (one eye + a mouth).
const FRONT=new Set([]);
const LEN={tor:46,ua:25,fa:24,th:33,sh:31},rad=d=>d*Math.PI/180;
const lerpA=(a,b,p)=>a+(((b-a)%360+540)%360-180)*p;
const mix=(A,B,p)=>A.map((a,i)=>lerpA(a,B[i],p));
const go=(p,ang,l)=>[p[0]+l*Math.cos(rad(ang)),p[1]+l*Math.sin(rad(ang))];
function limbs(P){const hip=[0,0],sh=go(hip,P[0],LEN.tor),el=go(sh,P[1],LEN.ua),ha=go(el,P[2],LEN.fa),kn=go(hip,P[3],LEN.th),ft=go(kn,P[4],LEN.sh),hd=go(sh,P[0],15);return{hip,sh,el,ha,kn,ft,hd}}
function path(e,p){return e[5]?(p<.5?mix(e[1],e[5],p*2):mix(e[5],e[2],p*2-1)):mix(e[1],e[2],p)}
function pose(e,p){
  if(e[4]===3){var ar=path(e,p),lr=path(e,1-p),nn=ar.slice(),ff=lr.slice();nn[3]=lr[3];nn[4]=lr[4];ff[3]=ar[3];ff[4]=ar[4];ff[0]=nn[0];return{n:limbs(nn),f:limbs(ff)}}
  const n=path(e,p),f=e[4]===1?path(e,1-p):e[4]===2?path(e,0):n.slice();f[0]=n[0];return{n:limbs(n),f:limbs(f)}}
function ext(e){let x0=1e9,x1=-1e9;[0,1].forEach(p=>{const q=pose(e,p);[q.n,q.f].forEach(L=>Object.values(L).forEach(([x])=>{x0=Math.min(x0,x);x1=Math.max(x1,x)}))});return (x0+x1)/2}
const ln=(a,b,w,c)=>`<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`;
function figSVG(e,p,cx,mirror){const q=pose(e,p),G=168;let my=-1e9;[q.n,q.f].forEach(L=>Object.entries(L).forEach(([k,[,y]])=>{my=Math.max(my,y+(k==='hd'?11:(k==='hip'||k==='sh')?10:5))}));
let dx=150-cx;if(e[6]){const q0=pose(e,0);dx+=q0.n[e[6]][0]-q.n[e[6]][0]}const dy=G-my,T=L=>{const o={};for(const k in L)o[k]=[L[k][0]+dx,L[k][1]+dy];return o},N=T(q.n),F=T(q.f);
const far='rgba(255,255,255,.45)',skin='#fff',sh='rgba(0,0,0,.18)';const sx=(N.hip[0]+N.sh[0])/2;
let s=`<ellipse cx="${sx}" cy="${G+6}" rx="70" ry="5" fill="${sh}"/><line x1="10" y1="${G+5}" x2="290" y2="${G+5}" stroke="rgba(255,255,255,.25)" stroke-width="2"/>`;
s+=ln(F.hip,F.kn,13,far)+ln(F.kn,F.ft,10,far)+`<circle cx="${F.ft[0]}" cy="${F.ft[1]}" r="5" fill="${far}"/>`;
s+=ln(F.sh,F.el,10,far)+ln(F.el,F.ha,8,far)+`<circle cx="${F.ha[0]}" cy="${F.ha[1]}" r="4.5" fill="${far}"/>`;
s+=ln(N.hip,N.sh,20,skin)+`<circle cx="${N.hip[0]}" cy="${N.hip[1]}" r="10" fill="${skin}"/>`+`<circle cx="${N.hd[0]}" cy="${N.hd[1]}" r="11" fill="${skin}"/>`;
s+=ln(N.hip,N.kn,14,skin)+ln(N.kn,N.ft,11,skin)+`<circle cx="${N.ft[0]}" cy="${N.ft[1]}" r="5.5" fill="${skin}"/>`;
s+=ln(N.sh,N.el,11,skin)+ln(N.el,N.ha,9,skin)+`<circle cx="${N.ha[0]}" cy="${N.ha[1]}" r="5" fill="${skin}"/>`;
const hd=N.hd;
var ax=hd[0]-N.sh[0],ay=hd[1]-N.sh[1],al=Math.hypot(ax,ay)||1;ax/=al;ay/=al;
var fy=PRONE.has(e[0])?1:-1,px=-ay,py=ax;if((py<0?-1:1)!==fy){px=-px;py=-py;}
var fP=(u,v)=>[(hd[0]+ax*u+px*v).toFixed(1),(hd[1]+ay*u+py*v).toFixed(1)];
if(FRONT.has(e[0])){
var e1=fP(1.6,3),e2=fP(-1.6,3),ma=fP(2,5.5),mb=fP(-2,5.5);
s+=`<circle cx="${e1[0]}" cy="${e1[1]}" r="1.7" fill="#111"/><circle cx="${e2[0]}" cy="${e2[1]}" r="1.7" fill="#111"/><line x1="${ma[0]}" y1="${ma[1]}" x2="${mb[0]}" y2="${mb[1]}" stroke="#111" stroke-width="1.3" stroke-linecap="round"/>`;
}else{
var eye=fP(3,2.5),mc1=fP(-2.5,3.8),mc2=fP(1,4.6);
s+=`<circle cx="${eye[0]}" cy="${eye[1]}" r="1.8" fill="#111"/><line x1="${mc1[0]}" y1="${mc1[1]}" x2="${mc2[0]}" y2="${mc2[1]}" stroke="#111" stroke-width="1.3" stroke-linecap="round"/>`;
}
return mirror?'<g transform="translate(300 0) scale(-1 1)">'+s+'</g>':s}

// Joint positions exactly as figSVG places them (used by the editor's drag handles).
function figJoints(e,p,cx){const q=pose(e,p),G=168;let my=-1e9;[q.n,q.f].forEach(L=>Object.entries(L).forEach(([k,[,y]])=>{my=Math.max(my,y+(k==='hd'?11:(k==='hip'||k==='sh')?10:5))}));
let dx=150-cx;if(e[6]){const q0=pose(e,0);dx+=q0.n[e[6]][0]-q.n[e[6]][0]}const dy=G-my,T=L=>{const o={};for(const k in L)o[k]=[L[k][0]+dx,L[k][1]+dy];return o};return{N:T(q.n),F:T(q.f)}}

// ---- edits saved by the figure editor on this device ----
const EX_DEFAULT=JSON.parse(JSON.stringify(EX)),PRONE_DEFAULT=new Set(PRONE);
function figEdits(){try{return JSON.parse(localStorage.getItem('ct:poseEdits')||'{}')}catch(e){return{}}}
(function applyFigEdits(){const ed=figEdits();EX.forEach((e,i)=>{const o=ed[e[0]];if(!o)return;
  if(o.a)e[1]=o.a.slice();if(o.b)e[2]=o.b.slice();if(o.sec)e[3]=o.sec;if(o.mode!=null)e[4]=o.mode;
  if('mid' in o){if(o.mid)e[5]=o.mid.slice();else if(e.length>5)e[5]=null}
  if('anchor' in o){if(o.anchor){if(e.length<6)e[5]=e[5]||null;e[6]=o.anchor}else if(e.length>6)e[6]=null}
  if('prone' in o){if(o.prone)PRONE.add(e[0]);else PRONE.delete(e[0])}})})();
