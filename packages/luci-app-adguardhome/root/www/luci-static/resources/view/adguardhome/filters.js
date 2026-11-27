'use strict';
'require view';
'require dom';
'require ui';
'require view.adguardhome.common as agh';

return view.extend({
	load: function() {
		return Promise.all([
			agh.apiTry('/control/filtering/status'),
			agh.status()
		]);
	},

	render: function(data) {
		var fd = data[0];
		var st = data[1];
		var body = E('div', {});

		var renderBody = function(fd) {
			if (!fd.ok) {
				dom.content(body, E('div', { 'class': 'alert-message warning' }, [
					E('p', {}, [ _('无法读取过滤规则：%s').format(fd.error || '') ]),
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

			var d = fd.data || {};
			var filters = d.filters || [];
			var wlFilters = d.whitelist_filters || [];
			var userRules = d.user_rules || [];
			var interval = d.interval || 24;

			var refresh = function() {
				return agh.apiGet('/control/filtering/status').then(function(nd) {
					renderBody({ ok: true, data: nd });
				}).catch(function(err) {
					agh.notify(err.message || String(err), 'danger');
				});
			};

			var ensureOk = function(res) {
				if (res && res.ok === false)
					throw new Error(res.error || _('操作失败'));
				return res;
			};

			var toggleFilter = function(f, whitelist) {
				return agh.doAction(null, agh.apiPost('/control/filtering/set_url', {
					url: f.url,
					whitelist: whitelist,
					data: { name: f.name, url: f.url, enabled: !f.enabled }
				}).then(ensureOk).then(refresh));
			};

			var removeFilter = function(f, whitelist, btn) {
				return agh.confirm(_('确定要删除列表「%s」吗？').format(f.name || f.url)).then(function(ok) {
					if (!ok)
						return;
					return agh.doAction(btn, agh.apiPost('/control/filtering/remove_url', {
						url: f.url,
						whitelist: whitelist
					}).then(ensureOk).then(refresh), _('列表已删除'));
				});
			};

			var updateFilter = function(f, whitelist, btn) {
				return agh.doAction(btn, agh.apiPost('/control/filtering/refresh', {
					whitelist: whitelist,
					url: f.url
				}).then(ensureOk).then(function(res) {
					var n = (res && (res.updated != null)) ? res.updated : 0;
					agh.notify(_('「%s」更新完成，共 %d 条规则').format(f.name || f.url, n), 'success');
					return refresh();
				}));
			};

			var renderTable = function(list, whitelist) {
				if (!list.length)
					return E('p', { 'style': 'color:#888' }, [ _('暂无列表') ]);

				return E('table', { 'style': 'width:100%;border-collapse:collapse' }, [
					E('tr', { 'style': 'text-align:left;color:#888;font-size:90%' }, [
						E('th', { 'style': 'padding:4px' }, [ _('状态') ]),
						E('th', { 'style': 'padding:4px' }, [ _('名称 / 来源') ]),
						E('th', { 'style': 'padding:4px;width:8em' }, [ _('规则数') ]),
						E('th', { 'style': 'padding:4px;width:12em' }, [ _('最后更新') ]),
						E('th', { 'style': 'padding:4px;width:1%' }, [ _('操作') ])
					])
				].concat(list.map(function(f) {
					return E('tr', { 'style': 'border-top:1px solid #eee' }, [
						E('td', { 'style': 'padding:4px' }, [
							agh.badge(f.enabled ? _('已启用') : _('已停用'), f.enabled ? true : null)
						]),
						E('td', { 'style': 'padding:4px;word-break:break-all' }, [
							E('div', { 'style': 'font-weight:bold' }, [ f.name || _('未命名') ]),
							E('div', { 'style': 'color:#888;font-size:85%;font-family:monospace' }, [ f.url ])
						]),
						E('td', { 'style': 'padding:4px' }, [ agh.fmtNum(f.rules_count || 0) ]),
						E('td', { 'style': 'padding:4px;font-size:90%' }, [
							f.last_updated ? agh.fmtDateTime(f.last_updated) : _('从未更新')
						]),
						E('td', { 'style': 'padding:4px;white-space:nowrap' }, [
							agh.button(f.enabled ? _('停用') : _('启用'), 'cbi-button-neutral', function(ev) {
								return toggleFilter(f, whitelist);
							}),
							' ',
							agh.button(_('更新'), 'cbi-button-action', function(ev) {
								return updateFilter(f, whitelist, ev.target);
							}),
							' ',
							agh.button(_('删除'), 'cbi-button-reset', function(ev) {
								return removeFilter(f, whitelist, ev.target);
							})
						])
					]);
				})));
			};

			var globalEnabled = E('input', {
				'type': 'checkbox',
				'checked': d.enabled ? '' : null
			});

			var intervalInput = E('input', {
				'class': 'cbi-input-text',
				'type': 'number',
				'min': '1',
				'style': 'width:6em',
				'value': interval
			});

			var saveGlobal = function(ev) {
				return agh.doAction(ev.target, agh.apiPost('/control/filtering/config', {
					enabled: !!globalEnabled.checked,
					interval: parseInt(intervalInput.value || '24', 10) || 24
				}).then(ensureOk).then(refresh), _('过滤设置已保存'));
			};

			var refreshAll = function(ev) {
				return agh.doAction(ev.target, agh.apiPost('/control/filtering/refresh', {
					whitelist: false
				}).then(ensureOk).then(function() {
					agh.notify(_('已在后台开始更新全部列表，稍后刷新页面查看结果'), 'info');
				}));
			};

			var newName = E('input', { 'class': 'cbi-input-text', 'placeholder': _('列表名称（可选）'), 'style': 'width:14em' });
			var newUrl = E('input', { 'class': 'cbi-input-text', 'placeholder': 'https://example.com/hosts.txt', 'style': 'width:24em' });
			var newWhitelist = E('input', { 'type': 'checkbox' });

			var addFilter = function(ev) {
				var url = (newUrl.value || '').trim();
				if (!/^(https?|file):\/\//.test(url) && !/^\/.+/.test(url)) {
					agh.notify(_('请输入有效的订阅地址（http/https/file）'), 'warning');
					return;
				}
				return agh.doAction(ev.target, agh.apiPost('/control/filtering/add_url', {
					name: (newName.value || '').trim(),
					url: url,
					whitelist: !!newWhitelist.checked
				}).then(ensureOk).then(function() {
					newName.value = '';
					newUrl.value = '';
					newWhitelist.checked = false;
					agh.notify(_('列表已添加'), 'success');
					return refresh();
				}));
			};

			var rulesArea = E('textarea', {
				'class': 'cbi-input-textarea',
				'style': 'width:100%;height:150px;font-family:monospace',
				'spellcheck': 'false',
				'placeholder': '||example.com^\n@@||good.example.com^'
			}, [ userRules.join('\n') ]);

			var saveRules = function(ev) {
				var rules = (rulesArea.value || '').split(/\r?\n/).map(function(s) {
					return s.trim();
				}).filter(function(s) {
					return s.length > 0;
				});
				return agh.doAction(ev.target, agh.apiPost('/control/filtering/set_rules', {
					rules: rules
				}).then(ensureOk), _('自定义规则已保存'));
			};

			var checkName = E('input', { 'class': 'cbi-input-text', 'placeholder': 'example.com', 'style': 'width:20em' });
			var checkResult = E('div', { 'style': 'margin-top:8px;white-space:pre-wrap' });

			var REASONS = {
				'NotFilteredNotFound': _('未被拦截'),
				'NotFilteredAllowList': _('白名单放行'),
				'FilteredBlackList': _('被订阅列表拦截'),
				'FilteredSafeBrowsing': _('安全浏览拦截'),
				'FilteredParental': _('家长控制拦截'),
				'FilteredSafeSearch': _('安全搜索'),
				'FilteredBlockedService': _('被屏蔽的服务'),
				'Rewritten': _('DNS 重写'),
				'RewriteEtcHosts': _('hosts 文件重写')
			};

			var checkDomain = function(ev) {
				var name = (checkName.value || '').trim();
				if (!name) {
					agh.notify(_('请输入要检查的域名'), 'warning');
					return;
				}
				return agh.doAction(ev.target, agh.apiGet('/control/filtering/check_host?name=' + encodeURIComponent(name))
					.then(function(res) {
						res = res || {};
						var rules = (res.rules || []).map(function(r) {
							return (r && r.text) ? r.text : String(r);
						});
						if (!rules.length && res.rule)
							rules = [ res.rule ];

						var lines = [];
						lines.push(_('域名：%s').format(name));
						lines.push(_('结果：%s').format(REASONS[res.reason] || res.reason || '?'));
						if (rules.length)
							lines.push(_('命中规则：') + '\n  ' + rules.join('\n  '));
						dom.content(checkResult, lines.join('\n'));
					}));
			};

			dom.content(body, [
				agh.section(_('过滤设置'), [
					agh.row(_('启用过滤'), globalEnabled),
					agh.row(_('自动更新间隔'), E('span', {}, [ intervalInput, ' ', _('小时') ])),
					E('div', { 'class': 'cbi-page-actions', 'style': 'text-align:left' }, [
						agh.button(_('保存'), 'cbi-button-apply', saveGlobal),
						' ',
						agh.button(_('立即更新全部列表'), 'cbi-button-action', refreshAll)
					])
				]),

				agh.section(_('拦截列表'), [
					renderTable(filters, false),
					E('h4', { 'style': 'margin-top:16px' }, [ _('添加订阅列表') ]),
					E('div', { 'style': 'display:flex;flex-wrap:wrap;gap:6px;align-items:center' }, [
						newName, newUrl,
						E('label', { 'style': 'display:flex;align-items:center;gap:4px;white-space:nowrap' }, [
							newWhitelist, _('作为白名单')
						]),
						agh.button(_('添加'), 'cbi-button-action', addFilter)
					])
				]),

				agh.section(_('白名单列表'), [
					renderTable(wlFilters, true)
				]),

				agh.section(_('自定义规则'), [
					E('div', { 'class': 'cbi-section-descr' }, [
						_('每行一条规则，语法与 AdGuard Home 控制台一致（例如 ||example.com^）。')
					]),
					rulesArea,
					E('div', { 'class': 'cbi-page-actions', 'style': 'text-align:left' }, [
						agh.button(_('保存规则'), 'cbi-button-apply', saveRules)
					])
				]),

				agh.section(_('规则测试'), [
					E('div', { 'style': 'display:flex;gap:6px;align-items:center' }, [
						checkName,
						agh.button(_('检查'), 'cbi-button-action', checkDomain)
					]),
					checkResult
				])
			]);
		};

		renderBody(fd);

		return E('div', {}, [
			E('h2', {}, [ _('过滤规则') ]),
			body
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
