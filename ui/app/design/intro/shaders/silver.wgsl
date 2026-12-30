// Surface of revolution of the actual logo contour. The top of the
// reservoir draws out under acceleration while its bulb rounds off.
fn cubic(a: vec2f, b: vec2f, c: vec2f, d: vec2f, t: f32) -> vec2f {
    let u = 1.-t;
    return u*u*u*a+3.*u*t*(u*b+t*c)+t*t*t*d;
}
fn profile(v: f32) -> vec2f {
    var p: vec2f;
    if v<.094 {
        p = cubic(vec2f(0.,1.6875),vec2f(1.05,1.6875),vec2f(1.525,2.125),vec2f(2.,3.),v/.094);
    } else if v<.58 {
        p = cubic(vec2f(2.,3.),vec2f(9.8,17.25),vec2f(23.25,25.35),vec2f(23.25,38.75),(v-.094)/.486);
    } else {
        let a = (v-.58)*PI/.84;
        p = vec2f(0.,38.75) + 23.25*vec2f(cos(a),sin(a));
    }
    return vec2f(p.x,32.-p.y)/32.;
}

fn carriage() -> f32 { return gate(1.598,2.67); }
fn neck() -> f32 { return pulse(2.405,.337); }
fn mercury(a: f32, v: f32) -> vec3f {
    let p = profile(saturate(v));
    let h = saturate((p.y+.9375)/1.88478);
    let turn = gate(2.135,3.42);
    let wobble = .043*sin((s.time-2.71)*23.)*gate(2.55,3.13);
    var r = mix(p.x,.625*sqrt(max(0.,4.*h*(1.-h))),turn);
    r *= 1.-neck()*.193-.117*neck()*sq(sq(h))+wobble;
    var z = mix(p.y+.035*carriage(),1.25*(h-.5),turn);
    z = z*(1.+neck()*.183-wobble*1.82)+neck()*.594*sq(sq(h));
    z += carriage()*.0097*sin(a*3.+13.*s.time)*(4.*h*(1.-h));
    var x = r*cos(a)+.052*neck()*sin(h*9.+s.time*8.)*h*h;
    var y = r*sin(a)*(.81+.18*turn);
    let press = pulse(.139,.093);
    let heartbeat = pulse(1.493,.155);
    let spin = .046*sin(s.time*3.54)+.19*carriage()*sin(s.time*6.);
    let sway = .046*sin(s.idle*.81)+.13*s.pointer.x;
    var yaw = spin + sway*(1.-gate(.15,2.3));
    var tilt = -.047*carriage()*sin(s.time*5.49);
    x *= 1.+.059*press+.046*heartbeat;
    z *= 1.-.086*press-.068*heartbeat;
    let pose = titlePose();
    x = mix(x,p.x*cos(a),pose);
    y = mix(y,p.x*sin(a)*.81,pose);
    z = mix(z,p.y,pose);
    yaw = mix(yaw,.085*s.pointer.x,pose);
    tilt = mix(tilt,.42*(settle(8.94,9.535)-1.),pose);
    let roll = rotate(tilt)*vec2f(x,z);
    let rock = rotate((.031*press-.07*s.pointer.y*(1.-gate(0.,1.78)))*(1.-pose))*vec2f(y,roll.y);
    return vec3f(rotate(yaw)*vec2f(roll.x,rock.x),rock.y);
}

struct Surface {
    @builtin(position) position: vec4f,
    @location(0) @interpolate(perspective,centroid) world: vec3f,
    @location(1) @interpolate(perspective,centroid) normal: vec3f,
    @location(2) @interpolate(perspective,centroid) eye: vec3f,
    @location(3) local: vec2f,
}

@vertex fn reservoir(@builtin(vertex_index) i: u32) -> Surface {
    let a = TAU*f32(i%161u)/160.;
    let v = f32(i/161u)/112.;
    let p = mercury(a,v);
    let du = mercury(a+.012,clamp(v,.001,.999))-mercury(a-.012,clamp(v,.001,.999));
    let dv = mercury(a,v+.002)-mercury(a,v-.002);
    let n = normalize(cross(dv,du));
    let closing = s.titleTime>8.3;
    let angle = select(.039+1.215*gate(2.21,3.74),.039,closing);
    let along = vec3f(0.,-cos(angle),sin(angle));
    let origin = vec3f(0.,0.,.276*neck());
    let eye = origin+along*7.11;
    let up = vec3f(0.,sin(angle),cos(angle));
    let z = dot(p-origin,along);
    let w = 1.-z/7.11;
    let local = vec2f(p.x,-dot(p-origin,up));
    var size = (.251-.158*gate(1.831,3.353))*unit();
    var center = centerAt(s.time);
    if closing {
        let scale = mix(.56,1.,settle(8.93,9.73))*titleSize();
        size = mix(size,scale*.415,titlePose());
        center = mix(center,s.size*.5-vec2f(0.,1.046*scale*settle(8.94,9.535)),titlePose());
    }
    let xy = ((center/s.size*2.-1.)*w+local*(2.*size)/s.size)*vec2f(1.,-1.);
    return Surface(vec4f(xy,(.14-.07*z)*w,w),p,n,eye-p,local/w);
}

// Intersect reflected rays with a soft rectangular studio light. Moving
// the point of view moves each reflection along the curved liquid surface.
fn card(p: vec3f, ray: vec3f, light: vec3f, ext: vec2f, roll: f32, soft: f32) -> f32 {
    let n = normalize(light-vec3f(0.,0.,1.256));
    let along = dot(ray,n);
    let distance = dot(light-p-vec3f(0.,0.,1.81),n)/max(.0001,along);
    let dx = normalize(cross(vec3f(0.,0.,1.),n));
    let dy = cross(n,dx);
    let v = p+ray*distance-light+vec3f(0.,0.,1.81);
    let q = abs(rotate(-roll)*vec2f(dot(v,dx),dot(v,dy)))-ext*.5;
    let width = max(.003,soft*abs(distance));
    let core = 1.-smoothstep(vec2f(-width),vec2f(width),q);
    let scatter = 1.-smoothstep(vec2f(-width*2.75),vec2f(width*2.75),q);
    let ramp = mix(core,scatter,.19);
    return select(0.,ramp.x*ramp.y,along>.0001 && distance>0.);
}
fn studio(p: vec3f, r: vec3f, softness: f32) -> f32 {
    let k = softness;
    var l = 2.37*card(p,r,vec3f(-3.64,-.57,3.28),vec2f(.954,6.12),.243,k);
    l += .98*card(p,r,vec3f(-4.61,-1.5,2.88),vec2f(.162,4.85),.24,k);
    l += 2.29*card(p,r,vec3f(4.64,.472,2.864),vec2f(.371,6.331),-.489,k);
    l += .81*card(p,r,vec3f(2.84,-2.29,5.15),vec2f(1.462,2.07),-.561,k);
    l += 1.5*card(p,r,vec3f(-1.501,4.56,2.049),vec2f(.533,8.045),.161,k);
    l += 1.61*card(p,r,vec3f(2.282,3.61,1.816),vec2f(1.076,6.714),-.257,k);
    l += .36*card(p,r,vec3f(1.104,-5.421,1.336),vec2f(2.337,.055),-.219,k);
    l += 1.55*card(p,r,vec3f(0.,9.22,2.33),vec2f(22.,.306),.021,k);
    l += .82*card(p,r,vec3f(0.,10.82,.675),vec2f(27.,.211),.012,k);
    l += 1.99*card(p,r,vec3f(-.569,-1.877,7.102),vec2f(7.959,.163),.214,k);
    l += .87*card(p,r,vec3f(.301,-1.676,7.264),vec2f(8.12,.041),.218,k);
    l += .98*card(p,r,vec3f(-3.427,1.518,8.73),vec2f(5.44,1.716),.102,k);
    l += 1.41*card(p,r,vec3f(.346,2.01,-2.04),vec2f(7.44,.386),-.045,k);
    l += 1.2*card(p,r,vec3f(-.207,.187,-3.02),vec2f(6.6,.135),.087,k);
    l += .75*card(p,r,vec3f(3.787,.62,-1.182),vec2f(1.76,4.71),-.27,k);
    l += 1.6*card(p,r,vec3f(-3.01,.562,-1.156),vec2f(.133,3.28),.34,k);
    return l;
}

fn emblem(q: vec2f) -> f32 {
    let p = vec2f(q.x,abs(q.y));
    let a = vec2f(-.1455,.275);
    let b = vec2f(.325,0.);
    let ba = b-a;
    let side = length(p-a-ba*saturate(dot(p-a,ba)/dot(ba,ba)));
    let base = length(p-a*vec2f(1.,min(1.,p.y/a.y)));
    let inside = p.x>a.x && dot(p-a,vec2f(-ba.y,ba.x))<0.;
    return min(base,side)*select(1.,-1.,inside)-.093;
}

@fragment fn chrome(in: Surface) -> @location(0) vec4f {
    let p = in.world;
    let v = normalize(in.eye);
    let flow = textureSampleLevel(water,linearFilter,vec2f(p.x,-p.z)*.5+.5,0.);
    let n = normalize(in.normal+vec3f(flow.z*.46,0.,-flow.w*.46));
    let r = reflect(-v,n);
    let fresnel = pow(1.-saturate(dot(v,n)),3.5);
    let strength = studio(p,r,.054);
    let shine = min(1.35,1.27*strength/(strength+.55));
    let rim = .29*smoothstep(.27,.96,fresnel);
    let top = smoothstep(.21,.97,p.z);
    let key = .069+.075*top+.02*n.z+.009*sin(3.*n.x+n.z*.9);
    let silver = vec3f(.976,.992,1.)*(key+rim)+vec3f(1.,.998,.97)*shine;
    let back = exp(-sq((dot(r,normalize(vec3f(-.29,.31,.89)))-1.)/.16));
    let red = vec3f(.253+.074*top+.044*n.z+.069*back+.103*pulse(1.46,.179),0.,.013)
        + vec3f(.987,.434,.488)*shine*vec3f(min(1.,.25+strength*.31),smoothstep(.64,2.63,strength),smoothstep(.53,2.65,strength))
        + vec3f(.59,.129,.2)*fresnel + vec3f(.56,.66,.64)*smoothstep(.027,.52,fresnel)*shine;

    let h = (p.z+.9375)/1.88478;
    let x = p.x/1.453;
    let meniscus = .032*sin(x*7.27-7.77*s.time)+.105*x*sin(11.*s.time-.13)-.143*x*x;
    let film = h+.058+.061*(noise(vec2f(p.x*3.6,p.y*4.+s.time*.651))-.5)+meniscus+flow.x*.031;
    let d = film-(-.057+1.189*gate(.055,1.554)+.67*gate(1.487,1.825));
    var col = mix(red,silver,smoothstep(-.004,.004,d));
    col += vec3f(.62,.001,.021)*exp(-sq((d+.005)/.017)) + vec3f(.5,.37,.36)*exp(-sq(d/.005));
    col += vec3f(.56,.13,.155)*back*pulse(1.44,.173);

    let pose = titlePose();
    if pose>0. {
        let distance = length(vec2f(p.x,p.z+.21))/.725;
        let ruby = exp(-sq((distance-.702)/.18));
        let cap = exp(-sq(length(vec2f(p.x*1.4,p.z-.52))/.16));
        let shine = exp(-sq((p.z-.243+.95*p.x*p.x)/.087))*exp(-sq(p.x/.465));
        let glow = vec3f(1.,.039,.171)*ruby*.41 + vec3f(1.,.177,.24)*(cap*.62+shine*.58);
        // Drain the ruby coating along the same meniscus that fills it.
        let liquid = smoothstep(-.035,.035,1.35*pose-.1-film);
        col = mix(col,red*(.41+.42*distance)+glow,liquid);
    }

    let shrink = gate(1.587,2.061)*(1.-pose);
    let scale = max(.0001,(1.-.142*pulse(.139,.093)*(1.-pose))*(1.-shrink)*1.107);
    let spin = mix(.046*sin(s.time*3.54)+(.046*sin(s.idle*.81)+.13*s.pointer.x)*(1.-gate(.15,2.3)),.085*s.pointer.x,pose);
    let turn = .42*(settle(8.94,9.535)-1.)*pose;
    let q = (rotate(turn)*in.local-vec2f(.607*sin(spin),.225+.18*shrink))/scale;
    let edge = emblem(q);
    let width = max(.002,fwidth(edge)*.58);
    if shrink<.995 {
        let bevel = .44+.54*pow(.5+.5*cos(4.*atan2(q.y,q.x)-.9+s.pointer.x),2.);
        col *= .12+.88*smoothstep(.038,.077,edge);
        let border = mix(.025,.004,pose);
        col = mix(col,vec3f(bevel),1.-smoothstep(border-width,border+width,edge));
        col = mix(col,vec3f(.064,.078,.099),1.-smoothstep(border*.55-width,border*.55+width,edge));
        col = mix(col,vec3f(1.035,1.031,1.019),1.-smoothstep(-width,width,edge));
    }
    if pose>0. {
        let opacity = mix(1.,settle(8.93,9.73),pose);
        return vec4f(col*opacity,opacity);
    }
    return vec4f(col,1.);
}
