'use strict';
'require baseclass';
'require fs';
'require form';
'require uci';
'require statistics.pluginUtil as pluginUtil';

// kernel names from /proc/partitions, used when there is no stable ID map
function procPartitions() {
	return fs.trimmed('/proc/partitions').then(function(str) {
		return (str || '').split(/\n/)
			.map(line => line.match(/^ +[0-9]+ +[0-9]+ +[0-9]+ (\S+)$/))
			.filter(m => m)
			.map(m => m[1]);
	});
}

return baseclass.extend({
	title: _('Disk Plugin Configuration'),
	description: _('The disk plugin collects detailed usage statistics for selected partitions or whole disks.'),

	addFormOptions(s) {
		let o;

		pluginUtil.addCommonOptions(s);

		o = s.option(form.DynamicList, 'Disks', _('Monitor disks and partitions'),
			_('When none selected, all disks will be monitored.'));
		o.depends('enable', '1');
		// disks and partitions by stable ID (disk-id.sh: serial, WWN or
		// PARTUUID; partitions <disk id>-part<N>), labelled with the kernel name
		o.load = async function(section_id) {
			const map = await pluginUtil.loadDiskMap();

			if (map.length)
				for (const e of map)
					this.value(e.id, '%s (%s)'.format(e.id, e.kname));
			else
				for (const name of await procPartitions())
					this.value(name);

			// configured devices that are unplugged right now
			for (const d of L.toArray(uci.get('luci_statistics', section_id, this.option)))
				if (!map.some(e => e.id == d))
					this.value(d, map.length ? _('%s (not present)').format(d) : d);

			return this.super('load', [section_id]);
		};

		o = s.option(form.Flag, 'IgnoreSelected', _('Monitor all except specified'));
		o.depends('enable', '1');
	},

	configSummary(section) {
		const disks = L.toArray(section.Disks);
		const invert = section.IgnoreSelected == '1';

		if (disks.length == 0)
			return _('Monitoring all disks');
		else if (invert)
			return N_(disks.length, 'Monitoring all but one disk', 'Monitoring all but %d disks').format(disks.length);
		else
			return N_(disks.length, 'Monitoring one disk', 'Monitoring %d disks').format(disks.length);
	}
});
