# ImmortalWrt Docker 镜像

基于 [ImmortalWrt](https://github.com/immortalwrt/immortalwrt) **v24.10.7** 的 Docker 镜像，
用官方 ImageBuilder 生成 rootfs，再用 `FROM scratch` 打包。一个 multi-arch tag 同时支持 x86_64 和 ARM64（含斐讯 N1）。

```bash
docker pull morphyhu/immortalwrt:24.10.7
```

| 标签 | 内容 |
|---|---|
| `24.10.7`、`latest` | multi-arch manifest（amd64 + arm64），自动拉取对应架构 |
| `24.10.7-amd64` | 只有 x86_64 |
| `24.10.7-arm64` | 只有 ARM64 |

| 平台 | Docker platform | ImmortalWrt target |
|---|---|---|
| x86_64 | linux/amd64 | x86/64 |
| ARM64 通用 | linux/arm64 | armsr/armv8 |
| 斐讯 N1（Amlogic S905D） | linux/arm64 | 复用 armsr/armv8，见 [N1 部署](#斐讯-n1-部署) |

> 版本说明：`v24.10.7` tag 和 `downloads.immortalwrt.org/releases/24.10.7` 都已确认存在，直接使用该版本。

## 集成的软件包

| 功能 | 包名 | 来源 |
|---|---|---|
| 主题（默认） | `luci-theme-7dollar` | 第三方：<https://github.com/itsmaiGe/luci-theme-7dollar>，分支 `main` |
| PassWall | `luci-app-passwall` + `luci-i18n-passwall-zh-cn` | 官方 luci feed |
| HomeProxy | `luci-app-homeproxy` + `luci-i18n-homeproxy-zh-cn` | 官方 luci feed |
| AdGuard Home | `adguardhome`（主程序） | 官方 packages feed |
|  | `luci-app-adguardhome` 1.0.0-3（界面） | 本仓库 [`packages/luci-app-adguardhome`](packages/luci-app-adguardhome)，从私有仓库 `git.morphyhu.com/morphyhu/luci-app-adguardhome` 复制而来 |
| EasyTier | `easytier` + `luci-app-easytier` + `luci-i18n-easytier-zh-cn` | 第三方：<https://github.com/EasyTier/luci-app-easytier>，分支 `main` |
| 设备网关 | `luci-app-device-gateway` | 第三方：<https://github.com/huladabang/luci-app-device-gateway>，分支 `main` |
| 中文 | `default-settings-chn`、`luci-i18n-base-zh-cn`、`luci-i18n-firewall-zh-cn`、`luci-i18n-package-manager-zh-cn` | 官方 |

以上都已按 24.10.7 的官方包索引核对过：`luci-app-adguardhome`、`luci-app-easytier`、`luci-theme-7dollar`、
`luci-app-device-gateway` 在官方 feed 里没有，走第三方构建。

> `luci-app-adguardhome` 的上游仓库需要登录才能访问，GitHub Actions 拉不到，所以直接放进了本仓库。
> 上游更新后重新复制 `Makefile` 和 `root/` 到 `packages/luci-app-adguardhome/` 即可。

## 项目结构

```
.
├── .github/workflows/build.yml   # GitHub Actions：两个架构分别构建，再合成 multi-arch manifest
├── Dockerfile                    # FROM scratch + rootfs.tar.gz
├── docker-compose.yml            # macvlan 旁路由示例
├── config/
│   ├── version.env               # ImmortalWrt 版本
│   ├── packages.txt              # 官方 feed 的包（ImageBuilder 安装）
│   └── custom-feeds.txt          # 第三方 git 仓库（SDK 编译）
├── packages/
│   └── luci-app-adguardhome/     # 本地包，SDK 编译
├── files/                        # 覆盖进 rootfs 的文件（ImageBuilder FILES=）
│   ├── etc/inittab               # 去掉串口登录
│   ├── etc/uci-defaults/zz-docker# 首次启动：网络/DHCP/sysctl/默认主题
│   └── sbin/docker-init          # 容器入口：记录环境变量，exec /sbin/init
└── scripts/
    ├── common.sh
    ├── build-packages.sh         # SDK 编译第三方包
    └── build-rootfs.sh           # ImageBuilder 生成 rootfs
```

构建流程（每个架构）：

1. `build-packages.sh`：下载 ImmortalWrt SDK（校验 sha256），`feeds update/install`，克隆 `custom-feeds.txt` 里的仓库和 `packages/` 下的包到 SDK 的 `package/custom/`，逐个 `make package/<包>/compile`，得到 ipk。
2. `build-rootfs.sh`：下载 ImageBuilder，把上一步的 ipk 放进它的本地仓库 `packages/`，`make image PACKAGES=... FILES=files/`，取出 `*-rootfs.tar.gz`。
3. `docker buildx build --platform linux/<arch>`，推送 `24.10.7-<arch>`。
4. 两个架构都成功后，`docker buildx imagetools create` 生成 `24.10.7` 和 `latest`。

## 快速开始

### 环境变量

只在**容器第一次启动**时生效（之后在 LuCI 里改的配置不会被覆盖）。

| 变量 | 默认值 | 说明 |
|---|---|---|
| `LAN_IP` | `192.168.11.11` | LAN 地址，要和 macvlan 里给容器分配的 IP 一致 |
| `LAN_NETMASK` | `255.255.255.0` | |
| `LAN_GATEWAY` | 空 | 旁路由模式填主路由 IP |
| `LAN_DNS` | 空 | 上游 DNS，多个用空格分隔 |
| `LAN_IFNAME` | `eth0` | 容器里的 LAN 网卡 |
| `LAN_DHCP` | `0` | `1` 表示在 LAN 上开 DHCP；默认关，避免和主路由冲突 |
| `WAN_IFNAME` | 空 | 填了（如 `eth1`）就在该网卡上建 DHCP 客户端 WAN |

### docker run（amd64 和 arm64 命令相同）

假设宿主机网卡是 `eth0`，局域网 `192.168.11.0/24`，主路由 `192.168.11.1`。ImmortalWrt 不能和主路由同一个 IP，下面用 `192.168.11.11`。

```bash
docker network create -d macvlan --subnet=192.168.11.0/24 --gateway=192.168.11.1 -o parent=eth0 openwrt-lan
```

```bash
docker run -d --name immortalwrt --restart unless-stopped --privileged --network openwrt-lan --ip 192.168.11.11 -e LAN_IP=192.168.11.11 -e LAN_GATEWAY=192.168.11.1 -e LAN_DNS="223.5.5.5 119.29.29.29" morphyhu/immortalwrt:24.10.7
```

浏览器打开 `http://192.168.11.11`，用户名 `root`，**默认没有密码**，登录后请立刻在「系统 → 管理权」里设置密码。

> 如果局域网里没有别的路由器、要让 ImmortalWrt 当主路由，用 `LAN_IP=192.168.11.1`、`LAN_DHCP=1`，并给 WAN 再接一个 macvlan 网络（`WAN_IFNAME=eth1`）。

### docker-compose

见 [docker-compose.yml](docker-compose.yml)：

```bash
docker compose up -d
```

### Docker 场景下做了哪些调整

都在 [files/etc/uci-defaults/zz-docker](files/etc/uci-defaults/zz-docker) 和 [files/sbin/docker-init](files/sbin/docker-init) 里：

- **网络**：去掉 `br-lan` 网桥（macvlan 网卡不能加入网桥），LAN 直接绑定 `eth0`，静态 IP；默认删除 WAN/WAN6。
- **DHCP / IPv6**：默认关闭 LAN 上的 DHCP、DHCPv6、RA、NDP，并禁用 `odhcpd`，不和局域网原有路由器抢着发地址。
- **时间**：禁用 `sysntpd`（`--privileged` 下 NTP 会改宿主机时钟）。
- **sysctl**：`--privileged` 下 `/proc/sys` 可写，`kernel.*`、`fs.*`、`vm.*` 这些是全局的，会改到宿主机。首次启动时只保留按网络命名空间隔离的 `net.ipv4.*`、`net.ipv6.*`、`net.netfilter.*`。
- **防火墙**：firewall4 / nftables 只作用在容器自己的网络命名空间，不影响宿主机的 Docker iptables 规则。关闭软件/硬件流量卸载：它依赖宿主机内核的 `nf_flow_table`，缺这个模块时 fw4 整个规则集加载失败，LuCI 会打不开。FullCone NAT 依赖 ImmortalWrt 自己的内核模块，宿主机内核没有时会自动关闭（日志里的 `nft_try_fullcone failed` 可以忽略）。
- **DNS 文件**：入口脚本卸载 Docker 挂进来的 `/etc/resolv.conf`、`/etc/hosts`、`/etc/hostname`，由 OpenWrt 自己管理。
- **inittab**：去掉串口登录（容器里没有终端）。
- **停止**：`STOPSIGNAL SIGUSR1`，让 procd 走正常关机流程。
- **内核模块**：容器用宿主机内核，镜像里带的 kmod 加载不上（日志里会有报错，可以忽略），需要的模块要在**宿主机**上加载，见下文。

### 宿主机需要的内核模块

PassWall / HomeProxy 透明代理和 EasyTier 依赖这些模块（内核里已内置的会加载失败，可以忽略）：

```bash
for m in tun nf_tables nft_chain_nat nft_nat nft_masq nft_redir nft_ct nft_fib nft_fib_inet nft_fib_ipv4 nft_fib_ipv6 nft_reject_inet nft_tproxy nf_tproxy_ipv4 nf_tproxy_ipv6 nft_socket nf_socket_ipv4 nf_socket_ipv6 xt_TPROXY xt_socket; do sudo modprobe $m 2>/dev/null || echo "跳过 $m"; done
```

开机自动加载：

```bash
printf '%s\n' tun nft_tproxy nf_tproxy_ipv4 nf_tproxy_ipv6 nft_socket nf_socket_ipv4 nf_socket_ipv6 xt_TPROXY xt_socket | sudo tee /etc/modules-load.d/immortalwrt.conf
```

## 斐讯 N1 部署

N1 刷 Armbian（如 [ophub/amlogic-s9xxx-armbian](https://github.com/ophub/amlogic-s9xxx-armbian)）后，直接用 arm64 镜像。

1. **装 Docker**

   ```bash
   curl -fsSL https://get.docker.com | sudo sh
   ```

2. **确认网卡名**：N1 只有一个有线口，Armbian 下一般是 `eth0`。

   ```bash
   ip -br link
   ```

   如果不是 `eth0`（比如 `end0`），把下面命令和 compose 里的 `parent=eth0` 换成实际名字。容器**里面**的网卡始终叫 `eth0`，`LAN_IFNAME` 不用改。

3. **网卡开混杂模式**（macvlan 需要），并写进开机脚本：

   ```bash
   sudo ip link set eth0 promisc on
   ```

   ```bash
   printf '[Unit]\nDescription=eth0 promisc\nAfter=network-online.target\n\n[Service]\nType=oneshot\nExecStart=/sbin/ip link set eth0 promisc on\n\n[Install]\nWantedBy=multi-user.target\n' | sudo tee /etc/systemd/system/promisc-eth0.service && sudo systemctl enable --now promisc-eth0
   ```

4. **加载内核模块**：执行上面「宿主机需要的内核模块」两条命令。

5. **创建 macvlan 网络并启动**：同上面的 `docker network create` 和 `docker run`，或者 `docker compose up -d`。`docker pull` 会自动拉 arm64 版本。

6. **（可选）让 N1 宿主机能访问容器**：macvlan 默认宿主机和容器互相不通。需要的话在宿主机上建一个 macvlan 子接口：

   ```bash
   sudo ip link add macvlan-shim link eth0 type macvlan mode bridge
   ```

   ```bash
   sudo ip addr add 192.168.11.250/32 dev macvlan-shim && sudo ip link set macvlan-shim up && sudo ip route add 192.168.11.11/32 dev macvlan-shim
   ```

7. **旁路由使用**：在需要走代理的设备上把网关和 DNS 设成 `192.168.11.11`，或者在主路由的 DHCP 里下发。

## 增删软件包

- **官方 feed 里的包**：编辑 [config/packages.txt](config/packages.txt)，一行一个；以 `-` 开头表示从默认列表去掉。记得同时加 `luci-i18n-<名字>-zh-cn`。可以在 `https://downloads.immortalwrt.org/releases/24.10.7/packages/x86_64/` 下的 `luci/`、`packages/` 目录核对包名。
- **第三方 git 仓库**：在 [config/custom-feeds.txt](config/custom-feeds.txt) 加一行：

  ```
  <克隆目录名>  <git 仓库>  <分支或 tag>  <要安装的包，逗号分隔>
  ```

  仓库里的包必须是 OpenWrt 包格式（有 `Makefile`）。这些包生成的 `luci-i18n-*-zh-cn` 会自动装上。要固定版本，分支一栏写 tag。
- **本地包**：把包目录（含 `Makefile`）放进 `packages/`，目录名就是包名，不用改别的文件。
- 删除插件：删掉对应行（或目录）即可。

改完推到 `master`，GitHub Actions 会自动重新构建并推送。

## 升级 ImmortalWrt 版本

1. 确认新版本在 `https://downloads.immortalwrt.org/releases/` 下存在。
2. 修改 [config/version.env](config/version.env) 里的 `IMMORTALWRT_VERSION`。
3. 把本 README 和 `docker-compose.yml` 里的 tag 改成新版本，推送。

也可以在 GitHub 的 Actions 页面手动运行 workflow，在 `version` 里临时填一个版本（不改仓库）。

升级容器：

```bash
docker pull morphyhu/immortalwrt:24.10.7
```

```bash
docker rm -f immortalwrt
```

然后重新 `docker run` / `docker compose up -d`。**容器重建后配置会丢失**，升级前在 LuCI「系统 → 备份/升级」里下载备份，升级后再恢复。

## GitHub Actions 配置

在仓库 Settings → Secrets and variables → Actions 里添加：

- `DOCKERHUB_USERNAME`：Docker Hub 用户名
- `DOCKERHUB_TOKEN`：Docker Hub Access Token（Account Settings → Security 里创建，需要 Read & Write 权限）

触发方式：推送到 `master`（改动 `config/`、`files/`、`packages/`、`scripts/`、`Dockerfile`、workflow 时），或在 Actions 页面手动运行。

### 构建失败怎么看

- SDK 阶段每个第三方包单独编译、单独写日志。失败时 Actions 会出现 `Package build failed: <包名>` 的错误注解，并打印该包日志的最后 60 行；其他包继续编译，最后列出所有失败的包。
- ImageBuilder 阶段失败时，会把 opkg 输出里 `Unknown package 'xxx'`、`Cannot satisfy dependencies`、文件冲突等跟具体包有关的行逐条标成错误注解。
- 完整日志在该次运行的 Artifacts 里：`logs-amd64` / `logs-arm64`（`sdk-<arch>-<包名>.log`、`imagebuilder-<arch>.log` 等）。

## 本地构建

需要 Linux x86_64（SDK 和 ImageBuilder 只提供 x86_64 主机版本），依赖见 workflow 里的 `apt-get install` 那一步。

```bash
scripts/build-packages.sh arm64 && scripts/build-rootfs.sh arm64
```

```bash
docker buildx build --platform linux/arm64 -t morphyhu/immortalwrt:24.10.7-arm64 --load .
```

中间文件在 `.work/`，rootfs 输出在 `rootfs/<arch>/rootfs.tar.gz`。
