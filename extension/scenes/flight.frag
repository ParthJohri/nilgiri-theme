/* Ridge Flight: a slow flight over range after range of blue hills, from
 * morning through dusk to a starry night and back. The first frame is the
 * Nilgiri wallpaper, so the desktop picture seems to take off. */

const float LAYOUT = 130.0;  /* which stretch of hills the flight starts over */

/* Outline of one hill range. It is a fractal: as a range gets closer (mag
 * grows) its shapes widen on screen and finer ones take their place. */
vec2 crestLine(float x, float mag, float id, float smoothness) {
  float y = 0.0, broad = 0.0, freq = 0.17;
  for (int k = 0; k < 8; k++) {
    float seen = freq / mag;
    float w = smoothstep(0.8, 2.3, seen) * (1.0 - smoothstep(70.0, 150.0, seen));
    w *= mix(1.0, smoothstep(26.0, 3.0, seen), smoothness);
    if (w > 0.0) {
      float n = w * 0.150 / seen * noise1(x * freq + float(k) * 7.31 + id * 19.7);
      y += n;
      broad += n * smoothstep(9.0, 3.0, seen);
    }
    freq *= 2.0;
  }
  return vec2(y, broad);
}

/* Daylight 0..1, sunset glow 0..1 and the sun's height for a moment in time. */
vec3 light(float phase) {
  float h = sin(phase);
  float day = smoothstep(-0.26, 0.06, h);
  float setting = smoothstep(0.35, -0.35, cos(phase));
  float glow = exp(-pow((h - 0.015) / 0.190, 2.0)) * mix(0.10, 1.0, setting);
  return vec3(day, glow, h);
}

vec3 skyColour(float y, float day, float glow) {
  float s = clamp(y / 0.62, 0.0, 1.0) * 3.0;
  vec3 d = mix(mix(vec3(0.600, 0.722, 0.862), vec3(0.768, 0.842, 0.925), clamp(s, 0.0, 1.0)),
               mix(vec3(0.912, 0.928, 0.940), vec3(0.980, 0.912, 0.840), clamp(s - 2.0, 0.0, 1.0)), smoothstep(1.0, 2.0, s));
  vec3 n = mix(mix(vec3(0.031, 0.047, 0.090), vec3(0.059, 0.094, 0.188), clamp(s, 0.0, 1.0)),
               mix(vec3(0.106, 0.165, 0.298), vec3(0.176, 0.255, 0.439), clamp(s - 2.0, 0.0, 1.0)), smoothstep(1.0, 2.0, s));
  vec3 g = mix(mix(vec3(0.150, 0.195, 0.385), vec3(0.420, 0.345, 0.560), clamp(s, 0.0, 1.0)),
               mix(vec3(0.860, 0.480, 0.460), vec3(1.000, 0.740, 0.460), clamp(s - 2.0, 0.0, 1.0)), smoothstep(1.0, 2.0, s));
  return mix(mix(n, d, day), g, glow * 0.92);
}

/* A small loose flock, far off; each bird is one flexing stroke. */
float birds(vec2 p, float t) {
  float v = 0.0;
  float trip = floor(t / 46.0), along = fract(t / 46.0);
  vec2 lead = vec2(-1.15 + 2.9 * along, 0.235 + 0.09 * hash1(trip + 2.0) - 0.05 * along + 0.018 * sin(along * 11.0));
  for (int i = 0; i < 7; i++) {
    float k = float(i);
    float side = mod(k, 2.0) * 2.0 - 1.0, row = floor((k + 1.0) * 0.5);
    vec2 c = lead + vec2(-0.040 * row, 0.017 * row * side) + 0.004 * vec2(sin(t * 0.7 + k * 2.1), cos(t * 0.8 + k * 1.3));
    vec2 q = (p - c) / (0.0125 - 0.0006 * k);
    float beat = sin(t * (5.0 + 0.4 * hash1(k)) + k * 1.7);
    float a = abs(q.x);
    float wing = q.y + 0.42 * beat * a - 0.55 * a * (1.0 - a) - 0.05;
    v = max(v, smoothstep(0.17, 0.03, abs(wing) + 0.10 * a) * smoothstep(1.0, 0.8, a));
  }
  return v;
}

/* soft > 0 blurs the hills, so other scenes can use them as a backdrop. */
vec3 hills(vec2 p, float t, float phase, float soft) {
  vec3 lit = light(phase);
  float day = lit.x, glow = lit.y, height = lit.z;

  float travel = 0.65 + t * t / (t + 7.0) * 0.120;
  float f = fract(travel), first = floor(travel) + LAYOUT;
  float moving = smoothstep(0.0, 14.0, t);
  p.y += 0.007 * sin(t * 0.21) * moving;
  p.y += p.x * 0.020 * sin(t * 0.13) * moving;
  float camera = 0.50 * sin(t * 0.085) * moving;

  vec3 nearC = mix(vec3(0.051, 0.086, 0.149), vec3(0.150, 0.302, 0.502), day);
  vec3 midC = mix(vec3(0.105, 0.160, 0.275), vec3(0.392, 0.565, 0.800), day);
  vec3 farC = mix(vec3(0.172, 0.248, 0.415), vec3(0.760, 0.826, 0.908), day);
  nearC = mix(nearC, vec3(0.120, 0.120, 0.245), glow * 0.75);
  midC = mix(midC, vec3(0.330, 0.250, 0.430), glow * 0.75);
  farC = mix(farC, vec3(0.780, 0.480, 0.500), glow * 0.75);
  vec3 mist = mix(vec3(0.225, 0.306, 0.468), vec3(0.930, 0.948, 0.966), day);
  mist = mix(mist, vec3(0.930, 0.620, 0.520), glow * 0.62);
  float mistiness = mix(0.46, 0.82, max(day, glow * 0.8));
  vec3 slope = mix(vec3(0.040, 0.086, 0.110), vec3(0.102, 0.262, 0.302), max(day, glow * 0.45));
  vec3 bushC = mix(vec3(0.062, 0.140, 0.172), vec3(0.150, 0.368, 0.378), max(day, glow * 0.45));
  vec3 leafC = mix(vec3(0.098, 0.215, 0.248), vec3(0.262, 0.535, 0.500), max(day, glow * 0.45));

  vec3 seen = vec3(0.0);
  float left = 1.0;
  float px = 0.75 / u_res.y + soft;

  for (int i = 0; i < 11; i++) {
    float d = float(i) - f - 0.35;
    float base = 0.420 + 0.485 * exp(-0.30 * (d - 1.0));
    /* A new range rises from behind the others instead of fading in. */
    float arrive = smoothstep(8.65, 7.60, d);
    base += 0.100 * (1.0 - arrive);
    if (p.y < base - 0.165 - px) continue;
    float id = first + float(i);
    float mag = exp(-0.24 * (d - 1.0));
    float close = smoothstep(1.90, 1.05, d);
    float x = p.x / mag + camera + 0.35 * d;
    vec2 line = crestLine(x, mag, id, clamp(1.15 - 0.28 * d, 0.0, 1.0));
    float crest = base - line.x;
    float cover = smoothstep(crest - px, crest + px, p.y) * smoothstep(0.0, 0.12, arrive);
    if (cover <= 0.0) continue;

    float below = max(p.y - crest, 0.0), under = max(p.y - base + line.y, 0.0);
    float back = clamp((d - 1.0) / 7.0, 0.0, 1.0);
    vec3 c = mix(mix(nearC, midC, back), mix(midC, farC, back), back);
    c = mix(c, slope * (1.0 - 1.6 * min(below, 0.20)), close);

    /* Tea rows: clipped hedges that follow the curve of the slope. */
    if (close > 0.0 && soft <= 0.0) {
      float down = below / mag;
      float rows = pow(down / 0.0120, 0.77);
      float row = floor(rows), v = fract(rows);
      float size = 0.0100 + 0.00130 * row;
      float gap = 0.01558 * pow(row + 0.5, 0.2987);
      float along = x / size + hash1(row + id * 31.0) * 7.0;
      float plump = 0.88 + 0.12 * hash2(vec2(floor(along), row + id * 5.0));
      vec2 q = vec2(fract(along) - 0.5, (v - 0.52) * gap / size);
      float fine = 1.4 * px / mag / size;
      float bush = smoothstep(0.52 + fine, 0.52 - fine, length(q * vec2(0.98, 1.30)) / plump);
      float shade = smoothstep(0.62, 0.30, length((q - vec2(0.0, 0.26)) * vec2(0.90, 1.10)));
      float top = smoothstep(0.42 + fine, 0.10, length((q + vec2(0.0, 0.11)) * vec2(1.0, 1.9)));
      vec3 hedge = mix(c * (1.0 - 0.38 * shade), mix(bushC, leafC, top), bush);
      float shown = smoothstep(1.62, 1.05, d) * smoothstep(0.0035, 0.0065, down) * (1.0 - smoothstep(0.35, 0.80, fine));
      c = mix(c, hedge * (1.0 - 1.1 * min(below, 0.25)), shown);
    }

    /* Mist gathers at the foot of every range and drifts sideways. */
    float foot = smoothstep(0.0, 0.250 - 0.050 * back, under) * mistiness * (0.45 + 0.55 * back);
    float band = noise2(vec2(x * 0.75 - t * 0.050, p.y * 11.0 + id * 5.3));
    band = smoothstep(0.50, 0.95, band) * smoothstep(0.004, 0.070, under) * 0.55 * mistiness;
    float veil = 1.0 - (1.0 - foot) * (1.0 - band);
    c = mix(c, mist, veil * (1.0 - close));

    seen += left * cover * c;
    left *= 1.0 - cover;
    if (left < 0.004) return seen / (1.0 - left);
  }

  vec3 c = skyColour(p.y, day, glow);
  float arc = 0.340 * (sin(phase) - 0.0);
  vec2 sun = vec2(0.320 - 0.16 * (sin(phase) - 0.1324), 0.500 - arc);
  vec2 moon = vec2(0.320 + 0.16 * (sin(phase) + 0.5882), 0.500 + arc);
  float ds = length(p - sun), dm = length(p - moon);
  float up = smoothstep(-0.30, -0.02, height);
  float halo = clamp(1.0 - ds / 0.80, 0.0, 1.0);
  vec3 sunC = mix(vec3(1.000, 0.965, 0.900), vec3(1.000, 0.700, 0.420), glow * 0.8);
  c = mix(c, sunC, halo * halo * exp(-4.6 * ds / 0.80) * 0.92 * up);
  c = mix(c, mix(sunC, vec3(1.0, 0.970, 0.905), 0.65), smoothstep(0.0555 + px, 0.0555 - px, ds) * up);

  float night = (1.0 - day) * (1.0 - 0.55 * glow);
  float risen = smoothstep(0.30, -0.10, height);
  float ring = clamp(1.0 - dm / 0.75, 0.0, 1.0);
  c = mix(c, vec3(0.880, 0.925, 1.000), ring * ring * exp(-6.2 * dm / 0.75) * 0.46 * risen * (1.0 - day));

  /* Long thin clouds, combed by the wind. */
  float wisp = cloud(vec2(p.x * 1.5 + t * 0.018, p.y * 7.5 + 0.35 * p.x));
  wisp = smoothstep(0.52, 0.90, wisp) * smoothstep(0.47, 0.18, p.y) * smoothstep(-0.05, 0.10, p.y);
  vec3 wispC = mix(vec3(0.200, 0.262, 0.420), vec3(1.0, 0.992, 0.980), day);
  c = mix(c, mix(wispC, vec3(1.0, 0.66, 0.52), glow * 0.8), wisp * mix(0.35, 0.50, day));

  if (soft <= 0.0) {
    c += vec3(0.86, 0.92, 1.0) * starfield(p, t) * night * smoothstep(0.47, 0.16, p.y) * (1.0 - wisp) * smoothstep(0.03, 0.10, dm);
    c = mix(c, mix(midC, nearC, 0.55), birds(p, t) * max(day, glow) * smoothstep(2.0, 6.0, t) * 0.85);
  }
  c = mix(c, vec3(0.925, 0.950, 1.000), smoothstep(0.0215 + px, 0.0215 - px, dm) * risen);
  return seen + left * c;
}

vec3 scene(vec2 uv) {
  float phase = mix(0.1328, 3.7704, u_night) + max(u_time - 6.0, 0.0) * 6.2832 / 130.0;
  return grain(hills(frame(uv), u_time, phase, 0.0), uv);
}
