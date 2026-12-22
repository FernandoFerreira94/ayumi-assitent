/* Cenas 3D das páginas: cada uma recebe o lugar (S) e devolve a atualização do quadro. S.opt(i) responde aos botões da página. */
import {T,RoundedBoxGeometry,V,C,clamp,mix,ss,outBack,Spring,Tube,vinyl,chrome,mascot,still} from './m3d.js';
const M=(g,m,p,x=0,y=0,z=0)=>{const o=new T.Mesh(g,m);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;p.add(o);return o};
const ball=r=>new T.SphereGeometry(r,40,28),cyl=(a,b,h,n=48)=>new T.CylinderGeometry(a,b,h,n),box=(w,h,d,r=.08)=>new RoundedBoxGeometry(w,h,d,5,r),caps=(r,l)=>new T.CapsuleGeometry(r,l,10,28);
const grp=(p,x=0,y=0,z=0)=>{const g=new T.Group();g.position.set(x,y,z);p.add(g);return g};
const gold=()=>new T.MeshStandardMaterial({color:'#f5c04a',metalness:.85,roughness:.24});
const ground=(S,y,o=.2)=>{const g=new T.Mesh(new T.PlaneGeometry(14,14),new T.ShadowMaterial({opacity:o,color:'#2a1650'}));g.rotation.x=-Math.PI/2;g.position.y=y;g.receiveShadow=true;S.scene.add(g)};
const tex=(w,h,f)=>{const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d'),t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=8;const go=()=>{x.clearRect(0,0,w,h);f(x,w,h);t.needsUpdate=true};go();document.fonts?.load('700 40px Quicksand').then(go).catch(()=>{});return t};
/* o mascote olha para o ponteiro e pula quando é tocado */
const tap=(S,f)=>{S.el.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;f(e);S.dirty=true})};
const say=(S,m,every=9)=>{let n=2;return dt=>{n-=dt;if(n<0&&!still){n=every;m.wave(1.7)}}};

export const scenes={
/* retrato vivo: início, fechamento e cantos da página */
portrait(k,{bubble,hands,s=bubble?1:.8,y=-.12,wave}={}){return S=>{const g=grp(S.scene),m=mascot(k,{hands});m.root.scale.setScalar(s);m.root.position.y=y;g.add(m.root);
  const w=wave&&say(S,m);S.hit=()=>m.hop(bubble?3:4);S.hover=()=>{m.hop(2.4);m.swayX.v+=3};if(!bubble)tap(S,()=>S.hit());
  return(t,dt)=>{m.lookAt(S.px,S.py);w?.(dt);m.update(t,dt)}}},

/* acompanha o dia aos pulos: quica enquanto a página anda e dá um pulinho de vez em quando parado; a cabeça não gira */
roll(k){return S=>{const m=mascot(k),g=grp(S.scene);g.scale.setScalar(.78);g.position.y=-.42;g.add(m.root);let a=S.roll||0,n=1.6;return(t,dt)=>{const d=(S.roll||0)-a;a+=d*(1-Math.exp(-dt*9));n-=dt;
  if(!still&&Math.abs(d)>.06){m.hop(2.8);n=2.4}else if(!still&&n<0){m.hop(2.2);n=2.4}
  m.lookAt(clamp(d*2,-.8,.8),0);m.update(t,dt)}}},

unhas(S){
  const cols=S.cols,hand=grp(S.scene,.42,-.5,0),sk=vinyl('#f3e3f7',{roughness:.5,clearcoat:.3,sheen:1,sheenColor:C('#e9b7d8')});hand.rotation.z=-.05;hand.scale.setScalar(1.04);
  const F=[[-1.18,-.35,.62,1.05,.27],[-.6,.35,.2,1.5,.05],[0,.45,0,1.72,-.02],[.58,.32,-.12,1.5,-.1],[1.12,-.02,-.3,1.12,-.24]],nails=[];
  M(ball(1),sk,hand,.05,-1.25,-.02).scale.set(1.2,1.2,.36);
  const ng=new T.SphereGeometry(1,40,30);{const p=ng.attributes.position;for(let i=0;i<p.count;i++){let x=p.getX(i),y=p.getY(i),z=p.getZ(i);const e=.62,f=v=>Math.sign(v)*Math.pow(Math.abs(v),e);p.setXYZ(i,f(x)*(1-.12*y),y>0?y:f(y)*.92,z)}ng.computeVertexNormals()}
  F.forEach(([x,y,,l,rz],i)=>{const b=grp(hand,x,y-1.15,i?0:.08);b.rotation.z=rz;M(caps(.265,l),sk,b,0,l/2,0);const u={p:{value:1.2},a:{value:C('#fbe9ee')},b:{value:C('#fbe9ee')}};
    const m=new T.MeshPhysicalMaterial({color:'#fff',roughness:.1,clearcoat:1,clearcoatRoughness:.03});m.onBeforeCompile=s=>{Object.assign(s.uniforms,{np:u.p,na:u.a,nb:u.b});s.vertexShader='varying vec3 vN2;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvN2=position;');s.fragmentShader='varying vec3 vN2;uniform float np;uniform vec3 na,nb;\n'+s.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\nfloat e=np+.1*sin(vN2.x*4.);diffuseColor.rgb=mix(nb,na,smoothstep(e-.04,e+.04,vN2.y));')};
    const n=M(ng,m,b,0,l+.2,.2);n.scale.set(.2,.36,.09);n.rotation.x=-.12;nails.push({n,u,b,rz,t:9})});
  /* pincel */
  const br=grp(S.scene,2,2,1),cap=vinyl('#1f1724',{roughness:.25});M(cyl(.13,.1,.85),cap,br,0,.75,0);M(cyl(.035,.035,.3),chrome(),br,0,.2,0);const tip=vinyl(cols[0],{roughness:.2}),bt=M(caps(.055,.13),tip,br,0,0,0);br.rotation.set(.5,0,-.65);
  const pot=grp(S.scene,1.55,-1.62,1.1),gl=vinyl(cols[0],{roughness:.05,clearcoat:1});M(box(.62,.6,.62,.2),gl,pot);M(cyl(.12,.14,.16),chrome(),pot,0,.36,0);
  const m=mascot('franja',{hands:1});m.root.scale.setScalar(.66);m.root.position.set(-1.3,-1.25,1.25);S.scene.add(m.root);ground(S,-1.93,.16);
  let q=[],cur=-1,k=0,rest=V(1.55,-.98,1.1),pos=rest.clone(),w=V(),col=cols[0];
  const paint=c=>{col=c;tip.color.set(c);gl.color.set(c);q=[0,1,2,3,4];cur=-1;m.joy(.8)};S.opt=i=>paint(cols[i]);setTimeout(()=>paint(cols[0]),still?0:500);tap(S,()=>m.hop());
  return(t,dt)=>{
    if(cur<0&&q.length){cur=q.shift();k=0;const u=nails[cur].u;u.a.value.copy(u.p.value>0?u.b.value:u.a.value);u.b.value.set(col);u.p.value=-1.3}
    if(cur>=0){k+=dt*2.6;const n=nails[cur];n.n.getWorldPosition(w);const e=ss(.35,1.3,k);n.u.p.value=mix(-1.3,1.3,e);w.y+=mix(-.3,.32,e);w.z+=.2;pos.lerp(w,1-Math.exp(-dt*22));if(k>1.35){cur=-1;if(!q.length)m.hop(3.4)}}
    else pos.lerp(w.copy(rest).add(V(0,still?0:Math.sin(t*1.6)*.04,0)),1-Math.exp(-dt*5));
    br.position.copy(pos);br.rotation.z=mix(br.rotation.z,cur>=0?-.75:-.12,.1);
    nails.forEach((n,i)=>{n.b.rotation.x=still?0:Math.sin(t*1.3+i*.7)*.05+S.py*-.05;n.b.rotation.z=n.rz-S.px*.03*(i-2)});hand.rotation.y=S.px*.22;hand.rotation.x=-S.py*.1;
    if(cur>=0)m.lookAt(clamp((pos.x+1.4)*.55),clamp((pos.y+1.1)*.4,-1,.9));else m.lookAt(S.px+.3,S.py+.2);m.update(t,dt)}
},

cabelo(S){
  const m=mascot('cachos',{hands:1,hair:S.cols[1]});m.root.scale.setScalar(1.16);m.root.position.set(-.2,-.42,0);S.scene.add(m.root);ground(S,-1.68,.18);
  const p=vinyl('#b83a36',{roughness:.25}),d=grp(S.scene,1.95,.62,.75);d.rotation.set(0,-.5,.12);const b=M(caps(.36,.55),p,d);b.rotation.z=Math.PI/2;const nz=M(cyl(.2,.3,.36),vinyl('#2a1a1c',{roughness:.3}),d,-.76,0,0);nz.rotation.z=Math.PI/2;nz.rotation.x=0;const rg=M(new T.TorusGeometry(.3,.05,12,40),gold(),d,-.6,0,0);rg.rotation.y=Math.PI/2;const h=M(caps(.15,.72),p,d,.2,-.72,0);h.rotation.z=.16;M(box(.1,.24,.1,.04),vinyl('#fff'),d,.04,-.55,.13);
  const air=[...Array(9)].map((_,i)=>{const o=M(ball(.07),new T.MeshBasicMaterial({color:'#fff',transparent:true,opacity:.6}),S.scene);o.castShadow=o.receiveShadow=false;o.ph=i/9;return o});
  const br=grp(S.scene,-1.95,-.95,.7);br.rotation.z=.35;M(caps(.1,.8),vinyl('#f2c14e'),br,0,-.5,0);const cy=M(cyl(.24,.24,.75),vinyl('#7a3f2c'),br,0,.45,0);{const g=new T.InstancedMesh(cyl(.018,.018,.16,8),vinyl('#fff'),60),o=new T.Object3D();for(let i=0;i<60;i++){const a=i*2.4;o.position.set(Math.cos(a)*.28,.13+(i/60)*.66,Math.sin(a)*.28);o.rotation.set(0,-a,Math.PI/2);o.updateMatrix();g.setMatrixAt(i,o.matrix)}br.add(g)}
  let pow=1,lx=0;m.curls.wind=(x,t)=>still?0:-pow*(.42+.2*Math.sin(t*9+x.b.y*5))*ss(-.9,1.2,x.b.x);
  S.opt=i=>{m.curls.paint(S.cols[i],performance.now());m.hop(3.6)};S.el.addEventListener('pointermove',e=>{m.curls.push(clamp(e.movementX,-30,30)*.09)});tap(S,()=>m.hop());
  return(t,dt)=>{pow=still?0:ss(-.3,.4,Math.sin(t*.8));d.position.x=1.95+(still?0:Math.sin(t*1.1)*.07+pow*.03*Math.sin(t*40));d.position.y=.62+(still?0:Math.sin(t*.9)*.12)+S.py*.1;d.rotation.z=.12+(still?0:Math.sin(t*1.3)*.09);
    air.forEach(o=>{const k=(o.ph+t*.7)%1;o.position.set(d.position.x-.95-k*1.1,d.position.y+Math.sin(k*9+o.ph*20)*.14*k-.1,1.1+Math.sin(o.ph*30)*.2);o.scale.setScalar(.4+k*1.4);o.material.opacity=pow*.55*Math.sin(k*Math.PI)});
    br.position.y=-.95+(still?0:Math.sin(t*1.2+1)*.09);br.rotation.y=t*.4;m.lookAt(S.px,S.py);m.update(t,dt)}
},

cilios(S){
  const m=mascot('gatinho',{eye:1.42,lash:1,glasses:0});m.root.scale.setScalar(1.36);m.root.position.set(-.1,-.55,0);S.scene.add(m.root);ground(S,-1.98,.18);
  const N=9,L=[k=>.21,k=>.31,k=>.15+.27*k],lm=vinyl('#14204f',{roughness:.3}),c=new T.QuadraticBezierCurve3(V(0,0,0),V(.0,.42,.1),V(.12,.92,.46)),lg=new T.TubeGeometry(c,14,.06,8);{const p=lg.attributes.position,q=V();for(let i=0;i<p.count;i++){const k=Math.floor(i/9)/14;c.getPoint(k,q);p.setXYZ(i,mix(p.getX(i),q.x,k*.92),mix(p.getY(i),q.y,k*.92),mix(p.getZ(i),q.z,k*.92))}lg.computeVertexNormals()}
  const A=[];m.eyes.forEach(e=>{for(let i=0;i<N;i++){const k=i/(N-1),a=mix(2.62,.52,k),h=grp(e.g),l=M(lg,lm,h);l.receiveShadow=false;const kk=e.s>0?k:1-k;A.push({e,h,l,a,kk,s:new Spring(0,130,9),d:.5+kk*.7})}
    const [x,y]=[e.s*.36,.58],bw=new T.CatmullRomCurve3([[-.2,-.05*e.s],[0,.05],[.2,.05*e.s]].map(([dx,dy])=>{const X=x+dx,Y=y+dy;return V(X,Y,Math.sqrt(1-X*X-Y*Y)+.03)}));M(new T.TubeGeometry(bw,20,.036,10),vinyl('#4a2b1a'),m.head)});
  const tw=grp(S.scene,1.78,.5,1.3),ch=chrome();const arms=[-1,1].map(s=>{const a=grp(tw);const g=new T.TubeGeometry(new T.CatmullRomCurve3([V(0,1.35,0),V(s*.13,.9,0),V(s*.12,.4,0),V(s*.02,0,0)]),24,.045,10);M(g,ch,a);return a});M(caps(.07,.2),vinyl('#ff8fb1'),tw,0,1.42,0);const held=M(lg,lm,tw,0,-.02,0);held.scale.setScalar(.34);tw.rotation.set(.2,0,-.75);
  const gl=grp(S.scene,-1.7,-1.35,1.05);{const g=vinyl('#3554d1',{roughness:.15,clearcoat:1});for(const s of [-1,1]){const p=[[.1,.1],[.3,.2],[.62,.3],[.6,.02],[.42,-.16],[.18,-.14]].map(([x,y])=>V(s*x,y,0));M(new T.TubeGeometry(new T.CatmullRomCurve3(p,true,'centripetal'),60,.04,12,true),g,gl)}M(caps(.035,.14),g,gl,0,.11,0).rotation.z=Math.PI/2;gl.rotation.set(-.35,.45,.12)}
  let mode=1,t0=0,mv=0;S.opt=i=>{mode=i;t0=0;mv=1;A.forEach(x=>x.s.v-=1.5);m.head&&(m.sq.v+=1)};tap(S,()=>m.hop());
  return(t,dt)=>{t0+=dt;m.lookAt(S.px,S.py);m.update(t,dt);mv=Math.max(0,mv-dt*.8);
    A.forEach(x=>{x.s.to=t0>x.d||still?L[mode](x.kk):0;x.s.step(dt);const b=x.e.b,l=Math.max(.001,x.s.x),rx=.187,ry=.296*b;x.h.position.set(Math.cos(x.a)*rx,Math.sin(x.a)*ry,.035);x.h.rotation.set(mix(1.5,.12,b),0,(x.a-Math.PI/2)*.72);x.l.scale.set(l*(x.e.s*(1)),l,l)});
    tw.position.set(1.62+(still?0:Math.sin(t*1.1)*.06)-mv*.5,.5+(still?0:Math.sin(t*.9)*.1),1.3);const g=.05+.06*Math.abs(Math.sin(t*1.5));arms[0].rotation.z=-g*.3;arms[1].rotation.z=g*.3;gl.position.y=-1.35+(still?0:Math.sin(t*1.3)*.05)}
},

estetica(S){
  const Y=-.95,w=grp(S.scene,0,Y,0),R=1.95,nr=36,na=72,P=[],ix=[];for(let i=0;i<=nr;i++)for(let j=0;j<=na;j++){const r=i/nr*R,a=j/na*Math.PI*2;P.push(Math.cos(a)*r,0,Math.sin(a)*r)}for(let i=0;i<nr;i++)for(let j=0;j<na;j++){const a=i*(na+1)+j,b=a+na+1;ix.push(a,a+1,b,b,a+1,b+1)}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(P,3));g.setIndex(ix);g.computeVertexNormals();const wm=new T.MeshPhysicalMaterial({color:'#5fd0c2',roughness:.06,clearcoat:1,transparent:true,opacity:.74});const water=M(g,wm,w);water.castShadow=false;
  const wh=vinyl('#fff',{roughness:.3});M(new T.TorusGeometry(R+.06,.13,24,90),wh,w).rotation.x=Math.PI/2;const bowl=M(new T.SphereGeometry(R+.06,72,30,0,Math.PI*2,Math.PI*.5,Math.PI*.5),new T.MeshPhysicalMaterial({color:'#e8f8f5',roughness:.25,clearcoat:.8,side:T.DoubleSide}),w);bowl.scale.y=.5;ground(S,Y-1.02,.2);
  const m=mascot('rabo',{hands:1});m.root.scale.setScalar(.92);S.scene.add(m.root);m.hands.forEach((h,i)=>{h.home.set((i?1:-1)*1.12,-.42,.62)});
  const st=grp(S.scene,-1.95,Y+.12,1.15);[[.3,.13],[.23,.11],[.16,.09]].reduce((y,[r,h],i)=>{M(ball(1),vinyl(['#59686b','#7b8a8c','#9fb0b0'][i],{roughness:.6,clearcoat:.1}),st,0,y+h,0).scale.set(r,h,r*.9);return y+h*1.85},-.05);
  const pe=[...Array(9)].map((_,i)=>{const a=i*2.4,r=1.15+.55*((i*.37)%1),o=M(ball(1),vinyl(i%3?'#f7a98a':'#f7b267',{roughness:.6}),w,Math.cos(a)*r,.05,Math.sin(a)*r);o.scale.set(.15,.025,.09);o.rotation.y=a*3;return o});
  const cd=grp(S.scene,1.85,Y+.08,1.25);M(cyl(.22,.22,.42),vinyl('#fff6ea',{roughness:.6}),cd,0,.2,0);const fl=M(ball(1),new T.MeshBasicMaterial({color:'#ffb84d'}),cd,0,.56,0);fl.castShadow=false;const fi=M(ball(1),new T.MeshBasicMaterial({color:'#fff3c4'}),cd,0,.52,.04);fi.castShadow=false;
  const dm=new T.MeshPhysicalMaterial({color:'#4cc9b8',roughness:.04,clearcoat:1}),D=[...Array(22)].map(()=>{const o=M(ball(1),dm,S.scene);o.visible=false;o.v=V();o.big=0;return o}),W=[];let next=1.6,spot=[[.85,1.1],[-.9,1.05],[1.35,.2],[0,1.35]],si=0;
  const free=()=>D.find(d=>!d.visible),add=(x,z)=>{const d=free();if(!d)return;d.visible=true;d.big=1;d.position.set(x,2.6,z);d.v.set(0,0,0)};S.opt=()=>{const p=spot[si++%4];add(...p)};tap(S,()=>S.opt());
  return(t,dt)=>{next-=dt;if(next<0&&!still){next=2.6;S.opt()}
    D.forEach(d=>{if(!d.visible)return;d.v.y-=9*dt;d.position.addScaledVector(d.v,dt);const s=d.big?.13:.05;d.scale.set(s*(1-Math.min(.35,Math.abs(d.v.y)*.05)),s*(1+Math.min(.8,Math.abs(d.v.y)*.11)),s);if(d.position.y<Y&&d.v.y<0){d.visible=false;if(d.big){W.push({x:d.position.x,z:d.position.z,t});if(W.length>5)W.shift();m.sq.v+=1.4;m.joy(1.1);for(let i=0;i<8;i++){const f=free();if(!f)break;const a=i/8*6.28;f.visible=true;f.big=0;f.position.set(d.position.x,Y+.05,d.position.z);f.v.set(Math.cos(a)*.8,2.4+Math.sin(i*5)*.7,Math.sin(a)*.8)}}}});
    const hy=(x,z)=>{let y=still?0:.018*Math.sin(x*3+t*1.6)+.016*Math.cos(z*3.4-t*1.3);for(const q of W){const a=t-q.t,r=Math.hypot(x-q.x,z-q.z),f=r-a*1.5;y+=.15*Math.exp(-f*f*14)*Math.cos(f*13)*Math.exp(-a*1.15)}return y};
    const p=g.attributes.position;for(let i=0;i<p.count;i++)p.setY(i,hy(p.getX(i),p.getZ(i)));p.needsUpdate=true;g.computeVertexNormals();
    pe.forEach((o,i)=>{const a=i*2.4+t*.06,r=1.25+.45*((i*.37)%1);o.position.set(Math.cos(a)*r,.03+hy(Math.cos(a)*r,Math.sin(a)*r),Math.sin(a)*r);o.rotation.y=a*3});
    m.root.position.set(0,Y+.52+hy(0,.9)*.9+(still?0:Math.sin(t*1.4)*.035),0);m.root.rotation.z=still?0:Math.sin(t*1.1)*.05;const f=1+(still?0:Math.sin(t*13)*.08+Math.sin(t*7)*.06);fl.scale.set(.075/f,.15*f,.075/f);fi.scale.set(.04,.08*f,.04);
    m.lookAt(S.px,S.py+.1);m.update(t,dt)}
},

barbearia(S){
  const p=grp(S.scene,-1.42,-.1,-.35),ch=chrome(),st=tex(256,256,(x,w,h)=>{x.fillStyle='#fff';x.fillRect(0,0,w,h);for(let i=-2;i<4;i++){x.fillStyle=i%2?'#d0342c':'#1e40af';x.beginPath();const y=i*128;x.moveTo(0,y+128);x.lineTo(w,y-128);x.lineTo(w,y-64);x.lineTo(0,y+192);x.fill()}});st.wrapS=st.wrapT=T.RepeatWrapping;st.repeat.set(2,1.6);
  M(cyl(.44,.44,2.1),new T.MeshPhysicalMaterial({map:st,roughness:.12,clearcoat:1,clearcoatRoughness:.03}),p);for(const s of [1,-1]){M(cyl(.54,.54,.2),ch,p,0,s*1.12,0);M(new T.TorusGeometry(.52,.07,16,48),ch,p,0,s*1.24,0).rotation.x=Math.PI/2}M(ball(.4),vinyl('#fff4d6',{roughness:.1,emissive:C('#ffd27a'),emissiveIntensity:.35}),p,0,1.58,0);M(ball(.17),ch,p,0,-1.42,0);
  const c=grp(S.scene,.85,-1.75,.15);M(cyl(.62,.72,.12),ch,c,0,.02,0);M(cyl(.13,.16,.42),ch,c,0,.26,0);const s=grp(c,0,.5,0),le=vinyl('#7c2a22',{roughness:.45,clearcoat:.5});M(box(1.7,.3,1.5,.14),le,s,0,.05,0);M(box(1.6,1.75,.3,.14),le,s,0,1.0,-.95).rotation.x=-.12;for(const q of [-1,1]){M(box(.24,.16,1.15,.07),le,s,q*1.0,.62,-.1);M(cyl(.06,.06,.5),ch,s,q*1.0,.33,.2)}M(box(.95,.1,.4,.05),ch,s,0,-.18,.98);
  const m=mascot('topete',{hands:1});m.root.scale.setScalar(.86);m.root.position.set(0,1.1,.1);s.add(m.root);ground(S,-1.8,.2);
  const sc=grp(S.scene,1.85,1.2,.7),bl=[-1,1].map(q=>{const g=grp(sc),sh=new T.Shape();sh.moveTo(-.055,0);sh.lineTo(.055,0);sh.lineTo(.02*q+.0,.95);sh.closePath();M(new T.ExtrudeGeometry(sh,{depth:.03,bevelEnabled:true,bevelSize:.012,bevelThickness:.012,bevelSegments:3}),ch,g,0,0,q*.02);const k=M(cyl(.035,.035,.35),ch,g,-q*.07,-.2,0);k.rotation.z=-q*.35;M(new T.TorusGeometry(.17,.045,14,36),vinyl('#1e40af'),g,-q*.2,-.5,0);return g});M(cyl(.05,.05,.1),gold(),sc).rotation.x=Math.PI/2;sc.rotation.z=.5;
  let sp=.35,to=.35,sn=0;const rot=new Spring(-.18,22,5);rot.to=-.18;let base=-.18;S.opt=i=>{to=i?2.4:.35;m.hop(3.4);rot.v+=i?3.2:1.6};tap(S,()=>{m.hop(4);rot.v+=1.6});
  return(t,dt)=>{sp+=(to-sp)*dt*2;if(!still)st.offset.y-=sp*dt;sn+=dt*(3+sp*5);rot.to=base+S.px*.3;rot.step(dt);s.rotation.y=rot.x;const o=.12+.16*Math.abs(Math.sin(sn));bl[0].rotation.z=o;bl[1].rotation.z=-o;sc.position.y=1.2+(still?0:Math.sin(t*1.2)*.1);sc.rotation.z=.5+(still?0:Math.sin(t*.9)*.12);
    m.swayX.v+=clamp(-rot.v,-6,6)*dt*6;m.lookAt(S.px*.7,S.py);m.update(t,dt)}
},

equipes(S){
  const m=mascot('polvo');m.root.scale.setScalar(.88);m.root.position.y=.3;S.scene.add(m.root);
  const K=['topete','cachos','gatinho','rabo','lenco','barba'],O=K.map((k,i)=>{const a=mascot(k);a.root.scale.setScalar(.46);const g=grp(S.scene);g.add(a.root);return{a,g,i}});
  let sp=1,x=0;S.el.addEventListener('pointermove',e=>{if(e.buttons||e.pointerType=='mouse')x+=clamp(e.movementX,-20,20)*.0012});tap(S,()=>{m.hop();sp=7;O.forEach(o=>setTimeout(()=>o.a.hop(3),o.i*90))});
  return(t,dt)=>{sp+=(1-sp)*dt*1.4;x+=still?0:dt*.22*sp;O.forEach(({a,g,i})=>{const q=x+i/6*Math.PI*2;g.position.set(Math.sin(q)*2.2,-.05+Math.sin(q*2+1)*.1-Math.cos(q)*1.02,Math.cos(q)*1.75);a.lookAt(-Math.sin(q)*.7,.1);a.update(t+i,dt)});m.lookAt(S.px,S.py);m.update(t,dt)}
},

/* páginas de função: a Bolha com o objeto daquela função */
'agendamento-online'(S){
  const m=mascot('bolha',{hands:1});m.root.scale.setScalar(.84);m.root.position.set(-.78,-.92,.95);S.scene.add(m.root);ground(S,-1.82,.18);
  const c=grp(S.scene,.55,.45,-.4);c.rotation.set(-.06,-.3,.05);M(box(2.9,2.75,.3,.22),vinyl('#fff'),c);M(box(2.9,.72,.36,.18),vinyl('#6d4aff'),c,0,1.05,.01);for(const s of [-1,1]){const r=M(new T.TorusGeometry(.17,.05,14,36),chrome(),c,s*.8,1.42,0);r.rotation.y=Math.PI/2}
  const lb=tex(512,128,(x)=>{x.fillStyle='#fff';x.font='700 74px Quicksand,sans-serif';x.textAlign='center';x.fillText('Seu link',256,88)});const l=M(new T.PlaneGeometry(1.7,.42),new T.MeshBasicMaterial({map:lb,transparent:true}),c,0,1.03,.2);l.castShadow=false;
  const days=[...Array(12)].map((_,i)=>{const o=M(box(.52,.44,.14,.07),vinyl('#e9e3ff'),c,-.96+(i%4)*.64,.33-Math.floor(i/4)*.56,.2);o.s=new Spring(0,150,8);return o}),ck=grp(c);{const g=vinyl('#fff');M(new T.TubeGeometry(new T.CatmullRomCurve3([V(-.12,.0,0),V(-.03,-.09,0),V(.13,.1,0)],false,'catmullrom',.05),20,.035,10),g,ck)}
  const seq=[5,2,8,11,0,7];let k=0,n=.8,on=-1;const go=()=>{if(on>=0)days[on].s.to=0;on=seq[k++%6];days[on].s.to=1;m.joy(1)};tap(S,()=>{go();m.hop();n=2});
  return(t,dt)=>{n-=dt;if(n<0){n=2.3;go()}days.forEach((d,i)=>{d.s.step(dt);const s=d.s.x;d.position.z=.2+s*.22;d.scale.setScalar(1+s*.24);d.material.color.set('#e9e3ff').lerp(C(i%2?'#ff6f9b':'#6d4aff'),clamp(s))});const d=days[Math.max(0,on)];ck.position.set(d.position.x,d.position.y,d.position.z+.12);ck.scale.setScalar(Math.max(.001,d.s.x*1.15));
    c.rotation.y=-.3+S.px*.16;c.rotation.x=-.06-S.py*.08;c.position.y=.45+(still?0:Math.sin(t*1.1)*.06);if(on>=0){m.lookAt(clamp(.35+d.position.x*.3),clamp(.45+d.position.y*.4))}m.update(t,dt)}
},
lembretes(S){
  const m=mascot('bolha',{hands:1});m.root.scale.setScalar(.92);m.root.position.set(-.3,-.95,.7);S.scene.add(m.root);ground(S,-1.88,.18);
  const mk=(w,h,col,f,side)=>{const g=grp(S.scene);M(box(w,h,.3,.24),vinyl(col),g);const t=M(new T.ConeGeometry(.17,.36,20),vinyl(col),g,side*(w/2-.3),-h/2-.08,0);t.rotation.z=Math.PI+side*-.5;t.scale.z=.7;const l=M(new T.PlaneGeometry(w*.9,h*.86),new T.MeshBasicMaterial({map:tex(720,Math.round(720*h*.86/(w*.9)),f),transparent:true}),g,0,0,.158);l.castShadow=l.receiveShadow=false;g.s=new Spring(0,110,9);return g};
  const a=mk(2.5,.98,'#fff',(x,w,h)=>{x.fillStyle='#17142b';x.font='700 66px Quicksand,sans-serif';x.fillText('Seu horário é',34,h*.42);x.fillText('amanhã às 14:00',34,h*.76)},-1),b=mk(1.95,.8,'#4fce7f',(x,w,h)=>{x.fillStyle='#07331a';x.font='700 88px Quicksand,sans-serif';x.fillText('Confirmo!',34,h*.63);x.strokeStyle='#0b5c8a';x.lineWidth=13;x.lineCap=x.lineJoin='round';for(const d of [0,40]){x.beginPath();x.moveTo(w-150+d,h*.55);x.lineTo(w-122+d,h*.68);x.lineTo(w-70+d,h*.4);x.stroke()}},1);
  a.position.set(-.75,1.42,-.2);b.position.set(1.15,.42,.2);const bell=grp(S.scene,1.75,-1.1,.9),gd=gold();{const pr=[[0,.5],[.12,.48],[.22,.36],[.26,.1],[.33,-.12],[.42,-.22],[.42,-.28],[0,-.28]].map(([x,y])=>new T.Vector2(x,y));M(new T.LatheGeometry(pr,48),gd,bell);gd.side=T.DoubleSide;M(ball(.1),gd,bell,0,-.32,0);M(new T.TorusGeometry(.08,.03,10,24),gd,bell,0,.55,0)}
  let k=0,r=0;tap(S,()=>{k=0;m.hop()});
  return(t,dt)=>{k+=dt;if(k>6.5)k=0;const w=still?3:k;a.s.to=w>.3&&w<6?1:0;b.s.to=w>1.9&&w<6?1:0;if(Math.abs(w-2)<dt)m.wave(1.6);r=w<1.3?Math.sin(w*34)*.4*(1.3-w):r*.9;bell.rotation.z=-.15+r;[a,b].forEach((g,i)=>{const s=Math.max(.001,g.s.step(dt));g.scale.setScalar(s);g.rotation.set(-S.py*.1,S.px*.2+(i?-.22:.2),(i?-.05:.04)+(still?0:Math.sin(t*1.2+i*2)*.025));g.position.y=(i?.42:1.42)+(still?0:Math.sin(t*1.3+i)*.05)});
    w>1.9?m.lookAt(.8,.7):w>.3?m.lookAt(-.3,1):m.lookAt(S.px,S.py);m.update(t,dt)}
},
'sinal-e-pacotes'(S){
  const m=mascot('bolha',{hands:1});m.root.scale.setScalar(.92);m.root.position.set(-.75,-.93,.5);S.scene.add(m.root);ground(S,-1.86,.2);
  const f=tex(256,256,x=>{x.fillStyle='#f5c04a';x.fillRect(0,0,256,256);x.strokeStyle='#b67a12';x.lineWidth=12;x.beginPath();x.arc(128,128,102,0,7);x.stroke();x.fillStyle='#8a5708';x.font='700 96px Quicksand,sans-serif';x.textAlign='center';x.save();x.translate(128,128);x.rotate(-Math.PI/2);x.fillText('R$',0,34);x.restore()}),side=gold(),face=new T.MeshPhysicalMaterial({map:f,metalness:.35,roughness:.3,clearcoat:.8}),cg=cyl(.44,.44,.13,64),coin=p=>{const o=M(cg,[side,face,face],p);return o};
  const pile=[...Array(5)].map((_,i)=>{const o=coin(S.scene);o.position.set(1.35+Math.sin(i*4)*.05,-1.78+i*.14,.75+Math.cos(i*3)*.05);o.rotation.y=i;return o});
  const cd=grp(S.scene,.85,.85,-.5);M(box(2.5,1.55,.12,.16),vinyl('#6d4aff'),cd);const sl=[...Array(4)].map((_,i)=>{const o=M(cyl(.2,.2,.1),vinyl('#d9ceff'),cd,-.82+i*.55,-.28,.08);o.rotation.x=Math.PI/2;o.s=new Spring(i<1?1:0,150,8);return o});const tl=M(new T.PlaneGeometry(2,.42),new T.MeshBasicMaterial({map:tex(700,147,x=>{x.fillStyle='#fff';x.font='700 78px Quicksand,sans-serif';x.fillText('4 sessões',14,100)}),transparent:true}),cd,-.12,.36,.07);tl.castShadow=false;
  const fly=coin(S.scene);let k=0,n=1;const hit=()=>{n=n>=4?0:n+1;sl.forEach((o,i)=>o.s.to=i<n?1:0);m.sq.v+=1.2;m.joy(1)};tap(S,()=>{k=0;m.hop()});
  return(t,dt)=>{const o=k;k+=dt/2.2;if(k>=1){k-=1;hit()}const u=still?.45:k,h=Math.sin(Math.PI*clamp(u*1.15));fly.position.set(mix(-.0,1.35,clamp(u*1.15)),mix(-.5,-1.06,clamp(u*1.15))+h*2.1,1.35-u*.6);fly.rotation.set(u<.87?u*Math.PI*6+(still?1.2:0):0,0,0);fly.visible=true;
    m.hands[1].pin=V(1.2,-.15+(u<.12?.35:0),.9);sl.forEach(o=>{o.s.step(dt);o.material.color.set('#8f78ff').lerp(C('#ffd35c'),clamp(o.s.x));o.scale.setScalar(1+o.s.x*.16+Math.abs(o.s.v)*.02)});cd.rotation.set(-S.py*.1-.05,-.25+S.px*.2,.07+(still?0:Math.sin(t)*.03));cd.position.y=.85+(still?0:Math.sin(t*1.2)*.06);
    m.lookAt(clamp(fly.position.x*.6+.2),clamp((fly.position.y+.6)*.5,-.5,1));m.update(t,dt)}
},
'financeiro-e-estoque'(S){
  const m=mascot('bolha',{hands:1});m.root.scale.setScalar(.8);m.root.position.set(-1.0,-1.0,1.0);S.scene.add(m.root);ground(S,-1.8,.2);
  const g=grp(S.scene,.55,-1.72,-.2),B=[.8,1.35,1.1,1.9,2.55].map((h,i)=>{const o=M(box(.46,1,.46,.12),vinyl(['#c9bcff','#a893ff','#ff8fb1','#8e73ff','#6d4aff'][i]),g,-1.1+i*.62,0,0);o.h=h;o.s=new Spring(0,70,8);return o});
  const bx=[...Array(3)].map((_,i)=>{const o=grp(S.scene,1.25+(i==2?-.32:i*.0+(i?-.66:0)),-1.5+(i==2?.6:0),1.05);M(box(.6,.56,.56,.06),vinyl('#d8a56b',{roughness:.75,clearcoat:.05}),o);M(box(.14,.575,.575,.02),vinyl('#fff1d6',{roughness:.5}),o);o.s=new Spring(0,120,9);o.y=o.position.y;return o});
  const ar=grp(S.scene,1.95,1.35,.1);{const mt=vinyl('#1fb57a');M(cyl(.09,.09,.6),mt,ar,0,-.2,0);M(new T.ConeGeometry(.26,.4,32),mt,ar,0,.26,0)}
  let k=0;tap(S,()=>{k=0;B.forEach(b=>b.s.x=0);bx.forEach(b=>b.s.x=0);m.hop()});
  return(t,dt)=>{k+=dt;B.forEach((b,i)=>{b.s.to=k>.2+i*.16||still?b.h+(still?0:Math.sin(t*.9+i*1.4)*.1):.05;const h=Math.max(.13,b.s.step(dt));b.scale.y=h;b.position.y=h/2});bx.forEach((b,i)=>{b.s.to=k>1+i*.3||still?1:0;const s=b.s.step(dt);b.position.y=b.y+(1-s)*2.6;b.scale.setScalar(clamp(s*3,.001))});
    g.rotation.y=-.28+S.px*.15;ar.position.y=1.35+(still?0:Math.sin(t*2)*.1);ar.rotation.z=-.5;ar.rotation.y=t*.8;m.lookAt(k<2.4?.8:S.px,k<2.4?.6:S.py);m.update(t,dt)}
}};
