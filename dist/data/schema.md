# Atlas data model

Five entities. Everything is keyed to a **prefecture adcode** (GB/T 2260) so it joins to the
map geometry, and everything carries provenance so modelled placeholders never pass as
reported figures.

```
DevelopmentZone ──┬── Infrastructure   (facilities located inside / near the zone)
                  ├── Company          (firms anchored in the zone)
                  ├── Policy           (plans and incentives attached to the zone)
                  └── Statistics       (zone-level economic series, by year)
```

---

## 1. DevelopmentZone

`data/sources/zones.registry.json` → `zones[]`

| field | type | notes |
|---|---|---|
| `id` | string | stable slug, e.g. `etdz-beijing-etown`. Never renumber. |
| `cn` | string | 中文名称 as published in the catalogue |
| `en` | string | English name; official English name where the zone publishes one |
| `ad` | int\|null | prefecture adcode, **derived** from the city, county or district name in the zone name (see `adDerived`, `adFrom`). Null only for the 19 non-civil-division names |
| `scope` | enum | `prefecture` \| `province` — FTZs and some new areas span prefectures |
| `level` | enum | `national` \| `provincial` — approval authority (State Council vs provincial govt) |
| `type` | enum | `etdz` `hightech` `bonded` `epz` `border` `ftz` `newarea` `other` |
| `code` | string | 官方代码 from the catalogue (e.g. `G111001`) — the unique business key |
| `provAd` | int | province adcode, always set; the fallback when `ad` is null |
| `approved` | int | 批准年份; `approvedMonth` where published |
| `agency` | string | 管理机构 — the management committee or holding company that runs it |
| `area` | float\|null | 规划面积, km² |
| `industries` | string[] | 主导产业, as published |
| `ll` | [lat,lng] | representative point |
| `approxLL` | 0\|1 | 1 = district-level centroid, not a surveyed boundary point |
| `geometry` | GeoJSON\|null | boundary polygon. Null until 四至范围 shapefiles are sourced |
| `src` | string | source id in `sources.json` |

**Coverage.** The catalogue's own categories are 经济技术开发区, 高新技术产业开发区,
海关特殊监管区域, 边境/跨境经济合作区, 其他类型开发区 and 省级开发区; these map onto the
`type` vocabulary below. 2,524 of 2,543 zones are keyed to a prefecture: 1,112 from the
city name that prefixes the zone name, 1,321 by resolving a county or district name
against the 区划代码 division tree (`data/county_adcodes.json`), and 91 placed by hand.
The 19 left over are named after a state farm bureau, a port or an XPCC division rather
than a civil division and still aggregate at province level. `adDerived` on each zone
records which route placed it (`county-name`, `curated`, absent = city prefix).

**Type vocabulary** follows the six national categories in
《中国开发区审核公告目录》(2018年版) — 经济技术开发区, 高新技术产业开发区, 保税区,
出口加工区, 边境经济合作区, 其他 — plus two tracks the catalogue does not cover:
自由贸易试验区 (`ftz`) and 国家级新区 (`newarea`), which are approved separately.

### Geometry

The catalogue publishes names, areas and leading industries but **no coordinates**.
Boundaries live in a separate 《国家级开发区四至范围公告目录》 (MNR / MOHURD).
Until those are sourced, `geometry` is null and `ll` carries an `approxLL` flag.

---

## 2. Infrastructure

`zones.registry.json` → `infra[]`, plus the existing point layers.

| field | notes |
|---|---|
| `id`, `name` | |
| `kind` | `datacenter` `fab` `cloud_region` `ai_park` `v2x` `logistics` `port` |
| `ad` | prefecture |
| `zone` | zone id, or null if outside any registered zone |
| `ll`, `approxLL` | |
| `capacity` | `{ value, unit }` — MW for data centres, k wpm for fabs, TEU for ports |
| `operator` | |
| `src` | |

Existing layers that already populate this table:
`datacenters.points.json` (561 facilities, `kind: datacenter`) and
`semis.2026.json` → `points[]` (69 sites, `kind: fab` where `ty === 'fab'`).
Zone membership is resolved at load time by proximity to the zone point — a
placeholder for true point-in-polygon once `geometry` exists.

## 3. Company

`zones.registry.json` → `companies[]`, and `semis.2026.json` → `cities[].firms[]`.

| field | notes |
|---|---|
| `id`, `cn`, `en` | |
| `ad`, `zone` | |
| `ownership` | `soe_central` `soe_local` `private` `foreign` `jv` `institute` |
| `anchor` | bool — is this the zone's anchor tenant |
| `role` | sector role: `fab` `equip` `design` `osat` `state` `cust` |
| `sectors` | which atlas sectors it belongs to |
| `note` | prose description |

`ownership` distinguishes the four classes asked for — anchor firms, SOEs
(central vs local), local champions (`private` + `anchor`), and foreign firms.

## 4. Policy

| field | notes |
|---|---|
| `id`, `title` | |
| `scope` | `national` `province` `prefecture` `zone` |
| `ad`, `zone` | whichever the policy attaches to |
| `kind` | `fyp` `ai` `semis` `incentive` `other` |
| `year`, `plan` | e.g. `plan: "14th FYP"` |
| `instrument` | `tax` `land` `subsidy` `fund` `procurement` `talent` |
| `citation` | document number and issuing body |

## 5. Statistics

Long form, one row per (entity, indicator, year) so series extend without schema change.

| field | notes |
|---|---|
| `ad` \| `zone` | subject |
| `indicator` | `gdp` `fdi` `exports` `patents` `employment` |
| `year`, `value`, `unit` | |
| `src`, `confidence` | `reported` \| `estimated` \| `modelled` |

Prefecture-level GDP/population already load from `economy.2023.json`.
Zone-level series are published in 开发区统计公报 and provincial yearbooks,
per-zone rather than centrally — so this table fills in zone by zone, and
`value: null` means "not yet sourced", never zero.

---

## Provenance rule

Every value resolves through `data/atlas-data.js`, which attaches
`{ source, label, confidence }` per cell. A prefecture with no data reads as
**blank, not zero**. The only exception is an explicit surveyed zero (e.g. a
prefecture in the semiconductor survey with no wafer fabs).

## Pending sources

| what | where | status |
|---|---|---|
| 2,543-zone catalogue | NDRC 2018年第4号公告 | **ingested** — 552 national + 1,991 provincial, from a CSV extraction of the PDF |
| County→prefecture map | 统计用区划代码 division tree (GB/T 2260) | **ingested** — `data/county_adcodes.json`, 3,056 counties/districts → prefecture; placed 1,321 zones |
| Zone boundaries | 《国家级开发区四至范围公告目录》 | not located |
| Zone GDP/FDI/exports | 开发区统计公报, provincial yearbooks | per-zone, manual |
| Research output | OpenAlex Topics | `etl/openalex_research.mjs` — needs topic ids |
