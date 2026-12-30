fn dustSheet(origin: vec2f, scale: f32, seed: f32, dive: f32) -> f32 {
    var p = origin;
    let cell = vec2f(16.+21.*scale,4.+6.76*scale);
    p.x += seed*3.452;
    let speed = .51+.57*hash(floor(p.x*cell.x)+seed*5.);
    p.y += (s.time*.023+dive*1.13)*(.67+scale*.92)*speed;
    let grid = p*cell;
    let id = floor(grid);
    let light = hash2(id+213.64);
    var point = (fract(grid)-.5-vec2f(hash2(id)-.5,hash2(id+37.)-.5)*.68)/cell;
    let drift = length(point);
    let headSize = .00018+.00074*sq(light)*(.56+.46*scale);
    let trace = .018*gate(1.57,2.47)*(.23+.81*light);
    point.y = max(0.,abs(point.y)-trace);
    return (.52*exp(-.62*dot(point,point)/sq(headSize))+.092*exp(-drift*224.))*.82*light*light*light;
}

fn sky(uv: vec2f, pt: vec2f) -> vec3f {
    let speed = gate(1.57,2.74);
    let level = gate(0.,1.43);
    let light = pulse(1.44,.252);
    let fall = gate(1.831,3.353);
    let v = (uv*s.size-centerAt(s.time))/unit();
    let shine = exp(-7.*dot(v,v));
    let silver = 1.-gate(.304,1.575);
    var space = mix(vec3f(.009,.012,.017),vec3f(.018,.019,.025),uv.y);
    space += vec3f(.071,.082,.095)*shine*silver;
    space += vec3f(.167,.0025,.019)*(level*.794+.276*light)*shine;
    space += .016*vec3f(.801,.893,1.)*exp(-1.53*dot(pt,pt));
    let dive = 2.07*sq(max(0.,s.time-1.575));
    var lookup = pt-.012*s.pointer+vec2f(0.,.004*s.idle);
    lookup.x *= 1.+.062*pt.y*speed;
    let dust = dustSheet(lookup,.31,3.,dive)+dustSheet(lookup,.92,11.,dive)+dustSheet(lookup,.62,7.,dive);
    space += dust*vec3f(.914,.949,1.)*(.39+.479*speed);
    let column = pow(noise(vec2f(10.7*pt.x,3.91+.253*s.time)),3.21);
    space += vec3f(1.,.68,.73)*column*speed*shine*.078;
    space = mix(space,dark,gate(2.28,3.14));
    let trail = gate(1.619,2.414)*(1.-gate(3.29,3.701));
    space += level*vec3f(.263,.004,.023)*exp(-sq(length(v*vec2f(1.,.966))/(.314-.166*fall)))*(.74-.09*gate(2.13,3.171));
    space += vec3f(.519,.01,.031)*trail*exp(-sq(v.x/.053)-sq((v.y+.18)/.253))*.34;
    if trail>0. && abs(v.x)<.115 && v.y<0. && v.y>-.61 {
        for(var i=0;i<29;i++) {
            let n = f32(i);
            let amt = hash(171.2+n);
            let offset = fract(hash(n+.21)+s.time*.313);
            let size = .00076+.01013*amt*amt*amt;
            var rel = v+vec2f((hash(81.2+n)-.5)*(.129*offset+.029),.071+.377*offset+.134*(1.-fall));
            rel.y *= .72;
            let radius = length(rel)/size;
            let a = trail*(1.-offset*.84);
            space = mix(space,vec3f(.751,.025,.081),a*(1.-smoothstep(.62,1.17,radius)));
            space += vec3f(1.,.716,.767)*a*exp(-sq(length(rel/size+vec2f(.32,.34))/.36));
        }
    }
    return space;
}

fn halo(p: vec2f, radius: f32) -> f32 { return saturate(1.-length(p)/radius); }
fn dawn(pixel: vec2f) -> vec3f {
    let size = min(s.size.x*.219,s.size.y*.205);
    let t = s.titleTime-2.1;
    let world = length(s.size);
    let energy = smoothstep(8.056,8.249,s.titleTime)*(1.-smoothstep(9.22,9.78,s.titleTime));
    let white = pow(saturate((t-6.29)/.64),7.);
    let r = size*.032;
    var col = dark;
    col += energy*(vec3f(1.,.0196,.227)*.8*halo(pixel,r*(4.+white*55.))
        + vec3f(1.,.294,.416)*.54*halo(pixel*vec2f(1.,11.11),r*(9.+white*70.))
        + vec3f(1.,.824,.749)*.662*halo(pixel,r*2.)
        + vec3f(1.,.976,.965)*(1.-smoothstep(r*.63-.6,r*.63+.6,length(pixel))));
    let show = settle(8.93,9.73);
    if t>6.83 {
        let aperture = world*(.035+settle(8.93,10.67)*.68);
        let tints = array(vec3f(.925,.082,.353),vec3f(1.,.169,.078),vec3f(1.,.616,.141),
            vec3f(.992,.031,.231),vec3f(.353,.126,.91),vec3f(.067,.545,.918),vec3f(.965,.16,.71));
        for(var i=0;i<7;i++) {
            let a = f32(i)*TAU/7.+t*.076;
            let spot = vec2f(cos(a),sin(a))*aperture*.71;
            let strength = select(.4,.537,i%2==1);
            col += tints[i]*show*strength*halo(pixel-spot,aperture*.91);
        }
        let phase = saturate((t-6.83)*.84);
        let edge = length(pixel)/(world*mix(.035,.84,1.-sq(1.-phase)));
        let bloom = smoothstep(0.,.9,edge)*(1.-smoothstep(.93,.99,edge));
        col += pow(1.-phase,1.45)*(vec3f(.232,.021,.061)*bloom
            +vec3f(.441,.248,.138)*exp(-sq((edge-.952)/.021)));
    }
    return col*vec3f(1.,.948,1.036);
}

@fragment fn atmosphere(in: Quad) -> @location(0) vec4f {
    let pixel = (in.uv-.5)*s.size;
    let pt = pixel/unit();
    if s.titleTime>s.time {
        return vec4f(mix(sky(in.uv,pt),dawn(pixel),titleLight()),1.);
    }
    if s.time>8.3 { return vec4f(dawn(pixel),1.); }
    if s.time<impact { return vec4f(sky(in.uv,pt),1.); }
    let glow = gate(6.26,7.615)*(1.-gate(7.789,8.34))*.58;
    let dist = length(pt*vec2f(.744,1.));
    var space = dark;
    space += glow*exp(-sq(dist/.562))*mix(vec3f(.71,.003,.046),vec3f(.019,.057,.476),saturate(pt.x*1.69+.5));
    space += glow*exp(-sq((dist-.293)/.266))*.126*vec3f(1.,.032,.273);
    space += vec3f(1.,.167,.094)*glow*.12*exp(-sq(dist/.321));
    space += vec3f(.104,.019,.095)*pulse(7.961,.241)*exp(-sq(dist/.133));
    space += vec3f(1.,.079,.113)*pulse(8.221,.069)*exp(-sq(dist/.048));
    return vec4f(space,1.);
}

// Interleaved ellipses draw the caustic around the closing title.
struct Beam {
    @builtin(position) position: vec4f,
    @location(0) color: vec3f,
    @location(1) side: f32,
}
@vertex fn ring(@builtin(vertex_index) i: u32, @builtin(instance_index) j: u32) -> Beam {
    let t = s.titleTime-2.1;
    let f = (f32(j)+.4)/84.;
    let angle = (f-.5)*1.23+t*.057;
    let a = f32(i/2u)*TAU/256.;
    let r = length(s.size)*(.035+settle(8.93,10.67)*.68);
    let width = .64*max(.68,s.quality);
    let side = f32(i%2u)-.5;
    let axes = vec2f(.74-.34*f,.29+.16*f)*r + (width+1.65)*side;
    let xy = rotate(angle)*(axes*vec2f(cos(a),sin(a)));
    let pos = xy*vec2f(2.,-2.)/s.size;
    let tint = select(vec3f(.969,.176,.424)*.349,vec3f(.443,.408,.953)*.451,j%3u==0u);
    let energy = titleLight()*settle(8.93,9.73)*(1.-.68*smoothstep(9.17,10.73,s.titleTime));
    return Beam(vec4f(pos,.8,1.),tint*energy*(2.*width/(width+1.65)),2.*side);
}
@fragment fn shine(in: Beam) -> @location(0) vec4f { return vec4f(in.color*(1.-smoothstep(.0,1.,abs(in.side))),0.); }

fn blur(uv: vec2f, lod: f32, size: f32) -> vec3f {
    var total = vec3f(0.);
    for (var k=0;k<4;k++) {
        let t = (f32(k)+.3)*PI*.5;
        let v = textureSampleLevel(source,linearFilter,uv+size/s.size*vec2f(cos(t),sin(t)),lod).rgb;
        total += max(vec3f(0.),v-.448);
    }
    return total*.25;
}

@fragment fn lens(in: Quad) -> @location(0) vec4f {
    let uv = in.uv;
    let level = textureSampleLevel(source,linearFilter,uv,0.).rgb;
    if s.time>8.3 { return vec4f(level,1.); }
    let q = (uv-.5)*s.size/unit();
    let roll = gate(6.578,7.513);
    let rush = gate(7.601,8.134)*(1.-gate(8.18,8.30));
    let edge = smoothstep(.23,1.189,length(q));
    let filmVisible = gate(2.393,3.49)*(1.-gate(6.66,7.97));
    let side = textureSampleLevel(source,linearFilter,uv,1.08).rgb;
    let diffusion = .275*(1.-gate(2.43,3.81))+.139*gate(3.686,3.76)*(1.-gate(4.02,4.3))+.31*gate(6.67,7.48);
    var ink = mix(level,side,edge*(.257*filmVisible)+diffusion);
    // Pull focus from the falling liquid to the emulsion below the lens.
    if s.time>2.27 && s.time<3.45 {
        let v = (uv*s.size-centerAt(s.time))/unit();
        let mask = smoothstep(.075,.143,length(v));
        let pull = gate(2.31,2.828)*(1.-gate(3.035,3.408));
        let soft = textureSampleLevel(source,linearFilter,uv,1.76).rgb;
        ink = mix(ink,soft,pull*mask*.78);
    }
    let lum = dot(level,vec3f(.253,.677,.07));
    let fire = pulse(3.767,.159)+.59*pulse(1.499,.162);
    let gain = 1.+roll*.06+fire*.225;
    let bloom = blur(uv,2.,4.)*.167+blur(uv,4.25,16.)*.221+blur(uv,5.84,41.)*.325;
    ink += bloom*gain*(1.-smoothstep(.64,1.22,lum)*.5);
    if filmVisible>0. || roll>0. {
        let ray = uv-.5;
        let offset = ray*(.0011*filmVisible+.0067*rush);
        let a = textureSampleLevel(source,linearFilter,uv+offset,0.).r;
        let b = textureSampleLevel(source,linearFilter,uv-offset,0.).b;
        ink += vec3f(a-level.r,0.,b-level.b)*.439;
        if rush>.01 {
            var sparks = vec3f(0.);
            for (var i=1;i<12;i++) {
                sparks += textureSampleLevel(source,linearFilter,uv-ray*f32(i)*.0112*rush,.451).rgb;
            }
            ink += rush*sparks*.0567;
        }
    }
    if s.time<1.74 {
        let slide = gate(.578,1.573);
        let p = (uv*s.size-centerAt(s.time))/unit()-vec2f(-.133+.078*slide,-.052-.108*slide);
        let star = exp(-length(p)*61.)+.138*exp(-abs(p.x)*7.37-abs(p.y)*640.);
        ink += vec3f(1.,.879,.821)*(pulse(.17,.08)+pulse(1.43,.211))*star*.58;
    }
    if s.time>8.05 {
        let fireball = gate(8.064,8.227)*(1.-gate(8.244,8.301));
        let distance = length(q);
        ink = mix(ink,dawn((uv-.5)*s.size),gate(8.235,8.30));
        ink += fireball * (vec3f(1.,.016,.337)*(.84*exp(-distance*159.)+.607*exp(-distance*27.))
            +vec3f(1.,.4,.471)*.61*exp(-abs(q.x)*18.-abs(q.y)*1052.)
            +vec3f(1.)*exp(-sq(distance/.0042)));
    }
    ink *= 1.-edge*(.109+.248*filmVisible+.021*roll);
    let grain = (hash2(in.position.xy+fract(s.time*3.87)*111.)-.5)*(.012+.031*max(0.,.5-abs(lum-.5)))*(1.-gate(7.88,8.26));
    if s.titleTime>s.time { return vec4f(mix(ink+grain,level,titleLight()),1.); }
    return vec4f(ink+grain,1.);
}
