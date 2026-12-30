// Join the sheet and the trails with a round meniscus.
fn joinDrops(a: f32, b: f32, width: f32) -> f32 {
    return min(a,b)-.25*width*sq(saturate(1.-abs(a-b)/width));
}

// Each rivulet accelerates at its own rate. The weight gathers at its
// lower end, pulling the neck thin until the bead breaks free.
fn rivulet(p: vec2f, height: f32, pitch: f32, seed: f32) -> f32 {
    let lane = floor(p.x/pitch);
    let id = lane+seed;
    let size = pitch*(.033+.098*sq(hash(id+13.)));
    let x = (lane+.21+.58*hash(id))*pitch;
    let t = s.time;
    let speed = 1.3+.83*hash(id+6.);
    let y = height*(speed*sq(t)-.054-.071*hash(id+3.));
    let release = .23+.39*hash(id+7.);
    let split = smoothstep(release,release+.25,t);
    let trail = height*(.032+.29*sq(hash(id-18.)))*gate(.05,.43)*(1.-split);
    let q = p-vec2f(x,y);
    let bulb = length(q*vec2f(1.,.58+.26*split+.16*hash(id+9.)))-size;
    let v = clamp(-q.y,0.,trail);
    let taper = 1.-v/max(.001,trail);
    let neck = noise(vec2f(id,v*45.+t));
    let width = size*(.41*sq(taper)+.44*(neck-.32)-.24*split);
    let tail = length(vec2f(q.x,q.y+v))-width;
    return joinDrops(bulb,tail,size*.75);
}

@fragment fn pour(in: Quad) -> @location(0) vec4f {
    let uv = in.uv;
    let t = s.time;
    let extent = s.size/unit();
    let p = uv*extent;
    let travel = 1.79*sq(t);
    let q = p-vec2f(0.,travel*extent.y);
    let wave = noise(q*vec2f(4.,3.)+8.3)-.5;
    let x = q.x+.065*wave+.018*(noise(q*vec2f(11.,4.)+t)-.5);
    let channel = noise(vec2f(x*7.3,q.y*1.3+2.31+t));
    let ribbon = noise(vec2f(x*23.,q.y*2.74+6.5-travel*.61));
    let eddy = noise(q*vec2f(27.,15.)+vec2f(ribbon,travel*(.5-channel)*3.));
    let thread = noise(vec2f(x*62.+.58*eddy,q.y*8.4-t*1.6));
    let ripple = noise(vec2f(x*113.+eddy,q.y*29.-t*1.3));
    let flow = .57*channel+.34*ribbon+.09*thread;

    // Narrow channels open into wider gaps as the film recedes.
    let drain = gate(.035,.57);
    let current = drain*.24*(noise(vec2f(x*2.4,1.1+t))-.5);
    let level = travel-.07+current+drain*(.37*(channel-.5)+.1*(ribbon-.5)+.12*wave);
    var sheet = (level-uv.y)*extent.y;
    let edge = x+.021*(eddy-.5)+.004*(ripple-.5);
    let column = edge/.19;
    for(var i=-1;i<=1;i++) {
        let j = floor(column)+f32(i);
        let center = (j+.18+.64*hash(j+31.5))*.19;
        let depth = gate(.05,.65)*(.018+.41*sq(hash(j+3.1)));
        let opening = (travel-.14+depth+current)*extent.y;
        let radius = .017+.069*hash(j-10.4)+.035*smoothstep(0.,.23,opening-p.y);
        let gap = length(vec2f(edge-center,.64*max(0.,p.y-opening)))-radius;
        sheet = -joinDrops(-sheet,gap,.056);
    }
    let path = vec2f(p.x+.033*wave+.011*(ribbon-.5)+.007*(eddy-.5),p.y);
    let thick = rivulet(path,extent.y,.225,32.77);
    let thin = rivulet(path,extent.y,.093,7.31);
    let d = joinDrops(sheet,joinDrops(thick,thin,.009),.031);
    let border = vec2f(dpdx(d),dpdy(d)*sign(dpdy(uv.y)))*unit();
    let distance = d/clamp(length(border),1.,2.5);
    if d>.009 { return vec4f(0.); }
    let pixel = 1./unit();
    let opacity = 1.-smoothstep(-pixel,pixel,distance);
    let shade = .12*sq(saturate(1.-d/.009))*(1.-opacity);

    // Thicker pools absorb the light. The thin trailing film transmits
    // more red, with a darker ridge where fluid gathers along the edge.
    let film = .56*flow+.18*thread+.18*eddy+.08*ripple;
    let depth = max(.43,2.84-3.04*film-.69*wave);
    let ridge = exp(-sq((distance+.017)/.012));
    let thinEdge = exp(min(0.,distance)*(92.+102.*thread));
    let thickness = mix(depth+.53*ridge,.31+.59*eddy,thinEdge);
    var blood = vec3f(.043,.003,.011)+vec3f(.96,.14,.091)*exp(-thickness*vec3f(.93,4.7,2.3));

    // Skimming reflections follow the curved edge and break up with
    // small disturbances carried along the surface.
    let normal = normalize(vec3f(border,.001)).xy;
    let lip = exp(-sq((distance+.0018+.0016*eddy)/max(.0012,pixel)));
    let shine = pow(saturate(dot(normal,vec2f(-.8,-.6))),9.);
    let side = pow(saturate(dot(normal,vec2f(.97,.24))),22.);
    let light = .23+.77*smoothstep(.26,.75,.62*eddy+.38*ripple);
    let gloss = (.9*shine+.37*side)*light*(lip+.13*ridge);
    let sheen = smoothstep(.52,.91,thread)*smoothstep(.55,.94,ribbon);
    let glint = smoothstep(.53,.86,.64*ripple+.36*eddy);
    blood += vec3f(1.,.93,.88)*(gloss+sheen*(.096+.37*glint));

    // Pull the entire title card down into the same channels before the
    // last white highlights dissolve into the red.
    var color = blood;
    if t<.47 {
        let bend = gate(0.,.39);
        let run = noise(vec2f(x*17.,3.7+.57*q.y));
        let fall = sq(t)*(.67+3.2*sq(flow))+.18*bend*sq(sq(run));
        let sampleAt = vec2f(uv.x+.035*bend*wave/extent.x,
            .32+(uv.y-.32-fall)/(1.+1.5*bend*run));
        let print = textureSampleLevel(marks,linearFilter,sampleAt,0.);
        let scene = textureSampleLevel(source,linearFilter,sampleAt,0.).rgb;
        let art = mix(scene,print.rgb,print.a);
        let dye = smoothstep(0.,.28,t*(.67+flow));
        let white = smoothstep(.68,.97,min(art.x,art.y))*(1.-smoothstep(.095,.38,t*(.81+.49*flow)));
        color = mix(art,blood,dye*(1.-.75*white));
    }
    return vec4f(saturate(color)*opacity,opacity+shade);
}
