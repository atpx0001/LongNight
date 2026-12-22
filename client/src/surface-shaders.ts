// The scratch target is only as large as a source tile or a posed cutout.
// UVs and raster positions are both top-down. Color textures use straight
// alpha; premultiplication happens exactly once at the output.
export const vertex = `#version 300 es
precision highp float;
uniform vec4 uTransform;   // Canvas a, b, c, d
uniform vec4 uSource;      // region pixels
uniform vec4 uDimensions;  // output and atlas sizes
uniform vec2 uOffset;
out vec2 uv, pixel;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1);
  vec2 local = corner * uSource.zw;
  uv = (uSource.xy + local) / uDimensions.zw;
  pixel = uOffset + mat2(uTransform.xy, uTransform.zw) * local;
  gl_Position = vec4((pixel / uDimensions.xy * 2. - 1.) * vec2(1.,-1.), 0., 1.);
}`;

export const maxLights = 16;
export const maxShadows = 80;
export const maxOccluders = 24;
export const fragment = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uBase, uNormal, uMaterial, uDetail;
uniform bool uPaint;
uniform vec4 uTile;          // repeat and phase in tile units
uniform vec4 uDimensions;
uniform vec4 uTransform;
uniform vec4 uRect;          // world x, y, w, h
uniform vec4 uAnchor;        // foot or vehicle pivot, scale, horizontal sign
uniform vec2 uMuzzle;
uniform float uHeight, uAlpha;
uniform int uSurface;        // 0 tile, 1 south, 2 east, 3 projected van, 4 Spine
// 5 projected roof, 6 tiled roof, 7 curb, 8 prop, 9 menu
uniform int uCount;
uniform vec4 uLight[${4 * maxLights}]; // xyz radius, color power, pool.xy + origin.xy, limits
uniform vec4 uShadow[${maxShadows}];
uniform vec4 uSight;         // origin and unit facing
uniform vec2 uCone;          // radius and cos(halfAngle)
uniform vec4 uWall[${maxOccluders}];
uniform int uWalls;
in vec2 uv, pixel;
out vec4 outputColor;

const vec3 right = vec3(.70710678,-.70710678,0.);
const vec3 up = vec3(-.5,-.5,.70710678);
const vec3 eye = vec3(.5,.5,.70710678);
const mat3 viewToWorld = mat3(right, up, eye);
const vec3 moon = vec3(-.61,.66,.44);
float sq(float a) { return a*a; }

// Same separating axes and 12-unit soft margin as street-light.weight.
// Receivers behind a blocker are fully dark. The blur is on the clear side.
float edge(vec2 origin, vec2 delta, vec4 wall) {
  vec2 p = wall.xy - origin;
  vec2 gap = max(p - max(delta,vec2(0.)), min(delta,vec2(0.)) - p - wall.zw);
  vec2 perp = vec2(delta.y,-delta.x);
  float crossGap = abs(dot(p + wall.zw*.5,perp)) - .5*dot(wall.zw,abs(perp));
  return max(max(gap.x,gap.y),crossGap/max(.001,length(delta)));
}
bool seen(vec2 at) {
  vec2 dir = at-uSight.xy;
  float dist = length(dir);
  if (dist > uCone.x || dot(dir,uSight.zw) < dist*uCone.y ||
      abs(dir.x-dir.y)*.707107 > 812. || abs(dir.x+dir.y)*.5 > 375.) return false;
  for(int j=0; j<uWalls; ++j) if(edge(uSight.xy,dir,uWall[j]) < -.01) return false;
  return true;
}

void main() {
  vec2 st = fract(uv*uTile.xy + uTile.zw);
  vec4 base = texture(uBase,st);
  if(base.a < .002) discard;
  vec3 tex = texture(uNormal,st).rgb;
  vec3 local = normalize((tex*255.-128.)/127.);
  vec3 mat = texture(uMaterial,st).rgb;
  float roughness = max(.09, mat.r), spec = mat.g, emission = mat.b;
  if (uPaint) {
    // Recesses, raised rooftop fittings and worn paint are drawn in the same
    // coordinates as the receiver. Derive small bevels at the ink boundaries.
    vec2 q = pixel/uDimensions.xy;
    vec4 ink = texture(uDetail,q);
    if (ink.a > 0.) {
      vec2 slope = vec2(textureOffset(uDetail,q,ivec2(-1,0)).a-textureOffset(uDetail,q,ivec2(1,0)).a,
                        textureOffset(uDetail,q,ivec2(0,1)).a-textureOffset(uDetail,q,ivec2(0,-1)).a);
      base.rgb = mix(base.rgb,ink.rgb,ink.a);
      local = normalize(local + vec3(slope*.46,0.));
      spec = mix(spec,uSurface == 6 ? .41 : .14,ink.a);
    }
  }
  if(uSurface==9) {
    // Cover is a painted stage. Use its own pixel-space fixtures, never the
    // last map or another player's flashes. Crew rig samples this same pass.
    vec3 c = base.rgb*(vec3(.82,.85,.92)+.17*max(0.,dot(local,moon)));
    for (int i=0;i<3;++i) {
      vec3 bulb = i==0 ? vec3(818.,284.,170.) : (i==1 ? vec3(1162.,198.,200.) : vec3(1454.,302.,145.));
      vec3 color = i==1 ? vec3(.17,.83,.86) : vec3(1.,.52,.18);
      vec3 ray = vec3((bulb.xy-pixel)*vec2(1.,-1.),bulb.z);
      vec3 L = normalize(ray);
      float k = sq(max(0.,1.-dot(ray.xy,ray.xy)/420000.))*(i==2 ? .14+.64*uHeight : .38);
      float glint = pow(max(0.,dot(local,normalize(L+vec3(0,0,1)))),mix(66.,6.,roughness));
      c += k*color*((base.rgb+.09)*max(0.,dot(local,L))+.78*spec*glint);
    }
    outputColor = vec4(mix(min(c,vec3(1.)),base.rgb,emission)*base.a,base.a);
    return;
  }
  bool actor = uSurface == 4;
  bool prop = uSurface == 8;
  bool ground = uSurface == 0 || uSurface == 7;
  bool rooftop = uSurface == 5 || uSurface == 6;
  vec2 q = pixel/uDimensions.xy;
  bool wall = uSurface == 1 || uSurface == 2;
  vec3 pos, N;
  vec2 pivot = uRect.xy + uRect.zw*.5;
  if (actor) {
    // Rotate in the attachment plane before reflecting the whole actor.
    // Y changes sign twice (atlas down, normal map up).
    vec2 dir = normalize(uTransform.xy)*local.x - normalize(uTransform.zw)*local.y;
    N = viewToWorld * normalize(vec3(dir*vec2(uAnchor.w,-1.),local.z));
    vec2 offset = (pixel-uAnchor.xy)*uAnchor.z;
    pos = vec3(pivot + offset.x*uAnchor.w*right.xy, -offset.y*1.414214);
  } else if (prop) {
    float x = mod(pixel.x,uAnchor.x*2.) - uAnchor.x;
    pos = vec3(pivot+x*right.xy,(uAnchor.y-pixel.y)*1.414214);
    N = viewToWorld*local;
  } else if (uSurface == 7) {
    vec2 d = pixel - vec2(352.,244.);
    pos = vec3(uRect.xy+uRect.zw+d.y+right.xy*d.x,0.);
    N = viewToWorld*local;
  } else if (uSurface == 5) {
    vec2 d = q*(uRect.z+uRect.w);
    d.x -= uRect.w;
    pos = vec3(uRect.xy+.5*vec2(d.y+d.x,d.y-d.x),uHeight*1.414214);
    N = viewToWorld*local;
  } else if (uSurface == 3) {
    // Reconstruct the two visible sides of the already projected van by
    // intersecting each screen column with its footprint, not a flat quad.
    vec2 offset = pixel-uAnchor.xy;
    float side = offset.x*1.414214;
    vec2 near = min(uRect.zw*.5, uRect.wz*.5+vec2(side,-side));
    near = clamp(near,-uRect.zw*.5,uRect.zw*.5);
    float h = dot(near,vec2(.5))-offset.y;
    vec2 roof = max(near-max(h-73.,0.),-uRect.zw*.5);
    pos = vec3(pivot+roof, min(h,73.)*1.414214);
    N = viewToWorld * local;
  } else if (wall) {
    bool east = uSurface == 2;
    vec2 foot = uRect.xy+uRect.zw*(east ? vec2(1.,q.x) : vec2(q.x,1.));
    pos = vec3(foot,(1.-q.y)*uHeight*1.414214);
    N = east ? local.zxy : local.xzy;
  } else {
    pos = vec3(uRect.xy+q*uRect.zw,uHeight*1.414214);
    N = local * vec3(1.,-1.,1.);
  }
  vec3 paint = base.rgb;
  // Low blue ambient, cut facets and restrained cool edge from upper left.
  float sky = max(0.,dot(N,viewToWorld*moon));
  float fresnel = sq(1.-clamp(dot(N,eye),0.,1.));
  vec3 ambient = vec3(.67,.73,.85) + sky*vec3(.29,.31,.34);
  if(ground) ambient = vec3(.93,.956,.986)+(sky-.65)*vec3(.10,.14,.2);
  if(rooftop) ambient += vec3(.035,.048,.065);
  if(actor) ambient *= mix(.72,1.08,clamp(pos.z/65.,0.,1.));
  vec3 result = paint*ambient + (ground ? 0. : 1.)*vec3(.25,.49,.85)*fresnel*sky*(.13+spec*.55);
  float luma = dot(paint,vec3(.24,.6,.16));
  for (int i=0; i<uCount; ++i) {
    vec4 light = uLight[4*i], color = uLight[4*i+1];
    vec4 source = uLight[4*i+2], bounds = uLight[4*i+3];
    vec2 at = actor || prop ? pivot : pos.xy;
    if(rooftop && light.z < pos.z) continue;
    float w = color.a;
    if (!actor && !prop) {
      vec2 diff = (at-source.xy)/light.w;
      float falloff = 1.-dot(diff,diff);
      if(falloff<=0.) continue;
      vec2 delta = at-source.zw;
      if((bounds.x==1. && delta.x<-.11) || (bounds.x==2. && delta.y<-.11)) continue;
      float gap = 12.;
      for(int j=int(bounds.y); j<int(bounds.z); ++j) gap=min(gap,edge(source.zw,delta,uShadow[j]));
      w *= sq(falloff)*smoothstep(0.,12.,gap);
      if(w<=.001) continue;
      if(bounds.w>0.) {
        if(!seen(at)) continue;
        // Feather the last part inside the cone. A short flash should
        // never draw a hard triangle across the dark side of the street.
        vec2 ray = at-uSight.xy;
        w *= smoothstep(uCone.y,uCone.y+.24,dot(ray,uSight.zw)/max(.01,length(ray)));
      }
    }
    vec3 L = light.xyz-pos;
    // Static fixtures skim a standing figure. Preserve ambient, the sky
    // fill, the emitter itself, and the distinct falloff of short flashes.
    if (actor && bounds.w == 0. && light.z > 0. && uHeight > 0.) {
      float rise = smoothstep(0., uHeight, uAnchor.y - pixel.y);
      w *= mix(.55, 1., rise);
    }
    if (actor && bounds.w>0.) {
      // The barrel and recoiling arms are at different depths from the boots.
      // Use the same visible socket as the flash sprite for the shooter only.
      vec2 body = (pixel-uAnchor.xy)*vec2(uAnchor.w,-1.)*uAnchor.z;
      w *= mix(.14,1.,smoothstep(6.,52.,body.y));
      if (bounds.w>1.5 && uMuzzle.y>0.) {
        vec2 toFlash = uMuzzle-body;
        L = viewToWorld * vec3(toFlash,11.);
        w *= mix(.52,1.,smoothstep(-17.,13.,body.x*sign(uMuzzle.x)));
        w *= 1.-.39*smoothstep(18.,69.,length(toFlash));
      }
    }
    if (wall) {
      // A sconce projects out from the wall. Do not relight the back
      // side of an opaque facade from an exterior light behind its plane.
      if(uSurface==1) L.y += 24.;
      else L.x += 24.;
    }
    if (light.z==0.) L=viewToWorld*vec3(-.50,.74,.38);
    L = normalize(L);
    float lambert = max(0., dot(N,L));
    float shape = mix(lambert,floor(5.*lambert+.5)/5.,.34);
    vec3 halfVector = normalize(L+eye);
    float reflectivity = pow(max(0.,dot(N,halfVector)),mix(92.,5.,roughness));
    float rim = fresnel * max(0.,dot(N,L)*.7+.3);
    vec3 radiance = mix(color.rgb,color.rgb*color.rgb,.42)*w;
    float boost = bounds.w>0. ? (ground ? .65 : .94) : 1.;
    float bounce = actor ? .17 : (ground ? .13 : .08);
    vec3 diffuse = paint*(bounce + shape*(actor ? 1.21 : .94));
    diffuse += (.032+min(luma,.38)*.14)*shape;
    float glint = spec*(reflectivity*(1.45-.64*roughness)+rim*.39);
    if(actor) {
      // Colored grazing highlights, without tinting the opposite sleeve.
      glint += rim*(.4+.4*spec);
      diffuse += shape*(.085+.1*spec)*smoothstep(.018,.21,luma);
    }
    if(ground) {
      // Foreshortened broken wet streaks, stationary in world space.
      // G comes from the puddle mask, never from screen-space noise.
      vec2 offset = pos.xy - source.xy;
      float lateral = dot(offset,right.xy)+local.x*11.;
      float streak = max(0.,1.-abs(lateral)/40.);
      float downhill = smoothstep(-10.,65.,offset.x+offset.y);
      glint = glint*.48 + (streak*streak*downhill*(.21+spec*.94)+.07)*spec;
      diffuse += .073*shape;
      radiance *= mix(vec3(1.), color.rgb, .38);
    }
    // The narrow painted wet kerb already contains bounce. Let the normal
    // map pick up individual edges without turning the entire sill white.
    if(uSurface == 7 && bounds.w == 0.) boost *= .32;
    result += radiance*(diffuse+glint)*boost;
  }
  // Keep lamps and windows painted, even under a close flash.
  vec3 excess = max(result-.84,vec3(0.));
  result = min(result,vec3(.84))+excess/(1.+5.8*excess);
  result = mix(result,paint,emission);
  float alpha = base.a*uAlpha;
  outputColor = vec4(result*alpha,alpha);
}`;
