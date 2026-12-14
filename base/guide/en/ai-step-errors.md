# When an AI step does not answer

Each rule a step the AI resolves fails with, what happened and what the person can do. It belongs to `ai-step.md`.

`runAiStep` (and `ctx.run` in an action) throws the engine's error; `aiStepRule(error)` gives its rule. Stop the process
and show why; never fill in a value the AI did not give.

| Rule | What happened | What the person can do |
|---|---|---|
| `denied` | The step, or a record it reads, is not granted | Grant it in the engine's permissions screen |
| `ai_client_not_chosen` | No AI is chosen for steps on this machine | Choose one in the engine's "AI steps" screen |
| `ai_client_not_installed` | The chosen AI is not on this machine | Install it, or choose another |
| `ai_client_not_signed_in` | The chosen AI is not signed in | Sign in to it, then try again |
| `ai_client_failed` | The AI did not answer as expected | Try again later |
| `ai_step_answer_invalid` | No answer had the declared shape | Make the instructions, the rule or `output` clearer |
| `ai_step_timeout` | The time limit passed (`timeout_seconds`) | Try again, or raise the limit |
| `ai_step_daily_limit` | The app used its runs of the last 24 hours | Wait, or raise the limit in "AI steps" |
| `ai_step_busy` | Every slot of the app stayed busy | Try again in a moment |
