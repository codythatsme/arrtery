import stages from './shaders/scene.wgsl?webgl'
import { compose, frameBytes, gridSize, layers, type Renderer, type Textures } from './stage'

// Without an adapter, run the same shaders as WebGL 2 programs. Instead
// of dispatching the water kernel, draw its grid into a second texture.
export function webgl(canvas: HTMLCanvasElement, images: Textures, lost: () => void): Renderer | undefined {
  const context = canvas.getContext('webgl2', { antialias: false, depth: false })
  if (!context) return
  const gl = context
  const extension = gl.getExtension('WEBGL_debug_renderer_info')
  const software =
    !!extension && /swiftshader|llvmpipe|software/i.test(gl.getParameter(extension.UNMASKED_RENDERER_WEBGL))
  const hdr = !!gl.getExtension('EXT_color_buffer_float')
  const format = hdr ? gl.RGBA16F : gl.RGBA8
  const cleanup: (() => void)[] = []
  const dispose = () => cleanup.splice(0).forEach((release) => release())
  const shaders = new Map<string, WebGLShader>()
  function shader(entry: string, type: number) {
    const cached = shaders.get(entry)
    if (cached) return cached
    const obj = gl.createShader(type)!
    cleanup.push(() => gl.deleteShader(obj))
    gl.shaderSource(obj, stages[entry]!.code)
    gl.compileShader(obj)
    shaders.set(entry, obj)
    return obj
  }
  const programs = new Map<string, WebGLProgram>()
  const indices = new Map<string, WebGLBuffer>()
  function link(id: string, vert: string, frag: string) {
    const program = gl.createProgram()!
    cleanup.push(() => gl.deleteProgram(program))
    gl.attachShader(program, shader(vert, gl.VERTEX_SHADER))
    gl.attachShader(program, shader(frag, gl.FRAGMENT_SHADER))
    gl.linkProgram(program)
    programs.set(id, program)
  }
  function sampler(mips: boolean) {
    const texture = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return texture
  }
  function upload(source: HTMLImageElement | HTMLCanvasElement, mips: boolean) {
    const texture = sampler(mips)
    cleanup.push(() => gl.deleteTexture(texture))
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
    if (mips) gl.generateMipmap(gl.TEXTURE_2D)
    return texture
  }
  function target(width: number, height: number, depth: boolean) {
    const texture = sampler(depth)
    const fbo = gl.createFramebuffer()!
    const buffer = depth ? gl.createRenderbuffer()! : null
    gl.texStorage2D(
      gl.TEXTURE_2D,
      depth ? Math.min(7, 1 + Math.floor(Math.log2(Math.max(width, height)))) : 1,
      format,
      width,
      height,
    )
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
    if (buffer) {
      gl.bindRenderbuffer(gl.RENDERBUFFER, buffer)
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height)
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, buffer)
    }
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw new Error('Cannot draw the scene')
    return {
      width,
      height,
      fbo,
      texture,
      dispose() {
        gl.deleteFramebuffer(fbo)
        gl.deleteTexture(texture)
        gl.deleteRenderbuffer(buffer)
      },
    }
  }
  function bind(unit: number, texture: WebGLTexture) {
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, texture)
  }
  try {
    for (const [id, layer] of Object.entries(layers)) {
      link(id, layer.vertex, layer.fragment)
      if (layer.indices) {
        const buffer = gl.createBuffer()!
        cleanup.push(() => gl.deleteBuffer(buffer))
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffer)
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, layer.indices, gl.STATIC_DRAW)
        indices.set(id, buffer)
      }
    }
    link('wave', 'screen', 'wave')
    link('lens', 'glWindow', 'lens')
    link('pour', 'glWindow', 'pour')
    for (const [id, program] of programs) {
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        const errors = gl
          .getAttachedShaders(program)
          ?.map((item) => gl.getShaderInfoLog(item))
          .join(' ')
        throw new Error(id + ' ' + gl.getProgramInfoLog(program) + ' ' + errors)
      }
      gl.useProgram(program)
      const layer = layers[id]
      for (const stage of layer ? [layer.vertex, layer.fragment] : [id]) {
        for (const [name, binding] of stages[stage]!.images)
          gl.uniform1i(gl.getUniformLocation(program, name), binding)
      }
    }
    const uniforms = gl.createBuffer()!
    cleanup.push(() => gl.deleteBuffer(uniforms))
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, uniforms)
    gl.bufferData(gl.UNIFORM_BUFFER, frameBytes, gl.DYNAMIC_DRAW)
    const prints = upload(images.posters, true)
    const marks = upload(images.marks, false)
    const water = [target(gridSize, gridSize, false), target(gridSize, gridSize, false)]
    cleanup.push(...water.map((cell) => cell.dispose))
    let front = 0
    let view: ReturnType<typeof target> | undefined
    canvas.addEventListener('webglcontextlost', lost)
    cleanup.push(
      () => canvas.removeEventListener('webglcontextlost', lost),
      () => view?.dispose(),
    )
    canvas.dataset.renderer = 'webgl2'
    return {
      software,
      dispose,
      melt(lettering) {
        const ink = upload(lettering, false)
        bind(2, view!.texture)
        bind(4, ink)
        gl.useProgram(programs.get('pour')!)
        return (frame) => {
          gl.bufferSubData(gl.UNIFORM_BUFFER, 0, frame)
          gl.drawArrays(gl.TRIANGLES, 0, 3)
        }
      },
      draw(frame, steps) {
        const t = frame[2]!
        if (!view || view.width !== canvas.width || view.height !== canvas.height) {
          view?.dispose()
          view = target(canvas.width, canvas.height, true)
        }
        gl.bufferSubData(gl.UNIFORM_BUFFER, 0, frame)
        gl.disable(gl.BLEND)
        gl.disable(gl.DEPTH_TEST)
        if (hdr && steps) {
          gl.viewport(0, 0, gridSize, gridSize)
          gl.useProgram(programs.get('wave')!)
          for (let i = 0; i < steps; i++) {
            bind(3, water[front]!.texture)
            front = 1 - front
            gl.bindFramebuffer(gl.FRAMEBUFFER, water[front]!.fbo)
            gl.drawArrays(gl.TRIANGLES, 0, 3)
          }
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, view.fbo)
        gl.viewport(0, 0, canvas.width, canvas.height)
        gl.depthMask(true)
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
        gl.enable(gl.BLEND)
        gl.enable(gl.DEPTH_TEST)
        bind(2, prints)
        bind(3, water[front]!.texture)
        bind(4, marks)
        compose(frame, (id) => {
          const layer = layers[id]!
          gl.useProgram(programs.get(id)!)
          gl.blendFunc(gl.ONE, layer.additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA)
          gl.depthFunc(layer.additive ? gl.ALWAYS : gl.LESS)
          gl.depthMask(!layer.additive)
          if (layer.indices) {
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indices.get(id)!)
            gl.drawElementsInstanced(
              gl.TRIANGLES,
              layer.indices.length,
              gl.UNSIGNED_SHORT,
              0,
              layer.instances,
            )
          } else gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, layer.vertices!, layer.instances)
        })
        gl.disable(gl.DEPTH_TEST)
        gl.disable(gl.BLEND)
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
        bind(2, view.texture)
        if (t <= 8.3) gl.generateMipmap(gl.TEXTURE_2D)
        gl.useProgram(programs.get('lens')!)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
      },
    }
  } catch (error) {
    dispose()
    throw error
  }
}
