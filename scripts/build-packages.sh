#!/usr/bin/env bash
# 用 ImmortalWrt SDK 把第三方包编译成 ipk。
# 用法：scripts/build-packages.sh <amd64|arm64>
# 输出：.work/ipk/<arch>/*.ipk 和 .work/ipk/<arch>/install.txt（要装进镜像的包名）
set -euo pipefail
. "$(dirname "$0")/common.sh"
set_target "${1:?用法: $0 <amd64|arm64>}"

SDK=$WORK/sdk-$ARCH
OUT=$WORK/ipk/$ARCH

tarball=$(fetch immortalwrt-sdk)
extract "$tarball" "$SDK"
cd "$SDK"

echo ">>> 更新 feeds（日志: $LOGS/sdk-feeds-$ARCH.log）"
{ ./scripts/feeds update -a && ./scripts/feeds install -a; } >"$LOGS/sdk-feeds-$ARCH.log" 2>&1 ||
	die "Feeds failed" "SDK feeds 更新失败，见 sdk-feeds-$ARCH.log"

pkgs=()
mkdir -p package/custom
while read -r dir url branch list; do
	echo ">>> 克隆 $url ($branch)"
	git clone -q --depth 1 -b "$branch" "$url" "package/custom/$dir" ||
		die "Clone failed" "克隆 $url 分支 $branch 失败（包: $list）"
	IFS=, read -ra p <<<"$list"
	pkgs+=("${p[@]}")
done < <(config_lines "$ROOT/config/custom-feeds.txt")

for d in "$ROOT"/packages/*/; do
	[ -f "$d/Makefile" ] || continue
	cp -R "$d" package/custom/
	pkgs+=("$(basename "$d")")
done

# 官方 feed 里有同名包时（如 25.12 官方也有 luci-app-adguardhome）SDK 会编官方那个，先把它们卸掉
./scripts/feeds uninstall "${pkgs[@]}" >>"$LOGS/sdk-feeds-$ARCH.log" 2>&1 || true

{
	for p in "${pkgs[@]}"; do echo "CONFIG_PACKAGE_$p=m"; done
	echo "CONFIG_LUCI_LANG_zh_Hans=y"
} >>.config
make defconfig >"$LOGS/sdk-defconfig-$ARCH.log" 2>&1 ||
	die "defconfig failed" "SDK make defconfig 失败，见 sdk-defconfig-$ARCH.log"

failed=()
for p in "${pkgs[@]}"; do
	log=$LOGS/sdk-$ARCH-$p.log
	echo ">>> 编译 $p（日志: $log）"
	# 并行编译偶尔会遇到 jobserver 问题（如 lua 的 "write jobserver: Bad file descriptor"），失败后用 -j1 重试
	if ! make "package/$p/compile" -j"$(nproc)" V=s >"$log" 2>&1 &&
		! { echo "=== 并行编译失败，-j1 重试 ===" && make "package/$p/compile" -j1 V=s; } >>"$log" 2>&1; then
		error "Package build failed: $p" "$ARCH 编译 $p 失败，日志 $(basename "$log")，末尾如下"
		tail -n 60 "$log"
		failed+=("$p")
	fi
done
[ ${#failed[@]} -eq 0 ] || die "Package build failed" "$ARCH 编译失败的包: ${failed[*]}"

# package/ 下的包统一输出到 bin/packages/<pkgarch>/base/，正好就是这些第三方包
rm -rf "$OUT" && mkdir -p "$OUT"
cp bin/packages/*/base/*.[ia]pk "$OUT/"
{
	printf '%s\n' "${pkgs[@]}"
	# 中文语言包：文件名都是 luci-i18n-<名字>-zh-cn 后面接版本
	for f in "$OUT"/luci-i18n-*-zh-cn[-_]*.[ia]pk; do
		[ -e "$f" ] && basename "$f" | sed -E 's/^(luci-i18n-.*-zh-cn)[-_].*/\1/'
	done
} | sort -u >"$OUT/install.txt"

for p in "${pkgs[@]}"; do
	[ -n "$(pkg_files "$OUT" "$p")" ] || die "Package missing" "$p 编译成功但没有生成 ipk/apk"
done
echo ">>> 第三方包已生成："; cat "$OUT/install.txt"
