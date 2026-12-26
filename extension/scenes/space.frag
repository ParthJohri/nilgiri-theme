// India at night from 420 km up, flying into the sunrise.
uniform sampler2D u_map, u_glow;
uniform vec4 u_window;     // what the map shows: along the path from..to, across it from..to (radians)
uniform vec4 u_level;      // city lights, moonlight, sunlight, km per picture point of the map
uniform vec3 u_moon, u_sunT;  // direction of the moon, colour of the sun seen through the air
uniform vec4 u_flash0, u_flash1, u_flash2;   // lightning: place on the map, brightness, size
const float RG = 6371., RA = 6471.;
const vec3 OZONE = vec3(.00065, .00188, .000085);
float cuberoot(float x) { return sign(x) * pow(abs(x), .33333); }
// Sunlight left at height h (row 0) and light bounced around in the air (row 1).
vec3 glow(float h, float mu, float row) { vec3 g = FLAT(u_glow, vec2(((cuberoot(asin(clamp(mu, -1., 1.)) * .63662) * .5 + .5) * 159. + .5) / 160., (row * 48. + sqrt(clamp(h / 99.9, 0., 1.)) * 47. + .5) / 96.)).rgb; return g * g; }
vec2 shell(vec3 o, vec3 d, float R) { float r = length(o), b = dot(o, d), q = b * b - (r - R) * (r + R); if (q < 0.) return vec2(1e9, -1e9); q = sqrt(q); return vec2(-b - q, -b + q); }
float flash(vec2 m, vec4 f) { vec2 e = (m - f.xy) * vec2(1., 1.121); return f.z * exp(-dot(e, e) / (f.w * f.w)); }
vec4 picture(vec2 uv) {
  vec3 rd = view(uv), col = vec3(0.), T = vec3(1.), L = vec3(0.); vec2 g = shell(u_cam, rd, RG), s = shell(u_cam, rd, RA); bool hit = g.x > 0. && g.x < 1e8; float cs = dot(rd, u_sun);
  if (s.y > 0.) {                                                   // light scattered in the thin shell of air
    float a = max(s.x, 0.), b = hit ? g.x : s.y, pr = .0597 * (1. + cs * cs), pm = .0286 / pow(1.64 - 1.6 * cs, 1.5);
    for (int i = 0; i < 20; i++) {
      float u = (float(i) + .5) / 20., v = hit ? 1. - (1. - u) * (1. - u) : u, e = hit ? .1 * (1. - u) : .05; vec3 p = u_cam + rd * mix(a, b, v); float r = length(p), h = r - RG, dt = (b - a) * e, mu = dot(p, u_sun) / r;
      float dr = exp(-h / 8.), dm = exp(-h / 1.2) * .004; vec3 ex = (RAY * dr + dm * 1.1 + OZONE * max(0., 1. - abs(h - 25.) / 15.)) * dt;
      L += T * (glow(h, mu, 0.) * (RAY * dr * pr + dm * pm) + glow(h, mu, 1.) * .06 * (RAY * dr + dm)) * dt; T *= exp(-ex); }
    L *= u_level.z; }
  if (!hit) {
    float ht = length(u_cam - rd * dot(u_cam, rd)) - RG;            // the faint green line of the upper air, then stars
    if (dot(rd, u_cam) < 0.) for (int i = 0; i < 3; i++) { float R = RG + 88. + 5. * float(i), rt = ht + RG, w = i == 1 ? 1. : .5; if (rt < R + 2.) L += vec3(.34, .52, .22) * (sqrt(max((R + 2. - rt) * (R + 2. + rt), 0.)) - sqrt(max((R - 2. - rt) * (R - 2. + rt), 0.))) * w * 3.6e-6 * u_level.y * smoothstep(20., 92., ht); }
    float low = smoothstep(8., 60., ht); col = stars(rd) * .07 * u_level.y * low;
    col += u_level.z * T * smoothstep(.999958, .999974, cs) * 80.;
  } else {
    vec3 p = u_cam + rd * g.x, n = p / RG; float graze = max(-dot(rd, n), .04), foot = g.x * u_pixel.x, lod = log2(max(foot / u_level.w / sqrt(graze) * .8, 1.)), mu = dot(n, u_sun);
    vec2 m = vec2((asin(clamp(n.x, -1., 1.)) - u_window.z) / (u_window.w - u_window.z), (u_window.y - atan(n.y, n.z)) / (u_window.y - u_window.x)); vec3 k = MIP(u_map, m, lod, u_pixel.y).rgb, wide = MIP(u_map, m, lod + 4., u_pixel.y).rgb; k *= k;
    k *= mix(vec3(0., .5, .5), vec3(1.), smoothstep(0., .03, min(min(m.x, 1. - m.x), min(m.y, 1. - m.y)))); float I = k.r * 200., W = wide.r * wide.r * 200., day = smoothstep(-.10, -.02, mu), cl = min(k.g * 1.15, 1.);
    col = (mix(vec3(1., .50, .17), vec3(1., .82, .58), clamp(I / 40., 0., 1.)) * I * (1. - .88 * k.g) + vec3(1., .56, .24) * W * (.12 + 1.3 * k.g)) * u_level.x * (1. - day);
    col += (k.b * .9 * (1. - cl) * vec3(.75, .95, 1.25) + cl * 1.15 * vec3(.80, .95, 1.20) + vec3(.012, .022, .050)) * u_level.y * .0022;
    vec3 low = glow(.5, mu, 0.), high = glow(9., mu, 0.), amb = glow(4., mu, 1.) * .18; col += u_level.z * .3183 * (k.b * .9 * vec3(.75, .9, 1.1) * (1. - cl) * (low * max(mu, 0.) + amb) + cl * .85 * (high * max(mu + .055, 0.) * 2.4 + amb));
    vec3 h = normalize(u_sun - rd); float sl = max(dot(h, n), .2); col += u_level.z * low * step(k.b, .02) * (1. - cl) * exp(-(1. / (sl * sl) - 1.) / .05) * .10 * smoothstep(-.02, .02, mu);
    vec3 hm = normalize(u_moon - rd); float mm = max(dot(hm, n), .2); col += vec3(.80, .92, 1.10) * exp(-(1. / (mm * mm) - 1.) / .05) * .0030 * u_level.y * (1. - smoothstep(.02, .05, k.b)) * (1. - cl);
    col += vec3(.72, .82, 1.) * (flash(m, u_flash0) + flash(m, u_flash1) + flash(m, u_flash2)) * (cl * cl + .02);
    col *= T; }
  float far = 2. * (1. - cs); L += u_level.z * u_sunT * (.00024 / (far + .000035) + .0035 * exp(-far * 22.));      // glare of the rising sun
  return develop(col + L, uv); }
