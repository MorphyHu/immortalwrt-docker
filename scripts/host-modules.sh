#!/bin/sh
# 在宿主机上运行（需要 root）：加载 PassWall / HomeProxy 透明代理和 EasyTier 需要的内核模块，并设为开机自动加载。
# 容器用的是宿主机内核，这些模块只能在宿主机上加载，镜像里做不到。
# 用法：sudo sh host-modules.sh

MODULES="tun nft_tproxy nf_tproxy_ipv4 nf_tproxy_ipv6 nft_socket nf_socket_ipv4 nf_socket_ipv6 xt_TPROXY xt_socket
nf_tables nft_chain_nat nft_nat nft_masq nft_redir nft_ct nft_fib nft_fib_inet nft_fib_ipv4 nft_fib_ipv6 nft_reject_inet"

[ "$(id -u)" = 0 ] || { echo "请用 root 运行：sudo sh $0" >&2; exit 1; }

conf=/etc/modules-load.d/immortalwrt.conf
: >"$conf"
for m in $MODULES; do
	# 内核里没有的模块 modprobe 会失败，不写进开机列表
	if modprobe "$m" 2>/dev/null; then
		echo "$m" >>"$conf"
	else
		echo "跳过 $m（内核里没有这个模块）"
	fi
done
echo "已加载，开机自动加载列表: $conf"
