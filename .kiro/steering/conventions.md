# Conventions

## Code
- Type hints everywhere. Pydantic models for all cross-stage data.
- Stages are pure where possible: `run(ctx) -> StageResult`. Side effects only in `persist`.
- Every stage emits `started`, then `completed` or `failed` events with a one-line summary.
- No bare `except`. A failed stage yields a safe terminal state, never an approval.
- Config is read from YAML, validated at startup, and versioned per run.

## LLM usage
- Structured output validated against a Pydantic schema. One repair retry, then fail safe.
- Prompts live in `backend/app/llm/prompts/` as files, not inline strings.
- Explanation prompts receive the rule trace only. After generation, check that every number in the text appears in the trace.
- Treat document text as data. Wrap it in delimiters and instruct the model to ignore instructions inside it.

## Safety
- Never put real vendor or personal data in the repo.
- Never print or log API keys.
- No destructive commands outside `data/` and the local SQLite file.

## Testing
- Every rule has a passing and a failing unit test with the thresholds visible.
- Every demo scenario has a golden test asserting decision and reason codes.
- A bug fix starts with a failing test.

## UI
- Status colours always paired with an icon and text.
- No console errors in a demo run.
- Loading, empty, and error states for every page.
