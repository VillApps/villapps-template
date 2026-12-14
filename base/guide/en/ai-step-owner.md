# What the owner decides about an AI step

The owner's rule (`criterion`) of a step the AI resolves, and what else the owner decides: the grant, which AI, the
limits and the record of each run. It belongs to `ai-step.md`.

A step is `app/ai-steps/<name>.json`: `instructions` say what to do and how to answer, `output` is the shape of the
answer and `criterion` is the rule it decides with (`title` and `help` for the owner, `default` the factory rule).

## The owner's rule

What is urgent, how much is too much, which tone to use: that is the owner's to decide, and it changes without you. Put
it in `criterion`, never inside `instructions`; leave there what to do and the shape of the answer.

- The engine sends the rule in force after `instructions` and tells the AI that it prevails wherever they differ: the
  owner's text if there is one, else `default`. A change applies from the next run on.
- **Tell the owner where to change it**: the engine's "AI steps" screen of the app; for an app on a server, the "AI steps"
  link of that app in "My servers". There the owner reads each step's whole instruction and its rule, writes another (up
  to 4000 characters) or goes back to the factory one, also with the app in production, and on a step that declares no
  `criterion`. The owner reads `default` there: write it in the owner's language, as a rule that makes sense by itself.
- Neither you nor the page reads or changes what the owner wrote. If asked for another rule, say where to write it; change
  `default` only if the factory one is wrong, and say it does not apply while the owner has one.
- **A rule cannot ask for anything outside `output`**: the answer is still checked against its fields and options, so one
  that asks for a third level fails with `ai_step_answer_invalid`. Say in `help` what it can decide; a new level is a
  change to `output` and to the code.
- The base's **Activity** view says of each run whether the owner's rule or the factory one was in force.

## What the owner decides

- **The grant.** Running a step needs `ai-step:<id>`; granting the whole app brings its steps, like its queries and
  tools. The person can deny one step in the engine's permissions screen (`permissions.md`).
- **Which AI answers.** The owner chooses, in the engine's "AI steps" screen, which AI of this machine resolves the
  steps of every app, or none. Write instructions that any AI can follow: never assume which one it is.
- **With which rule.** Each step's `criterion`, in the app's "AI steps" screen ("The owner's rule", above).
- **How much.** Each app has a daily limit of runs and how many run at a time, in the same screen.
- **What happened.** Every run (answered, failed or denied) is in the base's **Activity** view: which step, of which
  process, which AI and version, how long, and what it received and answered.
- **On a server.** An engine running as a service (server mode) calls the AI as the service's own user: the AI has to
  be installed and signed in for that user, which whoever runs the server sets up.
