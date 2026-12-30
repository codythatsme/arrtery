import source from './shaders/scene.wgsl?webgpu'
import { compose, frameBytes, gridSize, layers, type Renderer, type Textures } from './stage'

const format = 'rgba16float'
const imageUsage = () => GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT
const clear = { r: 0, g: 0, b: 0, a: 0 }

export async function webgpu(
  canvas: HTMLCanvasElement,
  images: Textures,
  lost: () => void,
): Promise<Renderer | undefined> {
  if (!navigator.gpu) return
  const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })
  if (!adapter) return
  const device = await adapter.requestDevice()
  const software = adapter.info.isFallbackAdapter
  const samples = software ? 1 : 4
  const windowFormat = navigator.gpu.getPreferredCanvasFormat()
  device.pushErrorScope('validation')
  try {
    const module = device.createShaderModule({ code: source, label: 'Silver Pulse' })
    const uniforms = device.createBuffer({
      size: frameBytes,
      usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST,
    })
    const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear' })
    const visible = GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT
    const scene = device.createBindGroupLayout({
      entries: [
        { binding: 0, visibility: visible, buffer: {} },
        { binding: 1, visibility: visible, sampler: {} },
        { binding: 2, visibility: visible, texture: {} },
        { binding: 3, visibility: visible, texture: {} },
        { binding: 4, visibility: visible, texture: {} },
      ],
    })
    const layout = device.createPipelineLayout({ bindGroupLayouts: [scene] })
    const pipelines = new Map<string, GPURenderPipeline>()
    const indices = new Map<string, GPUBuffer>()
    const prepare = Object.entries(layers).map(async ([id, layer]) => {
      if (layer.indices) {
        const buffer = device.createBuffer({
          size: layer.indices.byteLength,
          usage: GPUBufferUsage.INDEX,
          mappedAtCreation: true,
        })
        new Uint16Array(buffer.getMappedRange()).set(layer.indices)
        buffer.unmap()
        indices.set(id, buffer)
      }
      const blend: GPUBlendComponent = {
        srcFactor: 'one',
        dstFactor: layer.additive ? 'one' : 'one-minus-src-alpha',
      }
      const pipeline = await device.createRenderPipelineAsync({
        label: id,
        layout,
        vertex: { module, entryPoint: layer.vertex },
        fragment: {
          module,
          entryPoint: layer.fragment,
          targets: [{ format, blend: { color: blend, alpha: blend } }],
        },
        depthStencil: {
          format: 'depth24plus',
          depthWriteEnabled: !layer.additive,
          depthCompare: layer.additive ? 'always' : 'less',
        },
        primitive: { topology: layer.indices ? 'triangle-list' : 'triangle-strip' },
        multisample: { count: samples },
      })
      pipelines.set(id, pipeline)
    })
    function flat(entryPoint: string, target: GPUTextureFormat) {
      return device.createRenderPipelineAsync({
        layout: 'auto',
        vertex: { module, entryPoint: 'screen' },
        fragment: { module, entryPoint, targets: [{ format: target }] },
      })
    }
    const [compute, down, printing, lens, pour] = await Promise.all([
      device.createComputePipelineAsync({ layout: 'auto', compute: { module, entryPoint: 'ripple' } }),
      flat('downsample', format),
      flat('downsample', 'rgba8unorm'),
      flat('lens', windowFormat),
      flat('pour', windowFormat),
      ...prepare,
    ])

    // Cache each read/write view pair. A frame only records the draws,
    // even with several levels of bloom and a high-density display.
    function pyramid(texture: GPUTexture, pipeline: GPURenderPipeline) {
      const views = Array.from({ length: texture.mipLevelCount }, (_, baseMipLevel) =>
        texture.createView({ baseMipLevel, mipLevelCount: 1 }),
      )
      const groups = views.slice(0, -1).map((resource) =>
        device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [
            { binding: 1, resource: sampler },
            { binding: 2, resource },
          ],
        }),
      )
      return {
        top: views[0]!,
        generate(encoder: GPUCommandEncoder) {
          groups.forEach((group, i) => {
            const pass = encoder.beginRenderPass({
              colorAttachments: [
                {
                  view: views[i + 1]!,
                  loadOp: 'clear',
                  clearValue: clear,
                  storeOp: 'store',
                },
              ],
            })
            pass.setPipeline(pipeline)
            pass.setBindGroup(0, group)
            pass.draw(3)
            pass.end()
          })
        },
      }
    }
    function upload(image: HTMLImageElement | HTMLCanvasElement, mipLevelCount: number) {
      const size = { width: image.width, height: image.height }
      const texture = device.createTexture({
        size,
        format: 'rgba8unorm',
        mipLevelCount,
        usage: imageUsage() | GPUTextureUsage.COPY_DST,
      })
      device.queue.copyExternalImageToTexture({ source: image }, { texture }, size)
      if (mipLevelCount > 1) {
        const encoder = device.createCommandEncoder()
        pyramid(texture, printing).generate(encoder)
        device.queue.submit([encoder.finish()])
      }
      return texture.createView()
    }
    const prints = upload(images.posters, 8)
    const marks = upload(images.marks, 1)
    const water = [0, 1].map(() =>
      device
        .createTexture({
          size: [gridSize, gridSize],
          format,
          usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING,
        })
        .createView(),
    )
    const simulation = water.map((resource, i) =>
      device.createBindGroup({
        layout: compute.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: uniforms } },
          { binding: 3, resource },
          { binding: 5, resource: water[1 - i]! },
        ],
      }),
    )
    const lights = water.map((resource) =>
      device.createBindGroup({
        layout: scene,
        entries: [
          { binding: 0, resource: { buffer: uniforms } },
          { binding: 1, resource: sampler },
          { binding: 2, resource: prints },
          { binding: 3, resource },
          { binding: 4, resource: marks },
        ],
      }),
    )

    function targets(width: number, height: number) {
      const size = { width, height }
      const result = device.createTexture({
        size,
        format,
        usage: imageUsage(),
        mipLevelCount: Math.min(7, 1 + Math.floor(Math.log2(Math.max(width, height)))),
      })
      const mip = pyramid(result, down)
      const color =
        samples > 1
          ? device.createTexture({
              size,
              format,
              sampleCount: samples,
              usage: GPUTextureUsage.RENDER_ATTACHMENT,
            })
          : undefined
      const depth = device.createTexture({
        size,
        format: 'depth24plus',
        sampleCount: samples,
        usage: GPUTextureUsage.RENDER_ATTACHMENT,
      })
      const finish = device.createBindGroup({
        layout: lens.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: uniforms } },
          { binding: 1, resource: sampler },
          { binding: 2, resource: result.createView() },
        ],
      })
      const pass: GPURenderPassDescriptor = {
        colorAttachments: [
          {
            view: color?.createView() ?? mip.top,
            resolveTarget: color ? mip.top : undefined,
            loadOp: 'clear',
            clearValue: clear,
            storeOp: color ? 'discard' : 'store',
          },
        ],
        depthStencilAttachment: {
          view: depth.createView(),
          depthLoadOp: 'clear',
          depthClearValue: 1,
          depthStoreOp: 'discard',
        },
      }
      return {
        width,
        height,
        pass,
        mip,
        finish,
        dispose() {
          result.destroy()
          color?.destroy()
          depth.destroy()
        },
      }
    }

    const error = await device.popErrorScope()
    if (error) throw new Error(error.message)
    const context = canvas.getContext('webgpu')
    if (!context) throw new Error('WebGPU surface unavailable')
    context.configure({ device, format: windowFormat, alphaMode: 'premultiplied' })
    device.lost.then((info) => {
      if (info.reason !== 'destroyed') lost()
    })
    device.onuncapturederror = (event) => {
      console.error(event.error.message)
      lost()
    }
    canvas.dataset.renderer = 'webgpu'
    const present = (encoder: GPUCommandEncoder, pipeline: GPURenderPipeline, images: GPUBindGroup) => {
      const post = encoder.beginRenderPass({
        colorAttachments: [
          {
            view: context.getCurrentTexture().createView(),
            loadOp: 'clear',
            clearValue: clear,
            storeOp: 'store',
          },
        ],
      })
      post.setPipeline(pipeline)
      post.setBindGroup(0, images)
      post.draw(3)
      post.end()
      device.queue.submit([encoder.finish()])
    }
    let view: ReturnType<typeof targets> | undefined
    let front = 0
    return {
      software,
      melt(lettering) {
        const images = device.createBindGroup({
          layout: pour.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: uniforms } },
            { binding: 1, resource: sampler },
            { binding: 2, resource: view!.mip.top },
            { binding: 4, resource: upload(lettering, 1) },
          ],
        })
        return (frame) => {
          device.queue.writeBuffer(uniforms, 0, frame.buffer as ArrayBuffer)
          present(device.createCommandEncoder(), pour, images)
        }
      },
      draw(frame, steps) {
        const t = frame[2]!
        if (!view || view.width !== canvas.width || view.height !== canvas.height) {
          view?.dispose()
          view = targets(canvas.width, canvas.height)
        }
        device.queue.writeBuffer(uniforms, 0, frame.buffer as ArrayBuffer)
        const encoder = device.createCommandEncoder()
        if (steps > 0) {
          const pass = encoder.beginComputePass()
          pass.setPipeline(compute)
          for (let i = 0; i < steps; i++) {
            pass.setBindGroup(0, simulation[front]!)
            pass.dispatchWorkgroups(gridSize / 8, gridSize / 8)
            front = 1 - front
          }
          pass.end()
        }
        const pass = encoder.beginRenderPass(view.pass)
        pass.setBindGroup(0, lights[front]!)
        compose(frame, (id) => {
          const { indices: order, instances, vertices } = layers[id]!
          pass.setPipeline(pipelines.get(id)!)
          if (order) {
            pass.setIndexBuffer(indices.get(id)!, 'uint16')
            pass.drawIndexed(order.length, instances)
          } else pass.draw(vertices!, instances)
        })
        pass.end()
        if (t <= 8.3) view.mip.generate(encoder)
        present(encoder, lens, view.finish)
      },
      dispose() {
        device.onuncapturederror = null
        context.unconfigure()
        device.destroy()
      },
    }
  } catch (error) {
    device.destroy()
    throw error
  }
}
