'use strict';
'require view';
'require poll';
'require dom';
'require ui';
'require view.adguardhome.common as agh';

function webUrl(st) {
	var proto = (st.tls && st.force_https) ? 'https' : 'http';
	return '%s://%s:%d/'.format(proto, window.location.hostname, st.http_port);
}

return view.extend({
	load: function() {
		return Promise.all([
			agh.status(),
			agh.apiTry('/control/status'),
			agh.apiTry('/control/stats')
		]);
	},

	render: function(data) {
		var statusNode = E('div', {});
		var statsNode  = E('div', {});

		var renderStatus = function(st, apiStatus) {
			var nodes = [];

			nodes.push(agh.section(_('服务状态'), [
				agh.row(_('运行状态'), [
					st.running ? agh.badge(_('运行中'), true) : agh.badge(_('已停止'), false),
					st.running && st.pid ? E('span', { 'style': 'margin-left:8px;color:#888' }, [
						'PID %d'.format(st.pid), ' / ', _('已运行 %s').format(agh.fmtDuration(st.uptime))
					]) : ''
				]),
				agh.row(_('开机自启'), [
					st.enabled ? agh.badge(_('已开启'), true) : agh.badge(_('已关闭'), null),
					' ',
					agh.button(st.enabled ? _('关闭自启') : _('开启自启'), 'cbi-button-neutral', function(ev) {
						return agh.doAction(ev.target, agh.service(st.enabled ? 'disable' : 'enable'),
							st.enabled ? _('已关闭开机自启') : _('已开启开机自启')).then(refresh);
					})
				]),
				agh.row(_('程序版本'), st.package_version || _('未知')),
				agh.row(_('Web 管理'), E('span', {}, [
					agh.link(webUrl(st), webUrl(st), true),
					' ',
					agh.link(L.url('admin/services/adguardhome/settings'), _('修改端口/认证'), false)
				])),
				agh.row(_('DNS 端口'), E('span', {}, [
					String(st.dns_port),
					' ',
					agh.link(L.url('admin/services/adguardhome/dns'), _('上游/端口设置'), false)
				])),
				agh.row(_('配置文件'), E('span', { 'style': 'word-break:break-all' }, [
					st.config,
					st.config_exists ? ' (%s)'.format(_('%s 字节').format(agh.fmtNum(st.config_size)))
					                 : ' ' + _('（尚未生成）')
				])),
				agh.row(_('数据目录'), st.workdir)
			]));

			/* first-time setup hint */
			if (!st.config_exists) {
				nodes.push(E('div', { 'class': 'alert-message warning' }, [
					E('h4', {}, [ _('尚未完成 AdGuard Home 初始化') ]),
					E('p', {}, [
						_('AdGuard Home 还没有配置文件。请先启动服务，然后打开 '),
						agh.link(webUrl(st), webUrl(st), true),
						_(' 按向导设置管理员账号、DNS 端口等。向导完成后，本页面即可对服务进行完整的管理。')
					])
				]));
			}

			nodes.push(E('div', { 'class': 'cbi-page-actions', 'style': 'text-align:left' }, [
				agh.button(_('启动'), 'cbi-button-apply', function(ev) {
					return agh.doAction(ev.target, agh.service('start'), _('已发送启动请求')).then(function() {
						setTimeout(refresh, 1500);
					});
				}, st.running),
				' ',
				agh.button(_('停止'), 'cbi-button-reset', function(ev) {
					return agh.doAction(ev.target, agh.service('stop'), _('已停止服务')).then(function() {
						setTimeout(refresh, 800);
					});
				}, !st.running),
				' ',
				agh.button(_('重启'), 'cbi-button-action', function(ev) {
					return agh.doAction(ev.target, agh.service('restart'), _('已发送重启请求')).then(function() {
						setTimeout(refresh, 2500);
					});
				}, !st.running),
				' ',
				agh.button(_('刷新'), 'cbi-button-neutral', function() {
					return refresh();
				}),
				' ',
				agh.button(_('查看日志'), 'cbi-button-neutral', function() {
					location.href = L.url('admin/services/adguardhome/log');
				})
			]));

			/* protection switch */
			if (apiStatus.ok) {
				var ps = apiStatus.data || {};
				nodes.push(agh.section(_('常规'), [
					agh.row(_('保护状态'), [
						ps.protection_enabled ? agh.badge(_('已开启'), true) : agh.badge(_('已暂停'), false),
						' ',
						agh.button(ps.protection_enabled ? _('暂停保护') : _('恢复保护'), 'cbi-button-neutral', function(ev) {
							return agh.doAction(ev.target,
								agh.apiPost('/control/protection', { enabled: !ps.protection_enabled }),
								ps.protection_enabled ? _('已暂停广告拦截') : _('已恢复广告拦截')).then(function() {
								setTimeout(refresh, 500);
							});
						}),
						' ',
						agh.link(webUrl(st), _('打开完整控制台'), true)
					])
				]));
			}

			dom.content(statusNode, nodes);
		};

		var renderStats = function(st, apiStatus, stats) {
			if (!apiStatus.ok) {
				if (!st.running) {
					dom.content(statsNode, E('div', { 'class': 'cbi-section-descr' }, [
						_('服务当前未运行，启动后这里会显示查询统计信息。')
					]));
					return;
				}
				dom.content(statsNode, E('div', { 'class': 'alert-message warning' }, [
					E('p', {}, [ _('无法读取 AdGuard Home 统计信息：%s').format(apiStatus.error || '') ]),
					E('p', {}, [
						_('请确认 AdGuard Home 控制台可以正常登录，并在 '),
						agh.link(L.url('admin/services/adguardhome/settings'), _('设置 → 管理认证')),
						_(' 中填写相同的管理员用户名和密码。')
					])
				]));
				return;
			}

			var s = stats.ok ? (stats.data || {}) : {};
			var q = s.num_dns_queries || 0;
			var b = s.num_blocked_filtering || 0;

			dom.content(statsNode, [
				agh.section(_('统计信息'), [
					E('div', { 'style': 'display:flex;flex-wrap:wrap;gap:10px;margin:6px 0 12px' }, [
						E('div', { 'style': 'flex:1;min-width:120px;background:#f4f5f7;border-radius:6px;padding:10px;text-align:center' }, [
							E('div', { 'style': 'font-size:130%;font-weight:bold' }, [ agh.fmtNum(q) ]),
							E('div', { 'style': 'color:#888;font-size:90%' }, [ _('总查询数') ])
						]),
						E('div', { 'style': 'flex:1;min-width:120px;background:#f4f5f7;border-radius:6px;padding:10px;text-align:center' }, [
							E('div', { 'style': 'font-size:130%;font-weight:bold;color:#c62828' }, [ agh.fmtNum(b) ]),
							E('div', { 'style': 'color:#888;font-size:90%' }, [ _('已拦截') ])
						]),
						E('div', { 'style': 'flex:1;min-width:120px;background:#f4f5f7;border-radius:6px;padding:10px;text-align:center' }, [
							E('div', { 'style': 'font-size:130%;font-weight:bold' }, [ agh.fmtPercent(b, q) ]),
							E('div', { 'style': 'color:#888;font-size:90%' }, [ _('拦截比例') ])
						]),
						E('div', { 'style': 'flex:1;min-width:120px;background:#f4f5f7;border-radius:6px;padding:10px;text-align:center' }, [
							E('div', { 'style': 'font-size:130%;font-weight:bold' }, [
								( (s.avg_processing_time || 0) * 1000 ).toFixed(2) + ' ms'
							]),
							E('div', { 'style': 'color:#888;font-size:90%' }, [ _('平均处理时间') ])
						])
					]),
					agh.chart(s.dns_queries || [], s.blocked_filtering || [])
				]),
				agh.section(_('Top 客户端'), [ agh.topList(s.top_clients) ]),
				agh.section(_('Top 请求域名'), [ agh.topList(s.top_queried_domains) ]),
				agh.section(_('Top 拦截域名'), [ agh.topList(s.top_blocked_domains) ])
			]);
		};

		var self = this;
		var refresh = function() {
			return Promise.all([
				agh.status(),
				agh.apiTry('/control/status'),
				agh.apiTry('/control/stats')
			]).then(function(r) {
				renderStatus(r[0], r[1]);
				renderStats(r[0], r[1], r[2]);
			});
		};

		renderStatus(data[0], data[1]);
		renderStats(data[0], data[1], data[2]);
		poll.add(L.bind(refresh, self));

		return E('div', {}, [
			E('h2', {}, [ _('AdGuard Home') ]),
			E('div', { 'class': 'cbi-map' }, [
				E('div', { 'class': 'cbi-map-descr' }, [
					_('DNS 广告拦截服务：服务控制、运行统计与快捷入口。')
				]),
				statusNode,
				statsNode
			])
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
