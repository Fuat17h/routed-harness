# Sandbox for running Pi. No host credentials are mounted; keys come in only via --env-file.
FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates jq less \
    && rm -rf /var/lib/apt/lists/*
# Pin the Pi version once you know it: npm view @earendil-works/pi-coding-agent version
ARG PI_VERSION=latest
RUN npm install -g @earendil-works/pi-coding-agent@${PI_VERSION}
RUN useradd -m dev
USER dev
WORKDIR /home/dev/work
CMD ["bash"]
