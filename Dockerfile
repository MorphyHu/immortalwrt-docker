# rootfs/<arch>/rootfs.tar.gz 由 scripts/build-rootfs.sh 生成
FROM scratch
ARG TARGETARCH
ADD rootfs/${TARGETARCH}/rootfs.tar.gz /

LABEL org.opencontainers.image.title="ImmortalWrt" \
      org.opencontainers.image.source="https://github.com/immortalwrt/immortalwrt"

# procd 收到 SIGTERM 会走 reboot 流程，SIGUSR1 才是关机
STOPSIGNAL SIGUSR1
ENTRYPOINT ["/sbin/docker-init"]
