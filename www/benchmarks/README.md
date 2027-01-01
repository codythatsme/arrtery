# Measuring an idle media server

This experiment measures the cost of keeping empty media managers running on one machine. It says nothing about feature parity, download speeds or the memory needed for a populated library. Startup, playback and the media server itself are outside the sample.

## Reproduce the run

Use Linux x86-64 with cgroup v2, rootless Podman, Node 22.18+, curl and nsenter. The collector uses only Node's built-in modules. The first run pulls seven images by digest. Each round starts eight containers without network access, host folders, published ports or health checks. Each gets its own cgroup and a fresh configuration. Expect about 18 minutes for five rounds once the images are local.

To reproduce the build, check out commit `e41b397b05200a01ad993d6dbee370cb4450944e`. The build requires Python 3.11+, Node.js 22.18+ and Clang 16+. Run these commands from the repository root.

```sh
./dev setup
./dev build
podman build --build-context docker="$PWD/docker" -t localhost/arrtery-www-bench:c143ccc \
  -f docker/Dockerfile out/arrtery-0.1.0-linux-x86_64
```

From the directory containing this file, run

```sh
node measure.ts > readings.json
```

The manifest in `images.json` records the source commit and the image references. For a new experiment, update it to match what you actually run. The arrtery tag is local. Rebuilding can change its digest because the base image, Debian packages and build time can change. The published sample in `results.json` includes the image IDs, host details and readings for all five runs. Each pair is `[anonymous bytes, cumulative CPU microseconds]`.

## How to read the data

1. After 75 seconds, visit the root of each web interface once on its own loopback network. Require a final HTTP 200, following redirects. Allow 60 more seconds for the applications to settle.
2. At 0, 5, 10, …, 60 seconds, read `anon` from the container’s `memory.stat` and `usage_usec` from `cpu.stat`. Verify the original process is still running and the interface still answers. Remove each test container and its anonymous volumes.
3. For a group, sum anonymous memory across its members at each time point. Take the median of those 13 totals. For CPU, sum each member’s last reading minus its first. For an individual app, follow the same procedure with one member.
4. Take the median of the five per-run values for each metric. Divide bytes by 1,048,576 for MiB and microseconds by 1,000 for milliseconds. Round only for display.

The core group includes Sonarr, Radarr, Prowlarr and Bazarr. The six-app examples add Pulsarr and either Seerr or Overseerr. No result counts both request managers together. The totals can differ from the sum of the individual medians.

The memory counter excludes file cache and kernel memory. CPU includes background work and any offline retries by the images. Local setup pages may do different work. Containers run side by side, without providers, users, downloads or library content. A different host, image, configuration or workload can give different results.
