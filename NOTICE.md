# Notices and attribution

Mailharpoon's code is licensed under the MIT license ([LICENSE.md](LICENSE.md)). This file lists
third-party data and software that Mailharpoon uses or ships, where their licenses ask for
attribution, and a few sources we name voluntarily.

**How the data is used.** The datasets below were used to train or test Mailharpoon's models.
The repository ships the trained models (`src/lib/model/`), not the datasets, unless a file is
named below. Training transforms the data into features and model weights; the models are
therefore adapted material.

## Data in the shipped models

### Domain model and platform model

- **PhiUSIIL Phishing URL (Website)**: Prasad, A. & Chandra, S. (2024). PhiUSIIL Phishing URL
  (Website) [Dataset]. UCI Machine Learning Repository.
  https://doi.org/10.1016/j.cose.2023.103545. Dataset page:
  https://archive.ics.uci.edu/dataset/967/phiusiil+phishing+url+dataset. License: CC BY 4.0
  (https://creativecommons.org/licenses/by/4.0/).

### Page model

- **Phishing Website Dataset**, Zenodo record 8041387 (2023): https://zenodo.org/records/8041387.
  Creators as listed on the record. License: CC BY 4.0
  (https://creativecommons.org/licenses/by/4.0/).

### Page text model (shipped, switched off by default)

- **PhreshPhish**: Thomas Dalton, Hemanth Gowda, Girish Rao, Sachin Pargi, Alireza Hadj
  Khodabakhshi, Joseph Rombs, Stephan Jou and Manish Marwah. PhreshPhish: A Real-World,
  High-Quality, Large-Scale Phishing Website Dataset and Benchmark (2025).
  https://huggingface.co/datasets/phreshphish/phreshphish. License: CC BY 4.0
  (https://creativecommons.org/licenses/by/4.0/). The dataset card adds: "should only be used for
  anti-phishing research." Also used by the benchmark scripts in `scripts/bench-mcps/`.

### German wording model

This model (`src/lib/model/message-model.json`, `message-parity.json`) is licensed
**CC BY-NC 4.0** and may only be used non-commercially, because part of its training data is
non-commercial (see [LICENSE.md](LICENSE.md) and `ml/message-model-card.json`).

- **Phishing Pot** by rf-peixoto: https://github.com/rf-peixoto/phishing_pot. License: CC BY-NC 4.0
  (https://creativecommons.org/licenses/by-nc/4.0/).
- **Customer Support Tickets** by Tobias Bueck:
  https://huggingface.co/datasets/Tobi-Bueck/customer-support-tickets. License: CC BY-NC 4.0
  (https://creativecommons.org/licenses/by-nc/4.0/).
- **Smishing Dataset IMC 2025**: Sharad Agarwal, Antonis Papasavva, Guillermo Suarez-Tangil and
  Marie Vasek. Fishing for Smishing: Understanding SMS Phishing Infrastructure and Strategies by
  Mining Public User Reports. Proceedings of the 2025 ACM Internet Measurement Conference (IMC '25).
  https://doi.org/10.1145/3730567.3764431. Data:
  https://github.com/reportsmishing/Smishing-Dataset-IMC25. License: CC BY 4.0
  (https://creativecommons.org/licenses/by/4.0/).
- **Tatoeba**: sentences by the Tatoeba contributors, https://tatoeba.org. License: CC BY 2.0 FR
  (https://creativecommons.org/licenses/by/2.0/fr/).
- **Phishing-Radar der Verbraucherzentrale NRW**: https://www.verbraucherzentrale.nrw/phishing-radar.
  Source: Verbraucherzentrale Nordrhein-Westfalen e. V. Public posts, used under the text and data
  mining exception (section 44b UrhG). There is no cooperation with or endorsement by the
  Verbraucherzentrale.

## Data files in this repository

- **Phishing Websites** (`legacy/backend/data/`, the original ARFF file and a CSV converted from
  it): Mohammad, R. & McCluskey, L. (2012). Phishing Websites [Dataset]. UCI Machine Learning
  Repository. https://doi.org/10.24432/C51W2X. License: CC BY 4.0
  (https://creativecommons.org/licenses/by/4.0/). Used only by the first version of Mailharpoon,
  which is kept for reference.

## Software shipped to the browser

Text recognition and QR decoding run in the visitor's browser. These packages are served from
Mailharpoon's own origin (`public/tesseract/`) or bundled into the app:

- **Tesseract.js** 7.0.0 and **tesseract.js-core** 7.0.0: https://github.com/naptha/tesseract.js,
  https://github.com/naptha/tesseract.js-core. License: Apache License 2.0
  (https://www.apache.org/licenses/LICENSE-2.0).
- **jsQR** 1.4.0: https://github.com/cozmo/jsQR. License: Apache License 2.0
  (https://www.apache.org/licenses/LICENSE-2.0).
- **German and English language data** for Tesseract.js (`@tesseract.js-data/deu` and
  `@tesseract.js-data/eng` 1.0.0, files `4.0.0_best_int`): https://github.com/naptha/tessdata.
  License stated by the packages: MIT.

All other dependencies are installed through npm under their own licenses (`package-lock.json`).

## Named voluntarily

These sources do not require attribution. We name them because the wording model and the brand
check rely on them.

- **FragDenStaat**, Open Knowledge Foundation Deutschland, https://fragdenstaat.de: answers of
  public authorities. Requester texts CC0; authority answers are official works under section 5
  UrhG.
- **Common Voice Sentence Collector**, Mozilla.
- **Wikidata**, https://www.wikidata.org: official websites of organisations for the brand
  knowledge base (`src/lib/data/brand-kb.json`).
