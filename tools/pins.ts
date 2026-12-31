export const BLOOD = '0.0.19'
export const BLOOD_SHA256 = {
  'macos-arm64': '7cbb55dae59d7224e2d1fb1c6a204a4d360105c258f7a8a0e463637ced922128',
  'linux-x86_64': '1ed9c1a22f26a5de04901a0cd2ac4e5dc86fc74dc1151231d30cc01f88a1b9c8',
  'linux-arm64': '248d179c4d42c238a05ab8508b5de2c9ee32782290532274e8056393e46d1e90',
}
export const BLOOD_INSTALLER_SHA256 = '2e2c0e901fda87443130bc45e69678974c581a466e645b441b3dc0d0dfe44ab8'

// What Debian and Ubuntu call the libraries we do not fetch: the compiler and libcurl for the server, a window and a
// picture for the app's own tests, and what the headless browser is linked with. CI installs this very list.
// Before Debian 13 and Ubuntu 24.04 the names had no "t64" at the end.
export const APT =
  `clang libcurl4-openssl-dev libxkbcommon-dev libwayland-dev mesa-vulkan-drivers curl openssl unzip xz-utils libvulkan1 libnss3 libatk1.0-0t64
    libatk-bridge2.0-0t64 libdrm2 libgbm1 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libasound2t64`.split(
    /\s+/,
  )

// Only the browser that takes the screenshots.
export const CHROME = '159.0.8154.112'
export const CHROME_SHA256 = {
  'macos-arm64': '8f64b835cbc04ab0a6f6cf014fcf5b1acd97bc386045e96d5e3d8fddc9714a54',
  'linux-x86_64': '698e182d4e1144476a76e1453057a7cd8b4a5532270ff8813942df620b02a802',
  'linux-arm64': 'c9133d3f2ab193c266b6b5611e65d30813c8168896e15d00440df4030757bd00',
}

export const NPM = '11.6.2'
export const NPM_SHA256 = '585f95094ee5cb2788ee11d90f2a518a7c9ef6e083fa141d0b63ca3383675a20'
