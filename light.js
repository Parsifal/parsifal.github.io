// Particle pass. World units are independent of the display resolution.
export const particles = `#version 300 es
precision highp float;
layout(location=0) in vec4 pos;
layout(location=1) in vec4 light;
layout(location=2) in float kind;
uniform vec4 eye, look, view, entry;
out vec4 ink;
out float side;
mat2 rot(float a) { float s=sin(a),c=cos(a);return mat2(c,s,-s,c); }
void main(){
  vec3 p=pos.xyz;
  float t=eye.w, f=view.z, phase=entry.w;
  vec2 res=view.xy;
  float power=1., size=pos.w;
  float k=light.w;
  if(kind==1.){
    float r=length(p.xy);
    p.xy=rot(.19*t+.15*sin(.47*t+r)-.022*t*min(r,5.))*p.xy;
    p.z+=.13*sin(r*3.+t)*min(r-1.85,2.);
    p.yz=rot(-.28+.14*sin(t*.34))*p.yz;
    p.xz=rot(.13*cos(.23*t))*p.xz;
  }
  if(kind==2.) {
    p.xy=rot(.31*sin(t*.51+p.z*.17))*p.xy;
    p.x+=.43*sin(.55*p.z+.82*t);
    p.y+=.26*sin(.7*p.z-t*.8);
  }
  if(kind==4.) {
    p.xy=rot(t*.08)*p.xy;
    p.z+=sin(p.y*.22+t*.27)*.31;
  }
  if(kind==3.){
    float blow=smoothstep(59.,66.,eye.z);
    p.xz=rot(.25*sin(t*.45))*(p.xz-vec2(0.,66.))+vec2(0.,66.);
    p.z+=.135*sin(p.x*1.5+t+cos(p.y*3.));
    p.xy+=blow*rot(t+p.z*30.)*p.xy*.65;
    power*=.82+.19*sin(p.y*3.+t*2.2);
  }
  vec3 ray=p-eye.xyz;
  if(kind==7.) ray=p*34.;
  float z=ray.z*look.y+ray.x*look.x;
  vec3 cam=vec3(ray.x*look.y-ray.z*look.x,ray.y*look.w-z*look.z,z*look.w+ray.y*look.z);
  cam.xy=rot(view.w)*cam.xy;
  float dist=length(ray);
  if(kind!=7.) power*=1.-smoothstep(16.,kind==0.?44.:29.,dist);
  power*=smoothstep(.18,1.7,cam.z);
  if(kind==0. || kind==7.) power*=.72+.28*sin(2.2*t+p.x*171.+p.z);
  vec2 coord=cam.xy*f/max(cam.z,.05);
  float px=f*size/max(cam.z,.1);
  if(phase<1.){
    if(kind==3.) {
      float q=smoothstep(.0,.79,phase);
      float explode=smoothstep(.30,.89,phase);
      vec2 shift=vec2(-.2,.19);
      vec2 start=entry.xy+shift*entry.z;
      vec2 pt=pos.xy*.1-shift;
      float rnd=fract(sin(pos.z*117.+pos.x)*1891.17);
      float angle=explode*(.67+.7*rnd)+.45*explode*length(pt);
      float m=exp(q*q*3.53)*(1.+explode*rnd*1.9);
      vec2 cent=mix(start,vec2(0.),smoothstep(0.,.56,phase));
      coord=cent+rot(angle)*pt*m*entry.z;
      px=clamp(pos.w*entry.z*.115*m,1.,140.);
      power=(1.-smoothstep(.62,.88,phase))*(.89+.24*rnd)/sqrt(m);
      if(k<0. && k>-2. && rnd>.54 && phase>.26) k=floor(1.+rnd*84.);
    } else {
      float q=smoothstep(.35,1.,phase);
      float s=mix(.035,1.,q*q);
      coord=rot((1.-q)*1.17)*coord*s;
      px*=s;
      power*=smoothstep(.4,.82,phase);
    }
  }
  if(power<.001 || any(greaterThan(abs(coord),res*.5+64.))){
    gl_Position=vec4(3.,3.,0.,1.);gl_PointSize=1.;ink=vec4(0.);side=1.;return;
  }
  side=clamp(px,1.2,112.);
  if(k>=0. && px<4.) { k=-1.;side=max(1.1,px*.43); }
  gl_PointSize=side;
  gl_Position=vec4(coord*2./res,0.,1.);
  ink=vec4(light.rgb*power*clamp(.23+.74*px,.18,1.),k);
}`;
export const emissive = `#version 300 es
precision highp float;
uniform sampler2D atlas;
in vec4 ink;
in float side;
out vec4 frag;
void main(){
  vec2 p=gl_PointCoord*2.-1.;
  float d=dot(p,p);
  float a;
  if(ink.w>=0.){
    vec2 g=vec2(p.x*1.65,p.y)*.5+.5;
    if(g.x<0.||g.x>1.)discard;
    vec2 offset=vec2(mod(ink.w,16.),floor(ink.w/16.));
    a=texture(atlas,(offset+g)/vec2(16.,6.)).a*1.3;
  }else if(ink.w==-1.) a=1.-smoothstep(.03,1.,d);
  else if(ink.w==-2.) {
    a=exp(-d*230.)+.42*exp(-abs(p.y)*95.-abs(p.x)*4.)+.24*exp(-abs(p.x)*82.-abs(p.y)*5.);
  } else a=exp(-6.*d);
  frag=vec4(ink.rgb*a,1.);
}`;
export const triangle = `#version 300 es
precision highp float;
out vec2 uv;
void main() {
  uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(uv*2.-1.,0.,1.);
}`;
export const blur = `#version 300 es
precision highp float;
in vec2 uv;
uniform sampler2D raw;
uniform vec2 stepSize;
out vec4 frag;
void main(){
  vec2 r=stepSize;
  vec3 col=texture(raw,uv).rgb*4.;
  col+=texture(raw,uv+r).rgb+texture(raw,uv-r).rgb;
  r.y=-r.y;
  col+=texture(raw,uv+r).rgb+texture(raw,uv-r).rgb;
  vec2 h=vec2(stepSize.x,0.), v=vec2(0.,stepSize.y);
  col+=2.*(texture(raw,uv+h).rgb+texture(raw,uv-h).rgb+texture(raw,uv+v).rgb+texture(raw,uv-v).rgb);
  frag=vec4(col/16.,1.);
}`;
export const finish = `#version 300 es
precision highp float;
in vec2 uv;
uniform vec4 eye,view,entry;
uniform sampler2D raw,nearGlow,farGlow,haze;
uniform float boost;
out vec4 frag;
void main(){
  float gate=entry.w,t=eye.w;
  vec2 p=uv-.5, q=p*view.xy/view.z;
  float r=length(q);
  vec2 fringe=p*(.00095+.006*boost)*dot(p,p)*3.;
  vec3 ink=vec3(texture(raw,uv+fringe).r,texture(raw,uv).g,texture(raw,uv-fringe).b);
  vec3 g=texture(nearGlow,uv).rgb*.47 + texture(farGlow,uv).rgb*.67 + texture(haze,uv).rgb*1.86;
  vec3 c=ink*1.17+g*vec3(.87,.84,1.28);
  vec3 fog=mix(vec3(.018,.078,.13),vec3(.12,.021,.14),clamp(.5+q.x+.26*sin(t*.26+q.y*4.),0.,1.));
  float shadow=clamp(1.-.9*dot(p,p),0.,1.);
  c+=vec3(.008,.011,.033)+fog*(.23+.48*exp(-abs(q.y+.24*sin(3.*q.x+t*.32)) * 4.))*shadow;
  if(gate<1.) {
    vec2 center=mix(entry.xy+vec2(-.2,.19)*entry.z,vec2(0.),smoothstep(0.,.56,gate));
    vec2 d=(p*view.xy-center)/view.z;
    float lens=exp(-abs(gate-.42)*8.);
    float radius=length(d);
    float flare=.8*exp(-radius*48.)+1.3*exp(-abs(d.y)*380.-abs(d.x)*5.)+.11*exp(-abs(d.y)*61.);
    c+=vec3(.27,.8,1.)*lens*(flare+exp(-abs(radius-.052)*320.));
  }
  if(boost>.01) {
    vec3 flare=vec3(0.);
    for(int i=1;i<=6;i++)flare+=texture(nearGlow,uv-p*boost*float(i)*.047).rgb;
    c+=boost*.37*flare*min(r*1.6,1.);
  }
  c=1.-exp(-c*1.38);
  c*=.71+.36*shadow;
  c+=.011*(fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))-.5);
  frag=vec4(c,1.);
}`;

function program(gl, v, f) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(p, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
  gl.useProgram(p);
  const loc = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const n = gl.getActiveUniform(p, i).name;
    loc[n] = gl.getUniformLocation(p, n);
  }
  return {
    p,
    loc
  };
}

export function optics(gl, model, sheet) {
  const draw = program(gl, particles, emissive),
    down = program(gl, triangle, blur),
    post = program(gl, triangle, finish);
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, model.data, gl.STATIC_DRAW);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  for (let i = 0; i < 3; i++) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, i === 2 ? 1 : 4, gl.FLOAT, false, 36, 16 * i);
  }
  gl.bindVertexArray(null);
  function texture() {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  const font = texture();
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
  const levels = [1, 3, 9, 27].map(n => ({
    n,
    tex: texture(),
    fb: gl.createFramebuffer()
  }));
  function resize(w, h) {
    for (const l of levels) {
      l.w = Math.max(1, Math.round(w / l.n));
      l.h = Math.max(1, Math.round(h / l.n));
      gl.bindTexture(gl.TEXTURE_2D, l.tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, l.w, l.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, l.fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, l.tex, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw Error('Color buffer incomplete');
    }
  }
  function target(level) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, level.fb);
    gl.viewport(0, 0, level.w, level.h);
  }
  function bind(slot, tex) {
    gl.activeTexture(gl.TEXTURE0 + slot);
    gl.bindTexture(gl.TEXTURE_2D, tex);
  }
  function use(p, args) {
    gl.useProgram(p.p);
    for (const n of ['eye', 'view', 'look', 'entry']) if (p.loc[n]) gl.uniform4fv(p.loc[n], args[n]);
  }
  gl.clearColor(0, 0, 0, 1);
  gl.blendFunc(gl.ONE, gl.ONE);
  const total = model.data.length / 9;
  return {
    resize,
    frame(args) {
      target(levels[0]);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.enable(gl.BLEND);
      gl.bindVertexArray(vao);
      use(draw, args);
      bind(0, font);
      gl.uniform1i(draw.loc.atlas, 0);
      const intro = args.entry[3] < 1;
      if (!intro || args.entry[3] > .39) gl.drawArrays(gl.POINTS, 0, model.split);
      if (intro || args.eye[2] > 33) gl.drawArrays(gl.POINTS, model.split, total - model.split);
      gl.bindVertexArray(null);
      gl.disable(gl.BLEND);
      gl.useProgram(down.p);
      gl.uniform1i(down.loc.raw, 0);
      for (let i = 1; i < 4; i++) {
        const prev = levels[i - 1];
        target(levels[i]);
        bind(0, prev.tex);
        gl.uniform2f(down.loc.stepSize, 1.17 / prev.w, 1.17 / prev.h);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, args.view[0], args.view[1]);
      use(post, args);
      gl.uniform1f(post.loc.boost, args.boost);
      ['raw', 'nearGlow', 'farGlow', 'haze'].forEach((name, i) => {
        bind(i, levels[i].tex);
        gl.uniform1i(post.loc[name], i);
      });
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  };
}
