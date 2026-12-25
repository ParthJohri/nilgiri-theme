/* Silk: folds of dyed silk drift past one another, with a fine thread of
 * gold zari along some of the edges. */

const float FOLDS = 13.0;

vec3 dye(float k) {
  vec3 ink = vec3(0.050, 0.062, 0.190), blue = vec3(0.090, 0.270, 0.640), sky = vec3(0.300, 0.600, 0.920);
  vec3 lilac = vec3(0.560, 0.440, 0.870), rose = vec3(0.930, 0.520, 0.590), dawn = vec3(1.000, 0.760, 0.560);
  k = clamp(k, 0.0, 1.0) * 5.0;
  vec3 c = mix(ink, blue, smoothstep(0.0, 1.0, k));
  c = mix(c, sky, smoothstep(1.0, 2.0, k));
  c = mix(c, lilac, smoothstep(2.0, 3.0, k));
  c = mix(c, rose, smoothstep(3.0, 4.0, k));
  return mix(c, dawn, smoothstep(4.0, 5.0, k));
}

vec3 scene(vec2 uv) {
  vec2 p = frame(uv) - vec2(0.0, 0.5);
  float t = u_time + 30.0, px = 0.75 / u_res.y;
  float lean = -0.30 + 0.07 * sin(t * 0.05);
  p = mat2(cos(lean), sin(lean), -sin(lean), cos(lean)) * p;

  vec3 c = mix(vec3(0.030, 0.036, 0.110), vec3(0.070, 0.130, 0.330), smoothstep(-0.7, 0.5, p.y + 0.3 * p.x));

  for (int i = 0; i < 13; i++) {
    float k = (float(i) + 0.5) / FOLDS;
    /* Neighbouring folds move almost, but not quite, together. */
    float a = 1.55 * p.x + 0.230 * t + 3.2 * k;
    float b = 3.10 * p.x - 0.170 * t + 5.4 * k + 0.8 * sin(0.07 * t);
    float d = 0.80 * p.x + 0.110 * t - 4.6 * k;
    float swell = 0.115 + 0.045 * sin(0.13 * t + 6.0 * k);
    float y = (i == 0 ? -9.0 : mix(-0.80, 0.66, k)) + 0.032 * sin(17.0 * k + 0.05 * t) + swell * sin(a) + 0.056 * sin(b) + 0.080 * sin(d);
    float slope = swell * 1.55 * cos(a) + 0.056 * 3.10 * cos(b) + 0.080 * 0.80 * cos(d);
    float len = sqrt(1.0 + slope * slope);
    float in_ = (p.y - y) / len;

    /* The fold in front throws a soft shadow on the one behind. */
    c *= mix(vec3(1.0), vec3(0.300, 0.270, 0.480), 0.80 * exp(-max(-in_, 0.0) * 19.0) * step(in_, 0.0));
    if (in_ < -px) continue;

    float light = 0.50 - 0.95 * slope;
    float hue = 0.50 + 0.40 * sin(2.6 * k + 0.060 * t + 2.2) + 0.15 * sin(1.3 * p.x + 0.12 * t + 3.0 * k);
    vec3 body = dye(hue);
    vec3 weft = dye(hue + 0.24);

    /* Satin: long highlights that run along the fold. */
    float run = in_ * (15.0 + 5.0 * sin(1.7 * p.x + 7.0 * k + 0.10 * t)) + 2.2 * slope + 9.0 * k + 0.5 * sin(4.0 * p.x + 0.2 * t);
    float sheen = pow(0.5 + 0.5 * cos(run), 5.0) * smoothstep(0.62, 0.30, in_);
    /* Shadows stay violet, never grey. */
    float bright = clamp(light, 0.0, 1.15);
    vec3 s = body * mix(vec3(0.430, 0.360, 0.640), vec3(1.120, 1.090, 1.050), bright);
    s = mix(s, weft * (0.62 + 0.62 * bright), sheen * 0.66);
    s += (weft * 0.55 + 0.14) * sheen * sheen * bright * 0.42;
    /* The rolled edge catches the light. */
    s += (weft * 0.55 + 0.20) * exp(-max(in_, 0.0) * 105.0) * (0.35 + 0.65 * bright);
    s *= mix(vec3(1.0), vec3(0.640, 0.590, 0.800), smoothstep(0.03, 0.30, in_));

    /* Gold zari on every third fold. */
    float gold = 1.0 - step(0.5, mod(float(i) + 1.0, 3.0));
    float thread = smoothstep(0.0016 + px, 0.0005, abs(in_ - 0.0135)) + 0.6 * smoothstep(0.0009 + px, 0.0002, abs(in_ - 0.0195));
    float twist = 0.86 + 0.14 * sin((p.x * len + in_) * 900.0);
    float spark = pow(0.5 + 0.5 * sin(9.0 * p.x + 1.1 * t + 20.0 * k), 6.0);
    s = mix(s, mix(vec3(0.780, 0.520, 0.220), vec3(1.000, 0.900, 0.620), clamp(light, 0.0, 1.0)) * twist * (0.72 + 0.85 * spark), gold * clamp(thread, 0.0, 1.0) * 0.92);

    c = mix(c, s, smoothstep(-px, px, in_));
  }
  c *= 1.0 - 0.30 * dot(p, p);
  return grain(c, uv);
}
