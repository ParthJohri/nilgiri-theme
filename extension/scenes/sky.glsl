// The colour of clear air for a view direction, from a table made with real scattering.
uniform sampler2D u_air;
uniform vec4 u_rows;       // sun height: two neighbouring blocks and their mix, block for the moon
uniform vec4 u_dark;       // night: moonlit sky colour, strength of the stars
vec3 air(vec3 rd) {
  float el = asin(clamp(rd.z, -1., 1.)) * .63662, v = clamp(sign(el) * sqrt(abs(el)), -.2, 1.), r = (v + .2) / 1.2 * 47. + .5;
  float c = dot(normalize(rd.xy + 1e-5), normalize(u_sun.xy)), x = (pow(acos(clamp(c, -1., 1.)) * .31831, .66667) * 95. + .5) / 96.;
  vec3 s = mix(FLAT(u_air, vec2(x, (u_rows.x * 48. + r) / 480.)).rgb, FLAT(u_air, vec2(x, (u_rows.y * 48. + r) / 480.)).rgb, u_rows.z); s *= s;
  if (u_dark.w > 0.) { vec3 n = FLAT(u_air, vec2(x, (u_rows.w * 48. + r) / 480.)).rgb; s += n * n * u_dark.rgb; }
  return s * .8; }                                                  // the table holds square roots, 1 stands for 0.8
float column(float a, float b, float H) { float d = b - a; return abs(d) < .01 ? exp(-a / H) : H * (exp(-a / H) - exp(-b / H)) / d; }
