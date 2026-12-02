export const STAR_BULGE_VERTEX = /* glsl */ `
  uniform vec2 uMouse;
  uniform float uAspect;
  uniform float uBulge;
  uniform float uWarpFactor;
  uniform float uTime;

  attribute float aSeed;
  attribute vec3 aColor;
  varying vec3 vColor;
  varying float vBoost;

  void main() {
    vColor = aColor;
    vec3 pos = position;
    pos.z += sin(aSeed * 62.83 + uTime * 8.0) * uWarpFactor * 14.0;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    vec4 projected = projectionMatrix * mvPosition;
    vec2 ndc = projected.xy / max(projected.w, 0.0001);

    vec2 delta = ndc - uMouse;
    delta.x *= uAspect;
    float dist = length(delta);

    float influence = exp(-dist * dist * 7.5) * uBulge;
    vec2 pushDir = dist > 0.0001 ? normalize(delta) : vec2(0.0);
    projected.xy += pushDir * influence * 0.26 * projected.w;

    vBoost = influence;
    gl_Position = projected;

    float twinkle = 0.85 + 0.15 * sin(uTime * 2.4 + aSeed * 40.0);
    gl_PointSize = clamp((2.2 + influence * 7.5 + uWarpFactor * 3.0) * twinkle * (260.0 / max(-mvPosition.z, 1.0)), 1.0, 14.0);
  }
`;

export const STAR_BULGE_FRAGMENT = /* glsl */ `
  varying vec3 vColor;
  varying float vBoost;

  void main() {
    vec2 cxy = 2.0 * gl_PointCoord - 1.0;
    float r2 = dot(cxy, cxy);
    if (r2 > 1.0) discard;
    float core = exp(-r2 * 4.5);
    vec3 col = mix(vColor, vec3(0.55, 0.92, 1.0), vBoost * 0.65);
    gl_FragColor = vec4(col * (1.0 + vBoost * 1.4), core);
  }
`;

export const BLACK_HOLE_VERTEX = /* glsl */ `
  varying vec3 vWorldPos;
  void main() {
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const BLACK_HOLE_FRAGMENT = /* glsl */ `
  precision highp float;

  uniform float uTime;
  uniform float uSpin;
  uniform float uTempScale;
  uniform int uMaxSteps;
  uniform vec3 uHoleCenter;

  varying vec3 vWorldPos;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
      v += amp * noise(p);
      p = p * 2.03 + vec2(17.3, 9.2);
      amp *= 0.5;
    }
    return v;
  }

  vec3 blackbody(float t) {
    vec3 cold = vec3(0.95, 0.24, 0.04);
    vec3 warm = vec3(1.0, 0.66, 0.22);
    vec3 hot  = vec3(0.82, 0.93, 1.0);
    return mix(mix(cold, warm, smoothstep(0.0, 0.55, t)), hot, smoothstep(0.55, 1.0, t));
  }

  void main() {
    vec3 ro = cameraPosition - uHoleCenter;
    vec3 rd = normalize(vWorldPos - uHoleCenter);

    float rs = 1.65;
    float rInner = 2.45;
    float rOuter = 9.20;

    vec3 pos = ro;
    vec3 vel = rd;
    vec3 accumColor = vec3(0.0);
    float accumAlpha = 0.0;
    bool captured = false;
    float stepSize = 0.14;

    for (int i = 0; i < 170; i++) {
      if (i >= uMaxSteps) break;
      float r = length(pos);
      if (r < rs) {
        captured = true;
        break;
      }
      if (r > 24.0 && dot(pos, vel) > 0.0) break;

      vec3 h = cross(pos, vel);
      float h2 = dot(h, h);
      vec3 accel = -1.5 * rs * h2 * pos / pow(max(r, 0.35), 5.0);
      vel = normalize(vel + accel * stepSize);
      vec3 nextPos = pos + vel * stepSize;

      if ((pos.y > 0.0 && nextPos.y <= 0.0) || (pos.y < 0.0 && nextPos.y >= 0.0)) {
        float tHit = abs(pos.y) / max(abs(pos.y - nextPos.y), 0.0001);
        vec3 hit = mix(pos, nextPos, tHit);
        float diskR = length(hit.xz);

        if (diskR >= rInner && diskR <= rOuter) {
          float angle = atan(hit.z, hit.x);
          float keplerOmega = (2.4 + uSpin * 1.8) / pow(diskR, 1.25);
          float swirl = fbm(vec2(diskR * 2.6, angle * 3.0 + uTime * keplerOmega));
          float rings = 0.65 + 0.35 * sin(diskR * 9.5 + swirl * 4.0);
          vec3 tangent = normalize(vec3(-hit.z, 0.0, hit.x));
          float doppler = clamp(1.0 + dot(tangent, -rd) * (0.45 + 0.35 * uSpin), 0.35, 2.25);
          float radialFade = smoothstep(rInner, rInner + 0.45, diskR) * (1.0 - smoothstep(rOuter - 2.2, rOuter, diskR));
          float temp = clamp(((1.0 - (diskR - rInner) / (rOuter - rInner)) * 0.75 + swirl * 0.35) * uTempScale * doppler * 0.65, 0.0, 1.0);
          vec3 emission = blackbody(temp) * rings * doppler * 1.65;
          float sampleAlpha = radialFade * (0.55 + 0.45 * swirl) * (1.0 - accumAlpha);
          accumColor += emission * sampleAlpha;
          accumAlpha += sampleAlpha * 0.88;
        }
      }

      float photonDist = abs(r - rs * 1.52);
      if (photonDist < 0.14) {
        float pGlow = (1.0 - photonDist / 0.14) * 0.045 * (1.0 - accumAlpha);
        accumColor += vec3(1.0, 0.85, 0.62) * pGlow;
      }

      pos = nextPos;
    }

    if (!captured && accumAlpha < 0.02) discard;
    gl_FragColor = vec4(accumColor, captured ? 1.0 : clamp(accumAlpha * 1.25, 0.0, 1.0));
  }
`;
