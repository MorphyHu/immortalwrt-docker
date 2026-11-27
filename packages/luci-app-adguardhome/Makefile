#
# Copyright (C) 2025 luci-app-adguardhome contributors
#
# This is free software, licensed under the Apache License, Version 2.0.
#

include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-adguardhome
PKG_VERSION:=1.0.0
PKG_RELEASE:=3
PKG_LICENSE:=GPL-2.0-only
PKG_MAINTAINER:=luci-app-adguardhome contributors

LUCI_TITLE:=LuCI interface for AdGuard Home
LUCI_DESCRIPTION:=Manage AdGuard Home from LuCI: service control, statistics, \
	upstream DNS, filter lists and a validated YAML configuration editor.
LUCI_DEPENDS:=+luci-base +rpcd-mod-ucode +ucode +ucode-mod-fs +ucode-mod-uci +ucode-mod-digest +curl
LUCI_PKGARCH:=all

include $(TOPDIR)/feeds/luci/luci.mk

# call BuildPackage - OpenWrt buildroot signature
