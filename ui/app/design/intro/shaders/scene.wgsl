// Pixel coordinates run down the screen. The reel and the drop share
// their optical axis, film pitch and time of contact.
struct Scene {
    size: vec2f,
    time: f32,
    idle: f32,
    pointer: vec2f,
    motion: vec2f,
    atlas: vec2f,
    count: f32,
    quality: f32,
    titleTime: f32,
    replay: f32,
}

@group(0) @binding(0) var<uniform> s: Scene;
@group(0) @binding(1) var linearFilter: sampler;
@group(0) @binding(2) var source: texture_2d<f32>;
@group(0) @binding(3) var water: texture_2d<f32>;
@group(0) @binding(4) var marks: texture_2d<f32>;

const PI = 3.141592654;
const TAU = 6.283185307;
const impact = 3.70;
const dark = vec3f(.0118, .01568, .02745);

fn unit() -> f32 { return min(s.size.y, s.size.x * 1.218); }
fn portrait() -> bool { return s.size.x < s.size.y; }
fn age() -> f32 { return s.time - impact; }
fn sq(x: f32) -> f32 { return x*x; }
fn wrap(x: f32, m: f32) -> f32 { return x - floor(x/m)*m; }
fn gate(a: f32, b: f32) -> f32 { return smoothstep(a, b, s.time); }
fn settle(a: f32, b: f32) -> f32 { return 1. - pow(1. - saturate((s.titleTime-a)/(b-a)), 3.); }
fn pulse(m: f32, r: f32) -> f32 { return exp(-sq((s.time-m)/r)); }

fn hash(p: f32) -> f32 {
    var q = fract(p*vec3f(.1011,.1031,.0968));
    q += vec3f(dot(q,q.yzx+33.33));
    return fract((q.x+q.y)*q.z);
}
fn hash2(xy: vec2f) -> f32 {
    var q = fract(xy.xyx*vec3f(.1031,.1030,.0973));
    q += vec3f(dot(q,q.yzx+33.33));
    return fract((q.x+q.y)*q.z);
}
fn noise(p: vec2f) -> f32 {
    let q = floor(p);
    var f = fract(p);
    f = f*f*(3.-2.*f);
    return mix(mix(hash2(q),hash2(q+vec2f(1,0)),f.x),
               mix(hash2(q+vec2f(0,1)),hash2(q+vec2f(1,1)),f.x),f.y);
}
fn rotate(a: f32) -> mat2x2f {
    return mat2x2f(cos(a),sin(a),-sin(a),cos(a));
}
fn radius() -> f32 {
    return select(-2., .38+7.*pow(max(0.,age()),.91), age()>=0.);
}
fn filmAngle() -> f32 {
    return -.109+.137*(1.-gate(2.29,3.58))+.184*gate(3.951,6.864)-.48*gate(6.66,8.26)
        +.024*s.pointer.x*(1.-gate(7.2,8.));
}
fn pitch() -> f32 {
    return .317+.96*(1.-gate(2.313,3.791))-.263*gate(3.70,4.79)+.11*gate(5.26,6.84)
        +.032*s.pointer.y*(1.-gate(7.,8.));
}
fn filmSize() -> f32 {
    return (.093-.038*(1.-gate(2.24,3.60))+.0065*pulse(3.776,.077)
        +.019*gate(3.807,5.79)+.012*gate(5.79,6.49)-.057*gate(6.34,7.59))*unit();
}
fn pedestal() -> vec2f {
    let lift = 1.-gate(2.248,3.453);
    return vec2f(.0053*sin(age()*32.),.0049*sin(age()*49.))*unit()*pulse(3.765,.203)
        +s.size*vec2f(.5,.50+.79*lift);
}
fn wind() -> f32 { return gate(6.162,7.63); }
fn squeeze() -> f32 { return gate(6.712,7.99); }
fn contraction() -> f32 { return gate(7.790,8.326); }

fn centerAt(t: f32) -> vec2f {
    let retreat = smoothstep(2.109,3.154,t);
    let departure = pow(smoothstep(1.542,2.31,t),1.49);
    let ground = sq(saturate((t-3.064)/.636));
    let dy = -.016-.092*smoothstep(1.132,1.599,t)+.259*departure-.363*retreat+.189*ground;
    let drift = .052*sin(5.26*t+.37)*smoothstep(1.826,2.69,t)*(1.-smoothstep(2.748,3.691,t));
    let hover = (.012*s.pointer+vec2f(0.,sin(s.idle*1.45)*.006))*(1.-gate(.1,1.7));
    return s.size*vec2f(.5,.5+dy) + (vec2f(drift,0.)+hover)*unit();
}

fn titleLight() -> f32 { return 1.-smoothstep(0.,.58,s.replay); }
fn titlePose() -> f32 { return select(0.,1.-smoothstep(.06,.84,s.replay),s.titleTime>8.3); }

fn titleSize() -> f32 {
    return min(s.size.x*.219,s.size.y*.205)*select(1.,.93,portrait());
}

struct Quad {
    @builtin(position) position: vec4f,
    @location(0) uv: vec2f,
}

@vertex fn screen(@builtin(vertex_index) index: u32) -> Quad {
    let uv = vec2f(f32((index<<1u)&2u),f32(index&2u));
    return Quad(vec4f(uv*vec2f(2.,-2.)+vec2f(-1.,1.),.9999,1.),uv);
}

// The final draw targets the GL window, whose origin differs from
// the framebuffer textures Naga uses for all intermediate GL passes.
@vertex fn glWindow(@builtin(vertex_index) index: u32) -> Quad {
    let uv = vec2f(f32((index<<1u)&2u),f32(index&2u));
    return Quad(vec4f(uv*2.-1.,.9999,1.),uv);
}

@fragment fn downsample(in: Quad) -> @location(0) vec4f {
    return textureSampleLevel(source,linearFilter,in.uv,0.);
}
