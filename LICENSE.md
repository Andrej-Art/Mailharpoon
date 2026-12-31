MIT License

Copyright (c) 2026 Andrej Artuschenko

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

---

Exception: the trained models are not covered by the MIT license above. The model files and their
parity files (reference inputs and outputs of the models) in `src/lib/model/`, and the small test
model with its parity file in `src/lib/__tests__/fixtures/`, all listed here, are licensed under
Creative Commons Attribution-NonCommercial 4.0 International (CC BY-NC 4.0,
https://creativecommons.org/licenses/by-nc/4.0/):

- Domain model: `domain-model.json`, `parity.json`
- Platform model: `platform-model.json`, `platform-parity.json`
- Page model: `page-model.json`, `page-parity.json`
- Page text model: `page-text-model.json`, `page-text-parity.json`
- German wording model: `message-model.json`, `message-parity.json`
- Test model for the page text code: `page-text-mini-model.json`, `page-text-mini-parity.json` (in
  `src/lib/__tests__/fixtures/`)

This licence covers only the rights the author holds in these files. It grants no rights in the
training data. The domain, platform and page models were trained partly on third-party feeds under
their own terms, which may restrict use; their licence status is not cleared. No warranty is given
that using these models is free of third-party rights. See the model cards.

Versions of the domain, platform, page and page text model files and of the test model,
including their parity files, published before 31 December 2026 were released under the MIT licence;
this change does not withdraw that.

The code that trains and runs the models stays under the MIT license. Data and fonts from third
parties in this repository keep their own licenses, see `NOTICE.md`.
