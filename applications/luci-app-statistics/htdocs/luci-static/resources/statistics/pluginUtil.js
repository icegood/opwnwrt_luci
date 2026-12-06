'use strict';
'require baseclass';
'require form';
'require uci';
'require fs';

/**
 * Shared utilities for statistics plugin form generation
 */
return baseclass.extend({
	validateDate(section_id, value) {
		if (value == '')
			return true;
		if (value.match(/^[0-9]+(?:y|m|w|d|h|min|years?|months?|weeks?|days?|hours?)?$/))
			return true;
		return _('Expecting valid time range');
	},

	fillIntervalOption: function(o) {
			o.default = uci.get("luci_statistics", "collectd", "Interval");
			o.rmempty = true;
			o.optional = true;
			o.placeholder = '<number>y/mon/w/d/h/min/m/s';
			o.validate = this.validateDate;
			o.depends('enable', '1');
	},
	/**
	 * Add common options for plugins
	 * @param {Object} section - The form section
	 */
	addCommonOptions: function(section, omitInterval) {
		var o;
		o = section.option(form.Flag, 'enable', _('Enable this plugin'));

		if (!omitInterval) {
			o = section.option(form.Value, 'Interval', _('Interval'), _('Seconds if number. Defaults to overall interval'));
			this.fillIntervalOption(o);
		}

		return section;
	},

	addCommonTabOptions: function(section, tn, omitInterval) {
		var o;
		o = section.taboption(tn, form.Flag, 'enable', _('Enable this plugin'));

		if (!omitInterval) {
			o = section.taboption(tn, form.Value, 'Interval', _('Interval'), _('Seconds if number. Defaults to overall interval'));
			this.fillIntervalOption(o);
		}

		return section;
	},

	/**
	 * Stable disk IDs from collectd's disk-id.sh (serial, WWN or PARTUUID),
	 * which survive kernel renames (sda <-> sdb) on plug/unplug.
	 * @returns {Promise<Array<{kname: string, id: string, kind: string}>>}
	 *   kind is 'disk' or 'part'; empty if the map does not exist.
	 */
	loadDiskMap: async function() {
		const str = await L.resolveDefault(fs.read('/var/run/collectd-diskids'), '');
		return (str || '').split(/\n/)
			.map(line => line.trim().split(/\s+/))
			.filter(f => f.length >= 3)
			.map(f => ({ kname: f[0], id: f[1], kind: f[2] }));
	},

	/** Whole disks: stable IDs, or kernel names if there is no ID map. */
	loadDisks: async function() {
		const map = await this.loadDiskMap();
		if (map.length)
			return map.filter(e => e.kind == 'disk').map(e => e.id).sort();

		const diskList = await L.resolveDefault(fs.list('/sys/block/'), []);
		return diskList.map(d => d.name)
			.filter(n => /^(sd|hd|nvme|mmc|vd|cciss)/.test(n))
			.sort();
	},

	/**
	 * Display labels for disk IDs: "<id> (sdb)" for present disks,
	 * "<id> (not present)" for configured but absent ones.
	 * @returns {Promise<Object>} id -> label
	 */
	diskLabels: async function(ids) {
		const map = await this.loadDiskMap();
		const labels = {};
		for (const id of ids) {
			const e = map.find(e => e.id == id);
			if (e)
				labels[id] = '%s (%s)'.format(id, e.kname);
			else
				labels[id] = map.length ? _('%s (not present)').format(id) : id;
		}
		return labels;
	},

	/**
	 * Display labels for partition IDs (disk plugin instances) with their
	 * mount point and kernel name: "data2 (/mnt/data2, sdd1)",
	 * "swap (swap, sda4)", "<id> (sdb1)" if not mounted,
	 * "<id> (not present)" if absent.
	 * @returns {Promise<Object>} id -> label
	 */
	partitionLabels: async function(ids) {
		const [ map, parts, minfo, swaps ] = await Promise.all([
			this.loadDiskMap(),
			L.resolveDefault(fs.read('/proc/partitions'), ''),
			L.resolveDefault(fs.read('/proc/self/mountinfo'), ''),
			L.resolveDefault(fs.read('/proc/swaps'), '')
		]);

		const devOf = {};	/* kernel name -> "major:minor" */
		for (const line of (parts || '').split(/\n/)) {
			const f = line.trim().split(/\s+/);
			if (f.length == 4 && /^[0-9]+$/.test(f[0]))
				devOf[f[3]] = f[0] + ':' + f[1];
		}

		/* "major:minor" -> shortest mount point of the whole filesystem
		 * (bind mounts of subdirectories are skipped) */
		const mountOf = {};
		for (const line of (minfo || '').split(/\n/)) {
			const f = line.split(' ');
			if (f.length < 5 || f[3] != '/')
				continue;
			const mp = f[4].replace(/\\([0-7]{3})/g, (m, o) => String.fromCharCode(parseInt(o, 8)));
			if (mountOf[f[2]] == null || mp.length < mountOf[f[2]].length)
				mountOf[f[2]] = mp;
		}

		const swapOn = {};
		for (const line of (swaps || '').split(/\n/).slice(1)) {
			const dev = line.split(/\s+/)[0];
			if (dev)
				swapOn[dev.replace(/^\/dev\//, '')] = true;
		}

		const labels = {};
		for (const id of ids) {
			const e = map.find(e => e.id == id) || map.find(e => e.kname == id) ||
				(!map.length && devOf[id] ? { kname: id } : null);

			if (!e) {
				labels[id] = map.length ? _('%s (not present)').format(id) : id;
				continue;
			}

			const where = mountOf[devOf[e.kname]] || (swapOn[e.kname] ? _('swap') : null);
			labels[id] = (id == e.kname)
				? (where ? '%s (%s)'.format(id, where) : id)
				: (where ? '%s (%s, %s)'.format(id, where, e.kname) : '%s (%s)'.format(id, e.kname));
		}
		return labels;
	},

	selectedDisks: async function (sel_disks, reverted) {
		// unlike for children section of attributes, for general works simply via s.section:
		sel_disks = sel_disks || [];

		const selected = Array.isArray(sel_disks) ? sel_disks : [ sel_disks ];
		const inverted = reverted && reverted != '0';

		// none selected: all disks are monitored
		if (!inverted && selected.length)
			return selected;

		const allDisks = await this.loadDisks();
		return allDisks.filter(d => selected.indexOf(d) === -1);
	}
});
