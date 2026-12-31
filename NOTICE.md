# Notices and attribution

Mailharpoon's code is open source under the MIT license. The trained models are free for
non-commercial use under CC BY-NC 4.0 (https://creativecommons.org/licenses/by-nc/4.0/);
[LICENSE.md](LICENSE.md) lists their files. This file lists
third-party data and software that Mailharpoon uses or ships, where their licenses ask for
attribution, and a few sources we name voluntarily.

This list names the sources whose licences ask for attribution. The models also use data from
other sources under their own terms.

**How the data is used.** The datasets below were used to train or test Mailharpoon's models.
The repository ships the trained models (`src/lib/model/`); the models are derived from the data.
The repository also ships a popularity list derived from the Chrome UX Report
(`src/lib/data/crux-popular.json`, see below). The English message test sets are no longer part of
the repository.

## Data shipped with the service

- **Chrome UX Report (CrUX)** by Google: top origins worldwide and visited from Germany
  (https://developer.chrome.com/docs/crux). "CrUX datasets by Google are licensed under a Creative
  Commons Attribution 4.0 International License" (https://developer.chrome.com/docs/crux/methodology,
  https://creativecommons.org/licenses/by/4.0/). Obtained from the monthly lists at
  https://github.com/zakird/crux-top-lists (month 2026-11, commit
  a0a59c5ec8d35e19975f04c456719b14769698d7; SHA-256 of the files in `crux-popular.json`).
  Changes: origins reduced to registrable domains, global and German lists merged with the best
  rank bucket per domain, only buckets up to 100,000 kept (`scripts/build-popular.mts`; month, size
  and checksum in the file). Used to recognise well-known websites. The list is provided without
  warranty of any kind; being on it says that many people visit a site, not that it is safe.

- **Public Suffix List** (https://publicsuffix.org/list/), Mozilla Public License 2.0
  (https://mozilla.org/MPL/2.0/). `src/lib/data/public-suffixes.dat` holds the rules as the npm package `tldts` ships them,
  written by `scripts/export-psl.mjs`. The training code reads this file so that it splits addresses like the service.

## Data in the weekly evaluation

The weekly evaluation (`scripts/eval-weekly.mts`) downloads these lists on each run; they are not
stored in this repository.

- **Chrome UX Report (CrUX)** by Google: top origins visited from Germany
  (https://developer.chrome.com/docs/crux). "CrUX datasets by Google are licensed under a Creative
  Commons Attribution 4.0 International License" (https://developer.chrome.com/docs/crux/methodology,
  https://creativecommons.org/licenses/by/4.0/). Obtained from the monthly lists at
  https://github.com/zakird/crux-top-lists. Changes: a random sample from rank group 1,000,000, one
  origin per registrable domain, cleaned of domains on the bundled popularity list and of websites
  whose robots.txt does not let us in. Used as the legitimate websites.
- **phishunt.io**: phishing links, released into the public domain under CC0 1.0 (phishunt.io Terms
  of Service, section 7). Named voluntarily.

## Data in the shipped models

All shipped models are licensed **CC BY-NC 4.0** (see [LICENSE.md](LICENSE.md)). The terms of the
sources below stay as they are.

The phishing feeds each model learned from are named in its model card (`ml/*-card.json`).

### Domain model

- **PhiUSIIL Phishing URL (Website)**: Prasad, A. & Chandra, S. (2024). PhiUSIIL Phishing URL
  (Website) [Dataset]. UCI Machine Learning Repository.
  https://doi.org/10.1016/j.cose.2023.103545. Dataset page:
  https://archive.ics.uci.edu/dataset/967/phiusiil+phishing+url+dataset. License: CC BY 4.0
  (https://creativecommons.org/licenses/by/4.0/). Changes: used to train a model.
- **Chrome UX Report (CrUX)** by Google: top origins visited from Germany, used as legitimate
  examples (https://developer.chrome.com/docs/crux). License: CC BY 4.0
  (https://creativecommons.org/licenses/by/4.0/). Changes: used to train a model.
- **Tranco** list (https://tranco-list.eu/), used as legitimate examples. It combines several lists,
  among them:
  - the Chrome UX Report by Google, see above;
  - **Majestic Million** by Majestic (https://majestic.com/reports/majestic-million). License: CC BY
    3.0 (https://creativecommons.org/licenses/by/3.0/). Changes: used to train a model.
  - **Cloudflare Radar** by Cloudflare (https://radar.cloudflare.com/). License: CC BY-NC 4.0
    (https://creativecommons.org/licenses/by-nc/4.0/). Changes: used to train a model.
  - **Cisco Umbrella** popularity list, under its own terms.

### Platform model

- **PhiUSIIL Phishing URL (Website)**, see the domain model. License: CC BY 4.0. Changes: used to
  train a model.

### Page model

- **Phishing Website Dataset**: Putra, I Kadek Agus Ariesta (2023). Phishing Website Dataset.
  Zenodo. https://doi.org/10.5281/zenodo.8041387. License: CC BY 4.0
  (https://creativecommons.org/licenses/by/4.0/). Changes: used to train a model.
- **Tranco** list (https://tranco-list.eu/), used to select legitimate pages to open, with its parts:
  - **Chrome UX Report (CrUX)** by Google (https://developer.chrome.com/docs/crux). License: CC BY 4.0
    (https://creativecommons.org/licenses/by/4.0/). Changes: used to select pages.
  - **Majestic Million** by Majestic (https://majestic.com/reports/majestic-million). License: CC BY
    3.0 (https://creativecommons.org/licenses/by/3.0/). Changes: used to select pages.
  - **Cloudflare Radar** by Cloudflare (https://radar.cloudflare.com/). License: CC BY-NC 4.0
    (https://creativecommons.org/licenses/by-nc/4.0/). Changes: used to select pages.
  - **Cisco Umbrella** popularity list, under its own terms.

### Page text model (shipped, switched off by default)

- **PhreshPhish**: Thomas Dalton, Hemanth Gowda, Girish Rao, Sachin Pargi, Alireza Hadj
  Khodabakhshi, Joseph Rombs, Stephan Jou and Manish Marwah. PhreshPhish: A Real-World,
  High-Quality, Large-Scale Phishing Website Dataset and Benchmark (2025).
  https://huggingface.co/datasets/phreshphish/phreshphish. License: CC BY 4.0
  (https://creativecommons.org/licenses/by/4.0/). Changes: used to train a model. The dataset card
  adds: "should only be used for anti-phishing research." Also used by the benchmark scripts in
  `scripts/bench-mcps/`.

The small test model `src/lib/__tests__/fixtures/page-text-mini-model.json` was probably trained on
PhreshPhish as well; this is not documented. License of PhreshPhish: CC BY 4.0, see above. Changes:
used to train a model.

### German wording model (shipped, switched off)

Part of the training data of this model is itself non-commercial.

- **Phishing Pot** by rf-peixoto: https://github.com/rf-peixoto/phishing_pot. License: CC BY-NC 4.0
  (https://creativecommons.org/licenses/by-nc/4.0/). Changes: used to train a model.
- **Customer Support Tickets** by Tobias Bueck:
  https://huggingface.co/datasets/Tobi-Bueck/customer-support-tickets. License: CC BY-NC 4.0
  (https://creativecommons.org/licenses/by-nc/4.0/). Changes: used to train a model.
- **Smishing Dataset IMC 2025**: Sharad Agarwal, Antonis Papasavva, Guillermo Suarez-Tangil and
  Marie Vasek. Fishing for Smishing: Understanding SMS Phishing Infrastructure and Strategies by
  Mining Public User Reports. Proceedings of the 2025 ACM Internet Measurement Conference (IMC '25).
  https://doi.org/10.1145/3730567.3764431. Data:
  https://github.com/reportsmishing/Smishing-Dataset-IMC25. License: CC BY 4.0
  (https://creativecommons.org/licenses/by/4.0/). Changes: used to train a model.
- **Tatoeba**: sentences by the Tatoeba contributors, https://tatoeba.org. License: CC BY 2.0 FR
  (https://creativecommons.org/licenses/by/2.0/fr/). Changes: used to train a model.
- **Common Voice Sentence Collector**, Mozilla: CC0.
- **FragDenStaat**, Open Knowledge Foundation Deutschland, https://fragdenstaat.de: answers of
  public authorities. Requester texts CC0; according to the portal, authority answers are
  generally official works (section 5 UrhG).
- **Phishing-Radar der Verbraucherzentrale NRW**: https://www.verbraucherzentrale.nrw/phishing-radar.
  Source: Verbraucherzentrale Nordrhein-Westfalen e. V. There is no cooperation with or
  endorsement by the Verbraucherzentrale.

## Data files in this repository

- **Phishing Websites** (used by the first version; the files are no longer in the working tree but
  remain in the Git history): Mohammad, R. & McCluskey, L. (2012). Phishing Websites [Dataset]. UCI Machine Learning
  Repository. https://doi.org/10.24432/C51W2X. License: CC BY 4.0
  (https://creativecommons.org/licenses/by/4.0/).

## Software shipped to the browser

Text recognition and QR decoding run in the visitor's browser. These packages are served from
Mailharpoon's own origin (`public/tesseract/`) or bundled into the app:

- **Tesseract.js** 7.0.0 and **tesseract.js-core** 7.0.0: https://github.com/naptha/tesseract.js,
  https://github.com/naptha/tesseract.js-core. License: Apache License 2.0.
- **jsQR** 1.4.0: https://github.com/cozmo/jsQR. License: Apache License 2.0.
- **German and English language data** for Tesseract.js (`@tesseract.js-data/deu` and
  `@tesseract.js-data/eng` 1.0.0, files `4.0.0_best_int`): Apache License 2.0
  (naptha/tessdata, https://github.com/naptha/tessdata, derived from tesseract-ocr/tessdata_best);
  the npm packages declare MIT.

The text of the Apache License 2.0 is included in this repository and served with the site:
[`public/licenses/Apache-2.0.txt`](public/licenses/Apache-2.0.txt), also at
https://www.apache.org/licenses/LICENSE-2.0. The license files of these packages contain no
copyright line of their own.

All other dependencies are installed through npm under their own licenses (`package-lock.json`).

## Fonts

The website serves these fonts to the browser from Mailharpoon's own origin. The files are in
`src/app/fonts/` and are not changed. Antonio is as Google Fonts serves it, IBM Plex is from IBM's
packages `@ibm/plex-sans` 2.0.0 and `@ibm/plex-mono` 2.5.0 (both taken on 22 December 2026):

- **Antonio**: Copyright 2011 The Antonio Project Authors
  (https://github.com/vernnobile/AntonioFont). License: SIL Open Font License, Version 1.1
  (https://openfontlicense.org). The copyright notice and the license text are included in this
  repository and served with the site:
  [`public/licenses/OFL-1.1-Antonio.txt`](public/licenses/OFL-1.1-Antonio.txt).
- **IBM Plex Sans** and **IBM Plex Mono**: Copyright 2017 IBM Corp. (https://github.com/IBM/plex),
  Reserved Font Name "Plex". License: SIL Open Font License, Version 1.1
  (https://openfontlicense.org). The copyright notice and the license text are included in this
  repository and served with the site:
  [`public/licenses/OFL-1.1-IBM-Plex.txt`](public/licenses/OFL-1.1-IBM-Plex.txt).

## Named voluntarily

This source does not require attribution. We name it because the brand check relies on it.

- **Wikidata**, https://www.wikidata.org: official websites of organisations for the brand
  knowledge base (`src/lib/data/brand-kb.json`).
