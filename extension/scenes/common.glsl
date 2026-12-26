// Shared by all scenes: texture access, air and light, stars, film response.
#if __VERSION__ >= 130
#define MIP(s, p, l, n) textureLod(s, p, l)
#define FLAT(s, p) textureLod(s, p, 0.)
#elif defined(GL_ES)
#define MIP(s, p, l, n) texture2D(s, p)
#define FLAT(s, p) texture2D(s, p)
#else
// Older GLSL cannot name a detail level, so cancel out the one it would choose.
vec4 MIP(sampler2D s, vec2 p, float l, float n) { vec2 a = dFdx(p) * n, b = dFdy(p) * n; return texture2D(s, p, clamp(l - .5 * log2(clamp(max(dot(a, a), dot(b, b)), 1e-9, 1e9)), -15., 15.)); }
#define FLAT(s, p) texture2D(s, p)
#endif
uniform vec3 u_cam, u_fwd, u_right, u_up, u_sun, u_sunE, u_skyE, u_tint;
uniform vec2 u_pixel;      // size of one pixel at distance 1, picture size of the maps
uniform float u_time, u_gain;
const vec3 RAY = vec3(.0058, .0135, .0331);
const float BEND = 7.85e-5;   // the Earth curves away below a straight line of sight
vec3 view(vec2 uv) { return normalize(u_fwd + (uv.x * 2. - 1.) * u_right + (1. - uv.y * 2.) * u_up); }
float grain(vec2 uv) { vec2 p = uv * 1031.; return fract(52.9829 * fract(dot(floor(p * vec2(1.77, 1.)), vec2(.06711, .00584)))) - .5; }
// How film turns light into colour: soft in the highlights, deep in the shadows.
vec4 develop(vec3 c, vec2 uv) {
  c = 1. - exp(-max(c, 0.) * u_gain); float y = dot(c, vec3(.3, .59, .11)); c = mix(vec3(y), c, 1.14) * mix(u_tint, vec3(1.), smoothstep(0., .55, y));
  c = pow(max(c, 0.), vec3(.4545)); c = mix(c, c * c * (3. - 2. * c), .38); return vec4(c + grain(uv) / 160., 1.); }
