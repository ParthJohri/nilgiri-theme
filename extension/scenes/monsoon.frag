/* Monsoon Window: rain runs down a misted pane while the lamps and traffic
 * of a hill town glow out of focus behind it. */

/* One light, out of focus: an even disc with a slightly brighter edge. */
vec3 lamp(vec2 p, vec2 at, float size, float blur, vec3 tint) {
  float r = size + blur;
  float d = length(p - at) / r;
  if (d > 2.6) return vec3(0.0);
  float soft = 0.05 + 0.0035 / r;
  float disc = smoothstep(1.0 + soft, 1.0 - soft, d) * (0.60 + 0.40 * smoothstep(0.45, 0.96, d));
  float haze = exp(-d * d * 0.95) * 0.20;
  float sharp = smoothstep(0.030, 0.008, r);
  return tint * (disc + haze) * mix(0.58, 1.60, sharp);
}

/* The town behind the glass. blur is how far out of focus it is. */
vec3 town(vec2 p, float blur, float t) {
  vec3 c = mix(vec3(0.075, 0.115, 0.205), vec3(0.265, 0.300, 0.420), smoothstep(-0.05, 0.47, p.y));
  c = mix(c, vec3(0.780, 0.450, 0.330), exp(-pow((p.y - 0.468) / 0.088, 2.0)) * 0.66);
  float far = 0.480 - 0.070 * noise1(p.x * 1.9 + 3.0) - 0.020 * noise1(p.x * 5.3);
  c = mix(c, vec3(0.130, 0.150, 0.235), smoothstep(far - 0.005 - blur * 0.9, far + 0.005 + blur * 0.9, p.y) * 0.90);
  float near = 0.605 - 0.060 * noise1(p.x * 1.3 + 11.0) - 0.018 * noise1(p.x * 4.1 + 2.0);
  c = mix(c, vec3(0.050, 0.066, 0.110), smoothstep(near - 0.005 - blur * 0.9, near + 0.005 + blur * 0.9, p.y) * 0.94);

  /* Windows and signs scattered over both hills. */
  for (int i = 0; i < 20; i++) {
    float k = float(i), h = hash1(k + 4.0), g = hash1(k * 3.0 + 9.0);
    vec2 at = vec2(-1.0 + 2.0 * fract(k * 0.618 + 0.21 * h), 0.515 + 0.165 * g * g + 0.030 * h);
    vec3 tint = mix(vec3(1.00, 0.520, 0.160), vec3(1.00, 0.800, 0.480), hash1(k + 31.0));
    float odd = hash1(k + 57.0);
    tint = mix(tint, vec3(0.300, 0.720, 1.000), step(0.78, odd));
    tint = mix(tint, vec3(0.260, 0.940, 0.700), step(0.92, odd));
    float glow = 0.86 + 0.14 * sin(t * (0.5 + h) + k * 5.0);
    c += lamp(p, at, 0.0032 + 0.0040 * h, blur * (0.42 + 0.62 * hash1(k + 77.0)), tint) * glow * (0.50 + 0.50 * h);
  }
  /* Street lamps along the bend of the road, each with its shine on wet tar. */
  for (int i = 0; i < 7; i++) {
    float k = float(i);
    vec2 at = vec2(-0.93 + 0.31 * k + 0.05 * sin(k * 2.4), 0.660 + 0.035 * cos(k * 0.9));
    c += lamp(p, at, 0.0085, blur * (1.05 + 0.25 * hash1(k + 3.0)), vec3(1.000, 0.640, 0.260)) * 1.05;
    vec2 q = (p - vec2(at.x, 0.900)) / vec2(0.022 + blur * 0.7, 0.120);
    c += vec3(1.000, 0.560, 0.230) * exp(-dot(q, q)) * 0.20 * (0.75 + 0.25 * sin(p.y * 90.0 + t * 1.3 + k));
  }
  /* Traffic: white lights coming, red lights going. */
  for (int i = 0; i < 6; i++) {
    float k = float(i), v = hash1(k + 80.0);
    float go = fract(t * (0.024 + 0.010 * v) + k * 0.1667 + 0.10 * v);
    float x = mix(-1.10, 1.10, go);
    float road = 0.760 + 0.030 * cos((x + 0.9) * 3.0);
    c += lamp(p, vec2(-x, road), 0.0080, blur * (0.70 + 0.45 * v), vec3(1.000, 0.900, 0.700)) * (0.52 + 0.40 * v);
    c += lamp(p, vec2(-x + 0.030, road + 0.002), 0.0080, blur * (0.70 + 0.45 * v), vec3(1.000, 0.900, 0.700)) * (0.34 + 0.26 * v);
    float y = road + 0.070 + 0.030 * v;
    c += lamp(p, vec2(x, y), 0.0080, blur * (0.70 + 0.50 * v), vec3(0.960, 0.120, 0.095)) * (0.42 + 0.34 * v);
    c += lamp(p, vec2(x - 0.032, y + 0.002), 0.0080, blur * (0.70 + 0.50 * v), vec3(0.960, 0.120, 0.095)) * (0.30 + 0.24 * v);
    vec2 q = (p - vec2(x, y + 0.115)) / vec2(0.026 + blur * 0.7, 0.090);
    c += vec3(1.000, 0.130, 0.080) * exp(-dot(q, q)) * 0.22;
  }
  return c;
}

/* Beads resting on the pane. Returns bend (xy), and how wet this spot is (z). */
vec3 beads(vec2 p, float t, float scale, float seed) {
  vec2 g = p * scale;
  vec2 id = floor(g), f = fract(g) - 0.5;
  float h = hash2(id + seed), k = hash2(id * 1.7 + seed + 40.0);
  float life = fract(t * (0.020 + 0.030 * k) + h);
  float r = (0.10 + 0.24 * k * k) * smoothstep(0.0, 0.25, life) * (1.0 - smoothstep(0.82, 1.0, life)) * step(0.34, h);
  vec2 o = (vec2(hash2(id + seed + 7.0), hash2(id + seed + 19.0)) - 0.5) * (0.92 - 2.0 * r);
  vec2 q = (f - o) * vec2(1.0, 0.90 + 0.2 * k) / max(r, 0.001);
  float d = length(q);
  return vec3(q, smoothstep(1.0, 0.86, d));
}

/* Runners: heavy drops that stick, slip and wipe a clear path as they fall. */
vec4 runners(vec2 p, float t, float scale, float seed) {
  float gx = p.x * scale, col = floor(gx);
  float h = hash1(col + seed), k = hash1(col * 3.0 + seed + 11.0);
  float clock = t * (0.060 + 0.055 * k) + h * 9.0;
  float trip = floor(clock), a = fract(clock);
  float luck = hash1(col * 7.0 + trip * 13.0 + seed);
  a += 0.021 * sin(a * 41.0 + h * 9.0) + 0.012 * sin(a * 23.0 + k * 5.0);
  float head = mix(-0.12, 1.75, a);
  float lane = 0.5 + 0.34 * (luck - 0.5);
  float path = lane + 0.105 * sin(p.y * 9.0 + h * 20.0) + 0.045 * sin(p.y * 23.0 + k * 9.0);
  float r = 0.115 + 0.070 * luck;
  float dx = gx - col - path, dy = (p.y - head) * scale;
  float drop = length(vec2(dx, dy * (dy < 0.0 ? 0.52 : 1.05))) / r;
  vec4 v = vec4(vec2(dx, dy * (dy < 0.0 ? 0.52 : 1.05)) / r, smoothstep(1.0, 0.88, drop), 0.0);

  if (dy < 0.0) {
    float since = -dy / scale;
    float thin = r * (0.92 - 0.45 * smoothstep(0.0, 0.9, since));
    v.w = smoothstep(thin, thin * 0.45, abs(dx)) * smoothstep(1.05, 0.10, since) * smoothstep(0.0, 0.012, since);
    /* Small beads are left behind in the wiped path. */
    float row = p.y * scale * 3.4, id = floor(row);
    float b = hash1(id * 1.3 + col * 5.0 + trip * 3.0 + seed);
    float br = (0.020 + 0.040 * b) * smoothstep(0.95, 0.10, since) * smoothstep(0.02, 0.07, since);
    vec2 q = vec2(dx + 0.07 * (b - 0.5), (fract(row) - 0.5) / 3.4) / max(br, 0.001);
    float m = smoothstep(1.0, 0.80, length(q));
    if (m > v.z) { v.xy = q; v.z = m; }
  }
  return v;
}

vec3 scene(vec2 uv) {
  vec2 p = frame(uv);
  float t = u_time;
  vec3 wet = vec3(0.0);
  float wiped = 0.0, size = 0.0;

  vec3 b = beads(p, t, 62.0, 3.0);
  wet = b; size = 0.35;
  b = beads(p + 0.37, t, 30.0, 23.0);
  if (b.z > wet.z) { wet = b; size = 0.7; }
  vec4 r = runners(p, t, 14.0, 5.0);
  if (r.z > wet.z) { wet = r.xyz; size = 0.8; }
  wiped = r.w;
  r = runners(p + vec2(0.31, 0.0), t * 0.86 + 5.0, 8.5, 31.0);
  wiped = max(wiped, r.w);
  if (r.z > wet.z || r.w > 0.4) { wet = r.xyz; size = 1.0; }

  /* Each drop is a tiny lens: it shows the town upside down. */
  vec2 q = wet.xy;
  float bulge = dot(q, q);
  vec2 through = p - q * (0.55 + 0.45 * bulge) * vec2(0.26, 0.24) * wet.z;
  float breath = 0.75 + 0.25 * cloud(p * 2.3 + vec2(0.0, t * 0.01));
  float blur = mix(mix(0.047 * breath, 0.036, wiped), 0.0200, wet.z);
  vec3 c = town(through, blur, t) * (1.0 + 0.55 * wet.z);

  /* Condensation glows softly; wiped paths and drops are clear. */
  float fog = (1.0 - wiped * 0.90) * (1.0 - wet.z) * breath;
  c = mix(c, vec3(0.360, 0.400, 0.500) * (0.55 + 0.75 * dot(c, vec3(0.333))), 0.24 * fog);

  /* Shape of the water: dark rim, light from above. */
  float rim = smoothstep(0.55, 1.0, bulge) * wet.z;
  c *= 1.0 - 0.52 * rim * smoothstep(0.6, -0.8, q.y);
  c += vec3(0.62, 0.70, 0.82) * 0.24 * rim * smoothstep(0.1, 1.0, q.y);
  float glint = smoothstep(0.30, 0.05, length(q - vec2(-0.34, -0.42)));
  c += vec3(0.90, 0.95, 1.0) * glint * wet.z * 0.42 * size;

  /* Rain still falling outside. */
  vec2 s = vec2(p.x * 74.0 + p.y * 5.0, p.y * 2.2 - t * 5.2);
  float streak = hash1(floor(s.x)) * 9.0;
  float fall = smoothstep(0.80, 1.0, noise1(s.y + streak)) * smoothstep(0.5, 0.1, abs(fract(s.x) - 0.5));
  c += vec3(0.55, 0.62, 0.74) * fall * 0.050 * (1.0 - wet.z);

  c *= 1.0 - 0.32 * dot(p - vec2(0.0, 0.5), p - vec2(0.0, 0.5));
  c = c / (1.0 + max(max(c.r, max(c.g, c.b)) - 0.72, 0.0));
  return grain(c, uv);
}
