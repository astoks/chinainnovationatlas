/* Teaser map — draws the atlas's composite index across all 369 prefectures.

   Standalone on purpose: the teaser is exported as a flat PNG for a website, so
   it must not depend on the atlas page's runtime. It reads the same source files
   and rebuilds the composite the same way (equal-weight percentile of whatever
   layers are sourced for a prefecture), so the picture is the real data. */

const RAMP = ['#e6e3e2','#f6d3cb','#ffab97','#ff7f66','#f0492b','#c41f06','#7c1405'];
const NODATA = '#dedbda';
const GEO_BUNDLE = 'data/geo/boundaries.json';
const GEO_REMOTE = 'https://geo.datav.aliyun.com/areas_v3/bound/';
const SPECIAL = [110000,120000,310000,500000,810000,820000];

const RESEARCH = ['ai','nev','biotech','semis','robotics'];

async function loadGeometry(){
  try {
    const r = await fetch(GEO_BUNDLE);
    if (r.ok) return decodeBundle(await r.json());
  } catch(e){}
  return fetchRemote();
}

function decodeBundle(b){
  const q = b.q, prov = [], pref = [];
  for (const f of b.f){
    const polys = f.g.map(poly => poly.map(flat => {
      const ring = new Array(flat.length/2);
      let x = flat[0], y = flat[1];
      ring[0] = [x/q, y/q];
      for (let i=2, j=1; i<flat.length; i+=2, j++){ x += flat[i]; y += flat[i+1]; ring[j] = [x/q, y/q]; }
      return ring;
    }));
    (f.k ? prov : pref).push({ ad: f.a, polys });
  }
  return { prov, pref };
}

const toPolys = f => {
  const g = f.geometry;
  return g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
};

async function fetchRemote(){
  const provFC = await (await fetch(GEO_REMOTE + '100000_full.json')).json();
  const keep = provFC.features.filter(f => {
    const ad = String(f.properties.adcode || '');
    return ad !== '100000' && ad !== '710000' && !ad.includes('_');
  });
  const prov = keep.map(f => ({ ad:+f.properties.adcode, polys: toPolys(f) }));
  const pref = [];
  for (const code of SPECIAL){
    const f = keep.find(x => +x.properties.adcode === code);
    if (f) pref.push({ ad: code, polys: toPolys(f) });
  }
  const normal = keep.map(f => +f.properties.adcode).filter(c => !SPECIAL.includes(c));
  await Promise.all(normal.map(async code => {
    try {
      const fc = await (await fetch(`${GEO_REMOTE}${code}_full.json`)).json();
      fc.features.forEach(f => {
        if (+f.properties.adcode !== code) pref.push({ ad:+f.properties.adcode, polys: toPolys(f) });
      });
    } catch(e){}
  }));
  return { prov, pref };
}

/* Composite: percentile-rank each sourced layer independently, then average the
   layers a prefecture actually has. Same rule as the atlas — a prefecture is not
   penalised for a layer that does not exist yet. */
function percentile(values){
  const nz = Object.entries(values).filter(e => e[1] > 0).sort((a,b) => a[1]-b[1]);
  const out = {};
  nz.forEach(([ad], i) => { out[ad] = nz.length < 2 ? 100 : (i/(nz.length-1))*100; });
  return out;
}

async function loadComposite(){
  const layers = [];
  for (const s of RESEARCH){
    try {
      const j = await (await fetch(`data/sources/research.${s}.2025.json`)).json();
      const v = {};
      for (const [k, o] of Object.entries(j)) if (/^\d+$/.test(k)) v[k] = o.value;
      layers.push(percentile(v));
    } catch(e){}
  }
  try {
    const cac = await (await fetch('data/sources/ai.cac_filings.json')).json();
    const v = {};
    (cac.filings || cac.rows || []).forEach(f => { if (f.ad) v[f.ad] = (v[f.ad]||0)+1; });
    if (Object.keys(v).length) layers.push(percentile(v));
  } catch(e){}

  const comp = {};
  for (const L of layers){
    for (const [ad, p] of Object.entries(L)){
      (comp[ad] = comp[ad] || []).push(p);
    }
  }
  const out = {};
  for (const [ad, arr] of Object.entries(comp)) out[ad] = arr.reduce((a,b)=>a+b,0)/arr.length;
  return out;
}

const color = v => v == null ? NODATA : RAMP[Math.min(RAMP.length-1, Math.floor(v/100*RAMP.length))];

function draw(geo, comp){
  const cv = document.getElementById('map');
  const ctx = cv.getContext('2d');
  const W = cv.width, H = cv.height;

  /* Bound the mainland only. Hainan and the южные islands would otherwise pull
     the frame south and shrink the part of the map that carries the data. */
  const LNG0 = 73.5, LNG1 = 135.2, LAT0 = 17.5, LAT1 = 53.8;
  /* Mercator y must come back in DEGREES to match x, or the whole country
     collapses to a horizontal line. */
  const latR = l => Math.log(Math.tan(Math.PI/4 + l*Math.PI/360)) * 180/Math.PI;
  const y0 = latR(LAT1), y1 = latR(LAT0);
  const sx = W/(LNG1-LNG0), sy = H/(y0-y1);
  const s = Math.min(sx, sy) * 1.10;
  const ox = W/2 - ((LNG0+LNG1)/2 - LNG0)*s - 74;
  const oy = H/2 - (y0 - (y0+y1)/2)*s + 26;
  const X = lng => ox + (lng-LNG0)*s;
  const Y = lat => oy + (y0 - latR(lat))*s;

  const path = polys => {
    ctx.beginPath();
    for (const poly of polys){
      for (const ring of poly){
        ring.forEach((p, i) => { const x = X(p[0]), y = Y(p[1]); i ? ctx.lineTo(x,y) : ctx.moveTo(x,y); });
        ctx.closePath();
      }
    }
  };

  ctx.clearRect(0,0,W,H);
  ctx.lineJoin = ctx.lineCap = 'round';

  for (const f of geo.pref){
    path(f.polys);
    ctx.fillStyle = color(comp[f.ad]);
    ctx.fill('evenodd');
    ctx.strokeStyle = 'rgba(243,242,242,.85)';
    ctx.lineWidth = 1.1;
    ctx.stroke();
  }
  for (const f of geo.prov){
    path(f.polys);
    ctx.strokeStyle = 'rgba(32,30,29,.42)';
    ctx.lineWidth = 2.1;
    ctx.stroke();
  }

  document.getElementById('sw').innerHTML =
    RAMP.map(c => `<i style="background:${c}"></i>`).join('');

  /* Hand the drawing off to an <img>: this page exists to be captured, and a
     live canvas does not survive a DOM-rerender screenshot. */
  const img = new Image();
  img.src = cv.toDataURL('image/png');
  img.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover';
  img.onload = () => { document.body.dataset.ready = '1'; };
  cv.replaceWith(img);
}

(async () => {
  const [geo, comp] = await Promise.all([loadGeometry(), loadComposite()]);
  draw(geo, comp);
})();
