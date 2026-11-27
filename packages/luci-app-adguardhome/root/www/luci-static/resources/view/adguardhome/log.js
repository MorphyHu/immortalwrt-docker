'use strict';
'require view';
'require poll';
'require dom';
'require ui';
'require view.adguardhome.common as agh';

return view.extend({
	load: function() {
		return agh.syslog(400);
	},

	render: function(res) {
		var out = E('textarea', {
			'readonly': 'readonly',
			'wrap': 'off',
			'spellcheck': 'false',
			'rows': 24,
			'style': 'width:100%;height:520px;font-family:monospace;font-size:88%'
		}, [ (res && res.lines) || '' ]);

		var autoScroll = E('input', { 'type': 'checkbox', 'checked': '' });
		var counter = E('span', { 'style': 'color:#888;font-size:90%' });

		var refresh = function() {
			return agh.syslog(400).then(function(r) {
				var text = (r && r.lines) || '';
				var atBottom = (out.scrollTop + out.clientHeight >= out.scrollHeight - 10);
				if (text !== out.value) {
					out.value = text;
					if (autoScroll.checked || atBottom)
						out.scrollTop = out.scrollHeight;
				}
				counter.textContent = _('共 %d 行，每 5 秒自动刷新').format(text ? text.split('\n').length : 0);
			}).catch(function(err) {
				counter.textContent = String(err.message || err);
			});
		};

		poll.add(refresh, 5);

		return E('div', {}, [
			E('h2', {}, [ _('AdGuard Home 日志') ]),
			E('div', { 'class': 'cbi-section' }, [
				E('div', { 'class': 'cbi-section-descr' }, [
					_('这里显示的是 procd 收集的 AdGuard Home 服务输出（系统日志）。'),
					_('更详细的上游/查询日志请在 AdGuard Home 控制台的「查询日志」中查看，或在配置文件中把 log.verbose 设为 true。')
				]),
				E('div', { 'style': 'display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:8px 0' }, [
					agh.button(_('立即刷新'), 'cbi-button-neutral', function(ev) {
						return agh.doAction(ev.target, refresh());
					}),
					E('label', { 'style': 'display:flex;align-items:center;gap:4px' }, [ autoScroll, _('自动滚动到底部') ]),
					counter
				]),
				out,
				E('div', { 'style': 'margin-top:8px' }, [
					agh.link(L.url('admin/services/adguardhome/overview'), _('返回概览')),
					' | ',
					agh.link(L.url('admin/services/adguardhome/settings'), _('服务设置'))
				])
			])
		]);
	},

	handleSaveApply: null,
	handleSave: null,
	handleReset: null
});
