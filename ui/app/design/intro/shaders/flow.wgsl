// A damped wave on a square membrane. RG hold displacement and velocity,
// BA the gradient used by both the liquid normal and the dye front. The
// simulation advances at a fixed frequency independent of display rate.
const gridSize = 160;
fn previous(p: vec2i) -> vec4f {
    return textureLoad(water,clamp(p,vec2i(0),vec2i(gridSize-1)),0);
}

fn stepWave(p: vec2i) -> vec4f {
    let c = previous(p);
    let a = previous(p-vec2i(1,0)).x;
    let b = previous(p+vec2i(1,0)).x;
    let l = previous(p-vec2i(0,1)).x;
    let r = previous(p+vec2i(0,1)).x;
    let uv = (vec2f(p)+.5)/f32(gridSize);
    let point = (uv-.5)*2.;
    let cursor = clamp(2.*s.pointer*s.size/unit(),vec2f(-.95),vec2f(.95));
    let distance = length(point-cursor);
    let touch = min(1.,length(s.motion)*11.)*exp(-sq(distance/.075));
    let ring = length(point);
    let beat = (pulse(.109,.045)+.73*pulse(1.473,.072)+1.5*pulse(impact,.057))*exp(-sq((ring-.14)/.068));
    let velocity = c.y + .36*(a+b+l+r-4.*c.x) + .21*touch + .12*beat;
    let drag = .96 - .22*smoothstep(.84,1.,max(abs(point.x),abs(point.y)));
    return vec4f(clamp((c.x+velocity)*drag,-2.,2.),velocity*drag,b-a,r-l);
}
@fragment fn wave(in: Quad) -> @location(0) vec4f {
    return stepWave(vec2i(in.uv*f32(gridSize)));
}
