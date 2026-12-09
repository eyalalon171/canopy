# The Linux machine `pnpm ci:report` runs `pnpm check` in (T4-8), in place of CI's Ubuntu job on the maintainer's PRs:
# Ubuntu 24.04, what GitHub's `ubuntu-latest` runs, with only what a run needs. Each run is a new container from it.
# Built and cached by the script; NODE_MAJOR comes from the commit's .nvmrc.
FROM ubuntu:24.04

ARG NODE_MAJOR
ENV DEBIAN_FRONTEND=noninteractive

# git for the checkout; a compiler and Python for node-gyp; nc (OpenBSD's) for the hook forwarder (CONTRIBUTING);
# xvfb and the libraries Electron loads, for the end-to-end tests (`--linux-e2e`).
RUN apt-get update && apt-get install -y --no-install-recommends \
      ca-certificates curl xz-utils git build-essential python3 netcat-openbsd \
      xvfb xauth libnss3 libnspr4 libatk1.0-0t64 libatk-bridge2.0-0t64 libcups2t64 libdrm2 libxkbcommon0 \
      libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libgbm1 libpango-1.0-0 libcairo2 libasound2t64 \
      libgtk-3-0t64 libxss1 libxshmfence1 libx11-xcb1 libdbus-1-3 \
    && rm -rf /var/lib/apt/lists/*

# Node from nodejs.org, checked against its SHASUMS256.txt.
RUN test -n "$NODE_MAJOR" \
    && arch="$(dpkg --print-architecture | sed 's/amd64/x64/')" \
    && base="https://nodejs.org/dist/latest-v${NODE_MAJOR}.x" \
    && cd /tmp \
    && curl -fsSLO "$base/SHASUMS256.txt" \
    && file="$(grep -o "node-v[0-9.]*-linux-${arch}\.tar\.xz" SHASUMS256.txt | head -n 1)" \
    && curl -fsSLO "$base/$file" \
    && grep " $file\$" SHASUMS256.txt | sha256sum -c - \
    && tar -xJf "$file" -C /usr/local --strip-components=1 \
    && rm "$file" SHASUMS256.txt \
    && corepack enable

# Chromium won't run as root with its sandbox on, and a runner doesn't either.
RUN useradd --create-home ci
USER ci
# The script mounts a volume here, kept between runs as CI's cache keeps them: pnpm's store (named by the script's
# `--store-dir`; pnpm 11 ignores `npm_config_store_dir`) and metadata, corepack's pnpm, Electron's download and
# node-gyp's headers.
RUN mkdir -p /home/ci/.cache
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
WORKDIR /home/ci
