'use strict';
'require view';
'require fs';
'require ui';
'require form';
'require uci';

var HELPER = '/usr/libexec/luci-logarchive';


return view.extend({
	load: function() {
		return Promise.all([
			fs.exec_direct(HELPER, [ 'list' ]).catch(function() { return ''; }).then(function(out) {
				return (out || '').trim().split(/\n/).filter(Boolean).map(function(l) {
					var f = l.split(/\t/);
					return { id: f[0], label: f[1], size: +f[2] || 0 };
				});
			}),
			uci.load('luci_logarchive').catch(function() {})
		]);
	},

	render: function(data) {
		var self = this, m, sec, o, sources = data[0];

		var PRESETS = [ [ _('No filter'), '' ] ].concat(
			uci.sections('luci_logarchive', 'filter').filter(function(f) {
				return f.enabled != '0' && f.regex;
			}).map(function(f) {
				return [ f.name || f.regex, f.regex ];
			}));

		m = new form.Map('luci_logarchive', null,
			_('The main log (System > System > Logging > Write system log to file) and its .old rotation are always listed. Add any other file here; a path may be a shell glob, e.g. /mnt/sdcard/logs/system-until-*.log.gz (each match becomes an entry, newest name first; .gz is decompressed). Save & Apply, then the lists below refresh.'));
		sec = m.section(form.GridSection, 'source', _('Additional log files'));
		sec.addremove = true;
		sec.anonymous = true;
		sec.sortable = true;
		sec.nodescriptions = true;
		o = sec.option(form.Flag, 'enabled', _('Enabled'));
		o.default = o.enabled;
		o.editable = true;
		o = sec.option(form.Value, 'name', _('Name'));
		o.editable = true;
		o.rmempty = false;
		o = sec.option(form.Value, 'path', _('Path or glob'));
		o.editable = true;
		o.rmempty = false;
		o.placeholder = '/mnt/sdcard/logs/system-until-*.log.gz';
		o.validate = function(id, v) { return (!v || v.charAt(0) == '/') ? true : _('Absolute path required'); };

		sec = m.section(form.GridSection, 'filter', _('Filter presets'),
			_('Named regular expressions offered in the filter dropdown (grep -iE, case-insensitive).'));
		sec.addremove = true;
		sec.anonymous = true;
		sec.sortable = true;
		sec.nodescriptions = true;
		o = sec.option(form.Flag, 'enabled', _('Enabled'));
		o.default = o.enabled;
		o.editable = true;
		o = sec.option(form.Value, 'name', _('Name'));
		o.editable = true;
		o.rmempty = false;
		o = sec.option(form.Value, 'regex', _('Regex'));
		o.editable = true;
		o.rmempty = false;
		o.validate = function(id, v) {
			if (!v) return true;
			try { new RegExp(v, 'i'); return true; } catch (e) { return _('Invalid regular expression'); }
		};

		var sel = E('select', { 'class': 'cbi-input-select', 'style': 'max-width:32em' },
			[ E('option', { 'value': 'ALL' }, _('ALL listed files (main log last)')) ].concat(
			sources.map(function(s) {
				return E('option', { 'value': s.id }, '%s — %1024.1mB'.format(s.label, s.size));
			})));

		var preset = E('select', { 'class': 'cbi-input-select' }, PRESETS.map(function(p, i) {
			return E('option', { 'value': i }, p[0]);
		}));

		var re = E('input', { 'class': 'cbi-input-text', 'type': 'text', 'style': 'width:28em',
			'placeholder': _('Regex filter, case-insensitive (grep -iE)') });

		preset.addEventListener('change', function() { re.value = PRESETS[+preset.value][1]; });

		var lines = E('select', { 'class': 'cbi-input-select' }, [ 200, 1000, 5000, 20000, 50000 ].map(function(n) {
			return E('option', { 'value': n }, _('last %d lines').format(n));
		}));
		lines.value = 1000;

		var status = E('span', { 'style': 'margin-left:1em' });

		var box = E('textarea', {
			'id': 'logarchive', 'readonly': 'readonly', 'wrap': 'off',
			'style': 'width:100%; font-family:monospace; font-size:12px',
			'rows': 35
		});

		var load = function() {
			var args = [ 'show', sel.value, String(lines.value) ];
			if (re.value) args.push(re.value);
			status.textContent = _('Loading…');
			box.value = '';
			return fs.exec_direct(HELPER, args).then(function(out) {
				out = out || '';
				var n = out ? out.replace(/\n$/, '').split(/\n/).length : 0;
				box.value = out || _('No matching lines.');
				box.scrollTop = box.scrollHeight;
				status.textContent = _('%d lines shown').format(n);
			}).catch(function(e) {
				status.textContent = '';
				ui.addNotification(null, E('p', {}, _('Unable to load log: %s').format(e.message)));
			});
		};

		re.addEventListener('keydown', function(ev) { if (ev.key == 'Enter') load(); });
		sel.addEventListener('change', load);
		lines.addEventListener('change', load);

		var btn = E('button', { 'class': 'cbi-button cbi-button-action', 'click': ui.createHandlerFn(self, load) }, _('Show'));

		var viewer = E('div', { 'class': 'cbi-section' }, [
			E('h3', {}, _('View')),
			E('div', { 'class': 'cbi-section-descr' }, _('Large files are filtered and tailed on the router.')),
			E('div', { 'style': 'display:flex; flex-wrap:wrap; gap:.5em; align-items:center; margin:1em 0' },
				[ sel, preset, re, lines, btn, status ]),
			box
		]);

		/* default: main log, last 1000 lines */
		if (sources.length) sel.value = sources[0].id;
		load();

		return m.render().then(function(mapEl) {
			return E('div', {}, [ E('h2', {}, _('Previous Logs')), mapEl, viewer ]);
		});
	}
});
