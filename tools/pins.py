"""What `./dev setup` downloads, by exact version and checksum. CI's cache key is a hash of this file.

Rust and Rune are pinned where Cargo reads them: ui/rust-toolchain.toml and ui/Cargo.toml.
"""

BLOOD = "0.0.19"
BLOOD_SHA256 = {
    "macos-arm64": "7cbb55dae59d7224e2d1fb1c6a204a4d360105c258f7a8a0e463637ced922128",
    "linux-x86_64": "1ed9c1a22f26a5de04901a0cd2ac4e5dc86fc74dc1151231d30cc01f88a1b9c8",
    "linux-arm64": "248d179c4d42c238a05ab8508b5de2c9ee32782290532274e8056393e46d1e90",
}
BLOOD_INSTALLER_SHA256 = "2e2c0e901fda87443130bc45e69678974c581a466e645b441b3dc0d0dfe44ab8"

# What Debian and Ubuntu call the libraries we do not fetch: the compiler and libcurl for the server, a window and a
# picture for the app's own tests, and what the headless browser is linked with. CI installs this very list.
# Before Debian 13 and Ubuntu 24.04 the names had no "t64" at the end.
APT = """clang libcurl4-openssl-dev libxkbcommon-dev libwayland-dev mesa-vulkan-drivers libvulkan1 libnss3 libatk1.0-0t64
    libatk-bridge2.0-0t64 libdrm2 libgbm1 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libasound2t64""".split()

# Only the browser that takes the screenshots.
CHROME = "159.0.8154.112"
CHROME_SHA256 = {
    "macos-arm64": "8f64b835cbc04ab0a6f6cf014fcf5b1acd97bc386045e96d5e3d8fddc9714a54",
    "linux-x86_64": "698e182d4e1144476a76e1453057a7cd8b4a5532270ff8813942df620b02a802",
    "linux-arm64": "c9133d3f2ab193c266b6b5611e65d30813c8168896e15d00440df4030757bd00",
}

# The tool that writes the glue between wasm and JavaScript. It has to be the very version ui/Cargo.lock names.
# To move: change Cargo.lock, then take the new checksums from the release page and check them.
BINDGEN = "0.2.129"
BINDGEN_SHA256 = {
    "macos-arm64": "81d4a23d56b3c3eb8187658329116d50e0b228a93b343825fb71f70179051cd1",
    "linux-x86_64": "82d12bb940e2d4e72e0d5605387fc1b8ca179044e012b620f0ce4e7440e8320e",
    "linux-arm64": "2ed4351c35dd9440308bbb02767d47ea278efe851a52465300f3c94f5b6c2a87",
}
