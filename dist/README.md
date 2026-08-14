# China Innovation Atlas — beta build

A static site. No backend, no build step. Every figure on screen comes from a file in `data/`.

## Host it on GitHub Pages

1. Create a new repository.
2. Upload the **contents of this folder** to the repository root (not the folder itself).
3. Settings → Pages → Source: *Deploy from a branch* → branch `main`, folder `/ (root)` → Save.
4. Wait ~1 minute. The site appears at `https://<user>.github.io/<repo>/`.

Do not delete `.nojekyll`. Without it GitHub strips the `_ds/` folder, because Jekyll
ignores directories beginning with an underscore, and the deep-dive page loses its stylesheet.

## What is in here

| Path | What it is |
|---|---|
| `index.html` | The atlas — landing, national maps, 369 city profiles, seven sectors, four infrastructure layers |
| `semiconductor-ecosystem.html` | Site-level semiconductor survey |
| `deep-dive.html` | Deep-dive shell (most topics marked in preparation) |
| `teaser.html` | Standalone split teaser frame |
| `data/` | Every register the atlas reads, as JSON |
| `styles.css`, `_ds/` | Design system tokens and stylesheet |
| `assets/` | Logo and mark |

## Known limits of this beta

- **Administrative geometry is fetched live** from the Aliyun DataV GeoAtlas — 34 requests
  per first load, from a host outside your control. Running `node etl/boundaries.mjs` in the
  full project vendors it into one local file and removes the dependency; the ETL scripts are
  not in this build because they are not needed to serve the site. This is the main thing to
  fix before showing the beta widely, and it is the reason first paint can be slow.
- **Readers in mainland China** will find the Aliyun geometry fast and the unpkg-hosted
  Leaflet and Google Fonts slow or blocked. A mainland mirror needs an ICP filing.
- **The energy layer paints 23,005 plants** and takes roughly 2.8 s to draw. Known; the fix
  is lazy-loading sub-30 MW stations.
- **Some layers are modelled placeholders**, not registers — investment and patents in
  particular. They are labelled in the interface, but a beta reader may not notice the
  distinction, so say so when you share the link.
- **Licensing is unresolved for one source.** The GEM power-plant tracker is CC BY 4.0, but
  bulk redistribution may require approval, and this build redistributes it. Worth settling
  before the repository is public.

## Attribution

Administrative geometry © DataV.GeoAtlas (Aliyun). Power plants: WRI Global Power Plant
Database v1.3.0 and Global Energy Monitor. Research output: OpenAlex. Full per-figure
provenance is on the atlas's About view.
