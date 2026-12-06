/*
 * Copyright 2011 Manuel Munz <freifunk at somakoma dot de>
 * Licensed to the public under the Apache License 2.0.
 */

'use strict';
'require baseclass';
'require statistics.pluginUtil as pluginUtil';

return baseclass.extend({
	title: _('Disk Usage'),

	/* "data2 (/mnt/data2, sdd1)": partition ID with mount point and kernel name */
	instanceTitles(instances) {
		this._labels = pluginUtil.partitionLabels(instances);
		return this._labels;
	},

	async rrdargs(graph, host, plugin, plugin_instance, dtype) {
		const labels = await (this._labels || pluginUtil.partitionLabels([ plugin_instance ]));
		const name = labels[plugin_instance] || plugin_instance;

		return [{
			title: "%H: Disk I/O operations on " + name,
			vlabel: "Operations/s",
			number_format: "%5.1lf%sOp/s",

			data: {
				types: [ "disk_ops" ],
				sources: {
					disk_ops: [ "read", "write" ],
				},

				options: {
					disk_ops__read: {
						title: "Reads",
						color: "00ff00",
						flip : false
					},

					disk_ops__write: {
						title: "Writes",
						color: "ff0000",
						flip : true
					}
				}
			}
		}, {
			title: "%H: Disk I/O bandwidth on " + name,
			vlabel: "Bytes/s",
			number_format: "%5.1lf%sB/s",

			detail: true,

			data: {
				types: [ "disk_octets" ],
				sources: {
					disk_octets: [ "read", "write" ]
				},
				options: {
					disk_octets__read: {
						title: "Read",
						color: "00ff00",
						flip : false
					},
					disk_octets__write: {
						title: "Write",
						color: "ff0000",
						flip : true
					}
				}
			}
		}];
	},

	hasInstanceDetails: true
});
