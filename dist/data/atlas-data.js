/* ═══════════════════════════════════════════════════════════════════
   Atlas DataLayer — the source-agnostic seam.

   Every kind of data enters here the SAME way: as a "source" that,
   given a list of adcodes, returns { adcode: value } for one
   (sector, indicator) cell. The kind of source is just a fetch strategy:

     type:"static"  → a JSON file in this project (hand-built, or the
                       output of a scraper/ETL you commit)
     type:"api"     → a live endpoint returning { adcode: value }
     type:"inline"  → values embedded directly in the manifest

   Add a new source by dropping an entry in data/sources.json. The map
   code never changes. Each overlaid value is tagged with provenance so
   a profile can cite where the number came from, and modelled
   placeholders are flagged (confidence:"modelled") until a real source
   replaces them.
   ═══════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  const round = Math.round;

  async function fetchSource(src) {
    if (src.type === 'inline') return src.values || {};
    if (src.type === 'static' || src.type === 'api') {
      const res = await fetch(src.url, src.init || {});
      if (!res.ok) throw new Error(`${src.id}: HTTP ${res.status}`);
      const json = await res.json();
      // Accept { adcode: value } or { adcode: { value, note } }
      return src.pick ? src.pick(json) : json;
    }
    throw new Error(`${src.id}: unknown source type "${src.type}"`);
  }

  const DataLayer = {
    _sources: [],

    /** Register one source definition (see data/sources.json for shape). */
    register(def) { this._sources.push(def); return this; },

    /** Load the manifest listing every source to overlay. Missing = model only. */
    async loadManifest(url = 'data/sources.json') {
      try {
        const res = await fetch(url);
        if (!res.ok) return [];
        const list = await res.json();
        list.forEach(d => this.register(d));
        return list;
      } catch (e) {
        console.warn('DataLayer: no manifest, running on model only.', e);
        return [];
      }
    },

    /**
     * Build the city dataset for a set of adcodes.
     *   modelFn(adcode) → { sec, index, g }  (the deterministic placeholder)
     *   opts.sectorIds  → ids used to recompute the composite index
     *   opts.onProgress → status string callback
     * Returns { adcode: record }, each record carrying rec.meta provenance.
     */
    async build(adcodes, modelFn, opts = {}) {
      const sectorIds = opts.sectorIds || [];
      const onProgress = opts.onProgress || (() => {});

      // 1. baseline: model everything, mark every cell as modelled
      const out = {};
      adcodes.forEach(ad => {
        const rec = modelFn(ad);
        rec.meta = {}; // "sector.indicator" (or "city.indicator") -> { source, label, confidence }
        for (const sid of sectorIds)
          for (const ind of ['score', 'firms', 'invest', 'patents', 'pubs', 'facilities'])
            rec.meta[`${sid}.${ind}`] = { source: 'model', label: 'Modelled placeholder', confidence: 'modelled' };
        for (const f of ['gdp', 'pop', 'gdppc', 'secondary'])
          rec.meta[`econ.${f}`] = { source: 'model', label: 'Modelled placeholder', confidence: 'modelled' };
        out[ad] = rec;
      });

      // 2. overlay each real source over the baseline
      let done = 0;
      for (const src of this._sources) {
        done++;
        onProgress(`Applying data source ${done}/${this._sources.length}: ${src.label || src.id}`);
        let values;
        try {
          values = await fetchSource(src);
        } catch (e) {
          console.warn('DataLayer: source failed, skipping —', src.id, e);
          continue;
        }
        const meta = { source: src.id, label: src.label || src.id, confidence: src.confidence || 'reported' };
        const orphans = [];
        for (const key in values) {
          const ad = +key;
          const rec = out[ad];
          if (!rec) { if (/^\d+$/.test(key)) orphans.push(key); continue; }
          const entry = values[key];

          if (src.scope === 'econ') {
            // file shape: adcode -> { gdp, pop, ... } (each field a number or {value,note})
            const fields = (entry && typeof entry === 'object' && !('value' in entry))
              ? entry : { [src.indicator]: entry };
            for (const fld in fields) {
              if (fld === 'note') continue;
              let fv = fields[fld], note = entry && entry.note;
              if (fv && typeof fv === 'object') { note = fv.note; fv = fv.value; }
              if (fv == null || Number.isNaN(+fv)) continue;
              if (!rec.econ) rec.econ = {};
              rec.econ[fld] = +fv;
              rec.meta[`econ.${fld}`] = { ...meta, note };
            }
          } else if (src.scope === 'city') {
            // file shape: adcode -> value | {value,note}; one city-wide indicator
            const value = (entry && typeof entry === 'object') ? entry.value : entry;
            if (value == null || Number.isNaN(+value)) continue;
            rec[src.indicator] = +value;
            rec.meta[`city.${src.indicator}`] = { ...meta, note: entry && entry.note };
          } else {
            if (!rec.sec[src.sector]) continue;
            const value = (entry && typeof entry === 'object') ? entry.value : entry;
            if (value == null || Number.isNaN(+value)) continue;
            rec.sec[src.sector][src.indicator] = +value;
            rec.meta[`${src.sector}.${src.indicator}`] = { ...meta, note: entry && entry.note };
          }
        }
        /* an adcode the atlas does not carry is a real coverage gap — a district code
           where the atlas holds a prefecture, or a unit outside the 369 — say so
           rather than dropping the rows and leaving modelled values in place */
        if (orphans.length) console.warn(
          `DataLayer: ${src.id} carries ${orphans.length} adcode(s) the atlas has no prefecture for — values dropped: ${orphans.slice(0,12).join(', ')}${orphans.length>12?` … +${orphans.length-12}`:''}`);
      }

      // 3. derive GDP per capita wherever gdp & pop are both present
      for (const ad in out) {
        const e = out[ad].econ;
        if (e && e.gdp != null && e.pop) e.gdppc = round(e.gdp / Math.max(e.pop, 0.2) * 10) / 10;
      }

      // 4. recompute composite index wherever scores may have changed
      if (sectorIds.length) {
        for (const ad in out) {
          const rec = out[ad];
          rec.index = round(sectorIds.reduce((a, s) => a + rec.sec[s].score, 0) / sectorIds.length);
        }
      }

      return out;
    },

    /** Coverage of real (non-modelled) cells, plus counts a single source can move. */
    coverage(dataset) {
      let real = 0, total = 0;
      const sources = new Set();
      for (const ad in dataset) {
        const m = dataset[ad].meta || {};
        for (const k in m) { total++; if (m[k].confidence !== 'modelled') { real++; sources.add(m[k].source); } }
      }
      return { real, total, pct: total ? real / total : 0, sources: sources.size };
    },
  };

  global.DataLayer = DataLayer;
})(window);
