'use strict';
'require view';
'require poll';
'require dom';
'require ui';
'require view.adguardhome.common as agh';

function lines2arr(text) {
	return (text || '').split(/\r?\n/).map(function(s) {
		return s.trim();
	}).filter(function(s) {
		return s.length > 0;
	});
}

function arr2lines(arr) {
	return (arr || []).join('\n');
}

return view.extend({
	load: function() {
		return Promise.all([
			agh.status(),
			agh.apiTry('/control/dns_info'),
			agh.apiTry('/control/status')
		]);
	},

	render: function(data) {
		var st = data[0], infoRes = data[1], statusRes = data[2];
		var body = E('div', {});

		var renderBody = function(st, infoRes, statusRes) {
			if (!infoRes.ok) {
				dom.content(body, E('div', { 'class': 'alert-message warning' }, [
					E('p', {}, [ _('无法读取 DNS 设置：%s').format(infoRes.error || '') ]),
					E('p', {}, [
						_('请确认服务正在运行（可在 '),
						agh.link(L.url('admin/services/adguardhome/overview'), _('概览')),
						_(' 页启动），并在 '),
						agh.link(L.url('admin/services/adguardhome/settings'), _('设置 → 管理认证')),
						_(' 中填写 AdGuard Home 管理员的用户名和密码。')
					])
				]));
				return;
			}

			var info = infoRes.data || {};
			var stStatus = statusRes.ok ? (statusRes.data || {}) : {};

			var taUpstream = E('textarea', {
				'class': 'cbi-input-textarea',
				'style': 'width:100%;height:120px;font-family:monospace',
				'spellcheck': 'false',
				'placeholder': 'tls://dns.example.com\nhttps://dns.example.com/dns-query\n223.5.5.5\n[/example.org/]127.0.0.1:5353'
			}, [ arr2lines(info.upstream_dns) ]);

			var taBootstrap = E('textarea', {
				'class': 'cbi-input-textarea',
				'style': 'width:100%;height:70px;font-family:monospace',
				'spellcheck': 'false',
				'placeholder': '223.5.5.5\n119.29.29.29'
			}, [ arr2lines(info.bootstrap_dns) ]);

			var taFallback = E('textarea', {
				'class': 'cbi-input-textarea',
				'style': 'width:100%;height:70px;font-family:monospace',
				'spellcheck': 'false',
				'placeholder': _('可选，默认使用上游 DNS')
			}, [ arr2lines(info.fallback_dns) ]);

			var selMode = E('select', { 'class': 'cbi-input-select' }, [
				E('option', { 'value': '', 'selected': (info.upstream_mode || '') === '' ? '' : null }, [ _('负载均衡（默认）') ]),
				E('option', { 'value': 'load_balance', 'selected': info.upstream_mode === 'load_balance' ? '' : null }, [ _('负载均衡（load_balance）') ]),
				E('option', { 'value': 'parallel', 'selected': info.upstream_mode === 'parallel' ? '' : null }, [ _('并行请求（parallel）') ]),
				E('option', { 'value': 'fastest_addr', 'selected': info.upstream_mode === 'fastest_addr' ? '' : null }, [ _('最快响应（fastest_addr）') ])
			]);

			var selBlocking = E('select', { 'class': 'cbi-input-select' }, [
				E('option', { 'value': 'default', 'selected': (info.blocking_mode || 'default') === 'default' ? '' : null }, [ _('默认（返回 0.0.0.0）') ]),
				E('option', { 'value': 'nxdomain', 'selected': info.blocking_mode === 'nxdomain' ? '' : null }, [ _('NXDOMAIN') ]),
				E('option', { 'value': 'null_ip', 'selected': info.blocking_mode === 'null_ip' ? '' : null }, [ _('空 IP（null_ip）') ]),
				E('option', { 'value': 'custom_ip', 'selected': info.blocking_mode === 'custom_ip' ? '' : null }, [ _('自定义 IP（custom_ip）') ])
			]);

			var inpRatelimit = E('input', {
				'class': 'cbi-input-text',
				'type': 'number',
				'min': '0',
				'value': info.ratelimit != null ? info.ratelimit : 20
			});

			var result = E('div', { 'style': 'margin-top:10px;white-space:pre-wrap;color:#555' });

			var collect = function() {
				var v = JSON.parse(JSON.stringify(info));
				v.upstream_dns = lines2arr(taUpstream.value);
				v.bootstrap_dns = lines2arr(taBootstrap.value);
				v.fallback_dns = lines2arr(taFallback.value);
				v.upstream_mode = selMode.value;
				v.blocking_mode = selBlocking.value;
				v.ratelimit = parseInt(inpRatelimit.value || '0', 10) || 0;
				return v;
			};

			var saveBtn = agh.button(_('保存并应用'), 'cbi-button-apply', function(ev) {
				return agh.doAction(ev.target, agh.apiPost('/control/dns_config', collect())
					.then(function() {
						return refresh(false);
					}), _('DNS 设置已保存'));
			});

			var testBtn = agh.button(_('测试上游 DNS'), 'cbi-button-neutral', function(ev) {
				var v = collect();
				return agh.doAction(ev.target, agh.apiPost('/control/test_upstream_dns', {
					upstream_dns: v.upstream_dns,
					bootstrap_dns: v.bootstrap_dns,
					fallback_dns: v.fallback_dns
				}).then(function(res) {
					var txt = (typeof res === 'string') ? res : (res && (res.status || res.message)) || JSON.stringify(res);
					dom.content(result, [ txt ]);
				}));
			});

			var portInput = E('input', {
				'class': 'cbi-input-text',
				'type': 'number',
				'min': '1',
				'max': '65535',
				'style': 'width:8em',
				'value': st.dns_port
			});

			var portBtn = agh.button(_('保存端口并重启'), 'cbi-button-action', function(ev) {
				var port = parseInt(portInput.value || '0', 10);
				if (!port || port < 1 || port > 65535) {
					agh.notify(_('端口号无效'), 'warning');
					return;
				}
				return agh.confirm(_('修改 DNS 监听端口需要重启 AdGuard Home 服务，期间 DNS 会短暂中断。确定继续吗？\n（提示：请确认端口 %d 未被 dnsmasq 等其它程序占用）').format(port)).then(function(ok) {
					if (!ok)
						return;
					return agh.doAction(ev.target, agh.confSetDnsPort(port).then(function(res) {
						if (res && res.ok === false)
							throw new Error(res.error || _('保存失败'));
						agh.notify(_('端口已修改，服务正在重启'), 'success');
						setTimeout(function() { location.reload(); }, 2500);
					}));
				});
			});

			dom.content(body, [
				agh.section(_('上游 DNS 服务器'), [
					E('div', { 'class': 'cbi-value' }, [
						E('label', { 'class': 'cbi-value-title' }, [ _('上游 DNS') ]),
						E('div', { 'class': 'cbi-value-field' }, [ taUpstream ])
					]),
					E('div', { 'class': 'cbi-section-descr' }, [
						_('每行一个上游服务器，支持 tls:// / https:// / quic:// 与 [/域名/]服务器 语法。')
					]),
					E('div', { 'class': 'cbi-value' }, [
						E('label', { 'class': 'cbi-value-title' }, [ _('Bootstrap DNS') ]),
						E('div', { 'class': 'cbi-value-field' }, [ taBootstrap ])
					]),
					E('div', { 'class': 'cbi-section-descr' }, [
						_('用于解析加密上游服务器的主机名，必须填写明文 IP。')
					]),
					E('div', { 'class': 'cbi-value' }, [
						E('label', { 'class': 'cbi-value-title' }, [ _('回退 DNS') ]),
						E('div', { 'class': 'cbi-value-field' }, [ taFallback ])
					]),
					E('div', { 'class': 'cbi-value' }, [
						E('label', { 'class': 'cbi-value-title' }, [ _('上游模式') ]),
						E('div', { 'class': 'cbi-value-field' }, [ selMode ])
					]),
					E('div', { 'class': 'cbi-value' }, [
						E('label', { 'class': 'cbi-value-title' }, [ _('拦截响应') ]),
						E('div', { 'class': 'cbi-value-field' }, [ selBlocking ])
					]),
					E('div', { 'class': 'cbi-value' }, [
						E('label', { 'class': 'cbi-value-title' }, [ _('速率限制') ]),
						E('div', { 'class': 'cbi-value-field' }, [
							inpRatelimit,
							E('span', { 'style': 'margin-left:6px;color:#888' }, [ _('次/秒，0 表示不限制') ])
						])
					]),
					E('div', { 'class': 'cbi-page-actions', 'style': 'text-align:left' }, [ saveBtn, ' ', testBtn, result ])
				]),

				agh.section(_('监听端口'), [
					agh.row(_('DNS 监听端口'), E('span', {}, [ portInput, ' ', portBtn ])),
					agh.row(_('当前监听地址'), E('div', { 'class': 'agh-listen-addrs' }, (stStatus.dns_addresses || []).map(function(a) {
						return E('div', { 'style': 'font-family:monospace;font-size:90%' }, [ a ]);
					}))),
					E('div', { 'class': 'cbi-section-descr' }, [
						_('若要让局域网设备使用 AdGuard Home，请将其 DNS 指向本机地址，并在 DHCP 设置中下发对应 DNS。')
					])
				])
			]);
		};

		var refresh = function(reload) {
			return Promise.all([
				agh.status(),
				agh.apiTry('/control/dns_info'),
				agh.apiTry('/control/status')
			]).then(function(r) {
				if (reload !== false)
					renderBody(r[0], r[1], r[2]);
			});
		};

		renderBody(st, infoRes, statusRes);

		return E('div', {}, [
			E('h2', {}, [ _('DNS 设置') ]),
			body
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
