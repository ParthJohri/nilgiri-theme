// A slow flight over real mountains.
uniform sampler2D u_colour, u_light, u_ground, u_noise, u_cloud, u_shade;
uniform vec4 u_land;       // size (km), highest point, height scale, lowest point
uniform vec4 u_mist;       // cloud top (km), height of its waves, density, size of one tile
uniform vec4 u_haze;       // haze, light mix low..high sun, brightest ground colour, high clouds
uniform vec3 u_fill;       // how strongly sun and sky light the ground, fine grain up close
uniform vec3 u_moonE;
vec2 at(vec2 p) { return vec2(p.x, u_land.x - p.y) / u_land.x; }
vec2 ground(vec2 p) { vec2 g = FLAT(u_ground, at(p)).rg; return vec2(g.x * u_land.z + u_land.w, g.y * 40.); }

// Distance to the ground. edge: the last ridge that the view just clears, and
// by how many pixels.
float march(vec3 ro, vec3 rd, out vec2 edge) {
  float t = ro.z > u_land.y ? (rd.z < 0. ? (ro.z - u_land.y) / -rd.z : 999.) : 0., hs = max(length(rd.xy), .001), sl = rd.z / hs, last = 0.;
  edge = vec2(0., 1.); vec2 pass = edge;
  for (int i = 0; i < 200; i++) {
    vec3 p = ro + rd * t; p.z += t * t * BEND; float up = sl + t * 2. * BEND;
    if (t > 90. || (p.z > u_land.y && up > 0.)) { if (pass.y < edge.y) edge = pass; return 999.; }
    vec2 g = ground(p.xy); float dz = p.z - g.x;
    if (dz < 0.) {
      float a = last, b = t;
      for (int j = 0; j < 6; j++) { float m = (a + b) * .5; p = ro + rd * m; p.z += m * m * BEND; if (p.z < ground(p.xy).x) b = m; else a = m; }
      return b; }
    float clear = dz / (t * u_pixel.x);
    if (clear < pass.y) pass = vec2(t, clear);
    else if (clear > pass.y + .5) { if (pass.y < edge.y) edge = pass; pass = vec2(0., 1.); }
    last = t; float k = 1. - g.y * up; t += max((k > .03 ? g.y * dz / k : 30.) / hs * .92, .0022 * t); }
  return t; }

// Top of the shadows that the mountains cast through the air, for the sun and for the moon.
vec2 dusk(vec2 p) { vec2 h = FLAT(u_shade, at(p)).rg; return vec2(mix(h.x, h.y, u_haze.y), h.y) * u_land.z + u_land.w; }
vec3 cloud(vec2 p, float lod) { return MIP(u_cloud, vec2(p.x, -p.y) / u_mist.w + u_time * vec2(3.1e-4, 1.1e-4), lod, 2048.).rgb; }
vec3 fade(float a, float b, float d) { return exp(-(RAY * column(a, max(b, 0.), 8.) + u_haze.x * column(a, max(b, 0.), 1.2)) * d); }

vec3 land(vec3 p, float t, vec3 rd) {
  float foot = t * u_pixel.x, graze = clamp(-rd.z + .10, .12, 1.), lod = log2(max(foot * 1.15 / u_land.x * u_pixel.y, 1.)); vec2 dir = normalize(rd.xy) * foot / graze * .30; vec3 a = vec3(0.), l = vec3(0.);
  for (int i = -1; i <= 1; i++) { vec2 w = at(p.xy + dir * float(i)); vec3 c = MIP(u_colour, w, lod, u_pixel.y).rgb; a += c * c; l += MIP(u_light, w, lod, u_pixel.y).rgb; }
  a *= u_haze.z / 3.; l /= 3.; float near = smoothstep(12., 1.5, t), n = 0.;
  if (near > 0.) n = near * u_fill.z * (MIP(u_noise, p.xy * 2.1, log2(max(foot * 2150., 1.)), 1024.).g * .6 + MIP(u_noise, p.xy * 5.3, log2(max(foot * 5430., 1.)), 1024.).g * .4 - .5);
  a = max(mix(vec3(dot(a, vec3(.3, .59, .11))), a, 1.18) * (1. + n * .7), 0.); float g = max(1. + n * 1.6, 0.);
  return a * .3183 * ((u_sunE * mix(l.r, l.g, u_haze.y) + u_moonE * l.g) * g * u_fill.x + u_skyE * l.b * u_fill.y + u_sunE * .014 * l.b); }

vec4 picture(vec2 uv) {
  vec3 rd = view(uv), veil = air(normalize(vec3(rd.xy, .012))), col; vec2 edge; float m = max(dot(rd, u_sun), 0.), t = march(u_cam, rd, edge); bool hit = t < 900.;
  if (!hit) {
    col = air(rd) + u_sunE * (smoothstep(.999962, .999975, m) * 60. + .20 * pow(m, 900.) + .06 * pow(m, 90.));
    if (u_dark.w > 0. && rd.z > 0.) col += stars(rd) * u_dark.w * smoothstep(0., .22, rd.z);
    if (rd.z > .015) {                                              // thin high clouds
      vec2 s = (u_cam.xy + rd.xy / rd.z * 6.) / vec2(170., 95.); float a = MIP(u_noise, s + u_time * 6e-5, 2., 1024.).b * .5 + MIP(u_noise, s * vec2(2.3, 2.9) + .3, 1.5, 1024.).b * .3 + MIP(u_noise, s * vec2(1.3, 1.7) + .7, 2., 1024.).r * .3;
      col += (u_sunE * (.018 + .06 * pow(m, 8.)) + u_skyE * .20 + u_moonE * .02) * smoothstep(.52, .98, a) * smoothstep(.02, .16, rd.z) * u_haze.w; } }

  float d = min(t, 130.), lit = 1.;                                 // light in the air, darker behind a mountain
  if (rd.z < .05) { lit = 0.; for (int i = 0; i < 6; i++) { float s = min(d, 60.) * (float(i) + .5) / 6.; vec3 x = u_cam + rd * s; x.z += s * s * BEND; lit += smoothstep(-.12, .12, x.z - dusk(x.xy).x); } lit = mix(.40, 1., lit / 6.); }
  vec3 p = u_cam + rd * d; p.z += d * d * BEND;
  if (hit) { vec3 T = fade(u_cam.z, p.z, d); col = land(p, t, rd) * T + veil * (1. - T) * lit; }

  if (u_mist.z > 0. && rd.z < .01) {                                // the sea of clouds
    float s = max(-rd.z, .002), tc = min((u_cam.z - u_mist.x) / s, 140.), top = u_mist.x, lod = 0.; vec3 c; vec2 g;
    for (int i = 0; i < 7; i++) { g = u_cam.xy + rd.xy * tc; lod = log2(max(tc * u_pixel.x / u_mist.w * 1640. / sqrt(clamp(s, .03, 1.)), 1.)); c = cloud(g, lod + 1.); top = u_mist.x + (c.r - .5) * u_mist.y / (1. + tc * tc * .0016); tc = mix(tc, min(max(u_cam.z + tc * tc * BEND - top, 0.) / s, 140.), mix(.8, .35, float(i) / 6.)); }
    if (tc < 139. && tc < d + 1.) {
      g = u_cam.xy + rd.xy * tc; c = cloud(g, lod); float close = smoothstep(14., 3., tc), px = tc * u_pixel.x;
      float n = MIP(u_noise, g / 2.3 + u_time * 4e-4, log2(max(px * 445., 1.)), 1024.).g, n2 = MIP(u_noise, g / .83 - u_time * 5e-4, log2(max(px * 1230., 1.)), 1024.).g;
      float a = 1. - exp(-max(d - tc, 0.) * smoothstep(0., .08 + .14 * n, hit ? max(top - p.z, 0.) : 9.) * u_mist.z);
      vec2 h = top - dusk(g); if (any(lessThan(g, vec2(.1))) || any(greaterThan(g, vec2(u_land.x - .1)))) h = vec2(1.);
      vec2 k = smoothstep(-.06, .10, h) * vec2(mix(c.g, c.b, u_haze.y), c.b) * .6 * (1. + close * (n + n2 - 1.) * .7);
      vec3 cc = .30 * ((u_sunE * k.x * (.75 + 1.5 * pow(m, 4.)) + u_moonE * k.y) * u_fill.x + u_skyE * (.35 + 1.1 * c.r) * u_fill.y * .8 + u_sunE * .01), T = fade(u_cam.z, top, tc);
      col = mix(col, cc * T + veil * (1. - T) * mix(lit, 1., .5), a); } }

  if (edge.x > 0. && edge.y < 1.) {                                 // soften the outline of the ridge in front
    float e = edge.x; vec3 r = u_cam + rd * e; r.z += e * e * BEND; vec3 T = fade(u_cam.z, r.z, e);
    float free = u_mist.z > 0. ? smoothstep(-.01, .03, r.z - u_mist.x - (cloud(r.xy, log2(max(e * u_pixel.x / u_mist.w * 2048., 1.)) + 1.).r - .5) * u_mist.y / (1. + e * e * .0016)) : 1.;
    if (free > 0.) col = mix(col, land(r, e, rd) * T + veil * (1. - T) * lit, (1. - edge.y) * free); }
  return develop(col, uv); }
