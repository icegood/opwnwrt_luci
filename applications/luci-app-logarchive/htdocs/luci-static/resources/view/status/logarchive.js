'use strict';
'require view';
'require fs';
'require ui';
'require form';
'require uci';
'require dom';

var HELPER = '/usr/libexec/luci-logarchive';


return view.extend({
	load: function() {
		return Promise.all([
			fs.exec_direct(HELPER, [ 'list' ]).catch(function() { return ''; }).then(function(out) {
				return (out || '').trim().split(/\n/).filter(Boolean).map(function(l) {
					var f = l.split(/\t/);
					return { id: f[0], label: f[1], size: +f[2] || 0, group: f[3] || f[1] };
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
			_('The main log (System > System > Logging > Write system log to file) and its .old rotation are always listed. Add any other file here: type it, or Browse… for a file (or a folder, which becomes the glob folder/*); a path may be a shell glob, e.g. /mnt/sdcard/logs/system/system-until-*.log.gz (each match becomes an entry, newest name first; .gz is decompressed). Save & Apply, then the lists below refresh.'));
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
		o.placeholder = '/mnt/sdcard/logs/system/system-until-*.log.gz';
		o.validate = function(id, v) { return (!v || v.charAt(0) == '/') ? true : _('Absolute path required'); };
		/* text field (type a path or glob) plus a file browser that fills it in */
		o.renderWidget = function(section_id, option_index, cfgvalue) {
			var field = form.Value.prototype.renderWidget.apply(this, arguments),
			    input = field.querySelector('input'),
			    slot = E('span', { 'style': 'margin-left:.5em' }),
			    cur = (cfgvalue || '').replace(/\/[^\/]*$/, '');

			new ui.FileUpload(null, {
				root_directory: '/',
				initial_directory: (cur.charAt(0) == '/' && cur.indexOf('*') < 0) ? cur : '/mnt/sdcard/logs',
				select: [ 'file', 'dir' ],
				show_hidden: true,
				enable_upload: false,
				enable_remove: false,
				enable_download: false
			}).render().then(function(el) {
				var btn = el.querySelector('.open-file-browser');
				if (btn) btn.textContent = _('Browse…');
				el.addEventListener('cbi-fileupload-select', function(ev) {
					/* a file as is; a folder becomes the glob <folder>/* to narrow by hand */
					input.value = (ev.detail.type == 'directory')
						? ev.detail.path.replace(/\/+$/, '') + '/*' : ev.detail.path;
					input.dispatchEvent(new Event('change', { bubbles: true }));
					input.dispatchEvent(new Event('blur'));
					if (btn) btn.textContent = _('Browse…');
				});
				slot.appendChild(el);
			});

			return E('div', { 'style': 'display:flex; align-items:flex-start; flex-wrap:wrap' }, [ field, slot ]);
		};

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

		/* Source = configured group (or ALL / pick a file), File = one file of that group */
		var groups = [];
		sources.forEach(function(s) {
			if (groups.indexOf(s.group) < 0) groups.push(s.group);
		});

		var sel = E('select', { 'class': 'cbi-input-select', 'style': 'max-width:20em' },
			[ E('option', { 'value': 'ALL' }, _('ALL listed files (main log last)')) ].concat(
			groups.map(function(g, i) {
				var n = sources.filter(function(s) { return s.group == g; }).length;
				return E('option', { 'value': 'g' + i }, n > 1 ? '%s (%d)'.format(g, n) : g);
			}), [ E('option', { 'value': 'PICK' }, _('Pick a file…')) ]));

		var file = E('select', { 'class': 'cbi-input-select', 'style': 'max-width:32em' });

		var picker = new ui.FileUpload(null, {
			root_directory: '/',
			initial_directory: '/mnt/sdcard/logs',
			show_hidden: true,
			enable_upload: false,
			enable_remove: false,
			enable_download: false
		});
		var pickerBox = E('span', { 'style': 'display:none' });

		var fillFiles = function() {
			var g = groups[+sel.value.substring(1)];
			dom.content(file, sources.filter(function(s) { return s.group == g; }).map(function(s) {
				var label = (s.label.indexOf(g + ': ') == 0) ? s.label.substring(g.length + 2) : s.label;
				return E('option', { 'value': s.id }, '%s — %1024.1mB'.format(label, s.size));
			}));
		};

		var target = function() {
			if (sel.value == 'ALL') return 'ALL';
			if (sel.value == 'PICK') return picker.getValue() || null;
			return file.value || null;
		};

		var updateControls = function() {
			var grp = sel.value.charAt(0) == 'g';
			if (grp) fillFiles();
			file.style.display = grp ? '' : 'none';
			pickerBox.style.display = (sel.value == 'PICK') ? '' : 'none';
		};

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
			var t = target();
			if (!t) {
				status.textContent = _('Select a file first.');
				return Promise.resolve();
			}
			var args = [ 'show', t, String(lines.value) ];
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
		sel.addEventListener('change', function() {
			updateControls();
			if (sel.value == 'PICK' && !picker.getValue())
				status.textContent = _('Click "Select file…" and choose any file (.gz is decompressed).');
			else
				load();
		});
		file.addEventListener('change', load);
		lines.addEventListener('change', load);

		var btn = E('button', { 'class': 'cbi-button cbi-button-action', 'click': ui.createHandlerFn(self, load) }, _('Show'));

		var viewer = E('div', { 'class': 'cbi-section' }, [
			E('h3', {}, _('View')),
			E('div', { 'class': 'cbi-section-descr' }, _('Choose a source, then a file of it; or "Pick a file…" to open any file on the router. Large files are filtered and tailed on the router.')),
			E('div', { 'style': 'display:flex; flex-wrap:wrap; gap:.5em; align-items:center; margin:1em 0' },
				[ sel, file, pickerBox, preset, re, lines, btn, status ]),
			box
		]);

		/* default: main log, last 1000 lines */
		if (groups.length) sel.value = 'g0';
		updateControls();
		load();

		return Promise.all([ m.render(), picker.render() ]).then(function(r) {
			r[1].addEventListener('cbi-fileupload-select', load);
			pickerBox.appendChild(r[1]);
			return E('div', {}, [ E('h2', {}, _('Previous Logs')), r[0], viewer ]);
		});
	}
});
