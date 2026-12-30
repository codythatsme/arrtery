// An annular sheet of liquid rises out of the developing edge. The rim
// and the fingers are the same moving surface with two cross sections.
fn crownPoint(a: f32, u: f32, part: u32) -> vec3f {
    let t = max(0.,age());
    if part==2u {
        let squash = gate(3.69,3.826);
        let size = .625*(1.-gate(3.774,3.875));
        let r = size*(1.+.45*squash)*sin(PI*u);
        return vec3f(r*cos(a),r*sin(a),.625*(1.-squash)+size*(1.-.955*squash)*cos(PI*u));
    }
    let jagged = .72*sin(7.*a+.2)+.431*cos(5.*a-2.24)+.13*sin(13.*a)+.138*sin(29.*a);
    let fingers = pow(.5+.5*cos(16.*a+.404+1.53*sin(4.*a)+.55*cos(8.*a)),5.);
    let rays = pow(.5+.5*sin(36.*a+.833+1.213*sin(7.*a)+.213*cos(11.*a)),7.);
    let hold = smoothstep(0.,.09,t)*(1.-smoothstep(.172,.518,t));
    let height = (.794+.585*fingers+.245*rays+.195*jagged)*hold;
    let w = (.097+.093*hold)*(1.-smoothstep(.158,.49,t));
    let theta = a+.0145*sin(6.*a+7.*t)*hold+.061*hold;
    let front = radius()+(.086*hold+.033)*jagged-.085*hold+.062*hold*fingers;
    let ang = (u-.59)*PI*1.18;
    var r = front+w*sin(ang)+.225*height*sq(cos(ang));
    var z = .026+height*pow(max(0.,cos(ang)),1.33)+.066*hold*sin(2.*ang);
    if part==1u {
        let size = (.018+.054*hold+.021*fingers*hold)*(1.-smoothstep(.218,.51,t));
        r = front+.225*height+cos(TAU*u)*size;
        z = .026+height+sin(TAU*u)*size;
    }
    return vec3f(r*cos(theta),r*sin(theta),z);
}
fn contact(p: vec3f) -> vec4f {
    let angle = 1.254+.197*gate(3.70,4.461);
    let xy = rotate(filmAngle())*vec2f(p.x,-p.y*sin(angle)-p.z*cos(angle));
    let pos = (pedestal()+xy*filmSize())/s.size*2.-1.;
    let z = -p.y*cos(angle)+p.z*sin(angle);
    return vec4f(pos.x,-pos.y,.173-.037*z,1.);
}
@vertex fn splash(@builtin(vertex_index) i: u32, @builtin(instance_index) part: u32) -> Surface {
    let a = TAU*f32(i%385u)/384.;
    let v = f32(i/385u)/24.;
    let u = clamp(v,.001,.999);
    let du = crownPoint(a+.004,u,part)-crownPoint(a-.004,u,part);
    let dv = crownPoint(a,u+.008,part)-crownPoint(a,u-.008,part);
    let angle = 1.254+.197*gate(3.7,4.461);
    let p = crownPoint(a,v,part);
    return Surface(contact(p),p,normalize(cross(dv,du)),vec3f(0.,-cos(angle),sin(angle)),vec2f(v,f32(part)));
}
@fragment fn aniline(in: Surface) -> @location(0) vec4f {
    let n = normalize(in.normal);
    let v = in.eye;
    let r = reflect(-v,n);
    let light = studio(in.world,r,.048);
    let edge = pow(1.-abs(dot(v,n)),3.);
    let key = 1.-smoothstep(.025,.28,abs(dot(r,normalize(vec3f(-2.,-2.,5.)))-1.));
    let opacity = 1.-gate(4.119,4.188);
    let color = vec3f(.173+.169*key,0.,.015)+vec3f(.257,.019,.022)*edge
        +vec3f(.69,.192,.25)*min(1.42,light)+vec3f(.087,.002,.009)*sin(in.local.x*PI);
    return vec4f(color*opacity,opacity);
}

struct Particle {
    @builtin(position) position: vec4f,
    @location(0) local: vec2f,
    @location(1) @interpolate(flat) material: vec2f,
}

// The very small droplets travel on ballistic paths. Their long axis
// follows the tangent to the path as gravity turns them back towards the film.
@vertex fn spray(@builtin(vertex_index) i: u32, @builtin(instance_index) n: u32) -> Particle {
    let k = f32(n);
    let hero = n<22u;
    let birth = mix(.021,.156,hash(k+.78));
    let speed = mix(6.571,12.881,hash(k+2.45));
    let vy = mix(select(.4,3.75,hero),9.1,hash(k+113.7));
    let initSize = mix(select(.008,.056,hero),select(.047,.126,hero),hash(k+523.92));
    let dt = age()-birth;
    let z = .17+vy*dt-16.82*dt*dt;
    let r = .38+7.*pow(birth,.91)+dt*speed*(1.-.222*dt);
    let theta = select(hash(k+.93)*TAU,(k+.49*hash(k+17.9)-.247)*TAU/22.,hero)+dt*.32*(hash(k+71.23)-.5);
    let radial = vec2f(cos(theta),sin(theta));
    let size = initSize*smoothstep(0.,.041,dt)*(1.-smoothstep(.28,.625,dt))
        *(.37+.63*smoothstep(.028,.39,z))*(1.-smoothstep(5.454,6.216,r));
    let stretch = 1.05+1.57*exp(-sq((dt-.027)/.086))+.54*(hash(k+61.53)-.5);
    let q = vec2f(f32(i%2u),f32(i/2u))*2.-1.;
    let offset = radial*(q.y*stretch)+vec2f(radial.y,-radial.x)*q.x;
    var p = contact(vec3f(r*radial+offset*size,z));
    if dt<=0. || z<=.012 || r>=6.216 { p = vec4f(2.,2.,0.,1.); }
    return Particle(p,q,vec2f(select(wrap(k,5.),1.,hero),theta));
}
@fragment fn bead(in: Particle) -> @location(0) vec4f {
    let q = in.local;
    if dot(q,q)>1. { discard; }
    let d = length(q);
    let light = exp(-sq(length(q+rotate(in.material.y)*vec2f(.45,.39))/.28));
    let tint = mix(vec3f(.45,.004,.033),vec3f(1.,.35,.128),smoothstep(1.,4.,in.material.x));
    return vec4f(tint+vec3f(1.,.717,.736)*light+.23*pow(d,6.),1.);
}
