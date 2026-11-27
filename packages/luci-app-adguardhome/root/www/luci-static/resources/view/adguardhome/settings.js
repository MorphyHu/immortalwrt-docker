'use strict';
'require view';
'require dom';
'require ui';
'require view.adguardhome.common as agh';
'require view.adguardhome.bcrypt as bcrypt';

return view.extend({
	load: function() {
		return Promise.all([
			agh.status(),
			agh.confRead(),
			agh.confBackups()
		]);
	},

	render: function(data) {
		var st = data[0], conf = data[1], backups = (data[2] || {}).backups || [];

		/* --------------------------------------------------- service options */

		var optEnabled = E('input', { 'type': 'checkbox', 'checked': st.enabled ? '' : null });
		var optConfig = E('input', { 'class': 'cbi-input-text', 'style': 'width:100%', 'value': st.config || '/etc/adguardhome.yaml' });
		var optWorkdir = E('input', { 'class': 'cbi-input-text', 'style': 'width:100%', 'value': st.workdir || '/var/lib/adguardhome' });
		var optPidfile = E('input', { 'class': 'cbi-input-text', 'style': 'width:100%', 'value': st.pidfile || '/run/adguardhome.pid' });

		var saveUci = function(ev, restart) {
			return agh.doAction(ev.target, agh.serviceConf(
				optEnabled.checked,
				(optConfig.value || '').trim(),
				(optWorkdir.value || '').trim(),
				(optPidfile.value || '').trim(),
				restart
			).then(function(res) {
				if (res && res.ok === false)
					throw new Error(res.error || _('保存失败'));
			}), restart ? _('设置已保存，服务正在重启') : _('设置已保存'));
		};

		/* ----------------------------------------------------- credentials */

		var credUser = E('input', { 'class': 'cbi-input-text', 'style': 'width:16em', 'value': st.api_user || '' });
		var credPass = E('input', {
			'class': 'cbi-input-text',
			'type': 'password',
			'style': 'width:16em',
			'placeholder': st.has_pass
				? (st.pass_encrypted ? _('已加密保存（留空则不修改）') : _('已保存（留空则不修改）'))
				: _('未设置')
		});

		/* also write the password into adguardhome.yaml as a bcrypt hash */
		var syncPass = E('input', { 'type': 'checkbox', 'checked': '' });

		/* custom API endpoint (disabled by default -> 127.0.0.1:web 端口) */
		var apiCustom = E('input', {
			'type': 'checkbox',
			'checked': st.api_custom ? '' : null
		});
		var apiHost = E('input', {
			'class': 'cbi-input-text',
			'style': 'width:14em',
			'value': st.api_host || '127.0.0.1',
			'placeholder': '127.0.0.1'
		});
		var apiPort = E('input', {
			'class': 'cbi-input-text',
			'type': 'number',
			'min': '1',
			'max': '65535',
			'style': 'width:7em',
			'value': st.api_port || '',
			'placeholder': String(st.http_port || 3000)
		});

		var syncApiFields = function() {
			apiHost.disabled = !apiCustom.checked;
			apiPort.disabled = !apiCustom.checked;
			apiHost.style.opacity = apiCustom.checked ? '' : '0.5';
			apiPort.style.opacity = apiCustom.checked ? '' : '0.5';
		};
		apiCustom.addEventListener('change', syncApiFields);
		syncApiFields();

		var credResult = E('div', { 'style': 'margin-top:8px;white-space:pre-wrap;color:#555' });

		/* Save credentials (+ optional AGH admin password + endpoint). */
		var saveCreds = function(ev, clear) {
			var pass = credPass.value || '';
			var user = (credUser.value || '').trim();
			var sync = (!clear && pass !== '' && !!syncPass.checked);

			if (sync && pass.length < 8) {
				agh.notify(_('AdGuard Home 要求管理员密码至少 8 位'), 'warning');
				return;
			}

			return agh.doAction(ev.target, Promise.resolve().then(function() {
				if (!sync)
					return null;
				return bcrypt.hash(pass, 10);
			}).then(function(hash) {
				if (!hash)
					return null;
				return agh.userPassword(user, hash, true).then(function(r) {
					if (r && r.ok === false)
						throw new Error(_('写入 AdGuard Home 管理员密码失败：%s').format(r.error || ''));
					return r;
				});
			}).then(function() {
				return agh.creds(user, pass, clear === true);
			}).then(function(res) {
				if (res && res.ok === false)
					throw new Error(res.error || _('保存失败'));
				return agh.apiEndpoint(apiCustom.checked, (apiHost.value || '').trim(), (apiPort.value || '').trim());
			}).then(function(res) {
				if (res && res.ok === false)
					throw new Error(res.error || _('保存失败'));
				credPass.value = '';
				credPass.placeholder = clear ? _('未设置') : _('已加密保存（留空则不修改）');
				agh.notify(clear ? _('密码已清除')
					: (sync ? _('认证已保存，AdGuard Home 管理员密码已更新，服务正在重启')
					       : _('管理认证已保存')), 'success');
			}));
		};

		var testCreds = function(ev) {
			return agh.doAction(ev.target, agh.creds(credUser.value, credPass.value, false).then(function() {
				return agh.apiEndpoint(apiCustom.checked, (apiHost.value || '').trim(), (apiPort.value || '').trim());
			}).then(function(res) {
				if (res && res.ok === false)
					throw new Error(res.error || _('保存失败'));
				return agh.status();
			}).then(function(s) {
				var where = '%s:%s'.format(s.api_host || '127.0.0.1', s.api_port || '?');
				return agh.apiGet('/control/status').then(function(res) {
					dom.content(credResult, [
						_('连接成功（%s）：AdGuard Home %s，DNS 端口 %s').format(
							where, res.version || '?', res.dns_port || '?')
					]);
				});
			}).catch(function(err) {
				dom.content(credResult, [ E('span', { 'style': 'color:#c62828' }, [ _('连接失败：%s').format(err.message || String(err)) ]) ]);
			}));
		};

		/* ---------------------------------------------------- yaml editor */

		var yamlArea = E('textarea', {
			'class': 'cbi-input-textarea',
			'style': 'width:100%;height:460px;font-family:monospace;font-size:92%;white-space:pre',
			'spellcheck': 'false',
			'wrap': 'off'
		}, [ conf.content || '' ]);

		var yamlRestart = E('input', { 'type': 'checkbox', 'checked': '' });
		var yamlResult = E('div', { 'style': 'margin-top:8px;white-space:pre-wrap;font-size:90%;color:#555' });

		var setYamlResult = function(text, color) {
			dom.content(yamlResult, E('span', { 'style': 'color:' + (color || '#555') }, [ text ]));
		};

		var loadConf = function(ev) {
			return agh.doAction(ev.target, agh.confRead().then(function(c) {
				yamlArea.value = c.content || '';
				setYamlResult(_('已重新载入 %s（%s 字节）').format(c.path, agh.fmtNum(c.size)), '#2e7d32');
			}).catch(function(err) {
				setYamlResult(_('载入失败：%s').format(err.message || err), '#c62828');
			}));
		};

		var checkConf = function(ev) {
			return agh.doAction(ev.target, agh.confCheck(yamlArea.value).then(function(res) {
				if (res.ok)
					setYamlResult(_('配置校验通过。') + '\n' + (res.output || ''), '#2e7d32');
				else
					setYamlResult(_('配置校验失败：') + '\n' + (res.output || ''), '#c62828');
			}));
		};

		var saveConf = function(ev) {
			return agh.doAction(ev.target, agh.confWrite(yamlArea.value, yamlRestart.checked).then(function(res) {
				if (!res.ok) {
					setYamlResult(_('保存失败：') + '\n' + (res.error || ''), '#c62828');
					agh.notify(_('配置保存失败，原配置未被修改'), 'danger');
					return;
				}
				setYamlResult(_('配置已保存并校验通过。') +
					(res.backup ? '\n' + _('备份文件：%s').format(res.backup) : '') +
					(yamlRestart.checked ? '\n' + _('服务已重启。') : ''), '#2e7d32');
				agh.notify(yamlRestart.checked ? _('配置已保存，服务正在重启') : _('配置已保存'), 'success');
				return agh.confBackups().then(function(b) {
					renderBackups((b || {}).backups || []);
				});
			}));
		};

		/* ------------------------------------------------------- backups */

		var backupBox = E('div', {});
		var renderBackups = function(list) {
			if (!list.length) {
				dom.content(backupBox, E('span', { 'style': 'color:#888' }, [ _('暂无备份') ]));
				return;
			}
			var sel = E('select', { 'class': 'cbi-input-select' }, list.slice().reverse().map(function(n) {
				return E('option', { 'value': n }, [ n.replace(/^.*\.bak-/, '') ]);
			}));
			dom.content(backupBox, E('div', { 'style': 'display:flex;gap:6px;align-items:center;flex-wrap:wrap' }, [
				sel,
				agh.button(_('恢复所选备份'), 'cbi-button-reset', function(ev) {
					return agh.confirm(_('恢复备份 %s 将覆盖当前配置并重启服务，确定继续吗？').format(sel.value)).then(function(ok) {
						if (!ok)
							return;
						return agh.doAction(ev.target, agh.confRestore(sel.value).then(function(res) {
							if (!res.ok)
								throw new Error(res.error || _('恢复失败'));
							agh.notify(_('备份已恢复，服务正在重启'), 'success');
							setTimeout(function() { location.reload(); }, 2500);
						}));
					});
				}),
				E('span', { 'style': 'color:#888;font-size:90%' }, [ _('保存时会自动保留最近 8 个备份') ])
			]));
		};

		renderBackups(backups);

		/* --------------------------------------------------------- render */

		return E('div', {}, [
			E('h2', {}, [ _('AdGuard Home 设置') ]),

			agh.section(_('服务参数'), [
				agh.row(_('开机自启'), E('label', { 'style': 'display:flex;align-items:center;gap:6px' }, [
					optEnabled,
					_('随系统启动，并在服务启动后运行 AdGuard Home')
				])),
				agh.row(_('配置文件路径'), optConfig),
				agh.row(_('数据目录'), optWorkdir),
				agh.row(_('PID 文件'), optPidfile),
				E('div', { 'class': 'cbi-page-actions', 'style': 'text-align:left' }, [
					agh.button(_('保存'), 'cbi-button-apply', function(ev) { return saveUci(ev, false); }),
					' ',
					agh.button(_('保存并重启服务'), 'cbi-button-action', function(ev) { return saveUci(ev, true); })
				])
			]),

			agh.section(_('管理认证'), [
				E('div', { 'class': 'cbi-section-descr' }, [
					_('填写 AdGuard Home 控制台的管理员账号密码，LuCI 才能读取统计数据、修改上游 DNS 和过滤规则。'),
					_('密码以加密形式保存在 /etc/config/adguardhome（权限 600），密钥在 /etc/adguardhome/api.key（权限 600）。'),
					E('br'),
					_('若 AdGuard Home 不在本机或 Web 端口比较特殊，可勾选下面的「自定义 API 地址」并填写 IP/端口；不勾选时始终使用 127.0.0.1。')
				]),
				agh.row(_('用户名'), credUser),
				agh.row(_('密码'), credPass),
				agh.row(_('同步管理员密码'), E('div', {}, [
					E('label', { 'style': 'display:flex;align-items:center;gap:6px' }, [
						syncPass, _('把上面的密码写入 AdGuard Home 管理员账户（bcrypt 加密保存，保存后重启服务）')
					]),
					E('div', { 'style': 'color:#888;font-size:90%;margin-top:4px' }, [
						_('密码至少 8 位。不勾选则只更新 LuCI 保存的接口密码，不修改 AdGuard Home 的配置文件。')
					])
				])),
				agh.row(_('自定义 API 地址'), E('div', {}, [
					E('label', { 'style': 'display:flex;align-items:center;gap:6px' }, [
						apiCustom, _('启用（默认关闭，使用 127.0.0.1 与本机 AdGuard Home 通信）')
					]),
					E('div', { 'style': 'margin-top:6px;display:flex;align-items:center;gap:6px;flex-wrap:wrap' }, [
						E('span', { 'style': 'color:#888' }, [ _('主机') ]), apiHost,
						E('span', { 'style': 'color:#888' }, [ _('端口') ]), apiPort,
						E('span', { 'style': 'color:#888;font-size:90%' }, [ _('留空则使用配置文件中的 Web 端口') ])
					])
				])),
				E('div', { 'class': 'cbi-page-actions', 'style': 'text-align:left' }, [
					agh.button(_('保存认证'), 'cbi-button-apply', function(ev) { return saveCreds(ev, false); }),
					' ',
					agh.button(_('测试连接'), 'cbi-button-action', testCreds),
					' ',
					agh.button(_('清除已保存密码'), 'cbi-button-reset', function(ev) { return saveCreds(ev, true); })
				]),
				credResult
			]),

			agh.section(_('配置文件'), [
				E('div', { 'class': 'cbi-section-descr' }, [
					_('直接编辑 AdGuard Home 的 YAML 配置。保存前会调用 '),
					E('code', {}, [ 'AdGuardHome --check-config' ]),
					_(' 校验，校验失败时不会写入文件，并可自动保留备份。')
				]),
				yamlArea,
				E('div', { 'style': 'display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:8px' }, [
					agh.button(_('重新载入'), 'cbi-button-neutral', loadConf),
					agh.button(_('校验配置'), 'cbi-button-action', checkConf),
					agh.button(_('保存配置'), 'cbi-button-apply', saveConf),
					E('label', { 'style': 'display:flex;align-items:center;gap:4px' }, [ yamlRestart, _('保存后重启服务') ]),
					E('span', { 'style': 'color:#888;font-size:90%' }, [
						_('当前文件：%s').format(conf.path + (conf.exists ? '' : _('（不存在）')))
					])
				]),
				yamlResult
			]),

			agh.section(_('配置备份'), [ backupBox ]),

			agh.section(_('其它'), [
				E('div', {}, [
					agh.link(L.url('admin/services/adguardhome/overview'), _('返回概览')),
					' | ',
					agh.link((st.tls && st.force_https ? 'https://' : 'http://') + window.location.hostname + ':' + st.http_port + '/', _('打开 AdGuard Home 控制台'), true)
				])
			])
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
