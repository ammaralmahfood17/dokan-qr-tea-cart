# استكانـه — menu extraction

**Source:** <https://www.dokanstore.xyz/astk-anh/menu/table-1>  
**Accessed:** 14 August 2026  
**Context shown by source:** `TABLE·01`; the menu identifies the business as **استكـانه** and presents Arabic customer ordering with an English-language toggle.

## المشروبات الباردة

| الصنف | السعر (د.ب) |
|---|---:|
| موهيتو كركديه | 1.100 |
| كركديه استكانـه | 0.800 |
| حليب ورد | 0.500 |
| سقنجر موهيتو | 1.100 |
| آيس تي | 1.000 |
| حليب زعفران | 0.800 |
| سلاش نعناع | 0.900 |
| سلاش توت | 0.900 |

## المشروبات الساخنة

| الصنف | السعر (د.ب) |
|---|---:|
| دم الغزال | 0.100 |
| كرك | 0.100 |
| حامض استكانة | 0.100 |
| كستر | 0.200 |
| كستر شعيرية | 0.200 |
| مهليبة الفستق | 0.200 |
| مهليبة العيش | 0.200 |
| سحلب | 0.300 |
| حامض أحمراني | 0.200 |

The page exposes exactly two category controls—**المشروبات الباردة** and **المشروبات الساخنة**—and the full-page capture returned the 17 products recorded above. The English toggle was visible but did not switch during automated capture, so English product labels remain an explicit localization task rather than verified source data.

## QR table-context verification

The Estikanh table-order page now resolves its active table and catalog through a server-side zone lookup using an opaque QR token. Browser verification confirmed that a valid token displays **الطاولة 01** and the server-provided 17-item catalog, while a manually altered token displays only the invalid-QR state and no orderable table context.

## Manual POS validation

The staff POS page supports direct sale entry without a customer QR scan. Browser verification added one Karak item, accepted BHD 0.500 cash against a BHD 0.100 total, calculated BHD 0.400 change, and displayed the completed cash-sale state. The interface supports table, vehicle, and walk-in modes; vehicle mode collects the required vehicle number and color fields.
