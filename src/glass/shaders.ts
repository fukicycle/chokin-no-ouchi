// ガラスを描く計算（WebGL2）。ここは「光がどう通るか」だけを書く。何をどこに置くかは skins.ts と Vessel.tsx。
//
// 1. PHOTON … 光の粒を格子で飛ばし、ガラスの面で曲げて、地のどこに落ちるかを描く（集光模様）。
//    格子が縮んだ所ほど明るい。赤・緑・青で曲がり方が違うので、光の縁に虹が出る
// 2. GLASS … 目からの光を波長ごとに曲げて、奥の景色（地・影・集光模様・水）を見せる。
//    表面には窓の明かりが映り込み、縁ほど強く映る（フレネル）
// 3. SCENE … 地の景色。昼は窓からの光と葉の影、夜は遠い街の灯

export const VERT = `#version 300 es
in vec2 a; void main(){ gl_Position=vec4(a,0.,1.); }`;

/** 形と水面。1 と 2 の両方で使う。長さの単位は画面の px、y は下向き */
const SHAPE = `
uniform vec2 uSize;      // 幅・高さ
uniform vec4 uForm;      // 角丸, 面取りの幅, 厚み, まんなかのふくらみ
uniform vec2 uBase;      // 底板の厚み, 地からの浮き
uniform vec4 uCav;       // 器の空洞：内側への距離（0 で空洞なし）, 奥行き, 水面の高さ(px), 満ち引きの位相
uniform vec4 uWave;      // 水面のゆれ（1〜4次のうねり）
uniform vec3 uSigma;     // 水が吸う色
uniform vec3 uTint;      // ガラスが吸う色

float box(vec2 p, vec2 h, float r){ vec2 d=abs(p)-h+r; return length(max(d,0.))+min(max(d.x,d.y),0.)-r; }
float dome(float t){ t=clamp(t,0.,1.); float u=1.-t; return pow(max(1.-u*u*sqrt(u),0.),.5); }
float height(vec2 p){
  vec2 h=uSize*.5; float d=-box(p,h,uForm.x);
  vec2 q=p/h;
  return uForm.z*dome(d/uForm.y)+uForm.w*(1.-q.x*q.x)*(1.-q.y*q.y);
}
vec3 normalAt(vec2 p){
  const float e=.6;
  vec2 g=vec2(height(p+vec2(e,0.))-height(p-vec2(e,0.)),height(p+vec2(0.,e))-height(p-vec2(0.,e)))/(2.*e);
  return normalize(vec3(-g,1.));
}
float cavity(vec2 p){ return box(p,uSize*.5-uCav.x,max(uForm.x-uCav.x*.72,6.)); }
float surface(float x){
  float u=(x/(uSize.x-2.*uCav.x)+.5)*3.14159265;
  // 器の縁では、水が少しせり上がる
  float e=max(uSize.x*.5-uCav.x-abs(x),0.);
  return uCav.z+uWave.x*cos(u)+uWave.y*cos(2.*u)+uWave.z*cos(3.*u)+uWave.w*cos(5.*u)-3.2*exp(-e/5.);
}
`;

export const PHOTON_VERT = `#version 300 es
precision highp float;
in vec2 a;               // 0〜1 の格子
uniform vec2 uArea;      // 描く範囲（影と光がはみ出す分を含む）
uniform vec3 uLight;     // 光の進む向き
uniform float uIor;
${SHAPE}
out vec2 vFrom; out vec2 vTo; out float vIn; out vec3 vTint;
void main(){
  vec2 p=(a-.5)*uSize;
  vec3 n=normalAt(p);
  float h=height(p);
  vec3 t=refract(uLight,n,1./uIor);
  vec3 o=refract(t,vec3(0.,0.,1.),uIor);
  vec2 q=p+t.xy/max(-t.z,.05)*(h+uBase.x);
  vTint=exp(-uTint*(h+uBase.x)*.05/max(-t.z,.2));
  vIn=-box(p,uSize*.5,uForm.x);
  if(uCav.x>0.){
    float c=cavity(q);
    float s=surface(q.x);
    float water=smoothstep(1.5,-1.5,c)*smoothstep(-1.,1.,q.y-s);
    vTint*=mix(vec3(1.),exp(-uSigma*uCav.y*.055),water);
    // 水面の縁は小さなレンズになって、光を一本の線に集める
    float k=(q.y-s)/7.; q.y+=k*exp(-k*k)*9.*smoothstep(0.,-8.,c);
  }
  if(dot(o,o)<.5) vIn=-1.;
  q+=o.xy/max(-o.z,.08)*uBase.y;
  vFrom=p; vTo=q;
  vec2 c=q/uArea*2.; gl_Position=vec4(c.x,-c.y,0.,1.);
}`;

export const PHOTON_FRAG = `#version 300 es
precision highp float;
in vec2 vFrom; in vec2 vTo; in float vIn; in vec3 vTint; out vec4 o;
uniform vec3 uBand; uniform float uGain;
void main(){
  if(vIn<0.) discard;
  float was=length(cross(vec3(dFdx(vFrom),0.),vec3(dFdy(vFrom),0.)));
  float now=length(cross(vec3(dFdx(vTo),0.),vec3(dFdy(vTo),0.)));
  o=vec4(uBand*vTint*min(was/max(now,1e-4),7.)*.93*uGain,1.);
}`;

/** 地の景色。部品のガラスからも、画面の地からも、同じものが見える */
const GROUND = `
uniform vec3 uG1,uG2; uniform vec2 uScreen; uniform float uDark, uPlain;
float rnd(float n){ return fract(sin(n*127.1)*43758.5453); }
vec3 lin(vec3 c){ return pow(max(c,0.),vec3(2.2)); }
vec3 enc(vec3 c){ return pow(max(c,0.),vec3(1./2.2)); }
vec3 ground(vec2 p){
  vec2 u=p/uScreen;
  vec3 c=mix(uG1,uG2,clamp(dot(u,vec2(.36,.76)),0.,1.));
  if(uPlain>.5) return lin(c);
  if(uDark<.5){
    // 窓からの光：斜めに差す四つの明るい面と、桟の影
    vec2 q=p-vec2(uScreen.x*.60,uScreen.y*.47); q=vec2(q.x+q.y*.46,q.y-q.x*.16)/uScreen.x;
    vec2 w=abs(abs(q)-vec2(.215,.36));
    float s=.05;
    float pane=smoothstep(.195+s,.195-s,w.x)*smoothstep(.335+s,.335-s,w.y);
    // 風に揺れる葉の影（描いたあとは動かない）
    float leaf=0.;
    for(float i=0.;i<22.;i++){
      vec2 c0=vec2(rnd(i)*1.25-.5,rnd(i+40.)*1.5-.95); float a=rnd(i+80.)*2.2-.4;
      vec2 r=q-c0; r=vec2(cos(a)*r.x+sin(a)*r.y,-sin(a)*r.x+cos(a)*r.y);
      float l=length(r/vec2(.155,.047+.02*rnd(i+9.)));
      leaf=max(leaf,(1.-smoothstep(.2,1.5,l))*(.55+.45*rnd(i+3.)));
    }
    float lightIn=pane*(1.-.5*leaf);
    c=mix(c*vec3(.95,.972,.982),mix(c,vec3(1.,.998,.98),.7),lightIn*smoothstep(.02,.2,u.y));
  } else {
    // 遠い街の灯：大きくぼけた光の玉
    for(float i=0.;i<15.;i++){
      vec2 c0=vec2(rnd(i+5.),.16+.84*rnd(i+31.))*uScreen; float r=uScreen.x*(.035+.075*rnd(i+17.));
      float d=length(p-c0)/r, k=rnd(i+61.);
      vec3 h=k<.45?vec3(.16,.62,.55):k<.75?vec3(.22,.42,.78):vec3(.95,.62,.30);
      float disc=smoothstep(1.06,.94,d)*(.62+.38*smoothstep(.55,1.,d));
      c+=h*disc*(.055+.075*rnd(i+71.));
    }
  }
  return lin(c);
}
`;

export const SCENE_FRAG = `#version 300 es
precision highp float; out vec4 o; uniform float uScale;
${GROUND}
void main(){
  vec2 p=vec2(gl_FragCoord.x,uScreen.y*uScale-gl_FragCoord.y)/uScale;
  vec3 c=enc(ground(p));
  c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.;
  o=vec4(c,1.);
}`;

export const GLASS_FRAG = `#version 300 es
precision highp float; out vec4 o;
uniform vec2 uArea, uAt;      // 描く範囲と、画面の中での中心
uniform float uScale, uOpaque, uGlow, uSun;
uniform vec3 uLight, uBody;  // uBody：色ガラスが内側から返す光
uniform sampler2D uMap;
${SHAPE}${GROUND}
const int BANDS=7;
vec3 band(float t){ // 波長ごとの色。足すと白
  vec3 c=vec3(smoothstep(.45,.95,t)+.0*t,1.-smoothstep(.0,.5,abs(t-.5)),smoothstep(.55,.05,t));
  return c;
}
vec3 lamp(vec2 p){
  vec2 u=p/uArea+.5; if(u.x<0.||u.y<0.||u.x>1.||u.y>1.) return vec3(1.);
  // 太陽には大きさがあるので、光の縁は少しだけにじむ
  vec2 e=vec2(1.5)/uArea; vec2 v=vec2(u.x,1.-u.y);
  vec3 far=texture(uMap,v+vec2(e.x*2.,0.)).rgb+texture(uMap,v-vec2(e.x*2.,0.)).rgb+texture(uMap,v+vec2(0.,e.y*2.)).rgb+texture(uMap,v-vec2(0.,e.y*2.)).rgb;
  return texture(uMap,v).rgb*.2+far*.08+(texture(uMap,v+e).rgb+texture(uMap,v-e).rgb+texture(uMap,v+vec2(e.x,-e.y)).rgb+texture(uMap,v+vec2(-e.x,e.y)).rgb)*.12;
}
// shade：影の濃さ。ガラスの中から見る影は、まわりの光が回りこんで淡い
vec3 lit(vec2 p,float shade){
  vec3 g=ground(p+uAt), m=lamp(p); m=mix(max(m,1.),m,shade);
  // 影では空の明かりだけが残り、集まった光は地を白く照らす
  return g*mix(vec3(1.),min(m,1.),uSun)+max(m-1.,0.)*(g*.55+.45*uGlow)*uSun;
}
vec3 sky(vec3 r){
  // 映り込む部屋：左上に大きな窓、右下に細い明かり
  vec3 c=uDark>.5?vec3(.075,.115,.135):mix(vec3(.70,.84,.89),vec3(.97,1.,1.),smoothstep(-.6,.9,-r.y+r.z*.4));
  vec2 u=r.xy/max(r.z+.35,.08);
  vec2 w=abs(u-vec2(-.86,-1.02)); float win=smoothstep(.56,.50,w.x)*smoothstep(.62,.56,w.y);
  win*=smoothstep(.015,.04,w.x)*smoothstep(.015,.04,w.y);
  float strip=smoothstep(.10,.04,abs(dot(u,normalize(vec2(1.,1.25)))-1.55))*smoothstep(1.5,.7,abs(dot(u,normalize(vec2(-1.25,1.)))));
  return c+win*(uDark>.5?vec3(2.7,3.0,3.1):vec3(4.2,4.25,4.2))+strip*(uDark>.5?vec3(1.,1.45,1.5):vec3(1.7,1.8,1.9));
}
float ripple(vec2 p,float t){ // 水の中にゆらぐ光の網
  vec2 q=p/46., i=q; float c=1.;
  for(int n=0;n<4;n++){ float k=t*(1.-(3.5/float(n+1))); i=q+vec2(cos(k-i.x)+sin(k+i.y),sin(k-i.y)+cos(k+i.x)); c+=1./length(vec2(q.x/(sin(i.x+k)/.35),q.y/(cos(i.y+k)/.35))); }
  c/=4.; c=1.17-pow(c,1.4); return pow(abs(c),8.);
}
void main(){
  vec2 p=(vec2(gl_FragCoord.x,uArea.y*uScale-gl_FragCoord.y)/uScale)-uArea*.5;
  float d=box(p,uSize*.5,uForm.x), px=1./uScale;
  float in_=clamp(.5-d/px,0.,1.);
  vec3 g=ground(p+uAt), out_=lit(p,1.), col=out_;
  if(in_>0.){
    vec2 pin=p*(d>-px?1.-px/max(length(p),1.):1.);
    vec3 n=normalAt(pin); float h=height(pin), depth=h+uBase.x;
    float cav=1., water=0., s=0., back=0.; vec2 bend=vec2(0.); float room=0.;
    if(uCav.x>0.){
      // 空洞：ガラスの中のもう一枚の面。空のところは強く、水のところは弱く光を曲げる
      cav=cavity(p); const float e=.6; float w=13.;
      #define ROOM(q) (uCav.y*dome(-cavity(q)/w))
      room=ROOM(p);
      bend=vec2(ROOM(p+vec2(e,0.))-ROOM(p-vec2(e,0.)),ROOM(p+vec2(0.,e))-ROOM(p-vec2(0.,e)))/(2.*e);
      s=surface(p.x); float inside=smoothstep(.6,-.6,cav);
      water=inside*smoothstep(-.7,.7,p.y-s);
      float half_=uSize.x*.5-uCav.x, x=clamp(p.x/half_,-1.,1.);
      float rim=s-9.*sqrt(max(1.-x*x,0.));
      back=inside*(1.-water)*smoothstep(-.7,.7,p.y-rim);
    }
    vec3 acc=vec3(0.), sum=vec3(0.);
    for(int i=0;i<BANDS;i++){
      float t=float(i)/float(BANDS-1); float ior=1.62-.16*t;
      vec3 b=band(t); sum+=b;
      vec3 r=refract(vec3(0.,0.,-1.),n,1./ior); vec3 x=refract(r,vec3(0.,0.,1.),ior);
      vec2 q=p+r.xy/max(-r.z,.1)*depth;
      if(uCav.x>0.){
        float fill=max(water,back);
        q+=bend*mix(1.-ior,1.333-ior,fill)*(22.+uBase.y);
        // 水の中は、奥が少し大きく見える。水面のすぐ下は上下が返る
        q-=vec2(p.x*.05,(p.y-uSize.y*.2)*.07)*water;
        q.y+=water*13.*exp(-max(p.y-s,0.)/7.);
      }
      vec3 c;
      if(dot(x,x)<.5){ vec3 rr=reflect(r,vec3(0.,0.,1.)); c=mix(sky(normalize(vec3(-rr.xy,abs(rr.z)))),ground(p+uAt),.55)*(uDark>.5?1.3:1.); }
      else { q+=x.xy/max(-x.z,.12)*uBase.y; c=lit(q,.38); }
      acc+=c*b;
    }
    col=acc/sum;
    // 厚みを通るほど、ガラスの色が濃くなる
    float path=depth/max(n.z,.28);
    col=col*exp(-uTint*path*.05)+uBody*(.55+.45*clamp(.5+p.y/uSize.y,0.,1.));
    if(uCav.x>0.){
      float deep=clamp((p.y-s)/uSize.y,0.,1.);
      vec3 through=exp(-uSigma*(room*.045+deep*1.15));
      vec3 body=uDark>.5?vec3(.018,.20,.185):vec3(.10,.62,.56);
      vec3 w=col*through+body*(uDark>.5?.35+.65*(1.-deep):.10)*(1.-exp(-room*.06));
      float net=ripple(p+uAt*.3+vec2(uCav.w*3.,0.),uCav.w+2.3);
      w*=1.+net*(uDark>.5?.55:.20)*smoothstep(0.,26.,p.y-s)*(1.-deep*.5);
      col=mix(col,w,water);
      // 水面：奥の縁まで見える薄い楕円。空の明かりを映す
      vec3 top=mix(col*exp(-uSigma*.35),uDark>.5?vec3(.20,.62,.58):vec3(.95,1.,1.),uDark>.5?.42:.50);
      col=mix(col,top,back*.85);
      float line=exp(-pow((p.y-s)/1.1,2.)), under=exp(-pow((p.y-s-3.2)/2.2,2.));
      float inC=smoothstep(.6,-.6,cav);
      col=mix(col,col*exp(-uSigma*.75),under*inC*.8);
      col+=line*inC*(uDark>.5?vec3(.30,.62,.60):vec3(.55));
    }
    // 表面の映り込み
    vec3 v=vec3(0.,0.,1.);
    float f=.04+.96*pow(1.-max(n.z,0.),5.); f=mix(f,min(f*1.8+.06,1.),smoothstep(.98,.75,n.z));
    // 窓の桟のような細い映り込みがちらつかないよう、1px の中を4か所で見て平均する
    vec3 rs=vec3(0.);
    for(int k=0;k<4;k++){
      vec2 j=(vec2(k&1,k>>1)-.5)*.5*px*2.;
      rs+=sky(reflect(-v,normalAt(pin+j)))*.25;
    }
    col=col*(1.-f)+rs*f;
    // 光のほうを向いた縁の、細い輝き
    vec3 hv=normalize(normalize(vec3(-uLight.xy,-uLight.z))+v);
    col+=pow(max(dot(n,hv),0.),220.)*smoothstep(.02,.12,1.-n.z)*(uDark>.5?.9:1.6)*vec3(1.);
    float edge=smoothstep(1.6,0.,-d)*(.35+.65*max(dot(normalize(n.xy+1e-5),normalize(-uLight.xy)),0.));
    col+=edge*(uDark>.5?.95:.55);
  }
  vec3 G=enc(g), C=enc(mix(out_,col,in_)); C=min(C,1.);
  // 地の上に重ねて同じ色になる「色」と「濃さ」に分ける。どんな地の上にも置けるガラスになる
  vec3 k=min(C/max(G,.004),1.); float a=1.-min(min(k.r,k.g),k.b);
  // 明るくする分も「濃さ」に含める（画像に書き出すと、濃さ 0 の光は消えてしまうため）
  vec3 up=(C-G)/max(1.-G,.004); a=max(a,max(max(up.r,up.g),up.b));
  a=mix(a,1.,in_*uOpaque);
  o=vec4(max(C-(1.-a)*G,0.),a);
}`;
