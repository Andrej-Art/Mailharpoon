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
parity files (reference inputs and outputs of the models) listed here are licensed under Creative
Commons Attribution-NonCommercial 4.0 International (CC BY-NC 4.0,
https://creativecommons.org/licenses/by-nc/4.0/):

- Domain model: `src/lib/model/domain-model.json`, `src/lib/model/parity.json`
- Platform model: `src/lib/model/platform-model.json`, `src/lib/model/platform-parity.json`
- Page model: `src/lib/model/page-model.json`, `src/lib/model/page-parity.json`
- Page text model: `src/lib/model/page-text-model.json`, `src/lib/model/page-text-parity.json`, and
  the small model for tests, `src/lib/__tests__/fixtures/page-text-mini-model.json` and
  `src/lib/__tests__/fixtures/page-text-mini-parity.json`
- German wording model: `src/lib/model/message-model.json`, `src/lib/model/message-parity.json`

The code that trains and runs the models stays under the MIT license.

This license covers Mailharpoon's own rights in the models. The models were trained partly on data
from third parties under their own terms, which it does not change. Known sources and attribution:
`NOTICE.md` and the model cards in `ml/`.
