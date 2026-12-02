// The molecules and the shield, drawn by the graphics card: liquid gold,
// ray marched. Written here, with no 3D library, on a page that makes
// recovery phrases. Without WebGL, createRenderer gives null and the page
// shows the shield as a picture (see ShieldArt).
import { CAMERA, COUNT, HALF_FOV_TAN } from "./scene";

export const VERTEX = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";

// The scene is a distance field. The molecules are spheres joined by a
// smooth minimum, so that two that touch melt into one. The shield is a
// 2D outline, extruded, with the official mark raised on its face. While
// it forms, the field is a blend of the two, with a ripple.
//
// No texture is read: the mark is a distance field too, made of the boxes
// and the slanted bar of the official path (src/design/brand/zcashMark.js,
// in units of the disc's radius). A texture read inside the marching loop
// makes Direct3D's shader compiler, which Chrome and Brave use on Windows,
// unroll the whole loop: compiling then takes long enough for Windows to
// reset the graphics card, and the page loses its WebGL.
export const FRAGMENT = `precision highp float;
uniform vec2 uRes;uniform float uTime;uniform vec4 uB[${COUNT}];uniform float uMorph;uniform float uWob;
uniform vec2 uTilt;uniform vec3 uShield;uniform vec4 uBound;
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
float balls(vec3 p){float d=1e5;for(int i=0;i<${COUNT};i++){vec4 b=uB[i];if(b.w>0.)d=smin(d,length(p-b.xyz)-b.w,.13);}return d;}
float shield2(vec2 p){p.x=abs(p.x);float r=.05;return max(length(p-vec2(-.725,.25))-(1.195-r),p.y-(.55-r))-r;}
float box(vec2 p,vec2 h){vec2 d=abs(p)-h;return length(max(d,0.))+min(max(d.x,d.y),0.);}
float bar(vec2 p,vec2 a,vec2 b,float r){vec2 pa=p-a,ba=b-a;float h=clamp(dot(pa,ba)/dot(ba,ba),0.,1.);return length(pa-ba*h)-r;}
float zmark(vec2 m){vec2 q=vec2(m.x,abs(m.y));
  float d=min(box(q-vec2(0.,.3631),vec2(.3567,.1009)),box(q-vec2(0.,.5479),vec2(.0839,.0839)));
  return min(d,bar(m,vec2(.2114,.287),vec2(-.2116,-.287),.102));}
float relief(vec2 p){
  float e=-shield2(p);
  float h=.03*smoothstep(0.,.03,e)-.02*smoothstep(.075,.1,e)+.015*(1.-dot(p,p));
  vec2 m=(p-vec2(0.,.03))/.31;float l=length(m);
  if(l<1.08){h+=.016*(smoothstep(.84,.88,l)-smoothstep(.97,1.01,l));
    if(l<.95)h+=.02*smoothstep(.02,-.02,zmark(m));}
  return h;}
float shield(vec3 p){
  p-=vec3(uShield.xy,0.);p/=uShield.z;
  p.xz*=rot(uTilt.x);p.yz*=rot(uTilt.y);
  float d2=shield2(p.xy);
  float dz=max(p.z-(.06+relief(p.xy)),-.07-p.z);
  vec2 w=vec2(d2+.012,dz+.012);
  return (min(max(w.x,w.y),0.)+length(max(w,0.))-.012)*.7*uShield.z;}
float map(vec3 p){
  if(uMorph<.001)return balls(p);
  if(uMorph>.999)return shield(p);
  float d=mix(balls(p),shield(p),uMorph);
  return d+uWob*.05*sin(p.x*9.+uTime*3.)*sin(p.y*8.-uTime*2.5)*sin(p.z*7.+uTime*2.);}
vec3 nrm(vec3 p){vec2 e=vec2(.0015,-.0015);return normalize(e.xyy*map(p+e.xyy)+e.yyx*map(p+e.yyx)+e.yxy*map(p+e.yxy)+e.xxx*map(p+e.xxx));}
vec3 env(vec3 r){
  vec3 c=vec3(.02,.016,.01);
  c+=vec3(1.,.93,.8)*3.*smoothstep(.45,.95,r.y)*smoothstep(-.6,.3,r.z);
  c+=vec3(1.,.9,.7)*1.6*exp(-pow((r.x-.78)/.13,2.))*smoothstep(-.4,.4,r.y+.2);
  c+=vec3(1.,.85,.6)*.9*exp(-pow((r.x+.7)/.2,2.))*smoothstep(.6,-.2,r.y);
  c+=vec3(.35,.22,.08)*smoothstep(-.1,-.9,r.y);
  c+=vec3(1.,.88,.62)*(.75+.5*r.x+.3*r.y)*smoothstep(.35,1.,r.z);
  return c;}
void main(){
  vec2 uv=(2.*gl_FragCoord.xy-uRes)/uRes.y;
  vec3 ro=vec3(0.,0.,${CAMERA.toFixed(2)});vec3 rd=normalize(vec3(uv*${HALF_FOV_TAN.toFixed(5)},-1.));
  vec3 oc=ro-uBound.xyz;float b=dot(oc,rd);float c=dot(oc,oc)-uBound.w*uBound.w;float h=b*b-c;
  if(h<0.){gl_FragColor=vec4(0.);return;}
  h=sqrt(h);float t=max(-b-h,0.);float tmax=-b+h;
  bool hit=false;
  for(int i=0;i<90;i++){vec3 p=ro+rd*t;float d=map(p);if(d<.0008*t){hit=true;break;}t+=d;if(t>tmax)break;}
  if(!hit){gl_FragColor=vec4(0.);return;}
  vec3 p=ro+rd*t;vec3 n=nrm(p);vec3 r=reflect(rd,n);
  vec3 F0=vec3(1.,.72,.26);float cosv=max(dot(n,-rd),0.);
  vec3 F=F0+(1.-F0)*pow(1.-cosv,5.);
  float ao=0.;for(int k=1;k<5;k++){float s=.03*float(k);ao+=(s-map(p+n*s))/s;}ao=clamp(1.-ao*.18,0.,1.);
  vec3 col=env(r)*F*ao;
  vec3 L=normalize(vec3(.4,.8,.6));
  col+=F0*.08*max(dot(n,L),0.);
  col+=vec3(1.,.95,.85)*1.4*pow(max(dot(r,L),0.),80.);
  col=col/(1.+col)*1.25;col=pow(col,vec3(.4545));
  gl_FragColor=vec4(col,1.);}`;

export function webglAvailable() {
  return typeof window !== "undefined" && typeof window.WebGLRenderingContext !== "undefined";
}

// A renderer for the canvas, or null where WebGL is missing or refused.
export function createRenderer(canvas) {
  if (!webglAvailable()) return null;
  let gl = null;
  try {
    gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false });
  } catch {
    gl = null;
  }
  if (!gl) return null;
  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
  };
  const vertex = compile(gl.VERTEX_SHADER, VERTEX);
  const fragment = compile(gl.FRAGMENT_SHADER, FRAGMENT);
  if (!vertex || !fragment) return null;
  const program = gl.createProgram();
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  // One triangle that covers the canvas.
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const position = gl.getAttribLocation(program, "a");
  gl.enableVertexAttribArray(position);
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

  const u = {};
  for (const name of ["uRes", "uTime", "uB", "uMorph", "uWob", "uTilt", "uShield", "uBound"]) {
    u[name] = gl.getUniformLocation(program, name);
  }

  return {
    draw(width, height, time, frame) {
      gl.viewport(0, 0, width, height);
      gl.uniform2f(u.uRes, width, height);
      gl.uniform1f(u.uTime, time);
      gl.uniform4fv(u.uB, frame.balls);
      gl.uniform1f(u.uMorph, frame.morph);
      gl.uniform1f(u.uWob, frame.wobble);
      gl.uniform2f(u.uTilt, frame.tilt[0], frame.tilt[1]);
      gl.uniform3f(u.uShield, frame.shield[0], frame.shield[1], frame.shield[2]);
      gl.uniform4f(u.uBound, frame.bound[0], frame.bound[1], frame.bound[2], frame.bound[3]);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    lost: () => gl.isContextLost(),
    // Frees what this renderer made, and leaves the context alive: the same
    // canvas can be drawn on again. React mounts twice in development
    // (StrictMode), and a canvas asks for its context only once: a context
    // lost here would come back lost, and the page would show no molecules.
    destroy() {
      if (gl.isContextLost()) return;
      gl.useProgram(null);
      gl.deleteBuffer(buffer);
      gl.deleteProgram(program);
      gl.deleteShader(vertex);
      gl.deleteShader(fragment);
    },
  };
}