/* Motor 3D: um só contexto WebGL desenha todos os mascotes e cenas; cada lugar da página recebe a imagem pronta num canvas 2D. */
import * as T from 'three';
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import {Spring} from './mola.js';
export {T,RoundedBoxGeometry};
export const still=matchMedia('(prefers-reduced-motion: reduce)').matches;
export const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),C=h=>new T.Color(h);
export const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x)),mix=(a,b,t)=>a+(b-a)*t,ss=(a,b,x)=>{x=clamp((x-a)/(b-a));return x*x*(3-2*x)};
export const outBack=x=>{x=clamp(x);return 1+2.7*(x-1)**3+1.7*(x-1)**2};
export {Spring};

/* ---------- formas ---------- */
const cache={},once=(k,f)=>cache[k]??=f();
const smin=(a,b,k)=>{const h=Math.max(k-Math.abs(a-b),0)/k;return Math.min(a,b)-h*h*h*k/6};
const el=(p,cx,cy,rx,ry,rz)=>{const x=(p.x-cx)/rx,y=(p.y-cy)/ry,z=p.z/rz,l=Math.hypot(x,y,z);return (l-1)*Math.min(rx,ry,rz)};
const SDF={
  ball:p=>p.length()-1,
  bolha:p=>{const k=.05+.4*ss(.25,.7,Math.abs(p.z));return [[-.694,-.065,.694],[.694,-.122,.636],[0,.513,.867],[0,-.354,.694]].reduce((a,[x,y,r])=>smin(a,el(p,x,y,r,r,r*.94),k),el(p,0,0,.86,.86,.9))}, /* os 4 círculos da logo (js/bolha.js, 1 px = .0085): encontro marcado na silhueta, liso no rosto; a 5ª forma só enche o rosto por dentro e não chega à borda */
  barba:p=>smin(p.length()-1,el(p,0,-.42,.86,.62,.84),.3),
  polvo:p=>smin(Math.hypot(p.x,p.y-.12,p.z)-1,el(p,0,-.62,.98,.34,.98),.35)
};
const out=(f,d)=>{let t=2.6;const p=V();for(let i=0;i<60;i++){const e=f(p.copy(d).multiplyScalar(t));if(Math.abs(e)<4e-4)break;t-=e*.85}return t};
/* malha a partir de uma função direção -> ponto, com a normal calculada na própria função */
export function shape(P,w=112,h=80){
  const g=new T.SphereGeometry(1,w,h),p=g.attributes.position,n=g.attributes.normal,d=V(),a=V(),b=V(),u=V(),e=.012;
  for(let i=0;i<p.count;i++){d.fromBufferAttribute(p,i).normalize();a.set(-d.y,d.x,0);if(a.lengthSq()<1e-4)a.set(1,0,0);a.normalize();b.crossVectors(d,a);
    const q=P(d).clone(),q1=P(u.copy(d).addScaledVector(a,e).normalize()).clone().sub(q),q2=P(u.copy(d).addScaledVector(b,e).normalize()).clone().sub(q);
    p.setXYZ(i,q.x,q.y,q.z);q1.cross(q2).normalize();if(q1.dot(d)<0)q1.negate();n.setXYZ(i,q1.x,q1.y,q1.z)}
  return g
}
const bodyGeo=k=>once('b'+k,()=>k=='ball'?new T.SphereGeometry(1,72,54):shape(d=>d.clone().multiplyScalar(out(SDF[k],d)),...(k=='bolha'?[200,150]:[]))); /* a Bolha tem encontros finos entre os círculos: malha mais densa */
/* cabelo: esfera que passa por baixo da pele fora da máscara e por cima dentro dela, com borda arredondada */
const capGeo=(k,body,mask)=>once('c'+k,()=>shape(d=>{const [f,v]=mask(d.x,d.y,d.z);return d.clone().multiplyScalar((body=='ball'?1:out(SDF[body],d))-.05+ss(-.05,.13,f)*(.05+v))},160,120));
const surf=(k,x,y)=>{const f=SDF[k];let z=2.2;const p=V(x,y,z);for(let i=0;i<50;i++){const e=f(p);if(e<5e-4)break;p.z-=e*.9}const s=.004,n=V(f(p.clone().add(V(s)))-f(p.clone().sub(V(s))),f(p.clone().add(V(0,s)))-f(p.clone().sub(V(0,s))),f(p.clone().add(V(0,0,s)))-f(p.clone().sub(V(0,0,s)))).normalize();return [p,n]};
export class Tube extends T.Mesh{ /* tubo que muda de forma a cada quadro */
  constructor(n,m,mat){const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(new Float32Array(n*(m+1)*3),3));g.setAttribute('normal',new T.BufferAttribute(new Float32Array(n*(m+1)*3),3));
    const ix=[];for(let i=0;i<n-1;i++)for(let j=0;j<m;j++){const a=i*(m+1)+j,b=a+m+1;ix.push(a,a+1,b,b,a+1,b+1)}g.setIndex(ix);super(g,mat);this.n=n;this.m=m;this.frustumCulled=false;this.castShadow=true}
  set(pts,rad,flat=1){const {n,m}=this,P=this.geometry.attributes.position,N=this.geometry.attributes.normal,c=new T.CatmullRomCurve3(pts),t=V(),u=V(),b=V(),q=V(),o=V(),ref=V(0,0,1);
    for(let i=0;i<n;i++){const k=i/(n-1);c.getPoint(k,q);c.getTangent(k,t);if(!i){u.crossVectors(ref,t);if(u.lengthSq()<.05)u.set(1,0,0)}u.addScaledVector(t,-u.dot(t)).normalize();b.crossVectors(t,u);const r=rad(k);
      for(let j=0;j<=m;j++){const a=j/m*Math.PI*2,cs=Math.cos(a),sn=Math.sin(a),id=i*(m+1)+j;o.copy(u).multiplyScalar(cs).addScaledVector(b,sn*flat);P.setXYZ(id,q.x+o.x*r,q.y+o.y*r,q.z+o.z*r);o.copy(u).multiplyScalar(cs*flat).addScaledVector(b,sn).normalize();N.setXYZ(id,o.x,o.y,o.z)}}
    P.needsUpdate=N.needsUpdate=true;return this}
}

/* ---------- materiais ---------- */
export const vinyl=(c,o={})=>new T.MeshPhysicalMaterial({color:c,roughness:.38,clearcoat:.55,clearcoatRoughness:.22,...o});
export const chrome=()=>new T.MeshStandardMaterial({color:'#e9e9f2',metalness:1,roughness:.16});
/* pele de bolha: clara no centro, com o anel de cinco cores do app acompanhando a silhueta */
function skin(k,cheeks=1){return once('s'+k+cheeks,()=>{const c=TH[k],m=vinyl('#fff',{roughness:.3,clearcoat:.9,clearcoatRoughness:.12});
  m.onBeforeCompile=s=>{Object.assign(s.uniforms,{r0:{value:C(c.r[0])},r1:{value:C(c.r[1])},r2:{value:C(c.r[2])},r3:{value:C(c.r[3])},r4:{value:C(c.r[4])},b0:{value:C(c.b[0])},b1:{value:C(c.b[1])},ck:{value:C(c.ck)},ch:{value:cheeks}});
    s.vertexShader='varying vec3 vO;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvO=position;');
    s.fragmentShader='varying vec3 vO;uniform vec3 r0,r1,r2,r3,r4,b0,b1,ck;uniform float ch;\n'+s.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
    {vec3 vd=normalize(vViewPosition);float nv=clamp(dot(normal,vd),0.,1.),fr=pow(1.-nv,2.1);
    vec3 base=mix(mix(b1,r1,.3),b0,smoothstep(-.8,.85,vO.y*.8-vO.x*.25+vO.z*.35));
    float a=fract(atan(normal.y,normal.x)/6.28318+.62)*5.;vec3 rm=a<1.?mix(r0,r1,a):a<2.?mix(r1,r2,a-1.):a<3.?mix(r2,r3,a-2.):a<4.?mix(r3,r4,a-3.):mix(r4,r0,a-4.);
    float cd=min(distance(vO.xy,vec2(-.6,-.25)),distance(vO.xy,vec2(.6,-.25)));float cz=ch*step(0.,vO.z)*smoothstep(.27,.04,cd);
    base=mix(mix(b1,r1,.35),base,ch>.5?1.:.35);base=mix(base,ck,cz*.72);diffuseColor.rgb=mix(base,rm,smoothstep(.03,.5,fr));totalEmissiveRadiance+=rm*fr*.3;}`)};
  return m})}
/* ---------- mascote ---------- */
const HAIR={ /* [máscara, volume] por direção */
  franja:(x,y,z)=>{const fr=y-(.36-.055*Math.abs(Math.sin(x*8.2+1.57)))+.0,sd=Math.min(y+.62+.12*Math.abs(x),.3-z*1.0+Math.max(0,Math.abs(x)-.82)*.5);return [z>-.1?Math.max(fr,sd):sd,.085+.11*ss(.5,-.5,y)*ss(.35,-.1,z)]},
  gatinho:(x,y,z)=>[y-(.5+.12*Math.exp(-x*x*40)*-1-.42*Math.abs(x)*Math.abs(x)-.55*(1-ss(-.3,.5,z))),.06],
  rabo:(x,y,z)=>[y-(.52-.2*x*(z>0?1:.4)*-1-.36*x*x-.7*(1-ss(-.35,.45,z))),.065],
  topete:(x,y,z)=>[y-(.44+.13*Math.exp(-x*x*30)*-1-.3*x*x-.75*(1-ss(-.35,.4,z))),.07],
  lenco:(x,y,z)=>[y-(.46-.2*x*x-.6*(1-ss(-.4,.35,z))),.07],
  barba:(x,y,z)=>[Math.min(-.36+.5*x*x+.1*Math.exp(-x*x*14)-y,z+.5),.11]
};
const swirl=()=>once('sw',()=>shape(d=>{const th=Math.atan2(d.x,d.z),ph=Math.acos(clamp(d.y,-1,1));return d.clone().multiplyScalar(1+.05*Math.cos(th+ph*9)*Math.sin(ph))},56,44));
const dots=()=>once('dots',()=>{const c=document.createElement('canvas');c.width=1024;c.height=512;const x=c.getContext('2d');x.fillStyle=TH.lenco.r[0];x.fillRect(0,0,1024,512);x.fillStyle=TH.lenco.r[2];for(let r=0;r<8;r++)for(let i=0;i<18;i++){x.beginPath();x.ellipse((i+(r%2)/2)*57,20+r*44,10/Math.max(.35,Math.sin((20+r*44)/512*Math.PI)),10,0,0,7);x.fill()}const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t});

export function mascot(k,o={}){
  const c=TH[k],bk=SDF[k]?k:'ball',root=new T.Group(),head=new T.Group();root.add(head);
  const add=(g,m,p=head)=>{const x=new T.Mesh(g,m);x.castShadow=true;p.add(x);return x};
  const body=add(bodyGeo(bk),skin(k));body.receiveShadow=true;
  const hm=vinyl(c.x,{roughness:.42,clearcoat:.7,clearcoatRoughness:.28,sheen:.5,sheenColor:C(c.r[4]),sheenRoughness:.5});
  const parts=[],swayX=new Spring(0,90,5.5),swayY=new Spring(0,110,6);

  if(HAIR[k]){const m=k=='lenco'?vinyl('#fff',{map:dots(),roughness:.7,clearcoat:.1}):hm;add(capGeo(k,bk,HAIR[k]),m)}
  if(k=='franja'){/* brilho no cabelo vem do ambiente; volume nas pontas */}
  if(k=='gatinho'||k=='coque'){
    const bun=new T.Group();bun.position.set(0,1.02,-.05);head.add(bun);const b=add(swirl(),hm,bun);b.scale.setScalar(.33);b.position.y=.24;const tie=add(new T.TorusGeometry(.2,.065,16,40),vinyl(c.r[2]),bun);tie.rotation.x=Math.PI/2;
    parts.push(()=>{bun.rotation.z=-swayX.x*.5;bun.scale.y=1+swayY.x*.25});
  }
  if(k=='gatinho'&&o.glasses!==0){
    const gm=vinyl(c.r[0],{roughness:.2,clearcoat:1}),g=new T.Group();head.add(g);
    for(const s of [-1,1]){const pts=[[.1,.16],[.27,.26],[.48,.27],[.7,.35],[.64,.12],[.5,-.08],[.3,-.12],[.13,-.02]].map(([x,y])=>{const [p,n]=surf('ball',s*x*.94,y+.09);return p.addScaledVector(n,.13)});
      add(new T.TubeGeometry(new T.CatmullRomCurve3(pts,true,'centripetal',.5),70,.034,12,true),gm,g);
      const tp=new T.CatmullRomCurve3([pts[3],V(s*1.03,.42,.3),V(s*1.05,.3,-.2)]);add(new T.TubeGeometry(tp,20,.03,8),gm,g)}
    add(new T.TubeGeometry(new T.CatmullRomCurve3([-.1,0,.1].map(x=>{const [p,n]=surf('ball',x,.25+(x?0:.03));return p.addScaledVector(n,.14)})),12,.032,10),gm,g);
    if(o.glasses=='up'){g.rotation.x=-.62;g.scale.setScalar(1.1)}
  }
  if(k=='rabo'){
    const t=new Tube(26,14,hm);head.add(t);const tie=add(new T.TorusGeometry(.13,.075,14,32),vinyl(c.r[0]));tie.position.set(.7,.76,-.12);tie.rotation.set(.2,.9,.2);
    const R=x=>.03+.27*Math.pow(Math.sin(Math.PI*Math.pow(clamp(x,.0,1),.72)*.93+.12),.9);
    parts.push(()=>{const s=swayX.x,u=swayY.x;t.set([V(.62,.7,-.12),V(1.0+s*.1,.98+u*.1,-.16),V(1.36+s*.35,.62+u*.3,-.14),V(1.36+s*.75,.05+u*.5,-.06),V(1.1+s*1.15,-.5+u*.6,.05)],R)});
  }
  if(k=='topete'){
    const t=new Tube(30,18,hm);t.scale.set(1,1,1);head.add(t);const gm=new T.MeshStandardMaterial({color:'#f2c14e',metalness:.75,roughness:.28}),g1=new Tube(26,8,gm),g2=new Tube(26,8,gm);head.add(g1,g2);
    const R=x=>x>.985?.01:.5*Math.pow(1-x,.6)*(.78+.75*x)+.03;
    parts.push(()=>{const s=swayX.x*.5,u=swayY.x*.4,P=[V(-.42,.62,.3),V(-.26,.94+u*.2,.42),V(.1+s*.4,1.16+u*.5,.44),V(.5+s*.8,1.3+u*.8,.4),V(.8+s,1.2+u,.34)];t.set(P,R);
      const L=(f,z)=>P.map((p,i)=>{const r=R(i/4);return V(p.x-.18*r,p.y+r*f,p.z+r*z)});g1.set(L(.5,.88),x=>.026*Math.sin(Math.PI*clamp(x*.9+.05)));g2.set(L(.02,1.0),x=>.02*Math.sin(Math.PI*clamp(x*.9+.05)))});
    for(const s of [-1,1]){const b=add(new T.CapsuleGeometry(.07,.24,8,16),hm);b.position.set(s*.94,.17,.3);b.rotation.z=s*.1}
  }
  let curls;if(k=='cachos'){
    const B=[];const N=150;for(let i=0;i<N;i++){const y=1-2*(i+.5)/N,r=Math.sqrt(1-y*y),a=i*2.39996,x=Math.cos(a)*r,z=Math.sin(a)*r;if(y>-.62&&(z<.1||y>.62-.0*x)&&!(z>.0&&y<.62))B.push(V(x,y,z).multiplyScalar(z>.1?1.03:1.08))}
    for(let i=0;i<9;i++){const a=(i/8-.5)*2.15;B.push(V(Math.sin(a)*.86,.66-.36*Math.abs(a/1.07)**2.2,Math.cos(a)*.66).normalize().multiplyScalar(1.04))}
    for(const s of [-1,1])for(let i=0;i<4;i++)B.push(V(s*(1.02-.02*i),.3-.27*i,.12+.02*i));
    const im=new T.InstancedMesh(swirl(),vinyl('#fff',{roughness:.45,clearcoat:.6,clearcoatRoughness:.3}),B.length);im.castShadow=true;im.frustumCulled=false;head.add(im);
    const X=B.map((b,i)=>({b,r:.25+.05*Math.sin(i*7.3),s:new Spring(0,70+40*Math.abs(Math.sin(i*3.1)),4.6),u:new Spring(0,80+40*Math.abs(Math.sin(i*5.7)),5),q:new T.Quaternion().setFromEuler(new T.Euler(i*1.7,i*2.3,i*.9)),c:C(c.x),to:C(c.x),at:0}));
    const M=new T.Matrix4(),P=V(),S=V();curls={X,paint(h,now){const a=C(h[0]),b=C(h[1]);X.forEach((x,i)=>{x.to=a.clone().lerp(b,clamp(.55-x.b.y*.6+.18*Math.sin(i*4)));x.at=now+(1-x.b.y)*260})},push(v){X.forEach((x,i)=>x.s.v+=v*(.7+.6*Math.abs(Math.sin(i))))}};
    curls.paint(o.hair||['#3b2418','#6b3f27'],0);X.forEach(x=>x.c.copy(x.to));
    parts.push((t,dt,now)=>{X.forEach((x,i)=>{x.s.to=swayX.x*.9+(curls.wind?curls.wind(x,t):0);x.u.to=swayY.x*.8;x.s.step(dt);x.u.step(dt);if(now>=x.at)x.c.lerp(x.to,1-Math.exp(-dt*7));const l=.35+Math.max(0,.6-x.b.y*.5);P.copy(x.b);P.x+=x.s.x*l*.5;P.y+=x.u.x*l*.4;S.setScalar(x.r*(1+x.u.x*.12));M.compose(P,x.q,S);im.setMatrixAt(i,M);im.setColorAt(i,x.c)});im.instanceMatrix.needsUpdate=true;im.instanceColor.needsUpdate=true});
  }
  if(k=='lenco'){const b=vinyl(c.r[3],{roughness:.7,clearcoat:.1}),kn=new T.Group();kn.position.set(0,1.05,.16);head.add(kn);for(const s of [-1,1]){const w=add(bodyGeo('ball'),b,kn);w.scale.set(.27,.15,.12);w.position.set(s*.25,.08,0);w.rotation.z=s*.45;parts.push(()=>{w.rotation.z=s*.45+swayY.x*s*.6})}add(bodyGeo('ball'),b,kn).scale.setScalar(.12);
    for(const s of [-1,1]){const e=add(new T.TorusGeometry(.12,.03,12,36),new T.MeshStandardMaterial({color:c.r[2],metalness:.6,roughness:.25}));e.position.set(s*1.0,-.36,.16);parts.push(()=>{e.rotation.z=-swayX.x;e.rotation.y=.5*s})}}
  if(k=='barba'){for(const s of [-1,1]){const m=add(bodyGeo('ball'),hm);const [p,n]=surf('barba',s*.15,-.12);m.position.copy(p);m.lookAt(p.clone().add(n));m.scale.set(.18,.075,.08);m.rotateZ(-s*.28)}}
  if(k=='polvo'){const sk=skin(k,0),N=8,A=[...Array(N)].map((_,i)=>{const t=new Tube(18,12,sk);t.receiveShadow=true;head.add(t);return t});
    parts.push(t=>A.forEach((a,i)=>{const h=(i+.5)/N*Math.PI*2,w=Math.sin(t*1.9+i*1.3),w2=Math.sin(t*1.9+i*1.3-1),cx=Math.sin(h),cz=Math.cos(h),e=1.02+.1*w-swayY.x*.12;a.set([V(cx*.6,-.5,cz*.6),V(cx*.86,-.86,cz*.86),V(cx*(e+.05),-1.12+.03*w,cz*(e+.05)),V(cx*(e+.3)+swayX.x*.1,-1.12+.14*w2,cz*(e+.3)),V(cx*(e+.42)+swayX.x*.2,-.98+.24*w2,cz*(e+.42))],x=>.27*(1-x*.5)*Math.sqrt(clamp((1.0-x)*7,.002,1)))}))}

  /* rosto */
  const em=once('eye'+k,()=>{const m=new T.MeshPhysicalMaterial({color:c.eye,roughness:.08,clearcoat:1,clearcoatRoughness:.02});m.onBeforeCompile=s=>{s.uniforms.lo={value:C(c.r[0]).lerp(C('#fff'),.15)};s.vertexShader='varying float vY;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvY=position.y;');s.fragmentShader='varying float vY;uniform vec3 lo;\n'+s.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb*.45,lo,smoothstep(.1,-1.,vY)*.6);')};return m});
  const line=vinyl(C(c.eye),{roughness:.2,clearcoat:1}),white=once('wh',()=>new T.MeshBasicMaterial({color:'#fff'}));
  const es=o.eye||1,eyes=[-1,1].map(s=>{const g=new T.Group(),open=new T.Group(),hap=new T.Group();g.add(open,hap);head.add(g);
    const e=add(bodyGeo('ball'),em,open);e.castShadow=false;e.scale.set(.135*es,.21*es,.07);const a=add(bodyGeo('ball'),white,open);a.castShadow=false;a.scale.set(.056*es,.075*es,.02);a.position.set(-.04*es,.085*es,.063);const b=add(bodyGeo('ball'),white,open);b.castShadow=false;b.scale.set(.028*es,.028*es,.012);b.position.set(.05*es,-.095*es,.06);
    const h=add(new T.TorusGeometry(.14,.045,12,28,Math.PI*.86),line,hap);h.castShadow=false;h.rotation.z=Math.PI*.07;h.position.set(0,-.05,.012);hap.visible=false;
    return {s,g,open,hap,x:s*.317*(es>1?1.06:1),y:.117}});
  const mouth=new T.Group();head.add(mouth);{const [p,n]=surf(bk,0,-.25);mouth.position.copy(p).addScaledVector(n,.005);mouth.lookAt(p.clone().add(n))}
  const cap=(m,r,t,a)=>[0,a].forEach(q=>{const b=add(bodyGeo('ball'),line,m);b.castShadow=false;b.scale.setScalar(t);b.position.set(Math.cos(q)*r,Math.sin(q)*r,0)});eyes.forEach(e=>cap(e.hap.children[0],.14,.045,Math.PI*.86));
  const smile=add(new T.TorusGeometry(.1,.027,12,24,Math.PI*.72),line,mouth);smile.castShadow=false;smile.rotation.z=Math.PI*1.14;smile.position.y=.07;cap(smile,.1,.027,Math.PI*.72);
  const joy=new T.Group();joy.position.y=.03;mouth.add(joy);const half=once('half',()=>{const g=new T.SphereGeometry(1,28,18,0,Math.PI*2,Math.PI/2,Math.PI/2);return g});const jo=add(half,line,joy);jo.castShadow=false;jo.scale.set(.15,.17,.045);const lid=add(new T.CircleGeometry(1,28),line,joy);lid.rotation.x=-Math.PI/2;lid.scale.set(.15,.045,1);lid.castShadow=false;const tg=add(bodyGeo('ball'),vinyl('#ff7d98'),joy);tg.castShadow=false;tg.scale.set(.08,.055,.04);tg.position.set(0,-.1,.02);joy.scale.setScalar(.001);

  const hands=o.hands?[-1,1].map(s=>{const h=add(bodyGeo('ball'),skin(k,0),root);h.scale.set(.23,.25,.21);h.home=V(s*(bk=='bolha'?1.34:1.16),-.5,.42);h.position.copy(h.home);h.to=h.home.clone();h.hold=0;return h}):[];

  const lx=new Spring(0,70,13),ly=new Spring(0,70,13),sq=new Spring(0,260,11),jy=new Spring(0,170,15),spin=new Spring(0,60,12);let nb=1+Math.random()*3,hy=0,hv=0,happy=0,pr=0,seed=Math.random()*9,wave=0;
  const api={k,root,head,body,eyes,hands,curls,lx,ly,sq,spin,swayX,swayY,idle:1,lookAt(x,y){lx.to=clamp(x,-1.2,1.2);ly.to=clamp(y,-1,1)},
    hop(v=4.2){if(hy<=0){hv=v;sq.v-=2.2}happy=Math.max(happy,1.5)},joy(s=1.5){happy=Math.max(happy,s)},wave(s=1.8){wave=s;happy=Math.max(happy,s)},turn(){spin.to+=Math.PI*2},
    update(t,dt){
      const w=t+seed;lx.step(dt);ly.step(dt);sq.step(dt);jy.to=happy>0?1:0;jy.step(dt);happy-=dt;wave-=dt;spin.step(dt);
      if(hv||hy>0){hv-=13*dt;hy+=hv*dt;if(hy<=0){hy=0;sq.v+=Math.min(4,-hv*1.0);hv=0}}
      const br=still?0:Math.sin(w*2.1)*.016*api.idle,st=clamp(hv*.03,-.12,.12);head.scale.set(1-br*.6+sq.x*.55-st*.5,1+br-sq.x*.8+st,1-br*.6+sq.x*.55-st*.5);head.position.y=hy-(1-head.scale.y)*.9;
      const ry=lx.x*.5+spin.x+(still?0:Math.sin(w*.7)*.05*api.idle),rz=(still?0:Math.sin(w*1.05)*.035*api.idle)-lx.x*.06;head.rotation.set(-ly.x*.34,ry,rz);
      const om=(ry-pr)/Math.max(dt,.004);pr=ry;swayX.v-=clamp(om,-9,9)*dt*9;swayX.to=rz*.6+(still?0:Math.sin(w*1.3)*.05);swayX.step(dt);swayY.v-=hv*dt*5;swayY.step(dt);swayX.x=clamp(swayX.x,-.9,.9);swayY.x=clamp(swayY.x,-.9,.9);
      nb-=dt;let b=1;if(!still&&nb<.0){const q=-nb/.17;b=q<1?Math.max(.06,Math.abs(Math.cos(q*Math.PI))):1;if(q>=1)nb=Math.random()<.2?.12:1.8+Math.random()*3.4}
      const hp=jy.x>.5&&!o.lash;eyes.forEach(e=>{const [p,n]=surf(bk,e.x+lx.x*.055,e.y+ly.x*.05);e.g.position.copy(p).addScaledVector(n,-.012);e.g.lookAt(head.localToWorld(p.clone().add(n)));e.open.visible=!hp;e.hap.visible=hp;e.open.scale.y=b*(1+.08*jy.x);e.b=b});
      const j=clamp(jy.x,0,1.15);joy.scale.setScalar(Math.max(.001,j));smile.visible=j<.35;
      hands.forEach((h,i)=>{const s=i?1:-1;h.to.copy(h.home);h.to.y+=Math.sin(w*2.1+i)*.05+hy;if(wave>0&&i){h.to.set(h.home.x+.18+Math.sin(t*13)*.14,.55+hy,.5)}else if(happy>0)h.to.y+=.4;if(h.pin)h.to.copy(h.pin);h.position.lerp(h.to,1-Math.exp(-dt*11))});
      parts.forEach(f=>f(w,dt,performance.now()));
    }};
  return api
}

/* ---------- lugares na página ---------- */
let R,env,cv,bad=false;const slots=new Set();
function boot(){
  if(R||bad)return !bad;try{cv=document.createElement('canvas');R=new T.WebGLRenderer({canvas:cv,alpha:true,antialias:true,powerPreference:'high-performance'})}catch{bad=true;return false}
  R.setSize(512,512,false);R.outputColorSpace=T.SRGBColorSpace;R.toneMapping=T.NoToneMapping;R.shadowMap.enabled=true;R.shadowMap.type=T.PCFShadowMap;R.setClearColor(0,0);
  cv.addEventListener('webglcontextlost',e=>{e.preventDefault();bad=true;slots.forEach(s=>s.el.classList.remove('on3'));document.documentElement.classList.add('no3')});
  cv.addEventListener('webglcontextrestored',()=>{bad=false;document.documentElement.classList.remove('no3');slots.forEach(s=>{s.n=0;s.dirty=true})});
  const s=new T.Scene(),q=(c,k,w,h,p)=>{const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({color:C(c).multiplyScalar(k),side:T.DoubleSide}));m.position.set(...p);m.lookAt(0,0,0);s.add(m)};
  s.add(new T.Mesh(new T.SphereGeometry(20,32,24),new T.MeshBasicMaterial({color:C('#d6d1e4').multiplyScalar(.8),side:T.BackSide})));
  q('#ffffff',7,9,6,[-6,9,7]);q('#fff3e4',3.2,3,11,[12,2,3]);q('#e6e0ff',3,10,3,[0,-3,-12]);q('#ffffff',2.4,4,4,[4,8,8]);q('#8d86a8',.6,30,30,[0,-14,0]);
  const g=new T.PMREMGenerator(R);env=g.fromScene(s,.03).texture;g.dispose();return true
}
export function slot(el,build,o={}){
  if(!boot())return null;
  const c=document.createElement('canvas'),x=c.getContext('2d');c.className='c3';c.setAttribute('aria-hidden','true');el.append(c);
  const scene=new T.Scene();scene.environment=env;scene.environmentIntensity=.5;const cam=new T.PerspectiveCamera(o.fov||28,1,.1,60);cam.position.set(...(o.cam||[0,0,6]));cam.lookAt(...(o.at||[0,0,0]));
  const key=new T.DirectionalLight('#fff',1.55);key.position.set(-3.2,5,5.5);scene.add(key,new T.HemisphereLight('#fff','#e9e2f6',.85));
  if(o.shadow){key.castShadow=true;key.shadow.mapSize.set(1024,1024);key.shadow.radius=6;key.shadow.bias=-.0006;key.shadow.normalBias=.03;const s=key.shadow.camera;s.left=s.bottom=-4;s.right=s.top=4;s.near=1;s.far=18}
  const S={el,c,x,scene,cam,key,on:false,live:o.live!==false,half:o.half|0,rl:el.offsetLeft||0,f:slots.size,px:0,py:0,n:0,dirty:true,w:0,h:0,t0:0,dead:false};
  S.up=build(S);
  /* compila os shaders sem travar a página (o desenho do SVG segue à mostra até o primeiro quadro 3D) */S.ready=!R.compileAsync;if(R.compileAsync)R.compileAsync(scene,cam).then(()=>{S.ready=true;S.dirty=true},()=>{S.ready=true});
  S.io=new IntersectionObserver(e=>{S.on=e[e.length-1].isIntersecting;if(S.on)S.dirty=true},{rootMargin:'60px'});S.io.observe(el);
  S.ro=new ResizeObserver(()=>{const d=Math.min(devicePixelRatio||1,matchMedia('(pointer:coarse)').matches?1.5:2),b=c.getBoundingClientRect(),W=c.offsetWidth,H=c.offsetHeight;if(!W)return;const k=Math.min(d,1300/Math.max(W,H));S.w=Math.round(W*k);S.h=Math.round(H*k);S.dirty=true});S.ro.observe(c);
  slots.add(S);S.kill=()=>{S.dead=true;S.io.disconnect();S.ro.disconnect();slots.delete(S);scene.traverse(m=>{if(m instanceof Tube||m.isInstancedMesh){m.geometry!==cache.sw&&m.geometry.dispose()}});key.shadow.map?.dispose();c.remove()};
  if(!raf){raf=requestAnimationFrame(tick)}return S
}
function draw(S){
  if(!S.w)return;if(cv.width<S.w||cv.height<S.h)R.setSize(Math.max(cv.width,S.w),Math.max(cv.height,S.h),false);
  if(S.c.width!=S.w||S.c.height!=S.h){S.c.width=S.w;S.c.height=S.h;S.cam.aspect=S.w/S.h;S.cam.updateProjectionMatrix()}
  R.setViewport(0,0,S.w,S.h);R.setScissor(0,0,S.w,S.h);R.setScissorTest(true);R.render(S.scene,S.cam);
  S.x.clearRect(0,0,S.w,S.h);S.x.drawImage(cv,0,cv.height-S.h,S.w,S.h,0,0,S.w,S.h);if(!S.n++)S.el.classList.add('on3')
}
let raf=0,last=0,mx=innerWidth/2,my=innerHeight/2,moved=-1e4;addEventListener('pointermove',e=>{mx=e.clientX;my=e.clientY;moved=performance.now()},{passive:true});
function tick(now){
  raf=requestAnimationFrame(tick);if(document.hidden||bad)return;const dt=Math.min(.033,(now-last)/1000||.016);last=now;
  for(const S of slots){if(!S.on||!S.w||!S.ready)continue;if((still||!S.live)&&!S.dirty)continue;if(S.half&&S.live&&!still&&(S.f=(S.f+1)%S.half))continue;
    const near=now-moved<3500,r=near?S.el.getBoundingClientRect():null;/* sem ponteiro por perto não mede o lugar a cada quadro: forçava layout em toda rolagem */S.px=near?clamp((mx-r.left-r.width/2)/Math.max(260,r.width*.9),-1.2,1.2):Math.sin(now/1700+S.rl)*.35;S.py=near?clamp((r.top+r.height/2-my)/Math.max(260,r.height*.9),-1,1):Math.sin(now/2300)*.15;
    if(still||!S.live){S.px=S.py=0;for(let i=0;i<(S.n?20:90);i++)S.up((S.t0+=.033),.033,S);S.dirty=false}else{const q=S.half?dt*S.half:dt;S.up((S.t0+=q),q,S)}draw(S)}
}
export const stats=()=>({slots:slots.size,tri:R?.info.render.triangles,geo:R?.info.memory.geometries});
