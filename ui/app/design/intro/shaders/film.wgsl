// Stock, light passing through sprocket holes and the final luminous
// filaments all follow the same surface. Its radius changes for each strip.
fn lamp(n: f32) -> vec3f {
    let f = wrap(n,7.);
    let colors = array(vec3f(1.,.409,.141),vec3f(1.,.102,.079),vec3f(.957,.019,.137),
        vec3f(1.,.041,.343),vec3f(.944,.071,.56),vec3f(.489,.179,.99),vec3f(.129,.731,1.),vec3f(1.,.409,.141));
    let i = min(u32(f),6u);
    return mix(colors[i],colors[i+1u],fract(f));
}

fn velocity(lane: f32) -> f32 {
    let drag = .91*age()-.127*tanh(5.27*age());
    let action = max(0.,s.time-6.203);
    let rate = drag+.052*age()*abs(age())+action*action*(1.6+2.16*gate(6.24,7.345));
    return (wrap(lane,2.)*2.-1.)*(rate*(1.+.075*abs(lane))-.51*sq(min(0.,age()))+.041*lane)+.392*sin(1.714*lane);
}

struct Strip {
    @builtin(position) position: vec4f,
    @location(0) fabric: vec2f,
    @location(1) surface: vec3f,
    @location(2) angle: f32,
    @location(3) @interpolate(flat) lane: f32,
    @location(4) @interpolate(flat) thread: f32,
    @location(5) @interpolate(flat) spill: f32,
}

fn stripVertex(index: u32, instance: u32, spark: bool) -> Strip {
    let pull = wind();
    let knit = squeeze();
    let winding = pull*pull;
    let steps = select(288u,216u,spark);
    let x = f32(index%(steps+1u))/f32(steps)*48.-24.;
    var y = 2.*f32(index/(steps+1u))/select(16.,1.,spark)-1.;
    let lane = f32(select(instance,instance/15u,spark))-3.;
    var row = lane;
    var lineY = 0.;
    var pen = 0.;
    let thread = f32(instance%15u);
    var spill = 1.;
    if spark {
        let ph = hash(thread*.937+row*7.26);
        let speed = hash(thread*4.11-row*3.57);
        let extra = hash(thread*6.97+row*5.477);
        lineY = ph*2.-1.;
        spill = .34+.49*extra;
        row += lineY*(.131+winding*.145)+.031*sin(s.time*4.8+thread*16.+x*.39);
        pen = y*(.009+.015*speed*speed);
        y = lineY*.61;
    }
    let spool = 5.26-.107*row+.526*sin(row*3.62+.2);
    let curvature = max(.00003,pull/spool);
    let angle = x*curvature;
    let px = sin(angle)/curvature;
    var pz = (cos(angle)-1.)/curvature+spool*winding;
    var py = 3.611*(row*(1.-.968*pull)+.482*y*(1.-.992*knit));
    if spark { py += lineY*.853*(.45+.51*winding)+pen; }

    let flutter = .16*sin(x*.349+row+s.time*.9)+.046*cos(x*.47+1.767*row-s.time*.8);
    let ds = length(vec2f(x,py))-radius();
    let hit = gate(3.684,3.757)*(1.-gate(4.33,5.08));
    let tension = hit*(.24*exp(-sq((ds+.013)/.546))-.175*exp(-sq((ds-.61)/.482))+.05*cos(ds*6.49)*exp(-sq(ds/1.673)));
    let ripple = textureSampleLevel(water,linearFilter,vec2f(px,py)*.052+.5,0.).x;
    pz += (1.-pull)*(flutter+.0071*x*x+tension+.092*ripple);
    py += (1.-pull)*(.029*cos(x*.36+row+s.time*.721)+.014*sin(s.time*1.842+row));

    let lift = rotate(pitch()+winding*(.327+.11*cos(4.*row)+.063*row))*vec2f(py,pz);
    let twist = rotate(filmAngle()+winding*(row*.373-.161*sin(row*4.)+.091*lineY))*vec2f(px,lift.x);
    let scale = (1.-contraction())*(1.-winding*select(.011,.051,portrait()));
    let p = vec3f(twist,lift.y)*scale;
    let depth = 1.-p.z/17.9;
    let projected = (p.xy*(2.*filmSize())/s.size)+(pedestal()/s.size*2.-1.)*depth;
    let pos = vec4f(projected.x,-projected.y,.5*depth-p.z*.024,depth);
    return Strip(pos,vec2f(x/2.22-velocity(lane),y),p,angle,lane,thread,spill);
}
@vertex fn film(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Strip {
    return stripVertex(i,n,false);
}
@vertex fn thread(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Strip {
    return stripVertex(i,n,true);
}
@fragment fn streak(in: Strip) -> @location(0) vec4f {
    if abs(in.angle)>PI+.016 { discard; }
    let side = wrap(in.lane,2.)*2.-1.;
    let x = in.fabric.x+velocity(in.lane);
    let cycle = fract(in.angle/TAU-side*s.time*(.53+hash(in.thread+in.lane)*.716)+hash(70.+in.thread*3.-in.lane));
    let head = pow(1.-cycle,10.);
    let halo = sq(1.-cycle);
    let a = gate(6.796,7.78)*(1.-gate(8.216,8.327));
    var tint = lamp(3.1+in.lane+.274*sin(in.thread+in.lane)+.272*cos(x*.731-s.time*3.91));
    tint = mix(tint,vec3f(1.,.089,.248),.47*contraction());
    return vec4f((tint*(.247+halo*1.22)+head*vec3f(1.,.75,.479))*in.spill*a,0.);
}

fn roundedRect(v: vec2f, ext: vec2f, corner: f32) -> f32 {
    let q = abs(v)-ext+corner;
    return length(max(q,vec2f(0.)))+min(max(q.x,q.y),0.)-corner;
}
fn black(d: f32, resolution: f32) -> f32 { return 1.-smoothstep(-resolution,resolution,d); }

@fragment fn emulsion(in: Strip) -> @location(0) vec4f {
    let xy = in.fabric;
    let lane = in.lane;
    let forward = in.surface;
    let t = s.time;
    let winding = squeeze();
    let side = wrap(lane,2.)*2.-1.;
    let stage = gate(2.286,2.968);
    let x = xy.x+velocity(lane);
    let base = vec2f(x*2.22,(lane+.482*xy.y)*3.611);
    let d = length(base);
    let wav = radius()-d;
    let dye = smoothstep(-.026,.137,wav+(.092+.013*min(d,7.))*(noise(base*3.91)-.5)+.072*(noise(base*15.21)-.5));
    let on = select(0.,1.-gate(4.892,5.469),age()>=0.);
    let moving = on*exp(-sq((wav-.068)/.227));
    let rolloff = on*exp(-sq((wav+.011)/.679));
    let gatepos = floor(xy.x+.5);
    let stride = select(select(10.,6.,portrait()),3.,s.count==8.);
    let slot = wrap(gatepos+lane*stride,s.count);
    let uv = vec2f(fract(xy.x+.5)-.5,xy.y*.5);
    let pix = max(fwidth(xy)*vec2f(.551,.289),vec2f(.0001));
    let feather = max(pix.x,pix.y);
    let outer = abs(uv.y);
    let cell = roundedRect(uv,vec2f(.455,.425),.006);
    let mask = black(cell,feather*.864);
    var tex = uv/vec2f(.91,.85)+.5;
    tex += .016*base*rolloff/max(1.,d)*sin(5.*wav);
    let focus = abs(forward.z-.22);
    let defocus = 1.+(1.-gate(2.49,3.336))*6.31+min(1.,.031*focus*focus)+winding*1.6;
    let tile = vec2f(wrap(slot,s.atlas.x),floor(slot/s.atlas.x));
    let sampleAt = (tile+clamp(tex,vec2f(.005),vec2f(.995)))/s.atlas;
    let scale = defocus*vec2f(1./.91,.5/.85)/s.atlas;
    let color = textureSampleGrad(source,linearFilter,sampleAt,dpdx(xy)*scale,dpdy(xy)*scale).rgb;
    let luma = dot(color,vec3f(.256,.665,.079));
    let rich = max(vec3f(0.),(color-luma)*1.13+luma);
    let density = .045+.89*pow(luma,.808);
    let grey = density*vec3f(.993,1.,1.013);
    let print = mix(grey,rich*1.027,dye);

    // The projector shines through the unexposed edge and sprocket holes.
    let hole = roundedRect(vec2f((fract(uv.x*8.+.50)-.5)*.125,(outer-.466)*1.569),vec2f(.0328,.0234),.0049);
    let puncture = black(hole,feather);
    let embossed = black(abs(hole-.002)-.002,feather);
    let frame = black(cell-.006,feather);
    let bevel = black(abs(cell+.0004)-.0023,feather);
    var plastic = mix(vec3f(.044,.044,.049),vec3f(.051,.031,.041),dye);
    let grain = hash2(floor(base*vec2f(353.,419.)))*.031;
    let bristle = black(abs(outer-.4876)-.0008,pix.y)*.13;
    let paper = black(abs(outer-.436)-.00126,pix.y)*.060;
    let border = black(abs(outer-.4977)-.0019,pix.y)*.461;
    plastic += vec3f(grain+bristle+paper+border+embossed*.27);
    plastic += vec3f(.126,.129,.133)*black(abs(cell-.0081)-.0018,feather);
    let band = vec2f(.5-uv.y,(wrap(gatepos+2.*lane,32.)+(uv.x+.5)*20.)/32.);
    let label = textureSampleLevel(marks,linearFilter,band,0.).r*(1.-smoothstep(.025,.045,uv.x+.5));
    plastic += label*mix(vec3f(.765),vec3f(.993,.58,.21),dye);
    let baseWhite = mix(vec3f(.867,.872,.87),vec3f(.987,.922,.828),dye);
    var ink = mix(plastic,baseWhite*(.853+grain),frame);
    ink = mix(ink,print,mask)+bevel*.073;
    ink = mix(ink,baseWhite,puncture);

    let crossed = cross(dpdx(forward),dpdy(forward));
    let normal = crossed/max(length(crossed),1e-8);
    let gloss = pow(max(.0,dot(normal,normalize(vec3f(.349,-.238,.974)))),22.);
    let sheen = pow(max(.0,dot(normal,normalize(vec3f(-.427,-.295,1.)))),42.);
    let grazing = pow(abs(normal.z),.91);
    let falloff = 1.-smoothstep(3.,14.,abs(forward.y));
    let warm = .26+.48*noise(base*.57+vec2f(t*.43,0.));
    let beam = smoothstep(0.,1.,1.-abs(base.x-3.58+.83*t-.37*base.y)/2.267);
    ink *= max(.38,1.-focus*.037)*(.827+.159*falloff);
    ink += vec3f(.097*gloss*(.28+warm)+.062*sheen+.037*beam*(.71+.39*warm));
    ink *= (.36+.64*grazing)*(.795+.205*falloff);
    ink *= 1.-.616*(1.-gate(2.513,3.586));
    ink *= 1.-gate(2.945,3.681)*(1.-gate(3.712,3.962))*.694*exp(-sq(d/(1.371-.77*gate(3.026,3.691))));
    let glisten = mix(vec3f(1.,.102,.042),vec3f(.977,.142,.798),saturate(d*.144));
    ink += rolloff*(.156+.219*warm)*glisten+moving*vec3f(1.,.24,.103)*(.216+.112*warm);
    ink += on*exp(-sq((wav-.037)/.048))*(.66+.34*warm)*vec3f(.884,.78,.444);
    ink += vec3f(1.,.224,.077)*(.28*pulse(3.77,.082)*exp(-sq(d*.26)));
    if t<impact {
        // Light from the reservoir falls across the unexposed stock.
        let local = (in.position.xy-centerAt(t))/unit();
        let extent = .314-.166*gate(1.831,3.353);
        let pool = exp(-sq(length(local*vec2f(1.,.966))/extent));
        let trail = .34*(1.-gate(3.29,3.701))*exp(-sq(local.x/.053)-sq((local.y+.18)/.253));
        ink += vec3f(.197,.003,.018)*pool+vec3f(.519,.01,.031)*trail;
    }

    let edge = pow(saturate(outer*2.),16.);
    let lit = gate(6.557,7.634);
    let shade = 1.-smoothstep(1.64,2.73,abs(in.angle));
    let light = lamp(3.1+lane+.45*sin(2.7*uv.y+1.09*x-t*.645)+.45*cos(1.28*xy.x));
    ink = mix(ink,ink*light,lit*.908);
    ink += light*lit*(.679*edge+.096+.153*mask+.502*puncture);
    ink += vec3f(1.,.717,.414)*lit*(edge*.448+puncture*.52);
    ink += lit*light*(2.*max(0.,outer-.397)+.452*exp(-sq(sin(3.45*in.angle-side*t*5.43)/.257)));
    let fade = 1.-smoothstep(10.7,13.86,abs(base.y));
    if abs(in.angle)>PI+.016 { discard; }
    return vec4f(ink*stage*(.228+.772*shade)*(1.-gate(7.614,8.060))*fade,stage*(1.-gate(7.525,7.946))*fade);
}
