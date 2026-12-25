/* Fireflies: before the rains, thousands of fireflies blink together in the
 * trees of the Western Ghats. Waves of light cross a still lake at night. */

const float SHORE = 0.640;

float beat(float x, float lag, float t) {
  float phase = t / 4.2 - x * 0.27 - lag;
  float v = 0.5 + 0.5 * cos(phase * 6.2832);
  return v * v * v;
}

/* One swarm: a firefly wanders inside every cell of a grid. */
vec3 swarm(vec2 p, float t, float scale, float seed, float px) {
  vec2 g = vec2(p.x * scale, (p.y - 0.300) * scale);
  vec2 id = floor(g), f = fract(g) - 0.5;
  float h = hash2(id + seed), k = hash2(id * 1.9 + seed + 21.0);
  float y = 0.300 + (id.y + 0.5) / scale;
  float here = smoothstep(0.300, 0.560, y) * smoothstep(0.668, 0.620, y);
  if (h > here * 0.95) return vec3(0.0);
  float a = t * (0.24 + 0.36 * k) + h * 60.0;
  vec2 o = 0.20 * vec2(sin(a) + 0.35 * sin(a * 2.3 + k * 9.0), cos(a * 0.83 + k * 7.0) + 0.30 * sin(a * 1.9));
  float d = length(f - o) / scale;
  float on = beat(p.x, 0.13 * k, t) * (0.50 + 0.50 * k) + 0.07;
  float reach = 0.24 / scale;
  float halo = smoothstep(reach, 0.0, d);
  float bright = halo * halo * halo;
  float core = smoothstep(0.0027 + px, 0.0009, d);
  return (vec3(0.760, 1.000, 0.260) * (bright * 0.30 + bright * bright * bright * 0.85) + vec3(1.0, 1.0, 0.740) * core * 1.2) * on;
}

/* Everything above the water line. */
vec3 shore(vec2 p, float t, float px) {
  float s = clamp(p.y / SHORE, 0.0, 1.0);
  vec3 c = mix(vec3(0.026, 0.044, 0.108), vec3(0.070, 0.140, 0.262), smoothstep(0.0, 0.60, s));
  c = mix(c, vec3(0.215, 0.375, 0.440), smoothstep(0.42, 0.92, s));
  c = mix(c, vec3(0.560, 0.480, 0.400), smoothstep(0.62, 0.95, s) * exp(-pow((p.x + 0.30) / 0.75, 2.0)) * 0.42);

  /* The Milky Way leans across the sky. */
  float lean = (p.y - 0.235) + (p.x - 0.10) * 0.62 + 0.050 * (cloud(p * 2.3 + 4.0) - 0.5);
  float dust = cloud(p * 6.3 + 5.0);
  float river = exp(-lean * lean / 0.0165) * (0.30 + 0.95 * dust);
  float lane = exp(-pow((lean - 0.018 + 0.10 * (dust - 0.5)) / 0.022, 2.0));
  float high = smoothstep(0.50, 0.16, p.y);
  c += vec3(0.170, 0.215, 0.360) * river * (1.0 - 0.55 * lane) * high * 0.92;
  float st = starfield(p, t) + (starfield(p * 1.9 + 3.0, t) + starfield(p.yx * 2.7 + 8.0, t)) * 0.62 * smoothstep(0.08, 0.60, river);
  c += vec3(0.850, 0.910, 1.000) * st * high;

  /* A shooting star now and then. */
  float trip = floor(t / 11.0), a = fract(t / 11.0) * 11.0;
  vec2 from = vec2(-0.55 + 1.0 * hash1(trip + 3.0), 0.05 + 0.12 * hash1(trip + 8.0));
  vec2 way = normalize(vec2(0.90, 0.30 + 0.25 * hash1(trip + 5.0)));
  float gone = a * 0.62;
  vec2 q = p - from;
  float along = dot(q, way), off = abs(dot(q, vec2(-way.y, way.x)));
  float tail = smoothstep(gone - 0.20, gone, along) * step(along, gone);
  c += vec3(0.850, 0.930, 1.000) * tail * smoothstep(0.0022 + px, 0.0, off) * smoothstep(1.0, 0.45, a) * step(1.0, t);

  float blink = beat(p.x, 0.06, t);
  float edge = px + 0.0012;

  /* Two far hills, then trees on the bank. */
  float y1 = 0.462 - 0.085 * noise1(p.x * 1.35 + 4.0) - 0.022 * noise1(p.x * 4.4 + 1.0) - 0.007 * noise1(p.x * 13.0);
  c = mix(c, mix(vec3(0.080, 0.150, 0.245), vec3(0.190, 0.325, 0.390), smoothstep(0.0, 0.17, p.y - y1)), smoothstep(y1 - edge, y1 + edge, p.y));
  float y2 = 0.540 - 0.055 * noise1(p.x * 1.9 + 21.0) - 0.016 * noise1(p.x * 6.4 + 8.0) - 0.004 * noise1(p.x * 31.0);
  c = mix(c, mix(vec3(0.040, 0.086, 0.140), vec3(0.125, 0.225, 0.270), smoothstep(0.0, 0.12, p.y - y2)), smoothstep(y2 - edge, y2 + edge, p.y));

  c += swarm(p, t, 23.0, 3.0, px) * 0.50;
  c += swarm(p + vec2(0.13, 0.01), t, 17.0, 13.0, px) * 0.65;

  /* Tree crowns: overlapping round clumps with a leafy edge. */
  float x = p.x + 0.0020 * sin(t * 0.8 + p.x * 9.0) * smoothstep(0.62, 0.50, p.y);
  float crown = 0.0;
  for (int i = 0; i < 2; i++) {
    float k = float(i), w = 6.5 + 5.5 * k;
    float g = x * w + 0.37 * k, cell = floor(g);
    for (int j = -1; j < 2; j++) {
      float c0 = cell + float(j);
      float h = hash1(c0 + k * 29.0 + 3.0), m = hash1(c0 * 3.0 + k * 11.0);
      float u = (g - c0 - 0.5 - 0.5 * (m - 0.5)) / (0.52 + 0.30 * m);
      crown = max(crown, (0.026 + 0.088 * h * h) * sqrt(max(1.0 - u * u, 0.0)) * (1.0 - 0.10 * k));
    }
  }
  float leafy = 0.0075 * noise2(vec2(x * 95.0, p.y * 60.0)) + 0.0060 * noise1(x * 170.0);
  float y3 = 0.626 - crown * (0.90 + 0.35 * noise1(p.x * 1.1 + 31.0)) - leafy;
  float tree = smoothstep(y3 - edge, y3 + edge * 1.5, p.y);
  float leaves = noise2(vec2(x * 88.0, p.y * 110.0));
  vec3 bark = vec3(0.012, 0.030, 0.044) + vec3(0.150, 0.215, 0.050) * blink * (0.12 + 0.88 * leaves * leaves) * smoothstep(-0.004, 0.045, p.y - y3) * 0.75;
  c = mix(c, bark, tree);

  /* Low mist over the bank glows with every wave of light. */
  float low = exp(-pow((p.y - 0.628) / 0.020, 2.0)) * (0.35 + 0.65 * noise2(vec2(p.x * 3.2 - t * 0.06, 2.0)));
  c += (vec3(0.095, 0.150, 0.180) + vec3(0.170, 0.235, 0.060) * blink) * low;

  c += swarm(p, t, 12.5, 47.0, px) * 0.85;
  c += swarm(p + vec2(0.21, 0.02), t, 8.0, 91.0, px);
  c += swarm(p + vec2(0.55, 0.03), t, 5.2, 7.0, px) * 1.10;
  return c;
}

/* Reeds in the foreground bend with the breeze. */
float reeds(vec2 p, float t, float px) {
  float v = 0.0;
  for (int i = 0; i < 2; i++) {
    float k = float(i), up = 1.02 - p.y;
    float wind = (0.55 + 0.45 * sin(t * 0.55 + p.x * 2.2 + k)) * 0.40 + 0.05 * sin(t * 1.7 + p.x * 11.0);
    float g = (p.x + k * 0.013 - wind * up * up * 1.3) * (52.0 - 12.0 * k);
    float cell = floor(g), u = fract(g) - 0.5;
    float h = hash1(cell + k * 57.0);
    float side = smoothstep(0.30, 0.92, abs(p.x + 0.04));
    float tall = (0.045 + 0.215 * h * h) * (0.24 + 0.76 * side);
    float w = 0.30 * (1.0 - up / max(tall, 0.001));
    v = max(v, smoothstep(w + px * 40.0, w - px * 40.0, abs(u + 0.25 * (h - 0.5))) * step(up, tall));
  }
  return v;
}

vec3 scene(vec2 uv) {
  vec2 p = frame(uv);
  float t = u_time + 1.2, px = 0.75 / u_res.y;
  vec3 c;
  if (p.y < SHORE) {
    c = shore(p, t, px);
  } else {
    /* Still water: the same view, mirrored and gently broken by ripples. */
    float deep = p.y - SHORE, z = 1.0 / (deep + 0.045);
    float r1 = noise2(vec2(p.x * z * 0.55 + t * 0.10, z * 2.6 - t * 0.55));
    float r2 = noise2(vec2(p.x * z * 1.30 - t * 0.16, z * 6.0 + t * 0.70));
    float wave = (r1 - 0.5) + 0.5 * (r2 - 0.5);
    vec2 m = vec2(p.x + wave * (0.006 + 0.060 * deep), SHORE - deep * 1.18 + wave * (0.012 + 0.190 * deep));
    c = shore(m, t, px + 0.0010 + 0.0035 * deep);
    float slant = smoothstep(0.0, 0.36, deep);
    c = c * mix(0.86, 0.62, slant) + vec3(0.012, 0.030, 0.050) * (0.6 + 0.8 * wave);
    c += vec3(0.120, 0.180, 0.200) * smoothstep(0.30, 0.62, wave) * 0.16;
    c += vec3(0.090, 0.140, 0.160) * exp(-deep * 90.0) * 0.55;
  }
  c = mix(c, vec3(0.006, 0.014, 0.022) + vec3(0.030, 0.045, 0.012) * beat(p.x, 0.0, t) * smoothstep(1.0, 0.75, p.y), reeds(p, t, px));
  c *= 1.0 - 0.28 * dot(p - vec2(0.0, 0.5), p - vec2(0.0, 0.5));
  return grain(c, uv);
}
