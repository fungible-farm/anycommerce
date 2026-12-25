// Written by `just vega-build` (VEGA_SOURCE=probe|storefront|https://...).
export const SOURCE_URI = 'file:///pkg/assets/probe.html';
// Spike only: the host app forwards every page message here so results can be read off the
// Virtual Device (QEMU user networking maps 10.0.2.2 to the Mac's loopback). '' disables.
export const REPORT_URL = 'http://10.0.2.2:8787/report';
