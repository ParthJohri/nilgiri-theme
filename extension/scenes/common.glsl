/* Shared helpers. Everything here is plain arithmetic (no sin-based hashes),
 * so every graphics card draws the same hills as the wallpaper. */
uniform vec2 u_res;     /* size of the picture in pixels */
uniform float u_time;   /* seconds since the scene started */
uniform float u_night;  /* 1 when the desktop is in dark style */

float hash1(float n) {
  float p = fract(n * 0.1731 + 0.317);
  p *= p + 27.19;
  p *= p + p;
  return fract(p);
}
float hash2(vec2 v) {
  vec2 p = fract(v * vec2(0.1637, 0.2113) + vec2(0.71, 0.37));
  p += dot(p, p.yx + 31.77);
  return fract((p.x + p.y) * p.x);
}
float noise1(float x) {
  float i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(hash1(i), hash1(i + 1.0), f) * 2.0 - 1.0;
}
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash2(i), hash2(i + vec2(1.0, 0.0)), f.x),
             mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), f.x), f.y);
}
float cloud(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) {
    v += a * noise2(p);
    p = mat2(0.80, 0.60, -0.60, 0.80) * p * 2.03 + vec2(17.3, 9.1);
    a *= 0.5;
  }
  return v / 0.9375;
}

/* Picture coordinates: height 0 (top) to 1, x centred. Scales like a zoomed
 * 16:9 wallpaper, so the scene lines up with it on any screen shape. */
vec2 frame(vec2 uv) {
  float wide = max(u_res.x / u_res.y / (16.0 / 9.0), 1.0);
  return vec2((uv.x - 0.5) * u_res.x / u_res.y, uv.y - 0.5) / wide + vec2(0.0, 0.5);
}

/* A little grain hides banding in smooth skies. */
vec3 grain(vec3 c, vec2 uv) {
  return c + (hash2(floor(uv * u_res) + floor(fract(u_time) * 24.0) * 7.0) - 0.5) / 160.0;
}

float starfield(vec2 p, float t) {
  float v = 0.0;
  for (int i = 0; i < 3; i++) {
    float k = float(i);
    vec2 g = p * (30.0 + 26.0 * k) + k * 13.7;
    vec2 id = floor(g), f = fract(g) - 0.5;
    float r = hash2(id + k * 17.0);
    vec2 o = (vec2(hash2(id + 3.0), hash2(id + 71.0)) - 0.5) * 0.7;
    float size = 0.030 + 0.030 * fract(r * 53.0);
    float shine = 0.35 + 0.65 * fract(r * 37.0);
    float twinkle = 0.75 + 0.25 * sin(t * (0.8 + 2.0 * fract(r * 71.0)) + r * 40.0);
    v += step(0.80, r) * smoothstep(size, size * 0.25, length(f - o)) * shine * twinkle;
  }
  return v;
}
