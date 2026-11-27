'use strict';
'require baseclass';
'require rpc';
'require ui';

var callStatus = rpc.declare({ object: 'luci.adguardhome', method: 'status', expect: {} });
var callService = rpc.declare({ object: 'luci.adguardhome', method: 'service', params: [ 'action' ], expect: {} });
var callApi = rpc.declare({ object: 'luci.adguardhome', method: 'api', params: [ 'path', 'method', 'body' ], expect: {} });
var callCreds = rpc.declare({ object: 'luci.adguardhome', method: 'creds', params: [ 'user', 'pass', 'clear' ], expect: {} });
var callUserPassword = rpc.declare({ object: 'luci.adguardhome', method: 'user_password', params: [ 'user', 'hash', 'restart' ], expect: {} });
var callApiEndpoint = rpc.declare({ object: 'luci.adguardhome', method: 'api_endpoint', params: [ 'enabled', 'host', 'port' ], expect: {} });
var callServiceConf = rpc.declare({ object: 'luci.adguardhome', method: 'service_conf', params: [ 'enabled', 'config', 'workdir', 'pidfile', 'restart' ], expect: {} });
var callConfRead = rpc.declare({ object: 'luci.adguardhome', method: 'conf_read', expect: {} });
var callConfCheck = rpc.declare({ object: 'luci.adguardhome', method: 'conf_check', params: [ 'content' ], expect: {} });
var callConfWrite = rpc.declare({ object: 'luci.adguardhome', method: 'conf_write', params: [ 'content', 'restart' ], expect: {} });
var callConfSetDnsPort = rpc.declare({ object: 'luci.adguardhome', method: 'conf_set_dns_port', params: [ 'port' ], expect: {} });
var callConfBackups = rpc.declare({ object: 'luci.adguardhome', method: 'conf_backups', expect: {} });
var callConfRestore = rpc.declare({ object: 'luci.adguardhome', method: 'conf_restore', params: [ 'name' ], expect: {} });
var callSyslog = rpc.declare({ object: 'luci.adguardhome', method: 'syslog', params: [ 'lines' ], expect: {} });

function status() {
	return L.resolveDefault(callStatus(), {});
}

function service(action) {
	return L.resolveDefault(callService(action), {}).then(function(res) {
		if (res && res.ok === false)
			throw new Error(res.error || _('操作失败'));
		return res;
	});
}

function apiCall(path, method, body) {
	return callApi(path, method || 'GET', body || '').then(function(res) {
		if (!res || res.ok !== true)
			throw new Error((res && res.error) || _('AdGuard Home 接口调用失败'));
		return res.data;
	});
}

function apiGet(path) {
	return apiCall(path, 'GET', '');
}

function apiPost(path, obj) {
	return apiCall(path, 'POST', JSON.stringify(obj || {}));
}

/* Same as apiGet() but never rejects; useful for optional data. */
function apiTry(path) {
	return apiGet(path).then(function(data) {
		return { ok: true, data: data };
	}).catch(function(err) {
		return { ok: false, error: err.message || String(err) };
	});
}

function creds(user, pass, clear) {
	return L.resolveDefault(callCreds(user, pass, clear === true), {});
}

function userPassword(user, hash, restart) {
	return L.resolveDefault(callUserPassword(user || '', hash || '', restart === true),
		{ ok: false, error: _('保存请求失败') });
}

function apiEndpoint(enabled, host, port) {
	return L.resolveDefault(callApiEndpoint(enabled ? '1' : '0', host || '', port || ''),
		{ ok: false, error: _('保存请求失败') });
}

function serviceConf(enabled, config, workdir, pidfile, restart) {
	return L.resolveDefault(callServiceConf(enabled ? '1' : '0', config || '', workdir || '', pidfile || '',
		restart === true), { ok: false, error: _('保存请求失败') });
}

function confRead() {
	return L.resolveDefault(callConfRead(), {});
}

function confCheck(content) {
	return L.resolveDefault(callConfCheck(content), { ok: false, output: _('校验请求失败') });
}

function confWrite(content, restart) {
	return L.resolveDefault(callConfWrite(content, restart === true), { ok: false, error: _('保存请求失败') });
}

function confSetDnsPort(port) {
	return L.resolveDefault(callConfSetDnsPort(String(port)), { ok: false, error: _('保存请求失败') });
}

function confBackups() {
	return L.resolveDefault(callConfBackups(), { backups: [] });
}

function confRestore(name) {
	return L.resolveDefault(callConfRestore(name), { ok: false, error: _('恢复失败') });
}

function syslog(lines) {
	return L.resolveDefault(callSyslog(String(lines || 300)), { lines: '' });
}

/* ------------------------------------------------------------- formatting */

function fmtNum(n) {
	if (n == null || isNaN(n))
		return '0';
	return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function fmtDuration(sec) {
	sec = Math.max(0, Math.floor(sec || 0));
	if (sec < 60)
		return _('%d 秒').format(sec);

	var d = Math.floor(sec / 86400),
	    h = Math.floor((sec % 86400) / 3600),
	    m = Math.floor((sec % 3600) / 60),
	    out = [];

	if (d > 0) out.push(_('%d 天').format(d));
	if (h > 0) out.push(_('%d 小时').format(h));
	if (m > 0 && d === 0) out.push(_('%d 分').format(m));

	return out.join(' ') || _('%d 秒').format(sec);
}

function fmtDateTime(s) {
	if (!s)
		return '-';
	var d = new Date(s);
	if (isNaN(d.getTime()))
		return String(s);
	return d.toLocaleString();
}

function fmtPercent(part, total) {
	if (!total)
		return '0%';
	return (part / total * 100).toFixed(1) + '%';
}

/* ------------------------------------------------------------------ layout */

function notify(msg, type) {
	var content = E('p', { 'style': 'white-space:pre-wrap' }, [ msg ]);
	ui.addNotification(null, content, type || 'info');
}

function row(title, value) {
	var children;

	if (Array.isArray(value))
		children = value;
	else if (value instanceof Node)
		children = [ value ];
	else
		children = [ String(value) ];

	return E('div', { 'class': 'cbi-value' }, [
		E('label', { 'class': 'cbi-value-title' }, [ title ]),
		E('div', { 'class': 'cbi-value-field' }, children)
	]);
}

function section(title, children, descr) {
	return E('div', { 'class': 'cbi-section' }, [
		title ? E('h3', {}, [ title ]) : '',
		descr ? E('div', { 'class': 'cbi-section-descr' }, [ descr ]) : '',
		E('div', { 'class': 'cbi-section-node' }, children)
	]);
}

function button(label, cls, handler, disabled) {
	return E('button', {
		'class': 'cbi-button ' + (cls || 'cbi-button-action'),
		'click': ui.createHandlerFn(this, handler),
		'disabled': disabled ? '' : null
	}, [ label ]);
}

function badge(text, good) {
	var color = (good === null) ? '#888' : (good ? '#2e7d32' : '#c62828');
	var bg = (good === null) ? '#eeeeee' : (good ? '#e8f5e9' : '#ffebee');
	return E('span', {
		'style': 'display:inline-block;padding:1px 8px;border-radius:10px;font-size:90%%;color:%s;background:%s'.format(color, bg)
	}, [ text ]);
}

function link(href, text, external) {
	return E('a', {
		'href': href,
		'target': external ? '_blank' : null,
		'rel': external ? 'noopener noreferrer' : null
	}, [ text ]);
}

function doAction(btn, promise, okMsg) {
	if (btn)
		btn.disabled = true;
	return promise.then(function(res) {
		if (okMsg)
			notify(okMsg, 'success');
		return res;
	}).catch(function(err) {
		notify(err.message || String(err), 'danger');
	}).finally(function() {
		if (btn)
			btn.disabled = false;
	});
}

function confirm(text) {
	return new Promise(function(resolve) {
		ui.showModal(_('请确认'), [
			E('p', { 'style': 'white-space:pre-wrap' }, [ text ]),
			E('div', { 'class': 'right' }, [
				E('button', {
					'class': 'cbi-button',
					'click': function() { ui.hideModal(); resolve(false); }
				}, [ _('取消') ]),
				' ',
				E('button', {
					'class': 'cbi-button cbi-button-apply',
					'click': function() { ui.hideModal(); resolve(true); }
				}, [ _('确定') ])
			])
		]);
	});
}

/* Simple stacked bar chart of the last 24 hours. */
function chart(queries, blocked) {
	var max = 1, bars = [], labels = [];

	(queries || []).forEach(function(v) { if (v > max) max = v; });

	for (var i = 0; i < (queries || []).length; i++) {
		var q = queries[i] || 0, b = (blocked && blocked[i]) || 0;
		var qh = Math.max(q > 0 ? 1 : 0, Math.round(q / max * 100));
		var bh = q > 0 ? Math.round(b / q * 100) : 0;
		var ago = (queries.length - 1 - i);

		bars.push(E('div', {
			'style': 'flex:1;height:100%;display:flex;flex-direction:column;justify-content:flex-end;',
			'title': _('%s 小时前：%d 次查询，%d 次拦截').format(ago, q, b)
		}, [
			E('div', {
				'style': 'width:100%;height:%d%%;background:#4a90d9;position:relative;border-radius:1px 1px 0 0;'.format(qh)
			}, bh > 0 ? [
				E('div', {
					'style': 'position:absolute;left:0;bottom:0;width:100%;height:%d%%;background:#e05252;'.format(bh)
				})
			] : [])
		]));
	}

	return E('div', {}, [
		E('div', {
			'style': 'display:flex;align-items:flex-end;gap:2px;height:90px;background:#f4f5f7;padding:6px;border-radius:4px'
		}, bars),
		E('div', {
			'style': 'display:flex;justify-content:space-between;color:#888;font-size:90%%;margin-top:3px'
		}, [ E('span', {}, [ _('24 小时前') ]), E('span', {}, [ _('现在') ]) ]),
		E('div', { 'style': 'color:#888;font-size:90%%;margin-top:4px' }, [
			E('span', { 'style': 'display:inline-block;width:10px;height:10px;background:#4a90d9;margin-right:4px' }),
			_('全部查询'),
			E('span', { 'style': 'display:inline-block;width:10px;height:10px;background:#e05252;margin:0 4px 0 12px' }),
			_('已拦截')
		])
	]);
}

/* AdGuard Home returns top lists as [ {"name": count}, ... ] */
function topList(items) {
	if (!items || !items.length)
		return E('div', { 'style': 'color:#888' }, [ _('暂无数据') ]);

	var max = 1;
	var entries = items.map(function(it) {
		if (typeof(it) === 'object' && it != null) {
			var k = Object.keys(it)[0];
			return { name: k, count: it[k] || 0 };
		}
		return { name: String(it), count: 0 };
	});
	entries.forEach(function(e) { if (e.count > max) max = e.count; });

	return E('table', { 'class': 'table', 'style': 'width:100%' }, entries.map(function(e) {
		return E('tr', {}, [
			E('td', { 'style': 'width:60%;word-break:break-all;padding:2px 4px' }, [ e.name ]),
			E('td', { 'style': 'width:40%;padding:2px 4px' }, [
				E('div', {
					'style': 'background:#e3ecf7;border-radius:2px;height:14px;position:relative'
				}, [
					E('div', {
						'style': 'background:#4a90d9;height:100%%;width:%d%%;border-radius:2px'.format(Math.round(e.count / max * 100))
					}),
					E('span', {
						'style': 'position:absolute;right:4px;top:0;font-size:80%;color:#333'
					}, [ fmtNum(e.count) ])
				])
			])
		]);
	}));
}

return baseclass.extend({
	status: status,
	service: service,
	apiGet: apiGet,
	apiPost: apiPost,
	apiTry: apiTry,
	creds: creds,
	userPassword: userPassword,
	apiEndpoint: apiEndpoint,
	serviceConf: serviceConf,
	confRead: confRead,
	confCheck: confCheck,
	confWrite: confWrite,
	confSetDnsPort: confSetDnsPort,
	confBackups: confBackups,
	confRestore: confRestore,
	syslog: syslog,
	fmtNum: fmtNum,
	fmtDuration: fmtDuration,
	fmtDateTime: fmtDateTime,
	fmtPercent: fmtPercent,
	notify: notify,
	row: row,
	section: section,
	button: button,
	badge: badge,
	link: link,
	doAction: doAction,
	confirm: confirm,
	chart: chart,
	topList: topList
});
