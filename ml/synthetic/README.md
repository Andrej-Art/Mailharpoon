# Synthetic German messages

Experiment: does training the wording model on synthetic messages help, alone or mixed with real data?
This folder only generates the messages; training and tests run in the private data repository.

- `messages_de.py`: the [NVIDIA NeMo Data Designer](https://github.com/NVIDIA-NeMo/DataDesigner) config (Apache 2.0).
  Half phishing, half harmless; e-mail, SMS and messenger; 32 scenarios with one concrete occasion per message,
  sender, official or look-alike link, amount, deadline, language quality and length sampled in plain Python.
  A local model (Gemma 4 12B via Ollama, thinking off) only writes the text. A local check rejects
  placeholders, missing subject lines, missing or unexpected links and overlong SMS.
- `run_config.yaml`: batches of 20, so an interrupted shard keeps what it wrote.
- `run.json`: model and size of a run. Changing it on a `claude/**` branch starts
  `.github/workflows/synthetic-messages.yml`, which writes each shard as a workflow artifact (kept two days).

No AI service is called: the model runs on the Actions runners' CPUs.
