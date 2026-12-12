import * as THREE from "three";
import type { Gfx } from "./graphics";

/**
 * HDR post-processing pipeline.
 *  scene → HDR target (+depth) → SSAO (+bilateral blur) → composite (AO, contact shadows, SSR, volumetric
 *  height fog, light shafts) → TAA resolve → bloom chain → final (FXAA/sharpen/motion blur/DOF/grade/tonemap).
 */

const VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/**
 * NaN / Inf guard. HDR half-float targets overflow to Inf (bright additive FX) or produce NaN (degenerate normals);
 * the blur / bloom / TAA-history passes then smear a single bad texel into a solid BLACK BOX. Every pass that reads
 * scene-referred colour sanitises its taps with this.
 */
const SAN = /* glsl */ `
vec3 san(vec3 c){ if (any(isnan(c)) || any(isinf(c))) return vec3(0.0); return clamp(c, 0.0, 60000.0); }
`;

const DEPTH_LIB = /* glsl */ `
uniform sampler2D tDepth; uniform mat4 uProj; uniform mat4 uInvProj; uniform vec2 uRes;
vec3 viewPosAt(vec2 uv){ float d = texture2D(tDepth, uv).x; vec4 p = uInvProj * vec4(uv*2.0-1.0, d*2.0-1.0, 1.0); return p.xyz/p.w; }
vec3 normalAt(vec2 uv, vec3 p0){
  vec2 t = 1.0/uRes;
  vec3 r = viewPosAt(uv+vec2(t.x,0.0)); vec3 l = viewPosAt(uv-vec2(t.x,0.0));
  vec3 u = viewPosAt(uv+vec2(0.0,t.y)); vec3 d = viewPosAt(uv-vec2(0.0,t.y));
  vec3 dx = abs(r.z-p0.z) < abs(l.z-p0.z) ? r-p0 : p0-l;
  vec3 dy = abs(u.z-p0.z) < abs(d.z-p0.z) ? u-p0 : p0-d;
  vec3 n = cross(dx,dy);
  float nl = length(n);
  // degenerate (screen edge clamps to the same texel, or flat depth): fall back to the view vector instead of NaN
  n = nl > 1e-12 ? n / nl : -normalize(p0 + vec3(0.0, 0.0, -1e-4));
  return dot(n,-p0) < 0.0 ? -n : n;
}
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
bool isSky(vec2 uv){ return texture2D(tDepth, uv).x > 0.999999; }
`;

const AO_FRAG = /* glsl */ `
varying vec2 vUv;
uniform float uRadius; uniform float uPower; uniform float uFrame;
${DEPTH_LIB}
void main(){
  if (isSky(vUv)) { gl_FragColor = vec4(1.0); return; }
  vec3 p = viewPosAt(vUv); vec3 n = normalAt(vUv, p);
  float rot = ign(gl_FragCoord.xy + uFrame * 5.3) * 6.2831853;
  vec3 up = abs(n.y) < 0.99 ? vec3(0.0,1.0,0.0) : vec3(1.0,0.0,0.0);
  vec3 t = normalize(cross(up, n)); vec3 b = cross(n, t);
  float rad = uRadius * clamp(-p.z * 0.12, 0.6, 2.2);
  float occ = 0.0;
  for (int i = 0; i < AO_SAMPLES; i++) {
    float fi = float(i) + 0.5;
    float a = fi * 2.399963 + rot;
    float r = sqrt(fi / float(AO_SAMPLES));
    vec3 s = vec3(cos(a) * r, sin(a) * r, sqrt(max(0.0, 1.0 - r * r)));
    float sc = mix(0.12, 1.0, (fi / float(AO_SAMPLES)) * (fi / float(AO_SAMPLES)));
    vec3 sp = p + (t * s.x + b * s.y + n * s.z) * rad * sc;
    vec4 c = uProj * vec4(sp, 1.0);
    vec2 uv = c.xy / c.w * 0.5 + 0.5;
    float sz = viewPosAt(uv).z;
    float range = smoothstep(0.0, 1.0, rad / abs(p.z - sz));
    occ += (sz >= sp.z + 0.03 ? 1.0 : 0.0) * range;
  }
  float ao = 1.0 - occ / float(AO_SAMPLES);
  gl_FragColor = vec4(vec3(pow(clamp(ao, 0.0, 1.0), uPower)), 1.0);
}`;

const BLUR_FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tAO; uniform vec2 uDir;
${DEPTH_LIB}
void main(){
  float z0 = viewPosAt(vUv).z;
  float sum = 0.0, w = 0.0;
  for (int i = -3; i <= 3; i++) {
    vec2 uv = vUv + uDir * float(i);
    float z = viewPosAt(uv).z;
    float wt = exp(-abs(z - z0) / (0.04 * abs(z0) + 0.04)) * (1.0 - abs(float(i)) / 4.5);
    sum += texture2D(tAO, uv).r * wt; w += wt;
  }
  gl_FragColor = vec4(vec3(sum / max(w, 1e-4)), 1.0);
}`;

const COMP_FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tColor; uniform sampler2D tAO;
uniform mat4 uCamWorld; uniform vec3 uCamPos; uniform vec3 uSunDirW; uniform vec3 uSunDirV; uniform vec3 uSunColor;
uniform vec3 uFogColor; uniform float uFogDensity; uniform float uFogFall; uniform float uTime; uniform vec3 uSunUv;
uniform float uGod; uniform float uSsr; uniform float uAoMix; uniform sampler2D tGI; uniform float uGi;
${SAN}
${DEPTH_LIB}
float cHash(vec3 p){ p = fract(p*0.3183099+.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float cNoise(vec3 x){ vec3 i=floor(x); vec3 f=fract(x); f=f*f*(3.0-2.0*f);
  return mix(mix(mix(cHash(i),cHash(i+vec3(1,0,0)),f.x),mix(cHash(i+vec3(0,1,0)),cHash(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(cHash(i+vec3(0,0,1)),cHash(i+vec3(1,0,1)),f.x),mix(cHash(i+vec3(0,1,1)),cHash(i+vec3(1,1,1)),f.x),f.y),f.z); }

#ifdef USE_SSR
vec3 ssr(vec3 p, vec3 n, out float conf){
  conf = 0.0;
  vec3 rd = normalize(reflect(normalize(p), n));
  if (rd.z > 0.35) return vec3(0.0);
  float stepL = SSR_STEP;
  vec3 q = p + n * 0.04;
  q += rd * stepL * ign(gl_FragCoord.xy + uTime * 61.0);
  vec2 uv = vec2(0.0); bool hit = false; float fi = 0.0;
  for (int i = 0; i < SSR_STEPS; i++) {
    vec3 prevq = q;
    q += rd * stepL; stepL *= 1.085;
    vec4 c = uProj * vec4(q, 1.0);
    if (c.w <= 0.0) break;
    uv = c.xy / c.w * 0.5 + 0.5;
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
    float sz = viewPosAt(uv).z;
    float diff = q.z - sz;
    if (diff < 0.0 && diff > -(0.3 + stepL * 0.9)) {
      vec3 a = prevq; vec3 b = q;
      for (int k = 0; k < 5; k++) {
        vec3 m = (a + b) * 0.5; vec4 mc = uProj * vec4(m, 1.0); vec2 muv = mc.xy / mc.w * 0.5 + 0.5;
        if (m.z < viewPosAt(muv).z) b = m; else a = m;
      }
      vec4 hc = uProj * vec4(b, 1.0); uv = hc.xy / hc.w * 0.5 + 0.5;
      hit = true; fi = float(i) / float(SSR_STEPS);
      break;
    }
  }
  if (!hit || isSky(uv)) return vec3(0.0);
  float edge = smoothstep(0.0, 0.08, min(min(uv.x, 1.0 - uv.x), min(uv.y, 1.0 - uv.y)));
  conf = edge * (1.0 - fi * fi);
  return san(texture2D(tColor, uv).rgb);
}
#endif

vec3 applyFog(vec3 col, vec3 wp){
  vec3 rv = wp - uCamPos; float dist = length(rv); vec3 rd = rv / max(dist, 1e-3);
  float ky = uFogFall * rd.y;
  float amt = abs(ky) < 1e-4 ? dist : (1.0 - exp(-ky * dist)) / ky;
  float tau = uFogDensity * exp(-uFogFall * uCamPos.y) * amt;
  vec3 mid = uCamPos + rd * min(dist, 70.0) * 0.5;
  tau *= 0.62 + 0.76 * cNoise(mid * 0.06 + vec3(uTime * 0.025, 0.0, uTime * 0.017));
  float f = 1.0 - exp(-max(tau, 0.0));
  float cs = max(dot(rd, uSunDirW), 0.0);
  vec3 fc = uFogColor + uSunColor * (pow(cs, 5.0) * 0.5 + pow(cs, 40.0) * 1.1);
  return mix(col, fc, f);
}

void main(){
  vec4 src = texture2D(tColor, vUv);
  vec3 col = san(src.rgb);
  float d = texture2D(tDepth, vUv).x;
  bool sky = d > 0.999999;
  vec3 vp = viewPosAt(vUv);
  if (!sky) {
    vec3 n = normalAt(vUv, vp);
    #ifdef USE_AO
      float ao = texture2D(tAO, vUv).r;
      col *= mix(1.0, ao, uAoMix);
    #endif
    #ifdef USE_GI
      {
        // screen-space indirect bounce from a heavily blurred copy of the scene (colour bleeding + soft fill)
        vec2 o = vec2(n.x, n.y) * 0.05;
        vec3 gi = san(texture2D(tGI, vUv + o).rgb) * 0.6 + san(texture2D(tGI, vUv - o * 0.5).rgb) * 0.4;
        float gl = dot(gi, vec3(0.299, 0.587, 0.114));
        float cl = dot(col, vec3(0.299, 0.587, 0.114));
        vec3 tint = clamp(col / (cl + 0.04), 0.0, 1.6);
        col += (gi - vec3(gl)) * tint * 0.55 * uGi + col * min(gl, 2.0) * 0.07 * uGi;
      }
    #endif
    #ifdef USE_CONTACT
      {
        float ndl = dot(n, uSunDirV);
        if (ndl > 0.0) {
          float occ = 0.0; float j = ign(gl_FragCoord.xy + uTime * 37.0);
          for (int i = 0; i < CS_STEPS; i++) {
            float t = (float(i) + j) / float(CS_STEPS);
            vec3 q = vp + n * 0.03 + uSunDirV * (0.04 + t * t * 1.1);
            vec4 c = uProj * vec4(q, 1.0); vec2 uv = c.xy / c.w * 0.5 + 0.5;
            if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;
            float diff = q.z - viewPosAt(uv).z;
            if (diff < -0.025 && diff > -0.5) { occ = 1.0; break; }
          }
          col *= 1.0 - 0.5 * occ * smoothstep(0.0, 0.35, ndl);
        }
      }
    #endif
    #ifdef USE_SSR
      {
        float a = src.a; float mask = a > 0.99 ? 0.1 : a / 0.97;
        float ndv = max(dot(n, -normalize(vp)), 0.0);
        float w = mask * mix(0.3, 1.0, pow(1.0 - ndv, 3.0)) * uSsr;
        if (w > 0.01) {
          float conf; vec3 rc = ssr(vp, n, conf);
          if (conf > 0.0) {
            vec2 ro = vec2(0.004) * (1.0 - mask);
            rc = rc * 0.4 + 0.15 * (texture2D(tColor, vUv).rgb * 0.0) + 0.15 * rc;
            col = mix(col, col * (1.0 - 0.35 * w * conf) + rc * w * conf * 1.15, 1.0);
            col += ro.x * 0.0;
          }
        }
      }
    #endif
  }
  #ifdef USE_FOG
    {
      vec3 wp = (uCamWorld * vec4(vp, 1.0)).xyz;
      if (sky) { vec3 rdv = normalize(wp - uCamPos); wp = uCamPos + rdv * 1800.0; }
      col = applyFog(col, wp);
    }
  #endif
  #ifdef USE_GOD
    if (uSunUv.z > 0.0) {
      vec2 dir = uSunUv.xy - vUv; float dl = length(dir);
      vec2 stp = dir / float(GOD_SAMPLES) * 0.92;
      vec2 uv = vUv + stp * ign(gl_FragCoord.xy + uTime * 13.0);
      float acc = 0.0, decay = 1.0;
      for (int i = 0; i < GOD_SAMPLES; i++) { uv += stp; acc += (texture2D(tDepth, uv).x > 0.999999 ? 1.0 : 0.0) * decay; decay *= 0.968; }
      acc /= float(GOD_SAMPLES) * 0.45;
      col += uSunColor * acc * smoothstep(1.7, 0.0, dl) * uGod * uSunUv.z;
    }
  #endif
  gl_FragColor = vec4(san(col), 1.0);
}`;

const TAA_FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tCur; uniform sampler2D tHist; uniform sampler2D tDepth; uniform mat4 uReproj; uniform vec2 uRes; uniform float uFirst;
${SAN}
vec3 tmap(vec3 c){ return c / (1.0 + max(max(c.r, c.g), c.b)); }
vec3 itmap(vec3 c){ return c / max(1.0 - max(max(c.r, c.g), c.b), 1e-3); }
// 5-tap Catmull-Rom: keeps history sharp when it has to be resampled (bilinear history sampling is what makes TAA soft)
vec3 histCR(vec2 uv){
  vec2 pos = uv * uRes; vec2 c = floor(pos - 0.5) + 0.5; vec2 f = pos - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 t0 = (c - 1.0) / uRes, t3 = (c + 2.0) / uRes, t12 = (c + w2 / w12) / uRes;
  vec3 r = san(texture2D(tHist, vec2(t12.x, t0.y)).rgb) * (w12.x * w0.y)
         + san(texture2D(tHist, vec2(t0.x, t12.y)).rgb) * (w0.x * w12.y)
         + san(texture2D(tHist, vec2(t12.x, t12.y)).rgb) * (w12.x * w12.y)
         + san(texture2D(tHist, vec2(t3.x, t12.y)).rgb) * (w3.x * w12.y)
         + san(texture2D(tHist, vec2(t12.x, t3.y)).rgb) * (w12.x * w3.y);
  float wsum = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  return max(r / wsum, 0.0);
}
void main(){
  vec2 t = 1.0 / uRes;
  vec3 c = tmap(san(texture2D(tCur, vUv).rgb));
  vec3 mn = c, mx = c, m1 = c, m2 = c * c;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    if (x == 0 && y == 0) continue;
    vec3 s = tmap(san(texture2D(tCur, vUv + vec2(float(x), float(y)) * t).rgb));
    mn = min(mn, s); mx = max(mx, s); m1 += s; m2 += s * s;
  }
  m1 /= 9.0; m2 /= 9.0;
  vec3 sd = sqrt(max(m2 - m1 * m1, 0.0));
  mn = max(mn, m1 - sd * 1.5); mx = min(mx, m1 + sd * 1.5);
  float d = texture2D(tDepth, vUv).x;
  vec4 pc = uReproj * vec4(vUv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec2 puv = pc.xy / pc.w * 0.5 + 0.5;
  vec3 outc = c;
  if (uFirst < 0.5 && puv.x > 0.0 && puv.x < 1.0 && puv.y > 0.0 && puv.y < 1.0) {
    vec3 h = tmap(histCR(puv));
    vec3 hc = clamp(h, mn, mx);
    float vel = length((puv - vUv) * uRes);
    // the further the history had to be clipped, the less we trust it (kills ghosting)
    float clipD = length(h - hc) * 4.0;
    float k = clamp(0.1 + vel * 0.06 + clipD, 0.1, 0.65);
    outc = mix(hc, c, k);
  }
  gl_FragColor = vec4(san(itmap(outc)), 1.0);
}`;

const RESAMPLE_FRAG = /* glsl */ `
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uSrcRes;
${SAN}
void main(){
  vec2 pos = vUv * uSrcRes; vec2 c = floor(pos - 0.5) + 0.5; vec2 f = pos - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  vec2 w1 = 1.0 + f * f * (-2.5 + 1.5 * f);
  vec2 w2 = f * (0.5 + f * (2.0 - 1.5 * f));
  vec2 w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w12 = w1 + w2;
  vec2 t0 = (c - 1.0) / uSrcRes, t3 = (c + 2.0) / uSrcRes, t12 = (c + w2 / w12) / uSrcRes;
  vec3 r = san(texture2D(tSrc, vec2(t12.x, t0.y)).rgb) * (w12.x * w0.y)
         + san(texture2D(tSrc, vec2(t0.x, t12.y)).rgb) * (w0.x * w12.y)
         + san(texture2D(tSrc, vec2(t12.x, t12.y)).rgb) * (w12.x * w12.y)
         + san(texture2D(tSrc, vec2(t3.x, t12.y)).rgb) * (w3.x * w12.y)
         + san(texture2D(tSrc, vec2(t12.x, t3.y)).rgb) * (w12.x * w3.y);
  float ws = w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y;
  gl_FragColor = vec4(san(max(r / ws, 0.0)), 1.0);
}`;

const BLOOM_DOWN = /* glsl */ `
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uThreshold; uniform float uKnee;
${SAN}
vec3 sm(vec2 o){ return san(texture2D(tSrc, vUv + o * uTexel).rgb); }
void main(){
  vec3 a=sm(vec2(-2,2)), b=sm(vec2(0,2)), c=sm(vec2(2,2));
  vec3 d=sm(vec2(-2,0)), e=sm(vec2(0,0)), f=sm(vec2(2,0));
  vec3 g=sm(vec2(-2,-2)), h=sm(vec2(0,-2)), i=sm(vec2(2,-2));
  vec3 j=sm(vec2(-1,1)), k=sm(vec2(1,1)), l=sm(vec2(-1,-1)), m=sm(vec2(1,-1));
  vec3 r = e*0.125 + (a+c+g+i)*0.03125 + (b+d+f+h)*0.0625 + (j+k+l+m)*0.125;
  #ifdef FIRST
    float br = max(r.r, max(r.g, r.b));
    float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
    soft = soft * soft / (4.0 * uKnee + 1e-4);
    r *= max(soft, br - uThreshold) / max(br, 1e-4);
  #endif
  gl_FragColor = vec4(r, 1.0);
}`;

const BLOOM_UP = /* glsl */ `
varying vec2 vUv; uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uIntensity;
${SAN}
void main(){
  vec3 s = san(texture2D(tSrc, vUv + uTexel * vec2(-1,1)).rgb) + san(texture2D(tSrc, vUv + uTexel * vec2(1,1)).rgb)
         + san(texture2D(tSrc, vUv + uTexel * vec2(-1,-1)).rgb) + san(texture2D(tSrc, vUv + uTexel * vec2(1,-1)).rgb);
  s += 2.0 * (san(texture2D(tSrc, vUv + uTexel * vec2(0,1)).rgb) + san(texture2D(tSrc, vUv + uTexel * vec2(0,-1)).rgb) + san(texture2D(tSrc, vUv + uTexel * vec2(1,0)).rgb) + san(texture2D(tSrc, vUv + uTexel * vec2(-1,0)).rgb));
  s += 4.0 * san(texture2D(tSrc, vUv).rgb);
  gl_FragColor = vec4(s / 16.0 * uIntensity, 1.0);
}`;

const FINAL_FRAG = /* glsl */ `
varying vec2 vUv;
uniform sampler2D tColor; uniform sampler2D tBloom; uniform sampler2D tDepth;
uniform vec2 uRes; uniform float uBloomI; uniform float uSharpen; uniform float uVig; uniform float uGrain; uniform float uTime;
uniform mat4 uReproj; uniform float uMB; uniform float uDof; uniform float uFocus; uniform mat4 uInvProj;
uniform vec3 uTintLo; uniform vec3 uTintHi; uniform float uSat; uniform float uContrast;
${SAN}
vec3 tmp(vec3 c){ return c / (1.0 + max(max(c.r, c.g), c.b)); }
vec3 itmp(vec3 c){ return c / max(1.0 - max(max(c.r, c.g), c.b), 1e-3); }
float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
vec3 fetch(vec2 uv){ return san(texture2D(tColor, uv).rgb); }
#ifdef USE_FXAA
vec3 fxaa(vec2 uv){
  vec2 t = 1.0 / uRes;
  vec3 rgbM = fetch(uv);
  float lM = luma(tmp(rgbM));
  float lNW = luma(tmp(fetch(uv + vec2(-1.0,-1.0) * t)));
  float lNE = luma(tmp(fetch(uv + vec2(1.0,-1.0) * t)));
  float lSW = luma(tmp(fetch(uv + vec2(-1.0,1.0) * t)));
  float lSE = luma(tmp(fetch(uv + vec2(1.0,1.0) * t)));
  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  // only touch real edges: flat / detailed texture areas stay pixel-exact (this is what keeps FXAA from smearing detail)
  if (lMax - lMin < max(0.03, lMax * 0.12)) return rgbM;
  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), ((lNW + lSW) - (lNE + lSE)));
  float dirReduce = max((lNW + lNE + lSW + lSE) * 0.25 * 0.125, 1.0 / 128.0);
  float rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
  dir = clamp(dir * rcp, vec2(-4.0), vec2(4.0)) * t;
  vec3 a = 0.5 * (fetch(uv + dir * (1.0/3.0 - 0.5)) + fetch(uv + dir * (2.0/3.0 - 0.5)));
  vec3 b = a * 0.5 + 0.25 * (fetch(uv + dir * -0.5) + fetch(uv + dir * 0.5));
  float lB = luma(tmp(b));
  return (lB < lMin || lB > lMax) ? a : b;
}
#endif
void main(){
  vec2 uv = vUv;
  vec3 c;
  #ifdef USE_FXAA
    c = fxaa(uv);
  #else
    c = fetch(uv);
  #endif
  #ifdef USE_MB
    {
      float d = texture2D(tDepth, uv).x;
      vec4 pc = uReproj * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
      vec2 vel = (uv - (pc.xy / pc.w * 0.5 + 0.5));
      float px = length(vel * uRes);
      // dead-zone: slow movement and walking never blur; only fast camera flicks do
      float amt = max(px - 6.0, 0.0);
      if (amt > 0.0) {
        vel = normalize(vel) * (amt * uMB * 0.6) / uRes;
        float vl = length(vel * uRes); if (vl > 24.0) vel *= 24.0 / vl;
        vec3 acc = c; float jj = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
        for (int i = 1; i < 8; i++) acc += fetch(uv + vel * ((float(i) + jj) / 8.0 - 0.5));
        c = acc / 8.0;
      }
    }
  #endif
  #ifdef USE_DOF
    {
      float d = texture2D(tDepth, uv).x;
      vec4 vp = uInvProj * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
      float dist = d > 0.999999 ? 400.0 : -vp.z / vp.w;
      // generous in-focus zone; only strongly out-of-focus regions soften
      float coc = clamp((abs(1.0 / max(uFocus, 0.3) - 1.0 / dist) - 0.04) * uDof * 3.0, 0.0, 1.0);
      if (coc > 0.02) {
        vec3 acc = c; float wsum = 1.0;
        for (int i = 0; i < 12; i++) {
          float a = float(i) * 2.399963; float r = sqrt((float(i) + 0.5) / 12.0) * coc * 0.008;
          vec2 o = vec2(cos(a), sin(a)) * r * vec2(uRes.y / uRes.x, 1.0);
          acc += fetch(uv + o); wsum += 1.0;
        }
        c = acc / wsum;
      }
    }
  #endif
  #ifdef USE_SHARPEN
    {
      // AMD-style contrast adaptive sharpening in a perceptual (tone-mapped) space: no halos, no noise boost
      vec2 t = 1.0 / uRes;
      vec3 b = tmp(fetch(uv + vec2(0.0,-1.0) * t)), d = tmp(fetch(uv + vec2(-1.0,0.0) * t));
      vec3 e = tmp(fetch(uv + vec2(1.0,0.0) * t)), h = tmp(fetch(uv + vec2(0.0,1.0) * t));
      vec3 cc = tmp(c);
      vec3 mn = min(min(min(d, e), min(b, h)), cc), mx = max(max(max(d, e), max(b, h)), cc);
      vec3 amp = sqrt(clamp(min(mn, 1.0 - mx) / max(mx, 1e-4), 0.0, 1.0));
      vec3 w = amp * (-1.0 / mix(8.0, 3.2, clamp(uSharpen, 0.0, 1.0)));
      vec3 r = (b * w + d * w + e * w + h * w + cc) / (1.0 + 4.0 * w);
      c = itmp(clamp(r, 0.0, 0.998));
    }
  #endif
  #ifdef USE_BLOOM
    c += san(texture2D(tBloom, uv).rgb) * uBloomI;
  #endif
  // grade (scene-referred): split toning, contrast around mid grey, saturation
  c = san(c);
  float lum = luma(c);
  c *= mix(uTintLo, uTintHi, smoothstep(0.0, 1.6, lum));
  c = max(c, 0.0);
  c = pow(c / 0.18, vec3(uContrast)) * 0.18;
  c = mix(vec3(luma(c)), c, uSat);
  c *= 1.0 - uVig * pow(length((uv - 0.5) * vec2(1.0, 0.85)) * 1.35, 2.4);
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #ifdef USE_GRAIN
    {
      float g = fract(sin(dot(uv * uRes + fract(uTime) * 91.7, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
      gl_FragColor.rgb += g * uGrain;
    }
  #endif
  #include <colorspace_fragment>
}`;

const halton = (i: number, b: number) => {
  let f = 1,
    r = 0;
  while (i > 0) {
    f /= b;
    r += f * (i % b);
    i = Math.floor(i / b);
  }
  return r;
};

export interface Atmo {
  fogDensity: number;
  fogFall: number;
  god: number;
  tintLo: THREE.Color;
  tintHi: THREE.Color;
  sat: number;
  contrast: number;
  vig: number;
}

export const DEFAULT_ATMO: Atmo = {
  fogDensity: 0.0027,
  fogFall: 0.046,
  god: 1,
  tintLo: new THREE.Color(0.95, 0.985, 1.05),
  tintHi: new THREE.Color(1.07, 1.0, 0.9),
  sat: 1.1,
  contrast: 1.07,
  vig: 0.24,
};

export interface FrameParams {
  dt: number;
  time: number;
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  hazeColor: THREE.Color;
  focus: number;
  ads: number;
  atmo?: Atmo;
}

export class PostPipeline {
  r: THREE.WebGLRenderer;
  cfg: Gfx;
  outW = 2;
  outH = 2;
  w = 2;
  h = 2;
  scale = 1;
  /** true when the last resize produced an extra resample pass */
  resampled = false;
  private quad: THREE.Mesh;
  private qScene = new THREE.Scene();
  private qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private sceneRT!: THREE.WebGLRenderTarget;
  private aoRT: THREE.WebGLRenderTarget[] = [];
  private compRT!: THREE.WebGLRenderTarget;
  private taaRT: THREE.WebGLRenderTarget[] = [];
  private bloomRT: THREE.WebGLRenderTarget[] = [];
  private giRT: THREE.WebGLRenderTarget[] = [];
  private outRT: THREE.WebGLRenderTarget | null = null;
  private mAO!: THREE.ShaderMaterial;
  private mBlur!: THREE.ShaderMaterial;
  private mComp!: THREE.ShaderMaterial;
  private mTAA!: THREE.ShaderMaterial;
  private mDown!: THREE.ShaderMaterial;
  private mDownFirst!: THREE.ShaderMaterial;
  private mUp!: THREE.ShaderMaterial;
  private mFinal!: THREE.ShaderMaterial;
  private mRes!: THREE.ShaderMaterial;
  private frame = 0;
  private taaIdx = 0;
  private taaFirst = true;
  private prevVP = new THREE.Matrix4();
  private reproj = new THREE.Matrix4();
  private projU = new THREE.Matrix4();
  private invProjU = new THREE.Matrix4();
  private tmpV = new THREE.Vector3();
  private tmpV2 = new THREE.Vector3();
  private defKey = "";
  private rtKey = "";
  private hasPrev = false;
  private lastCamPos = new THREE.Vector3();

  constructor(r: THREE.WebGLRenderer, cfg: Gfx) {
    this.r = r;
    this.cfg = cfg;
    const geo = new THREE.PlaneGeometry(2, 2);
    this.quad = new THREE.Mesh(geo, undefined);
    this.quad.frustumCulled = false;
    this.qScene.add(this.quad);
    const sm = (frag: string, uniforms: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, defines: {} });
    const U = (v: unknown) => ({ value: v });
    const common = () => ({ tDepth: U(null), uProj: U(new THREE.Matrix4()), uInvProj: U(new THREE.Matrix4()), uRes: U(new THREE.Vector2(2, 2)) });
    this.mAO = sm(AO_FRAG, { ...common(), uRadius: U(0.7), uPower: U(1.4), uFrame: U(0) });
    this.mBlur = sm(BLUR_FRAG, { ...common(), tAO: U(null), uDir: U(new THREE.Vector2()) });
    this.mComp = sm(COMP_FRAG, {
      ...common(),
      tColor: U(null),
      tAO: U(null),
      tGI: U(null),
      uGi: U(1),
      uCamWorld: U(new THREE.Matrix4()),
      uCamPos: U(new THREE.Vector3()),
      uSunDirW: U(new THREE.Vector3(0, 1, 0)),
      uSunDirV: U(new THREE.Vector3(0, 1, 0)),
      uSunColor: U(new THREE.Color(1, 0.85, 0.6)),
      uFogColor: U(new THREE.Color(0.5, 0.42, 0.3)),
      uFogDensity: U(0.0035),
      uFogFall: U(0.05),
      uTime: U(0),
      uSunUv: U(new THREE.Vector3()),
      uGod: U(0.25),
      uSsr: U(1),
      uAoMix: U(0.9),
    });
    this.mTAA = sm(TAA_FRAG, { tCur: U(null), tHist: U(null), tDepth: U(null), uReproj: U(this.reproj), uRes: U(new THREE.Vector2(2, 2)), uFirst: U(1) });
    const bd = { tSrc: U(null), uTexel: U(new THREE.Vector2()), uThreshold: U(1.0), uKnee: U(0.6) };
    this.mDown = sm(BLOOM_DOWN, { ...bd });
    this.mDownFirst = sm(BLOOM_DOWN, { ...bd });
    this.mDownFirst.defines.FIRST = "";
    this.mUp = sm(BLOOM_UP, { tSrc: U(null), uTexel: U(new THREE.Vector2()), uIntensity: U(1) });
    this.mUp.blending = THREE.AdditiveBlending;
    this.mUp.transparent = true;
    this.mRes = sm(RESAMPLE_FRAG, { tSrc: U(null), uSrcRes: U(new THREE.Vector2(2, 2)) });
    this.mFinal = sm(FINAL_FRAG, {
      tColor: U(null),
      tBloom: U(null),
      tDepth: U(null),
      uRes: U(new THREE.Vector2(2, 2)),
      uBloomI: U(0.16),
      uSharpen: U(0.3),
      uVig: U(0.28),
      uGrain: U(0.03),
      uTime: U(0),
      uReproj: U(this.reproj),
      uMB: U(0.35),
      uDof: U(0.0),
      uFocus: U(10),
      uInvProj: U(new THREE.Matrix4()),
      uTintLo: U(new THREE.Color(0.95, 0.985, 1.05)),
      uTintHi: U(new THREE.Color(1.07, 1.0, 0.9)),
      uSat: U(1.1),
      uContrast: U(1.07),
    });
    this.mFinal.toneMapped = true;
    this.setConfig(cfg);
  }

  setConfig(cfg: Gfx) {
    this.cfg = cfg;
    const ao = cfg.ao > 0;
    const d = (m: THREE.ShaderMaterial, defs: Record<string, string | number | undefined>) => {
      for (const k of Object.keys(m.defines)) if (!(k in defs) && k !== "FIRST") delete m.defines[k];
      for (const [k, v] of Object.entries(defs)) if (v !== undefined) m.defines[k] = v as string;
    };
    d(this.mAO, { AO_SAMPLES: cfg.ao === 2 ? 20 : 10 });
    d(this.mComp, {
      USE_AO: ao ? "" : undefined,
      USE_GI: cfg.gi > 0 ? "" : undefined,
      USE_CONTACT: cfg.contactShadows ? "" : undefined,
      CS_STEPS: 10,
      USE_SSR: cfg.ssr > 0 ? "" : undefined,
      SSR_STEPS: cfg.ssr === 2 ? 44 : 26,
      SSR_STEP: cfg.ssr === 2 ? "0.22" : "0.4",
      USE_FOG: cfg.fog ? "" : undefined,
      USE_GOD: cfg.godrays > 0 ? "" : undefined,
      GOD_SAMPLES: cfg.godrays === 2 ? 56 : 28,
    });
    d(this.mFinal, {
      USE_FXAA: cfg.aa === "fxaa" ? "" : undefined,
      USE_SHARPEN: cfg.sharpen > 0.01 ? "" : undefined,
      USE_BLOOM: cfg.bloom ? "" : undefined,
      USE_MB: cfg.motionBlur && cfg.mbStrength > 0.01 ? "" : undefined,
      USE_DOF: cfg.dof && cfg.dofStrength > 0.01 ? "" : undefined,
      USE_GRAIN: cfg.grain ? "" : undefined,
    });
    for (const m of [this.mAO, this.mComp, this.mFinal]) m.needsUpdate = true;
    const key = `${cfg.ao}${cfg.aa}`;
    if (key !== this.defKey) {
      this.defKey = key;
      this.taaFirst = true;
    }
    this.mAO.uniforms.uRadius.value = cfg.ao === 2 ? 0.8 : 0.65;
    this.mComp.uniforms.uSsr.value = cfg.ssr === 2 ? 1.0 : 0.7;
    this.mComp.uniforms.uGi.value = cfg.gi === 2 ? 1.0 : 0.6;
    this.mFinal.uniforms.uMB.value = cfg.mbStrength;
    this.mFinal.uniforms.uBloomI.value = 0.04 + 0.3 * cfg.bloomAmount;
    // target allocation depends on MSAA / upscaler / AO resolution: force a re-allocation on next resize
    this.rtKey = "";
  }

  get needsComp() {
    const c = this.cfg;
    return c.ao > 0 || c.ssr > 0 || c.fog || c.godrays > 0 || c.contactShadows || c.gi > 0;
  }

  private get samples(): number {
    const r = this.r;
    if (!this.cfg.msaa || !r.extensions.has("EXT_color_buffer_float")) return 0;
    return Math.min(this.cfg.msaa, r.capabilities.maxSamples || 0);
  }

  resize(outW: number, outH: number, scale: number) {
    this.outW = Math.max(2, Math.floor(outW));
    this.outH = Math.max(2, Math.floor(outH));
    this.scale = scale;
    const w = Math.max(2, Math.round(this.outW * scale)),
      h = Math.max(2, Math.round(this.outH * scale));
    const resample = this.cfg.upscaler === "sharp" && (Math.abs(w - this.outW) > 1 || Math.abs(h - this.outH) > 1);
    const samples = this.samples;
    const key = `${w}x${h}|${this.outW}x${this.outH}|${samples}|${resample}|${this.cfg.ao === 2}|${this.cfg.gi > 0}`;
    if (key === this.rtKey && this.sceneRT) return;
    this.rtKey = key;
    this.w = w;
    this.h = h;
    this.resampled = resample;
    this.disposeTargets();
    const mk = (ww: number, hh: number, type: THREE.TextureDataType = THREE.HalfFloatType, filter: THREE.MagnificationTextureFilter = THREE.LinearFilter) =>
      new THREE.WebGLRenderTarget(ww, hh, { type, format: THREE.RGBAFormat, minFilter: filter, magFilter: filter, depthBuffer: false, generateMipmaps: false });
    this.sceneRT = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true, generateMipmaps: false, samples });
    this.sceneRT.depthTexture = new THREE.DepthTexture(w, h);
    this.sceneRT.depthTexture.type = THREE.UnsignedIntType;
    this.sceneRT.depthTexture.minFilter = THREE.NearestFilter;
    this.sceneRT.depthTexture.magFilter = THREE.NearestFilter;
    const aw = Math.max(2, this.cfg.ao === 2 ? w : Math.round(w / 2)),
      ah = Math.max(2, this.cfg.ao === 2 ? h : Math.round(h / 2));
    this.aoRT = [mk(aw, ah, THREE.UnsignedByteType), mk(aw, ah, THREE.UnsignedByteType)];
    this.compRT = mk(w, h);
    this.taaRT = [mk(w, h), mk(w, h)];
    this.giRT = [];
    if (this.cfg.gi > 0) {
      let gw = w,
        gh = h;
      for (let i = 0; i < 4; i++) {
        gw = Math.max(2, gw >> 1);
        gh = Math.max(2, gh >> 1);
        this.giRT.push(mk(gw, gh));
      }
    }
    this.outRT = resample ? mk(this.outW, this.outH) : null;
    // bloom runs at the final (output) resolution; capped to 4 levels so the glow never washes the image
    this.bloomRT = [];
    const fw = resample ? this.outW : w,
      fh = resample ? this.outH : h;
    let bw = Math.max(2, fw >> 1),
      bh = Math.max(2, fh >> 1);
    for (let i = 0; i < 5; i++) {
      this.bloomRT.push(mk(bw, bh));
      bw = Math.max(2, bw >> 1);
      bh = Math.max(2, bh >> 1);
    }
    this.taaFirst = true;
    this.hasPrev = false;
  }

  private pass(m: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    this.quad.material = m;
    this.r.setRenderTarget(target);
    this.r.render(this.qScene, this.qCam);
  }

  private setCommon(m: THREE.ShaderMaterial, cam: THREE.PerspectiveCamera) {
    m.uniforms.tDepth.value = this.sceneRT.depthTexture;
    m.uniforms.uProj.value = cam.projectionMatrix;
    m.uniforms.uInvProj.value = cam.projectionMatrixInverse;
    m.uniforms.uRes.value.set(this.w, this.h);
  }

  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, p: FrameParams) {
    const r = this.r;
    const cfg = this.cfg;
    const A = p.atmo ?? DEFAULT_ATMO;
    const taa = cfg.aa === "taa";
    this.frame++;
    cam.updateMatrixWorld();
    if (cam.view?.enabled) cam.clearViewOffset();
    cam.updateProjectionMatrix();
    // unjittered matrices for reprojection
    this.projU.copy(cam.projectionMatrix);
    this.invProjU.copy(cam.projectionMatrixInverse);
    const vp = new THREE.Matrix4().multiplyMatrices(this.projU, cam.matrixWorldInverse);
    this.reproj.multiplyMatrices(this.hasPrev ? this.prevVP : vp, cam.matrixWorld).multiply(this.invProjU);
    // camera teleports (death, spawn) must not smear
    if (cam.position.distanceToSquared(this.lastCamPos) > 36) this.taaFirst = true;
    this.lastCamPos.copy(cam.position);
    if (taa) {
      const i = (this.frame % 8) + 1;
      cam.setViewOffset(this.w, this.h, halton(i, 2) - 0.5, halton(i, 3) - 0.5, this.w, this.h);
    }
    const prevTM = r.toneMapping;
    // 1. scene → HDR target
    r.setRenderTarget(this.sceneRT);
    r.setClearColor(0x000000, 0);
    r.clear(true, true, true);
    r.render(scene, cam);
    if (taa) cam.clearViewOffset();

    let src: THREE.Texture = this.sceneRT.texture;
    // 1b. blurred low-res copy for the GI bounce
    if (cfg.gi > 0 && this.giRT.length) {
      let s: THREE.Texture = src;
      for (let i = 0; i < this.giRT.length; i++) {
        const prev = i === 0 ? { width: this.w, height: this.h } : this.giRT[i - 1];
        this.mDown.uniforms.tSrc.value = s;
        this.mDown.uniforms.uTexel.value.set(1 / prev.width, 1 / prev.height);
        this.pass(this.mDown, this.giRT[i]);
        s = this.giRT[i].texture;
      }
    }
    // 2. AO
    let aoTex: THREE.Texture | null = null;
    if (cfg.ao > 0) {
      this.setCommon(this.mAO, cam);
      this.mAO.uniforms.uFrame.value = taa ? this.frame % 16 : 0;
      this.pass(this.mAO, this.aoRT[0]);
      this.setCommon(this.mBlur, cam);
      this.mBlur.uniforms.tAO.value = this.aoRT[0].texture;
      this.mBlur.uniforms.uDir.value.set(1 / this.aoRT[0].width, 0);
      this.pass(this.mBlur, this.aoRT[1]);
      this.mBlur.uniforms.tAO.value = this.aoRT[1].texture;
      this.mBlur.uniforms.uDir.value.set(0, 1 / this.aoRT[0].height);
      this.pass(this.mBlur, this.aoRT[0]);
      aoTex = this.aoRT[0].texture;
    }
    // 3. composite
    if (this.needsComp) {
      const u = this.mComp.uniforms;
      this.setCommon(this.mComp, cam);
      u.tColor.value = src;
      u.tAO.value = aoTex;
      u.tGI.value = this.giRT.length ? this.giRT[this.giRT.length - 1].texture : null;
      u.uCamWorld.value = cam.matrixWorld;
      u.uCamPos.value.copy(cam.position);
      u.uSunDirW.value.copy(p.sunDir);
      u.uSunDirV.value.copy(p.sunDir).transformDirection(cam.matrixWorldInverse);
      u.uSunColor.value.copy(p.sunColor);
      u.uFogColor.value.copy(p.hazeColor);
      u.uFogDensity.value = A.fogDensity * (0.9 + 0.2 * Math.sin(p.time * 0.05));
      u.uFogFall.value = A.fogFall;
      u.uTime.value = p.time;
      u.uGod.value = (cfg.godrays === 2 ? 0.34 : 0.2) * A.god;
      u.uAoMix.value = cfg.ao === 2 ? 0.95 : 0.8;
      const sw = this.tmpV.copy(cam.position).addScaledVector(p.sunDir, 1000).project(cam);
      const fwd = this.tmpV2.set(0, 0, -1).transformDirection(cam.matrixWorld);
      u.uSunUv.value.set(sw.x * 0.5 + 0.5, sw.y * 0.5 + 0.5, fwd.dot(p.sunDir) > 0 ? Math.min(1, fwd.dot(p.sunDir) * 3) : 0);
      this.pass(this.mComp, this.compRT);
      src = this.compRT.texture;
    }
    // 4. TAA
    if (taa) {
      const cur = this.taaRT[this.taaIdx],
        hist = this.taaRT[1 - this.taaIdx];
      const u = this.mTAA.uniforms;
      u.tCur.value = src;
      u.tHist.value = hist.texture;
      u.tDepth.value = this.sceneRT.depthTexture;
      u.uRes.value.set(this.w, this.h);
      u.uFirst.value = this.taaFirst ? 1 : 0;
      this.pass(this.mTAA, cur);
      src = cur.texture;
      this.taaIdx = 1 - this.taaIdx;
      this.taaFirst = false;
    }
    // 4b. bicubic (Catmull-Rom) resample to output resolution: crisp up- and down-scaling instead of blurry bilinear
    let fw = this.w,
      fh = this.h;
    if (this.outRT) {
      this.mRes.uniforms.tSrc.value = src;
      this.mRes.uniforms.uSrcRes.value.set(this.w, this.h);
      this.pass(this.mRes, this.outRT);
      src = this.outRT.texture;
      fw = this.outW;
      fh = this.outH;
    }
    // 5. bloom
    if (cfg.bloom) {
      let s: THREE.Texture = src;
      for (let i = 0; i < this.bloomRT.length; i++) {
        const m = i === 0 ? this.mDownFirst : this.mDown;
        m.uniforms.tSrc.value = s;
        m.uniforms.uTexel.value.set(1 / (i === 0 ? fw : this.bloomRT[i - 1].width), 1 / (i === 0 ? fh : this.bloomRT[i - 1].height));
        m.uniforms.uThreshold.value = 1.15;
        m.uniforms.uKnee.value = 0.6;
        this.pass(m, this.bloomRT[i]);
        s = this.bloomRT[i].texture;
      }
      for (let i = this.bloomRT.length - 2; i >= 0; i--) {
        this.mUp.uniforms.tSrc.value = this.bloomRT[i + 1].texture;
        this.mUp.uniforms.uTexel.value.set(1 / this.bloomRT[i + 1].width, 1 / this.bloomRT[i + 1].height);
        this.mUp.uniforms.uIntensity.value = 0.75;
        this.pass(this.mUp, this.bloomRT[i]);
      }
    }
    // 6. final → screen
    const f = this.mFinal.uniforms;
    f.tColor.value = src;
    f.tBloom.value = this.bloomRT[0]?.texture ?? null;
    f.tDepth.value = this.sceneRT.depthTexture;
    f.uRes.value.set(fw, fh);
    f.uTime.value = p.time;
    f.uGrain.value = 0.02;
    f.uInvProj.value = cam.projectionMatrix;
    f.uFocus.value = Math.max(0.5, p.focus);
    f.uDof.value = cfg.dofStrength * (1 + p.ads * 1.5);
    f.uSharpen.value = Math.min(1, cfg.sharpen * (this.scale < 0.99 && !this.outRT ? 1.3 : 1));
    f.uVig.value = A.vig;
    f.uTintLo.value.copy(A.tintLo);
    f.uTintHi.value.copy(A.tintHi);
    f.uSat.value = A.sat;
    f.uContrast.value = A.contrast;
    this.pass(this.mFinal, null);
    r.setRenderTarget(null);
    r.setClearColor(0x000000, 1);
    r.toneMapping = prevTM;
    this.prevVP.copy(vp);
    this.hasPrev = true;
  }

  private disposeTargets() {
    this.sceneRT?.depthTexture?.dispose();
    this.sceneRT?.dispose();
    [...this.aoRT, this.compRT, ...this.taaRT, ...this.bloomRT, ...this.giRT, this.outRT].forEach((t) => t?.dispose());
  }

  dispose() {
    this.disposeTargets();
    [this.mAO, this.mBlur, this.mComp, this.mTAA, this.mDown, this.mDownFirst, this.mUp, this.mFinal, this.mRes].forEach((m) => m.dispose());
    this.quad.geometry.dispose();
  }
}
