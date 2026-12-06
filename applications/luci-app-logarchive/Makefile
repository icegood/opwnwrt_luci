#
# This is free software, licensed under the Apache License, Version 2.0 .
#

include $(TOPDIR)/rules.mk

LUCI_TITLE:=LuCI viewer for archived and additional log files
LUCI_DESCRIPTION:=Adds Status > System Log > Previous Logs: browse the main log \
	file and user-configured files/globs (gzip supported) with regex filters.
LUCI_DEPENDS:=+luci-base +luci-mod-status
LUCI_PKGARCH:=all

define Package/luci-app-logarchive/conffiles
/etc/config/luci_logarchive
endef

PKG_LICENSE:=Apache-2.0
PKG_MAINTAINER:=Serhii Ivanov <icegood1980@gmail.com>

include ../../luci.mk

# call BuildPackage - OpenWrt buildroot signature
