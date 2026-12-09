// 筆字＋シェーダー（2026-12-09 nordw「毛筆部分の力強さをぐっとあげて、そのうえからシェーダーかぶせて粋に」）
//
// 1. 字を2Dキャンバスに「太らせて」描く（太い筆の書体＋同じ字をなぞって線を太くする）
// 2. それを WebGL に渡し、フラグメントシェーダーで
//    - 縁のにじみ・払いのかすれ・墨の飛沫（ノイズ）
//    - ぼかした字を「高さ」とみなして法線を出し、光を当てる（光はマウスを追う／無ければゆっくり流れる）
//    - 下に床への映り込み
// 3. 仕上げは玉虫（青→紫→金）。漆・金箔と並べて nordw が選んだ。WebGLが無い端末は CSS 版のまま。
"use strict";
(() => {
  const FONT = '"Yuji Boku","Yuji Syuku",serif';

  const VS = `attribute vec2 a;varying vec2 uv;void main(){uv=a*.5+.5;gl_Position=vec4(a,0.,1.);}`;
  const FS = `precision highp float;
uniform sampler2D T;uniform vec2 R;uniform float t;uniform vec2 L2;uniform float y0;uniform float S;
varying vec2 uv;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*noise(p);p*=2.03;a*=.5;}return v;}
float m0(vec2 p){return texture2D(T,p).r;}
float blurM(vec2 p,float r){vec2 d=r*S/R;float s=m0(p)*2.;
 s+=m0(p+vec2(d.x,0.))+m0(p-vec2(d.x,0.))+m0(p+vec2(0.,d.y))+m0(p-vec2(0.,d.y));
 s+=(m0(p+d)+m0(p-d)+m0(p+vec2(d.x,-d.y))+m0(p+vec2(-d.x,d.y)))*.7;
 return s/8.8;}
void main(){
 vec2 p=uv;float refl=0.;
 if(p.y<y0){refl=1.;p.y=2.*y0-p.y;}
 vec2 q=p*R/S;                                 // 字の大きさで割った座標（小さい字でも筋や粒の比率が同じ）
 // にじみ：縁をノイズで揺らす
 float soft=blurM(p,1.6);
 float edge=fbm(q/14.);
 float a=smoothstep(.40,.60,soft+(edge-.5)*.42);
 // かすれ：線の外寄りに、筆の向き（横長・縦長の両方）の筋を入れる
 float inner=smoothstep(.55,.95,blurM(p,7.));
 float k1=fbm(q/vec2(70.,3.5)),k2=fbm(q/vec2(3.5,70.));
 float kas=smoothstep(.56,.74,max(k1,k2));
 a*=mix(1.-kas*.9,1.,inner);
 // 飛沫：字の近くにだけ墨の粒
 float near=smoothstep(.02,.25,blurM(p,16.))*(1.-smoothstep(.3,.6,soft));
 float drop=step(.82,noise(q/2.6))*step(.6,noise(q/23.+7.))*near;
 a=max(a,drop);
 // 高さ→法線→光
 float e=2.;
 float hx=blurM(p+vec2(e*S,0.)/R,5.)-blurM(p-vec2(e*S,0.)/R,5.);
 float hy=blurM(p+vec2(0.,e*S)/R,5.)-blurM(p-vec2(0.,e*S)/R,5.);
 vec3 N=normalize(vec3(-hx*9.,-hy*9.,1.));      // 縁の盛り上がりを強めに
 vec3 L=normalize(vec3((L2-p)*vec2(R.x/R.y,1.),.45));
 vec3 H=normalize(L+vec3(0.,0.,1.));
 float nh=max(dot(N,H),0.);
 float slope=1.-N.z;                              // 平らな所=0、縁の斜面ほど大きい
 float spec=pow(nh,180.)*1.8;                      // 鋭い点の光
 float sheen=pow(nh,26.)*.55*smoothstep(.02,.25,slope); // 艶は斜面にだけ（字の中は黒のまま）
 float band=smoothstep(.985,1.,sin((p.x+p.y*.6)*3.-t*.6))*.18*inner; // 平らな墨の上をときどき横切る細い光
 float rim=pow(slope,1.2);
 vec3 base=vec3(.018,.018,.022)+fbm(q/40.)*.03;  // 濡れた墨のむら
 // 玉虫（2026-12-09 nordw 決定）：面の向きで 青→紫→金 と色が移る
 float ang=fract(N.x*1.1+N.y*.8+t*.035+.5);
 vec3 c1=vec3(.12,.42,1.),c2=vec3(.62,.22,.98),c3=vec3(1.,.78,.3);
 vec3 iri=ang<.333?mix(c1,c2,ang*3.):ang<.667?mix(c2,c3,(ang-.333)*3.):mix(c3,c1,(ang-.667)*3.);
 float film=(.06+.05*fbm(q/60.+t*.05))*inner;            // 墨の上の油膜：字の中にうっすら玉虫色
 vec3 col=base+vec3(.025)+iri*(film+sheen*1.6+band+rim*1.1)+mix(iri,vec3(1.),.5)*spec;
 if(refl>0.){float f=(y0-uv.y)/max(y0,.001);a*=.30*(1.-smoothstep(0.,1.,f));col*=.85;}
 gl_FragColor=vec4(col*a,a);
}`;

  const items = [];
  let glOK = true;

  function makeGL(cv) {
    const gl = cv.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: false });
    if (!gl) return null;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); return s; };
    const pr = gl.createProgram();
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS));
    gl.linkProgram(pr); gl.useProgram(pr);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(pr, "a"); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const u = n => gl.getUniformLocation(pr, n);
    return { gl, U: { T: u("T"), R: u("R"), t: u("t"), L2: u("L2"), y0: u("y0"), S: u("S") } };
  }

  // 字を「太らせて」2Dに描く。縦書き（本陣）と横書き（見出し）の両方
  function build(el) {
    const cs = getComputedStyle(el), fs = parseFloat(cs.fontSize);
    const vertical = cs.writingMode.startsWith("vertical");
    const text = el.dataset.inkText || el.textContent.trim();
    el.dataset.inkText = text;
    const r = el.getBoundingClientRect();
    const pad = Math.round(fs * .3), refl = Math.round(fs * (vertical ? .35 : .7));
    const W = Math.ceil(r.width + pad * 2), H = Math.ceil(r.height + pad * 2 + refl);
    const dpr = Math.min(devicePixelRatio || 1, vertical ? 2 : 1.5);
    const m = document.createElement("canvas"); m.width = W * dpr; m.height = H * dpr;
    const c = m.getContext("2d"); c.scale(dpr, dpr);
    c.fillStyle = c.strokeStyle = "#fff"; c.lineJoin = c.lineCap = "round";
    c.font = `${fs}px ${FONT}`; c.textAlign = "center"; c.textBaseline = "middle";
    const chars = [...text], n = chars.length;
    chars.forEach((ch, i) => {
      const x = vertical ? pad + r.width / 2 : pad + r.width * (i + .5) / n;
      const y = vertical ? pad + r.height * (i + .5) / n : pad + r.height / 2;
      c.save(); c.translate(x, y);
      c.rotate((((i * 7919) % 11) - 5) * .006);        // 一字ずつわずかに傾けて「勢い」を出す
      c.lineWidth = fs * .075; c.strokeText(ch, 0, 0);  // ★線を太らせる
      c.fillText(ch, 0, 0); c.restore();
    });
    let it = items.find(x => x.el === el);
    if (!it) {
      const cv = document.createElement("canvas"); cv.className = "ink-gl"; cv.setAttribute("aria-hidden", "true");
      el.append(cv);
      const g = makeGL(cv); if (!g) throw new Error("no webgl");
      it = { el, cv, ...g, vis: false, mouse: null };
      items.push(it);
      io.observe(el);
    }
    Object.assign(it.cv.style, { left: `${-pad}px`, top: `${-pad}px`, width: `${W}px`, height: `${H}px` });
    it.cv.width = W * dpr; it.cv.height = H * dpr;
    it.y0 = refl / H; it.W = W; it.H = H; it.pad = pad;
    it.S = Math.max(.3, fs * dpr / 190);   // 本陣（約190px）で約1＝見て決めた質感、見出し（約64px）で約0.34
    const { gl } = it;
    gl.viewport(0, 0, it.cv.width, it.cv.height);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, m);
    el.classList.add("gl-on");
  }

  const io = new IntersectionObserver(es => es.forEach(e => {
    const it = items.find(x => x.el === e.target); if (it) it.vis = e.isIntersecting;
  }), { rootMargin: "100px" });

  let mx = -1, my = -1;
  addEventListener("pointermove", e => { mx = e.clientX; my = e.clientY; }, { passive: true });

  const t0 = performance.now();
  function frame(now) {
    const t = (now - t0) / 1000;
    for (const it of items) {
      if (!it.vis) continue;
      const { gl, U } = it, r = it.cv.getBoundingClientRect();
      // 光：マウスが近ければマウス、無ければゆっくり横切る
      let lx = .5 + .75 * Math.sin(t * .35 + it.y0 * 9), ly = .85 + .1 * Math.cos(t * .23);
      if (mx >= 0 && Math.abs(my - (r.top + r.height / 2)) < innerHeight * .6) {
        lx = (mx - r.left) / r.width; ly = 1 - (my - r.top) / r.height;
      }
      gl.uniform1i(U.T, 0); gl.uniform2f(U.R, it.cv.width, it.cv.height); gl.uniform1f(U.t, t);
      gl.uniform2f(U.L2, lx, ly); gl.uniform1f(U.y0, it.y0); gl.uniform1f(U.S, it.S);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    requestAnimationFrame(frame);
  }

  function buildAll() {
    if (!glOK) return;
    try { document.querySelectorAll("[data-ink]").forEach(build); }
    catch (e) {
      glOK = false; console.warn("筆字シェーダーを使えない → CSS 版のまま", e);
      document.querySelectorAll(".gl-on").forEach(x => x.classList.remove("gl-on"));
      document.querySelectorAll(".ink-gl").forEach(x => x.remove());
    }
  }

  let rt;
  addEventListener("resize", () => { clearTimeout(rt); rt = setTimeout(buildAll, 200); });
  document.fonts.load(`80px ${FONT}`, "本陣瓦版映写小屋魂直売所遊技場入国管理局提灯通り").then(() => {
    buildAll();
    if (glOK && items.length) requestAnimationFrame(frame);
  });
})();
