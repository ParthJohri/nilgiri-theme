// A slow flight over coral reefs, with moving waves and the glitter of the sun.
uniform sampler2D u_colour, u_waves, u_noise, u_puffs;
uniform vec4 u_land;       // size (km)
uniform vec4 u_haze;       // haze, -, brightest water colour, high clouds
uniform vec3 u_deep;       // colour of the open sea
uniform vec3 u_fill;       // how bright the water, the glitter and the sky's reflection are
const float BASE = .62, TALL = .72, FIELD = 24.576;
vec3 puff(vec2 p, float lod) { return MIP(u_puffs, vec2(p.x, -p.y) / FIELD + u_time * vec2(-2.6e-4, 1.2e-4), lod, 2048.).rgb; }
vec3 haze(vec3 c, vec3 rd, float t, float z) { vec3 T = exp(-(RAY * column(u_cam.z, z, 8.) + u_haze.x * column(u_cam.z, z, 1.2)) * t); return c * T + air(normalize(vec3(rd.xy, .010))) * (1. - T); }

// A point on a small cloud: its colour and how much it covers.
vec4 billow(vec3 rd, float t, float lod, float m) {
  vec3 p = u_cam + rd * t, k = puff(p.xy, lod); float e = .035 + t * u_pixel.x; vec2 g = vec2(puff(p.xy + vec2(e, 0.), lod).r - puff(p.xy - vec2(e, 0.), lod).r, puff(p.xy + vec2(0., e), lod).r - puff(p.xy - vec2(0., e), lod).r) * TALL / (2. * e); vec3 n = normalize(vec3(-g, .8));
  float d = MIP(u_noise, p.xy * 1.7 + p.z * .9, log2(max(t * u_pixel.x * 1740., 1.)), 1024.).g - .5, up = clamp((p.z - BASE) / (TALL * .7), 0., 1.), lit = clamp(k.g * 1.25 * (.55 + .6 * max(dot(n, u_sun) * .75 + .25, 0.)) * (1. + d * 1.1), 0., 1.);
  vec3 c = .3183 * (u_sunE * (lit * 1.05 + .10 * pow(m, 3.) * (1. - lit)) + u_skyE * (1.25 + 1.2 * up) + u_sunE * .10 * up);
  return vec4(haze(c, rd, t, p.z), smoothstep(.06, .34, k.r + d * .14) * smoothstep(0., .24, p.z - BASE + d * .16)); }

// Small clouds between the camera and the water. edge: the last billow that the
// view just clears, and how clearly, for soft outlines.
vec4 puffs(vec3 rd, float m) {
  if (rd.z > -.012) return vec4(0.);
  float a = (u_cam.z - BASE - TALL) / -rd.z, b = (u_cam.z - BASE) / -rd.z; if (a > 60.) return vec4(0.);
  float t = a, lod = 1. + log2(max(a * u_pixel.x * 83. / sqrt(sqrt(-rd.z)), 1.)), last = a, hit = -1., hs = max(length(rd.xy), .001); vec2 edge = vec2(0., 1.), pass = edge;
  for (int i = 0; i < 200; i++) {
    if (t > b) break;
    vec3 p = u_cam + rd * t, k = puff(p.xy, lod); float up = p.z - BASE + .012 - k.r * TALL;
    if (up < 0.) { hit = t; break; }
    float clear = up / (t * u_pixel.x * 1.5 + .016);
    if (clear < pass.y) pass = vec2(t, clear);
    else if (clear > pass.y + .5) { if (pass.y < edge.y) edge = pass; pass = vec2(0., 1.); }
    last = t; float c = 16. * k.b * k.b; t += max(c * up / (1. - c * rd.z / hs) / hs * .9, .001 * t + .002); }
  vec4 c = vec4(0.);
  if (hit > 0.) {
    for (int i = 0; i < 5; i++) { float h = (last + hit) * .5; vec3 p = u_cam + rd * h; if (p.z - BASE + .012 < puff(p.xy, lod).r * TALL) hit = h; else last = h; }
    c = billow(rd, hit, lod, m); }
  else if (pass.y < edge.y) edge = pass;
  if (edge.y < 1.) { vec4 f = billow(rd, edge.x, lod, m); f.a *= 1. - edge.y; float all = f.a + c.a * (1. - f.a); c = vec4((f.rgb * f.a + c.rgb * c.a * (1. - f.a)) / max(all, .001), all); }
  return vec4(c.rgb, c.a * smoothstep(60., 45., a)); }

vec4 picture(vec2 uv) {
  vec3 rd = view(uv); float m = max(dot(rd, u_sun), 0.); vec3 col;
  float disc = rd.z * rd.z - 4. * BEND * u_cam.z;
  if (rd.z >= 0. || disc <= 0.) {
    col = air(rd) + u_sunE * (smoothstep(.999962, .999975, m) * 60. + .16 * pow(m, 900.) + .05 * pow(m, 90.));
    if (rd.z > .015) { vec2 s = (u_cam.xy + rd.xy / rd.z * 8.) / vec2(150., 110.); float a = MIP(u_noise, s + u_time * 6e-5, 2., 1024.).b * .5 + MIP(u_noise, s * 2.3 + .3, 1.5, 1024.).r * .5; col += (u_sunE * .035 + u_skyE * .2) * smoothstep(.5, 1., a) * smoothstep(.02, .16, rd.z) * u_haze.w; }
    return develop(col, uv); }
  float t = (-rd.z - sqrt(disc)) / (2. * BEND), foot = t * u_pixel.x, graze = max(-rd.z, .03); vec2 p = u_cam.xy + rd.xy * t, g = vec2(p.x, u_land.x - p.y) / u_land.x;
  vec2 dir = normalize(rd.xy) * vec2(1., -1.) * foot / graze * .3 / u_land.x; float lod = log2(max(foot / u_land.x * u_pixel.y, 1.)); vec3 a = vec3(0.);
  for (int i = -1; i <= 1; i++) { vec3 c = MIP(u_colour, g + dir * float(i), lod, u_pixel.y).rgb; a += c * c; }
  a = mix(u_deep, a * u_haze.z / 3., smoothstep(0., .02, min(min(g.x, 1. - g.x), min(g.y, 1. - g.y))));
  float reef = smoothstep(.02, .12, a.g), wl = log2(max(foot * 512. / sqrt(sqrt(graze)), 1.)), sharp = exp2(-max(wl - .5, 0.) * .9);
  vec3 w1 = MIP(u_waves, vec2(p.x, -p.y) / 2.048 + u_time * vec2(3.4e-3, -2.6e-3), wl, 1024.).rgb, w2 = MIP(u_waves, vec2(p.x, -p.y) / 3.31 + .37 + u_time * vec2(2.9e-3, -1.1e-3), wl - .7, 1024.).rgb;
  float gust = MIP(u_noise, p / 9.7 + u_time * 1.5e-4, 1., 1024.).r * .6 + MIP(u_noise, p / 31. - u_time * 6e-5, 1., 1024.).r * .4;
  vec2 s = ((w1.xy - .5) + (w2.xy - .5) * .8) * .5 * mix(1., .45, reef) * (.70 + .6 * gust); s.y = -s.y;
  float sig2 = (.010 + .030 * gust) * mix(1., .55, reef) + .0035 * (1. - sharp); vec3 n = normalize(vec3(-s, 1.)), h = normalize(u_sun - rd), r = reflect(rd, n); r.z = abs(r.z) + .10;
  vec2 off = h.xy / h.z + s; float P = exp(-dot(off, off) / (2. * sig2)) / (6.2832 * sig2), cv = max(dot(n, -rd), graze * .6 + .02), F = .02 + .98 * pow(1. - clamp(cv + .035, 0., 1.), 5.), Fs = .02 + .98 * pow(1. - max(dot(h, u_sun), 0.), 5.);
  float shade = 1. - .82 * smoothstep(.02, .30, puff(p + u_sun.xy / u_sun.z * (BASE + .12), max(lod - 1., 0.) + 1.5).r); vec3 sun = u_sunE * shade;
  a = max(mix(vec3(dot(a, vec3(.3, .59, .11))), a, 1.25), 0.);
  col = a * .3183 * (sun * u_sun.z + u_skyE) * u_fill.x * (1. + (s.x * u_sun.x + s.y * u_sun.y) * 1.6) * (1. - F) + air(normalize(r)) * F * u_fill.z;
  float glint = Fs * P / (4. * max(graze, .10) * pow(h.z, 4.)); col += sun * glint / (1. + glint * .55) * u_fill.y;
  float surf = w1.b * w2.b * 1.1 * sharp * (1. - reef) + smoothstep(.20, .30, a.r) * (.4 + 1.2 * MIP(u_noise, p * 3.1 + u_time * vec2(-4e-3, 3e-3), wl, 1024.).g) * .35; col += surf * .3 * (sun * u_sun.z + u_skyE);
  col = haze(col, rd, t, 0.); vec4 c = puffs(rd, m); return develop(mix(col, c.rgb, c.a), uv); }
