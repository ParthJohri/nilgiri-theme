// The real night sky: one bright star per cell of a coarse grid. A star is as
// large as one pixel of a 1080p screen, and never smaller than one pixel.
uniform sampler2D u_stars;
uniform vec3 u_east, u_north, u_pole;
vec3 stars(vec3 d) {
  float size = max(u_pixel.x, 4.96e-4), dim = 2.46e-7 / (size * size);
  vec3 s = vec3(dot(d, u_east), dot(d, u_north), dot(d, u_pole)); float dec = asin(clamp(s.z, -1., 1.)), ra = atan(s.y, s.x); vec3 c = vec3(0.); float row = floor((dec / 3.14159 + .5) * 72.);
  for (int j = -1; j <= 1; j++) {
    float y = row + float(j); if (y < 0. || y > 71.) continue;
    float mid = (y + .5) / 72. * 3.14159 - 1.5708, n = max(floor(144. * cos(mid)), 1.), x0 = floor((ra / 6.28318 + .5) * n);
    for (int i = -1; i <= 1; i++) {
      float x = mod(x0 + float(i), n); vec4 k = FLAT(u_stars, vec2((x + .5) / 144., (y + 72.5) / 144.)); if (k.r <= 0.) continue;
      vec4 t = FLAT(u_stars, vec2((x + .5) / 144., (y + .5) / 144.)); float a = ((x + t.r) / n - .5) * 6.28318, b = ((y + t.g) / 72. - .5) * 3.14159;
      float e = length(vec3(cos(b) * cos(a), cos(b) * sin(a), sin(b)) - s) / size, l = k.r * k.r * 9. * dim;
      c += l * (exp(-e * e * 1.1) + .010 * exp(-e * .5)) * mix(vec3(1., .80, .62), vec3(.75, .86, 1.12), k.g); } }
  return c; }
