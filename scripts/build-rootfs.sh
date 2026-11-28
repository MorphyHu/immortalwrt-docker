#!/usr/bin/env bash
# 用 ImmortalWrt ImageBuilder 生成 rootfs.tar.gz。
# 用法：scripts/build-rootfs.sh <amd64|arm64>（先运行 build-packages.sh）
# 输出：rootfs/<arch>/rootfs.tar.gz（Dockerfile 直接使用）
set -euo pipefail
. "$(dirname "$0")/common.sh"
set_target "${1:?用法: $0 <amd64|arm64>}"

IB=$WORK/ib-$ARCH
IPK=$WORK/ipk/$ARCH
LOG=$LOGS/imagebuilder-$ARCH.log
[ -f "$IPK/install.txt" ] || die "Missing packages" "没有 $IPK/install.txt，请先运行 build-packages.sh $ARCH"

tarball=$(fetch immortalwrt-imagebuilder)
extract "$tarball" "$IB"
cd "$IB"

# 只把要安装的第三方包放进 ImageBuilder 的本地仓库（SDK 顺带编出的依赖仍用官方源）；
# opkg 版本（24.10 及以前）本地包没有官方签名，关闭签名校验；apk 版本由 ImageBuilder 自己签名
while read -r p; do pkg_files "$IPK" "$p" | xargs -r cp -t packages/; done <"$IPK/install.txt"
[ ! -f repositories.conf ] || sed -i '/check_signature/d' repositories.conf
# Docker 只需要 rootfs.tar.gz；关掉需要 qemu-img / mkisofs 的虚拟机镜像和 ISO
for c in QCOW2_IMAGES VDI_IMAGES VMDK_IMAGES VHDX_IMAGES ISO_IMAGES; do
	sed -i "s/^CONFIG_$c=y/# CONFIG_$c is not set/" .config
done
grep -q '^CONFIG_TARGET_ROOTFS_TARGZ=y' .config || echo 'CONFIG_TARGET_ROOTFS_TARGZ=y' >>.config

# 本地包：apk 会在官方源和本地仓库里挑版本号最高的同名包（25.12 官方也有 luci-app-adguardhome），
# 所以 apk 版本固定用本地包的版本；ipk 版本没有这个问题。
# 用 名字~版本（前缀匹配）而不是 名字=版本：25.12 ImageBuilder 的 FormatPackages 处理 = 有 bug，
# 会把这个版本号带到后面所有不带版本的包上
local_pkgs=$(while read -r p; do
	f=$(pkg_files "$IPK" "$p" | head -n1)
	case $f in
	(*.apk) v=${f##*/}; v=${v#"$p"-}; echo "$p~${v%.apk}" ;;
	(*) echo "$p" ;;
	esac
done <"$IPK/install.txt")
base_pkgs=$(pkg_lines "$ROOT/config/packages.txt") || exit 1
packages=$(echo $base_pkgs $local_pkgs)
echo ">>> 安装包: $packages"
echo ">>> make image（日志: $LOG）"
if ! make image PROFILE=generic PACKAGES="$packages" FILES="$ROOT/files" ROOTFS_PARTSIZE=1024 >"$LOG" 2>&1; then
	# 把 opkg / apk 报错里跟具体包有关的行标出来
	{ grep -E "Unknown package|Cannot satisfy|cannot find dependency|Cannot install package|check_data_file_clashes|incompatible with the architectures|wants to install file|no such package|breaks: |conflicts: |unable to select packages" "$LOG" || true; } |
		sort -u | while read -r line; do error "ImageBuilder ($ARCH)" "$line"; done
	tail -n 80 "$LOG"
	die "ImageBuilder failed" "$ARCH make image 失败，见 $(basename "$LOG")"
fi

out=$ROOT/rootfs/$ARCH
mkdir -p "$out"
src=$(find bin/targets -name '*-rootfs.tar.gz' | head -n1)
[ -n "$src" ] || die "rootfs missing" "ImageBuilder 没有生成 rootfs.tar.gz"
cp "$src" "$out/rootfs.tar.gz"
echo ">>> 已生成 $out/rootfs.tar.gz ($(du -h "$out/rootfs.tar.gz" | cut -f1))"
