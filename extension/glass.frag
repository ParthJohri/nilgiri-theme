/* The glass material: a rounded pane that bends and softens whatever is
 * behind it, with light falling on its rim from the upper left. */
uniform vec2 u_pane;     /* size of this picture */
uniform vec4 u_box;      /* the pane inside it: x, y, width, height */
uniform float u_radius;  /* corner radius */
uniform float u_unit;    /* one interface pixel */
uniform float u_texel;   /* one screen pixel */
uniform float u_dark;    /* 1 for dark glass */
uniform float u_clear;   /* 0 solid to 1 clear */
uniform float u_veil;    /* evens out the background where text sits on top */
uniform float u_lens;    /* how strongly the rim bends the view */
uniform float u_rim;     /* brightness of the light on the rim */
uniform float u_shadow;

float outline(vec2 p) {
  vec2 h = u_box.zw * 0.5;
  vec2 q = abs(p - u_box.xy - h) - h + u_radius;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - u_radius;
}

vec3 behind(vec2 p) {
  vec4 c = texture2D(cogl_sampler0, clamp(p / u_pane, 0.0, 1.0));
  return c.rgb / max(c.a, 0.004);
}

float brightness(vec3 c) { return sqrt(dot(c * c, vec3(0.2126, 0.7152, 0.0722))); }

/* Mixes in white, but only as much as it takes to reach `low`. Colours that
 * are bright enough already pass through, so the glass does not look milky. */
vec3 lighten(vec3 c, float low) {
  float y = brightness(c);
  float wanted = max(low + (1.0 - low) * y * y, y);
  float white = 0.0;
  for (int i = 0; i < 3; i++) {
    float now = brightness(mix(c, vec3(1.0), white));
    white += (1.0 - white) * clamp((wanted - now) / max(1.0 - now, 0.001), 0.0, 1.0);
  }
  return mix(c, vec3(1.0), white);
}

vec4 picture(vec2 uv) {
  vec2 p = uv * u_pane;
  float d = outline(p);
  float cover = clamp(0.5 - d / u_texel, 0.0, 1.0);

  float away = clamp((outline(p - vec2(0.0, 5.0 * u_unit)) + 4.0 * u_unit) / (30.0 * u_unit), 0.0, 1.0);
  float shade = u_shadow * (1.0 - away) * (1.0 - away) * (1.0 - away);
  shade = max(shade, u_shadow * 0.75 * smoothstep(1.6, 0.0, d / u_unit));
  if (cover <= 0.0) return vec4(0.0, 0.0, 0.0, shade);

  vec2 e = vec2(0.5 * u_unit, 0.0);
  vec2 n = vec2(outline(p + e.xy) - outline(p - e.xy), outline(p + e.yx) - outline(p - e.yx));
  n /= max(length(n), 0.0001);

  /* The rim is a rounded bevel. Seen through it, the background is pulled
   * towards the middle, a little more for red than for blue. */
  float bevel = min(16.0 * u_unit, 0.42 * min(u_box.z, u_box.w));
  float x = clamp(1.0 + d / bevel, 0.0, 1.0);
  float round_ = 1.0 - sqrt(max(1.0 - x * x, 0.0));
  vec2 bend = n * round_ * u_lens * 34.0 * u_unit;
  vec3 c = vec3(behind(p - bend * 1.09).r, behind(p - bend).g, behind(p - bend * 0.91).b);

  float grey = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = clamp(mix(vec3(grey), c, 1.20 + 0.30 * u_clear), 0.0, 1.0);

  /* Keep the background in a range the text on top can be read against. */
  float low = u_veil * mix(0.72, 0.69, u_clear);
  float ceil_ = mix(1.0, mix(0.32, 0.35, u_clear), u_veil);
  /* Dark glass keeps some body of its own, or it would vanish at night. */
  vec3 deep = mix(vec3(0.135, 0.158, 0.212), vec3(0.070, 0.082, 0.112), u_clear);
  c = u_dark > 0.5 ? deep + c * (ceil_ - deep) : lighten(c, low);
  vec3 night = mix(vec3(0.250, 0.292, 0.385), vec3(0.158, 0.186, 0.250), u_veil);
  vec3 tint = mix(vec3(0.972, 0.980, 0.992), night, u_dark);
  c = mix(c, tint, 1.0 - 0.92 * pow(u_clear, 0.75));

  /* Light on the rim, and a softer reflection on the far side. */
  float face = dot(n, vec2(-0.419, -0.908));
  float front = max(face, 0.0), back = max(-face, 0.0);
  float hair = smoothstep(1.15, 0.20, abs(d + 0.70 * u_unit) / u_unit);
  float shine = 0.10 + 0.80 * front * front + 0.40 * back * back * back;
  float glow = x * x * x;
  c += u_rim * glow * front * mix(0.13, 0.070, u_dark);
  c -= u_rim * glow * back * mix(0.055, 0.070, u_dark);
  c += u_rim * hair * shine * mix(0.62, 0.36, u_dark);
  c = clamp(c, 0.0, 1.0);
  return vec4(c * cover, cover + (1.0 - cover) * shade);
}
