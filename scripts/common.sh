# shellcheck shell=bash
# 公共变量与函数，由 build-packages.sh / build-rootfs.sh 引用。

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
# shellcheck source=../config/version.env
. "$ROOT/config/version.env"
VERSION=${VERSION:-$IMMORTALWRT_VERSION}
WORK=${WORK:-$ROOT/.work}
DL=$WORK/dl
LOGS=$WORK/logs
mkdir -p "$DL" "$LOGS"

# 在 GitHub Actions 里输出为错误注解，本地运行就是普通的一行
error() { echo "::error title=$1::$2" >&2; }
die() { error "$1" "$2"; exit 1; }

# Docker 架构 -> ImmortalWrt target
set_target() {
	ARCH=$1
	case $ARCH in
	amd64) TARGET=x86/64 ;;
	arm64) TARGET=armsr/armv8 ;;
	*) die "Unknown arch" "不支持的架构: $ARCH（可选 amd64 / arm64）" ;;
	esac
	BASE_URL=https://downloads.immortalwrt.org/releases/$VERSION/targets/$TARGET
}

# 读取配置文件：去掉注释和空行
config_lines() { sed -e 's/#.*//' -e 's/[[:space:]]*$//' -e '/^$/d' "$1"; }

# version_at_least <x>：VERSION >= x，按版本号比较（24.10.7 >= 24.10）
version_at_least() { [ "$(printf '%s\n' "$1" "$VERSION" | sort -V | head -n1)" = "$1" ]; }

# pkg_lines <文件>：读包列表。第二列是可选的版本条件 >=x 或 <x，不满足的行跳过
pkg_lines() {
	local p cond
	while read -r p cond; do
		case $cond in
		'') ;;
		'>='*) version_at_least "${cond#>=}" || continue ;;
		'<'*) ! version_at_least "${cond#<}" || continue ;;
		*) die "Bad package line" "$1: 包 $p 的版本条件 '$cond' 无法识别（只支持 >=x / <x）" ;;
		esac
		echo "$p"
	done < <(config_lines "$1")
}

# fetch <文件名前缀>：按 sha256sums 下载并校验 SDK / ImageBuilder，打印本地路径
fetch() {
	local sums name sha file
	sums=$(curl -fsSL "$BASE_URL/sha256sums") ||
		die "Download failed" "无法获取 $BASE_URL/sha256sums，请确认版本 $VERSION 存在"
	# 24.10 起是 .tar.zst，23.05 及更早是 .tar.xz
	read -r sha name < <(grep -E " \*?$1-[^ ]*\.tar\.(zst|xz)$" <<<"$sums" | head -n1) || true
	name=${name#\*}
	[ -n "$name" ] || die "Download failed" "$BASE_URL 下没有 $1*.tar.zst / .tar.xz"
	file=$DL/$name
	if ! echo "$sha  $file" | sha256sum -c --status 2>/dev/null; then
		echo ">>> 下载 $BASE_URL/$name" >&2
		curl -fL --retry 3 -o "$file" "$BASE_URL/$name" || die "Download failed" "下载 $name 失败"
		echo "$sha  $file" | sha256sum -c --status || die "Checksum mismatch" "$name 校验失败"
	fi
	echo "$file"
}

# extract <tar.zst|tar.xz> <目录>（tar 按文件内容自动识别压缩格式）
extract() {
	rm -rf "$2" && mkdir -p "$2"
	tar -xf "$1" -C "$2" --strip-components=1
}

# 包文件名：ipk 是 <名字>_<版本>_<架构>.ipk（24.10 及以前），apk 是 <名字>-<版本>.apk（25.12 起）
# pkg_files <目录> <包名>：列出这个包的文件
pkg_files() { ls "$1/$2"_*.ipk "$1/$2"-[0-9]*.apk 2>/dev/null || true; }
