declare module '*.wgsl?webgpu' {
  const source: string
  export default source
}
declare module '*.wgsl?webgl' {
  const stages: Record<string, { code: string; images: [string, number][] }>
  export default stages
}
