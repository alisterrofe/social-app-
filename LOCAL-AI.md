# MindSpace local AI test
This is an adult wellbeing prototype, not clinical care. Use fictional test messages only. No accounts, public authentication, production safeguards, encrypted storage, or emergency monitoring are implemented. The GitHub Pages version remains a scripted demo; live AI runs only on the Windows PC with the local server.

1. Install Ollama from https://ollama.com/download/windows and Python 3.10+ from https://www.python.org/downloads/ (enable Python on PATH).
2. Open PowerShell and run `ollama pull qwen3:14b`. Ensure Ollama is running.
3. Download this repository as a ZIP using GitHub's Code > Download ZIP. Extract it.
4. Open PowerShell in the extracted folder and run `py server.py`.
5. Open http://127.0.0.1:8765/ on that PC and choose Talk. Leave PowerShell and Ollama running.

If Python's launcher is unavailable try `python server.py`. If memory is insufficient, run `ollama pull qwen3:8b` then set `$env:MINDSPACE_MODEL="qwen3:8b"` before starting the server.

The app sends up to 12 recent messages to its own loopback backend, which forwards them to Ollama. Chat is held in the page, not written by the app to disk. Ollama and the operating system may have their own logs or caches; do not use sensitive information. The keyword rule and system prompt are preliminary, unvalidated safeguards, not reliable risk detection. Requests are restricted to the local origin and one simultaneous inference. Do not expose the server or Ollama to the internet; public hosting requires a separate security and safety implementation. No API key is needed for local inference.
