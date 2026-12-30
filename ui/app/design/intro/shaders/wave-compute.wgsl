@group(0) @binding(5) var nextWater: texture_storage_2d<rgba16float, write>;
@compute @workgroup_size(8,8)
fn ripple(@builtin(global_invocation_id) id: vec3u) {
    textureStore(nextWater,vec2i(id.xy),stepWave(vec2i(id.xy)));
}
